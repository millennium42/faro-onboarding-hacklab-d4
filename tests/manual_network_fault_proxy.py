"""Local-only proxy to drop or delay one committed POST response."""

import argparse
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import socket
import time

UPSTREAM_HOST = "127.0.0.1"
UPSTREAM_PORT = 8765
DROP_PATH = "/api/verification/run"


class DropOnceProxy(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        self.forward()

    def do_POST(self):
        self.forward()

    def do_PUT(self):
        self.forward()

    def forward(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        headers = {
            name: value
            for name, value in self.headers.items()
            if name.casefold() not in {"connection", "content-length", "host"}
        }
        if body:
            headers["Content-Length"] = str(len(body))
        upstream = HTTPConnection(UPSTREAM_HOST, UPSTREAM_PORT, timeout=10)
        try:
            upstream.request(self.command, self.path, body=body, headers=headers)
            response = upstream.getresponse()
            response_body = response.read()
            if (
                self.command == "POST"
                and self.path == self.server.drop_path
                and self.server.delay_next_response
            ):
                self.server.delay_next_response = False
                print(
                    f"delay-after-commit: upstream_status={response.status} path={self.path} delay_ms={self.server.delay_ms}",
                    flush=True,
                )
                time.sleep(self.server.delay_ms / 1000)
            if (
                self.command == "POST"
                and self.path == self.server.drop_path
                and self.server.drop_next_response
            ):
                self.server.drop_next_response = False
                print(
                    f"drop-after-commit: upstream_status={response.status} path={self.path}",
                    flush=True,
                )
                self.close_connection = True
                self.connection.shutdown(socket.SHUT_RDWR)
                self.connection.close()
                return
            self.send_response(response.status, response.reason)
            for name, value in response.getheaders():
                if name.casefold() not in {
                    "connection", "content-length", "date", "server", "transfer-encoding"
                }:
                    self.send_header(name, value)
            self.send_header("Content-Length", str(len(response_body)))
            self.send_header("Connection", "close")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(response_body)
        finally:
            upstream.close()

    def log_message(self, *_args):
        pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--delay-ms", type=int, default=0, help="delay one committed response instead of dropping it")
    parser.add_argument("--path", choices=(DROP_PATH, "/api/documents/resend"), default=DROP_PATH, help="POST path whose next committed response is dropped or delayed")
    args = parser.parse_args()
    if not 0 <= args.delay_ms <= 30000:
        parser.error("--delay-ms must be between 0 and 30000")
    server = ThreadingHTTPServer(("127.0.0.1", 8766), DropOnceProxy)
    server.drop_path = args.path
    server.delay_ms = args.delay_ms
    server.delay_next_response = args.delay_ms > 0
    server.drop_next_response = args.delay_ms == 0
    print("Local fault proxy on http://127.0.0.1:8766", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
