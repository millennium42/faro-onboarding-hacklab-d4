from __future__ import annotations

import json
import os
import re
import secrets
import time
from copy import deepcopy
from datetime import date, datetime, timezone
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import RLock
from unicodedata import combining, normalize
from urllib.parse import parse_qs, urlsplit


ROOT = Path(__file__).resolve().parent
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8765"))
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "").casefold() in {"1", "true"}
FARO_USABILITY_TEST_MODE = os.environ.get("FARO_USABILITY_TEST_MODE", "").casefold() in {"1", "true"}
MAX_BODY = 64 * 1024
SESSION_TTL = 8 * 60 * 60
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
# shortcut: these static fixtures never verify real people or current lists; replace them before any production use.
SYNTHETIC_PUBLIC_SOURCES = [
    {
        "id": "SAN-GLINA-SYN-001",
        "title": "Lista fictícia de sanções e pessoas expostas politicamente (PEP)",
        "description": "Base sintética de demonstração. A personagem Nina Demonstração é um registro inventado para testar uma possível correspondência nominal.",
    },
    {
        "id": "NEWS-GLINA-SYN-001",
        "title": "Índice fictício de notícias públicas",
        "description": "Índice sintético sem notícia adversa confirmada; o registro de homonímia foi inventado para demonstrar limites da busca.",
    },
    {
        "id": "DOC-GLINA-SYN-001",
        "title": "Documentos do cenário de teste",
        "description": "Campos extraídos e estados são exemplos locais já preparados; nenhum arquivo real foi enviado ou lido.",
    },
]
SYNTHETIC_WATCHLIST = [{"name": "Nina Demonstração", "birth_year": 1992}]
COUNTRIES = {"Brasil", "Portugal", "Estados Unidos"}
EXPERIENCE = {"Estou começando", "Já invisto", "Tenho renda internacional"}
FUNDS = {"Salário", "Reserva própria", "Venda de ativo"}
SESSIONS: dict[str, dict] = {}
SUBMISSIONS: dict[str, dict[str, dict]] = {}
# shortcut: serialize this in-memory demo's writes; use per-case locks before production traffic.
WRITE_LOCK = RLock()


def make_document(
    doc_id: str,
    label: str,
    purpose: str,
    classification: str,
    status: str,
    file_name: str,
    expiry: str | None,
    extracted: dict[str, str],
    reason: str = "",
    history: list[dict] | None = None,
) -> dict:
    return {
        "id": doc_id,
        "label": label,
        "purpose": purpose,
        "classification": classification,
        "required": True,
        "status": status,
        "file_name": file_name,
        "expiry": expiry,
        "extracted": extracted,
        "reason": reason,
        "history": history or [],
        "simulated": True,
        "extraction_confirmed": False,
    }


def fresh_cases() -> dict[str, dict]:
    people = {
        "TESTE-001": {
            "persona": "Primeiro investimento",
            "experience": "Estou começando",
            "full_name": "Marina Exemplo",
            "email": "marina.teste001@example.com",
            "cpf": "529.982.247-25",
            "birth_date": "1990-04-12",
            "tax_country": "Brasil",
            "address": "Rua das Amostras, 100",
            "cep": "12345-678",
            "source_of_funds": "Salário",
            "proof_country": "Brasil",
            "proof_status": "Conferido automaticamente",
            "proof_reason": "",
            "tax_expiry": date(date.today().year + 1, 12, 31).isoformat(),
        },
        "TESTE-002": {
            "persona": "Já investe no exterior",
            "experience": "Já invisto",
            "full_name": "Rafael Fictício",
            "email": "rafael.teste002@example.com",
            "cpf": "111.444.777-35",
            "birth_date": "1987-08-23",
            "tax_country": "Brasil",
            "address": "Avenida de Demonstração, 25",
            "cep": "23456-789",
            "source_of_funds": "Reserva própria",
            "proof_country": "Brasil",
            "proof_status": "Ilegível",
            "proof_reason": "A imagem está cortada e o endereço não aparece por completo.",
            "tax_expiry": date(date.today().year + 1, 12, 31).isoformat(),
        },
        "TESTE-003": {
            "persona": "Renda internacional",
            "experience": "Tenho renda internacional",
            "full_name": "Nina Demonstração",
            "email": "nina.teste003@example.com",
            "cpf": "987.654.321-00",
            "birth_date": "1992-02-14",
            "tax_country": "Brasil",
            "address": "Praça do Cenário, 8",
            "cep": "34567-890",
            "source_of_funds": "Venda de ativo",
            "proof_country": "Portugal",
            "proof_status": "Divergência",
            "proof_reason": "A ficha informa Brasil, mas o comprovante fictício informa Portugal.",
            "tax_expiry": "2026-11-30",
        },
    }
    cases = {}
    for profile_id, person in people.items():
        incomplete_history = []
        if person["proof_status"] == "Ilegível":
            incomplete_history = [
                {
                    "version": 1,
                    "file_name": f"comprovante_ficticio_{profile_id[-3:]}.png",
                    "status": "Ilegível",
                    "reason": person["proof_reason"],
                }
            ]
        docs = [
            make_document(
                "identidade",
                "Documento de identidade",
                "Confirma que a identidade corresponde à pessoa do cadastro.",
                "Identidade",
                "Conferido automaticamente",
                f"identidade_ficticia_{profile_id[-3:]}.pdf",
                "2028-12-31",
                {
                    "Nome": person["full_name"],
                    "CPF": person["cpf"],
                    "Nascimento": person["birth_date"],
                },
            ),
            make_document(
                "residencia",
                "Comprovante de residência fiscal",
                "Confirma o endereço e ajuda a determinar a residência fiscal.",
                "Endereço",
                person["proof_status"],
                f"comprovante_ficticio_{profile_id[-3:]}.png",
                date(date.today().year + 1, 12, 31).isoformat(),
                {
                    "Endereço": person["address"],
                    "CEP": person["cep"],
                    "País": person["proof_country"],
                },
                person["proof_reason"],
                incomplete_history,
            ),
            make_document(
                "residencia_fiscal",
                "Declaração de residência fiscal",
                "Registra onde você declara impostos e pode exigir revisão humana.",
                "Declaração fiscal",
                "Conferido automaticamente",
                f"declaracao_fiscal_ficticia_{profile_id[-3:]}.pdf",
                person["tax_expiry"],
                {"País declarado": person["tax_country"]},
                "O documento venceu neste cenário." if person["tax_expiry"] < date.today().isoformat() else "",
                [
                    {
                        "version": 1,
                        "file_name": f"declaracao_fiscal_ficticia_{profile_id[-3:]}.pdf",
                        "status": "Vencido",
                        "reason": "A validade terminou em 30/11/2026.",
                    }
                ] if person["tax_expiry"] < date.today().isoformat() else [],
            ),
            make_document(
                "origem",
                "Origem dos recursos",
                "Registra de onde virá o valor investido; a análise é humana.",
                "Origem dos recursos",
                "Conferido automaticamente",
                f"origem_ficticia_{profile_id[-3:]}.pdf",
                None,
                {"Origem declarada": person["source_of_funds"]},
            ),
            make_document(
                "termos",
                "Termos e autorização do cadastro",
                "Resume o que é autorizado antes do envio; não é uma assinatura eletrônica real.",
                "Termos e contratos",
                "Aguardando confirmação",
                f"termos_ficticios_{profile_id[-3:]}.pdf",
                None,
                {"Resumo": "Solicitação de abertura e análise simulada dos dados"},
            ),
        ]
        docs[-1]["required"] = False
        cases[profile_id] = {
            "id": profile_id,
            "persona": person["persona"],
            "profile": {
                key: person[key]
                for key in (
                    "experience",
                    "full_name",
                    "email",
                    "cpf",
                    "birth_date",
                    "tax_country",
                    "address",
                    "cep",
                    "source_of_funds",
                )
            },
            "documents": docs,
            "state": "draft",
            "decision": "",
            "automatic_checks": [],
            "human_review_reasons": [],
            "audit_log": [],
            "terms_reviewed": False,
        }
    return cases


CASES = fresh_cases()


class RequestError(Exception):
    def __init__(self, status: int, message: str, fields: dict | None = None):
        super().__init__(message)
        self.status = status
        self.fields = fields or {}


def missing_documents(case: dict) -> list[str]:
    return [
        doc["label"]
        for doc in case["documents"]
        if doc["required"]
        and (doc["status"] in {"Ilegível", "Pendente", "Aguardando confirmação"} or is_expired(doc))
    ]


def is_expired(doc: dict) -> bool:
    try:
        return bool(doc["expiry"] and date.fromisoformat(doc["expiry"]) < date.today())
    except (KeyError, ValueError):
        return False


def case_payload(case: dict) -> dict:
    with WRITE_LOCK:
        result = deepcopy(case)
    result.pop("audit_log", None)
    result["missing_documents"] = missing_documents(result)
    result["expired_documents"] = [doc["label"] for doc in result["documents"] if is_expired(doc)]
    for doc in result["documents"]:
        doc["expired"] = is_expired(doc)
        if doc["status"] == "Ilegível":
            doc["extracted"] = {key: "" for key in doc["extracted"]}
    return result


def synthetic_opinion(case: dict) -> dict:
    sources = deepcopy(SYNTHETIC_PUBLIC_SOURCES)
    if case["state"] not in {"in_review", "pending_docs", "approved", "rejected", "review_complete"}:
        return {
            "risk_level": "Não executado",
            "summary": "O parecer de demonstração só aparece após o envio do cadastro.",
            "evidence": [],
            "sources": sources,
            "unknowns": ["Nenhuma fonte pública real é consultada nesta demonstração."],
        }

    profile = case["profile"]
    documents = {doc["id"]: doc for doc in case["documents"]}
    watchlist_match = next(
        (
            record for record in SYNTHETIC_WATCHLIST
            if record["name"].casefold() == profile["full_name"].casefold()
            and record["birth_year"] == date.fromisoformat(profile["birth_date"]).year
        ),
        None,
    )
    issues = [
        f"{doc['label']}: {'vencido' if is_expired(doc) else doc['status'].casefold()}"
        for doc in case["documents"]
        if doc["required"] and (doc["status"] in {"Ilegível", "Divergência", "Pendente"} or is_expired(doc))
    ]
    if watchlist_match:
        risk_level = "Revisão reforçada"
        summary = "O nível sugerido vem da possível correspondência nominal com um registro inventado; pode ser outra pessoa. "
        if issues:
            summary += f"Separadamente, há pendências documentais: {'; '.join(issues)}. Esses sinais exigem conferência humana, mas não confirmam identidade nem risco financeiro."
        else:
            summary += "A semelhança exige conferência humana, mas não confirma identidade nem risco financeiro."
    elif issues:
        risk_level = "Atenção documental"
        summary = "Há pendências ou divergências de documentos. Elas pedem conferência humana e não provam risco financeiro."
    else:
        risk_level = "Baixo neste cenário fictício"
        summary = "Nenhum alerta apareceu nas bases de demonstração e os documentos do cenário não têm divergência detectada; isso não indica baixo risco real."

    evidence = [
        {
            "source_id": "SAN-GLINA-SYN-001",
            "source_title": sources[0]["title"],
            "finding": (
                "Nome e ano coincidem com um registro inventado; pode ser outra pessoa, sem identificação confirmada."
                if watchlist_match else "Nenhuma correspondência exata nos registros sintéticos deste protótipo."
            ),
        },
        {
            "source_id": "NEWS-GLINA-SYN-001",
            "source_title": sources[1]["title"],
            "finding": "Nenhuma notícia adversa foi confirmada; o cenário de demonstração contém apenas um exemplo didático de homonímia."
            if watchlist_match else "Nenhum registro correspondente nos exemplos sintéticos.",
        },
        {
            "source_id": "DOC-GLINA-SYN-001",
            "source_title": sources[2]["title"],
            "finding": "; ".join(issues) if issues else "Os documentos fictícios estão legíveis, dentro da validade e sem divergências detectadas.",
        },
    ]
    return {
        "risk_level": risk_level,
        "summary": summary,
        "evidence": evidence,
        "sources": sources,
        "unknowns": [
            "Nenhuma lista de sanções, PEP, notícia ou registro externo real foi consultado.",
            "Origem dos recursos e identidade não foram confirmadas por provedores; a leitura dos documentos é simulada.",
            "A correspondência sintética não aprova nem recusa o cadastro; a decisão final é humana.",
        ],
    }


def analyst_case_payload(case: dict) -> dict:
    with WRITE_LOCK:
        result = case_payload(case)
        result["synthetic_opinion"] = synthetic_opinion(case)
        result["audit_log"] = deepcopy(case.get("audit_log", []))
    return result


def record_analyst_action(case: dict, action: str, reason: str) -> None:
    case.setdefault("audit_log", []).append(
        {
            "occurred_at": datetime.now(timezone.utc).isoformat(timespec="microseconds"),
            "actor": "Analista (simulação)",
            "action": action,
            "reason": reason,
            "risk_level": synthetic_opinion(case)["risk_level"],
            "source_ids": [source["id"] for source in SYNTHETIC_PUBLIC_SOURCES],
        }
    )


def plain_text(value: str) -> str:
    value = normalize("NFKD", value.casefold())
    return "".join(char for char in value if not combining(char))


def valid_cpf(value: str) -> bool:
    if not re.fullmatch(r"(?:[0-9]{11}|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2})", value.strip()):
        return False
    digits = re.sub(r"[^0-9]", "", value)
    if len(digits) != 11 or len(set(digits)) == 1:
        return False
    numbers = [int(char) for char in digits]
    for size in (9, 10):
        total = sum(numbers[index] * (size + 1 - index) for index in range(size))
        check = 0 if total % 11 < 2 else 11 - total % 11
        if numbers[size] != check:
            return False
    return True


def valid_birth_date(value: str) -> bool:
    try:
        born = date.fromisoformat(value)
    except ValueError:
        return False
    today = date.today()
    age = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
    return born <= today and 18 <= age <= 120


class Handler(BaseHTTPRequestHandler):
    server_version = "OnboardingDemo/1.0"

    def log_message(self, _format: str, *_args) -> None:
        return

    def secure_cookie_suffix(self) -> str:
        forwarded_proto = self.headers.get("X-Forwarded-Proto", "").split(",", 1)[0].strip().casefold()
        return "; Secure" if COOKIE_SECURE or forwarded_proto == "https" else ""

    def send_json(self, status: int, payload: dict, cookie: str | None = None) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def send_page(self, name: str, content_type: str) -> None:
        path = ROOT / name
        try:
            body = path.read_bytes()
        except OSError:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' https://viacep.com.br; "
            "img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        )
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self) -> dict:
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise RequestError(400, "Tamanho de requisição inválido.") from exc
        if size < 0 or size > MAX_BODY:
            raise RequestError(413, "Requisição excede o limite de demonstração.")
        try:
            value = json.loads(self.rfile.read(size) or b"{}")
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            raise RequestError(400, "Não foi possível ler os dados enviados.") from exc
        if not isinstance(value, dict):
            raise RequestError(400, "Envie um objeto JSON.")
        return value

    def current_session(self) -> dict | None:
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
        except Exception:
            return None
        morsel = cookie.get("demo_session")
        if not morsel:
            return None
        token = morsel.value
        with WRITE_LOCK:
            session = SESSIONS.get(token)
            if session and session["expires"] > time.time():
                return session
            SESSIONS.pop(token, None)
            if session:
                SUBMISSIONS.pop(session.get("workspace_id"), None)
            return None

    @staticmethod
    def purge_expired_sessions() -> None:
        with WRITE_LOCK:
            now = time.time()
            for token, session in list(SESSIONS.items()):
                if session["expires"] <= now:
                    SESSIONS.pop(token, None)
                    SUBMISSIONS.pop(session.get("workspace_id"), None)

    def require_investor(self) -> tuple[dict, dict]:
        session = self.current_session()
        if not session:
            raise RequestError(401, "Escolha um perfil de teste para continuar.")
        if session["role"] != "investor":
            raise RequestError(403, "Esta área é exclusiva do perfil de teste.")
        with WRITE_LOCK:
            submission = SUBMISSIONS.get(session["workspace_id"], {}).get(session["profile_id"])
            if submission:
                session["case"] = deepcopy(submission["case"])
        return session, session["case"]

    def require_analyst(self) -> dict:
        session = self.current_session()
        if not session:
            raise RequestError(401, "Entre no modo analista da demonstração.")
        if session["role"] != "analyst":
            raise RequestError(403, "Somente o perfil analista pode consultar este cofre.")
        return session

    @staticmethod
    def sync_analyst_cases(session: dict) -> dict[str, dict]:
        with WRITE_LOCK:
            submissions = {
                profile_id: deepcopy(submission["case"])
                for profile_id, submission in SUBMISSIONS.get(session.get("workspace_id"), {}).items()
            }
            session["cases"].update(submissions)
            return deepcopy(session["cases"])

    @staticmethod
    def publish_case(session: dict, case: dict) -> None:
        profile_id = session.get("profile_id")
        workspace_id = session.get("workspace_id")
        submissions = SUBMISSIONS.setdefault(workspace_id, {}) if workspace_id else {}
        existing = submissions.get(profile_id)
        can_continue = existing and (
            existing["session_token"] == session["token"] or session.get("continuing_submission")
        )
        if profile_id and (case["state"] != "draft" or can_continue):
            submissions[profile_id] = {"session_token": session["token"], "case": deepcopy(case)}

    def do_GET(self) -> None:
        path = urlsplit(self.path).path
        if path == "/":
            self.send_page("index.html", "text/html; charset=utf-8")
            return
        if path == "/styles.css":
            self.send_page("styles.css", "text/css; charset=utf-8")
            return
        if path == "/app.js":
            self.send_page("app.js", "text/javascript; charset=utf-8")
            return
        try:
            if path == "/api/session":
                session = self.current_session()
                self.send_json(
                    200,
                    {
                        "role": session["role"],
                        "profile_id": session.get("profile_id"),
                        "return_profile_id": session.get("return_profile_id"),
                    }
                    if session
                    else {"role": "anonymous"},
                )
            elif path == "/api/profile":
                _session, case = self.require_investor()
                self.send_json(200, case_payload(case))
            elif path == "/api/cases":
                session = self.require_analyst()
                cases = self.sync_analyst_cases(session)
                self.send_json(200, [analyst_case_payload(case) for case in cases.values()])
            elif path == "/api/vault":
                session = self.require_analyst()
                cases = self.sync_analyst_cases(session)
                raw_query = parse_qs(urlsplit(self.path).query).get("q", [""])[0].strip()
                query = plain_text(raw_query)
                cpf_match = re.search(
                    r"(?<![A-Za-z0-9])(?:[0-9]{3}(?:[.\s][0-9]{3}){2}[-\s][0-9]{2}|[0-9]{11})(?![A-Za-z0-9])",
                    raw_query,
                )
                cpf_digits_query = re.sub(r"\D", "", cpf_match.group(0)) if cpf_match else ""
                exact_cpf_query = cpf_match is not None
                words = [
                    word
                    for word in re.findall(r"[a-z0-9-]+", query)
                    if word not in {"qual", "quais", "o", "a", "os", "as", "de", "do", "da", "e", "ou", "que", "para", "cliente", "documento", "documentos", "esta"}
                ]
                tax_residence_query = any(
                    phrase in query for phrase in ("residencia fiscal", "declaracao fiscal", "impostos")
                )
                address_query = not tax_residence_query and (
                    any(word in query for word in ("endereco", "residencia", "onde mora", "cep"))
                    or bool(re.search(r"\b(?:rua|av(?:enida)?|alameda|praca|travessa|estrada|rodovia)\b", query))
                )
                cpf_term_query = "cpf" in query
                if cpf_term_query and not exact_cpf_query and re.search(r"[0-9]", raw_query):
                    raise RequestError(
                        422,
                        "Para buscar por CPF, informe os 11 dígitos completos. A consulta parcial pode encontrar mais de um perfil.",
                    )
                partial_cpf_query = (
                    not exact_cpf_query
                    and not address_query
                    and re.search(
                        r"(?<![A-Za-z0-9-])[0-9]{1,10}(?![A-Za-z0-9-])",
                        raw_query,
                    )
                )
                if partial_cpf_query:
                    raise RequestError(
                        422,
                        "A consulta numérica incompleta pode corresponder a vários perfis. Para CPF, informe os 11 dígitos completos; para CEP, inclua o termo CEP.",
                    )
                cpf_query = cpf_term_query or exact_cpf_query
                pending_query = any(word in query for word in ("falta", "faltando", "pendente", "vencido", "venceu", "vence", "expirado"))
                profile_words = [word for word in words if word.startswith("teste-")]
                profile_ids = {profile_id.casefold() for profile_id in cases}
                if any(
                    word not in profile_ids and any(profile_id.startswith(word) for profile_id in profile_ids)
                    for word in profile_words
                ):
                    raise RequestError(422, "O ID está incompleto. Informe o ID completo do perfil, como TESTE-001.")
                result = []
                for case in cases.values():
                    for doc in case_payload(case)["documents"]:
                        searchable = " ".join(
                            [
                                case["id"],
                                case["persona"],
                                case["profile"]["full_name"],
                                doc["label"],
                                doc["classification"],
                                doc["status"],
                                doc["file_name"],
                                *doc["extracted"].keys(),
                                *doc["extracted"].values(),
                            ]
                        )
                        searchable = plain_text(searchable)
                        if address_query and doc["id"] != "residencia":
                            continue
                        if tax_residence_query and doc["id"] != "residencia_fiscal":
                            continue
                        if cpf_query and doc["id"] != "identidade":
                            continue
                        if exact_cpf_query and re.sub(r"\D", "", doc["extracted"].get("CPF", "")) != cpf_digits_query:
                            continue
                        if pending_query and not (
                            (doc["required"] and doc["status"] in {"Ilegível", "Pendente", "Aguardando confirmação"})
                            or is_expired(doc)
                        ):
                            continue
                        if profile_words and case["id"].casefold() not in profile_words:
                            continue
                        intent_words = set()
                        if address_query:
                            intent_words.update({"endereco", "residencia", "onde", "mora", "cep"})
                        if tax_residence_query:
                            intent_words.update({"residencia", "fiscal", "declaracao", "impostos"})
                        if cpf_query:
                            intent_words.add("cpf")
                        if pending_query:
                            intent_words.update({"falta", "faltando", "pendente", "vencido", "venceu", "vence", "expirado"})
                        detail_words = [
                            word for word in words
                            if not word.startswith("teste-")
                            and word not in intent_words
                            and not (exact_cpf_query and re.fullmatch(r"[\d-]+", word))
                        ]
                        if detail_words and not any(word in searchable for word in detail_words):
                            continue
                        result.append(
                            {
                                "profile_id": case["id"],
                                "person": case["profile"]["full_name"],
                                "case_state": case["state"],
                                "expired": is_expired(doc),
                                **deepcopy(doc),
                            }
                        )
                self.send_json(200, result)
            elif path.startswith("/api/cases/"):
                profile_id = path.rsplit("/", 1)[-1]
                session = self.current_session()
                if not session:
                    raise RequestError(401, "Escolha um perfil de teste para continuar.")
                if session["role"] == "analyst":
                    case = self.sync_analyst_cases(session).get(profile_id)
                elif session.get("profile_id") == profile_id:
                    case = session["case"]
                else:
                    case = None
                if not case:
                    raise RequestError(404, "Perfil de teste não encontrado.")
                self.send_json(200, analyst_case_payload(case) if session["role"] == "analyst" else case_payload(case))
            else:
                self.send_error(404)
        except RequestError as error:
            self.send_json(error.status, {"error": str(error), "fields": error.fields})

    def do_POST(self) -> None:
        path = urlsplit(self.path).path
        try:
            data = self.read_json()
        except RequestError as error:
            self.send_json(error.status, {"error": str(error), "fields": error.fields})
            return
        with WRITE_LOCK:
            self._do_post(path, data)

    def _do_post(self, path: str, data: dict) -> None:
        try:
            if path == "/api/session/start":
                profile_id = data.get("profile_id")
                self.purge_expired_sessions()
                old_session = self.current_session()
                workspace_id = old_session.get("workspace_id") if old_session else secrets.token_urlsafe(24)
                workspace_submissions = SUBMISSIONS.get(workspace_id, {})
                # shortcut: demo clients self-select roles; bind identity server-side before using real data.
                if profile_id == "ANALISTA":
                    session = {"role": "analyst", "cases": deepcopy(CASES), "workspace_id": workspace_id}
                    for submitted_id, submission in workspace_submissions.items():
                        session["cases"][submitted_id] = deepcopy(submission["case"])
                    return_profile_id = (
                        old_session.get("profile_id") if old_session and old_session["role"] == "investor"
                        else old_session.get("return_profile_id") if old_session else None
                    )
                    if return_profile_id:
                        session["return_profile_id"] = return_profile_id
                elif isinstance(profile_id, str) and profile_id in CASES:
                    submission = workspace_submissions.get(profile_id)
                    case = deepcopy(submission["case"] if submission else CASES[profile_id])
                    if FARO_USABILITY_TEST_MODE and profile_id == "TESTE-001" and not submission:
                        for field in (
                            "experience", "full_name", "email", "cpf", "birth_date",
                            "tax_country", "address", "cep", "source_of_funds",
                        ):
                            case["profile"][field] = ""
                    session = {
                        "role": "investor",
                        "profile_id": profile_id,
                        "workspace_id": workspace_id,
                        "continuing_submission": bool(submission),
                        "case": case,
                    }
                else:
                    raise RequestError(400, "Selecione um dos perfis fictícios disponíveis.")
                if old_session:
                    cookie = SimpleCookie()
                    cookie.load(self.headers.get("Cookie", ""))
                    old_cookie = cookie.get("demo_session")
                    if old_cookie:
                        SESSIONS.pop(old_cookie.value, None)
                token = secrets.token_urlsafe(24)
                session["token"] = token
                session["expires"] = time.time() + SESSION_TTL
                SESSIONS[token] = session
                secure = self.secure_cookie_suffix()
                cookie = f"demo_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={SESSION_TTL}{secure}"
                self.send_json(
                    200,
                    {
                        "role": session["role"],
                        "profile_id": session.get("profile_id"),
                        "return_profile_id": session.get("return_profile_id"),
                    },
                    cookie,
                )
            elif path == "/api/session/end":
                session = self.current_session()
                if session:
                    cookie = SimpleCookie()
                    cookie.load(self.headers.get("Cookie", ""))
                    morsel = cookie.get("demo_session")
                    if morsel:
                        SESSIONS.pop(morsel.value, None)
                    SUBMISSIONS.pop(session.get("workspace_id"), None)
                secure = self.secure_cookie_suffix()
                expired = f"demo_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0{secure}"
                self.send_json(200, {"ok": True}, expired)
            elif path == "/api/analyst/attribute-proof":
                session = self.require_analyst()
                profile_id = data.get("profile_id")
                if not isinstance(profile_id, str):
                    raise RequestError(400, "Selecione um perfil fictício.")
                if data.get("attribute") != "tax_country":
                    raise RequestError(400, "A demonstração permite somente o atributo de residência fiscal.")
                case = self.sync_analyst_cases(session).get(profile_id)
                if not case:
                    raise RequestError(404, "Perfil de teste não encontrado.")
                value = case["profile"].get("tax_country", "").strip()
                if not value:
                    raise RequestError(409, "O atributo de residência fiscal não está disponível neste perfil.")
                self.send_json(
                    200,
                    {
                        "profile_id": profile_id,
                        "attribute": "tax_country",
                        "label": "Residência fiscal",
                        "value": value,
                        "withheld": ["Nome", "CPF", "Endereço", "Nascimento", "Origem dos recursos"],
                        "assurance": "Demonstração simulada; sem assinatura criptográfica ou emissor verificado.",
                    },
                )
            elif path == "/api/documents/resend":
                _session, case = self.require_investor()
                if case["state"] not in {"draft", "pending_confirmation", "pending_docs"}:
                    raise RequestError(409, "Este cadastro já foi enviado; aguarde a revisão humana antes de reenviar documentos.")
                doc_id = data.get("doc_id")
                if not isinstance(doc_id, str):
                    raise RequestError(400, "Selecione o documento fictício.")
                doc = next((item for item in case["documents"] if item["id"] == doc_id), None)
                if not doc or (doc["status"] not in {"Ilegível", "Pendente"} and not is_expired(doc)):
                    raise RequestError(409, "Este documento ainda não está liberado para reenvio.")
                if not any(item["file_name"] == doc["file_name"] for item in doc["history"]):
                    doc["history"].append(
                        {
                            "version": len(doc["history"]) + 1,
                            "file_name": doc["file_name"],
                            "status": doc["status"],
                            "reason": doc["reason"] or "Versão anterior preservada antes do reenvio.",
                            "extracted": deepcopy(doc["extracted"]),
                        }
                    )
                version = len(doc["history"]) + 1
                file_name = f"{doc_id}_ficticio_v{version}.pdf"
                doc["history"].append(
                    {
                        "version": version,
                        "file_name": file_name,
                        "status": "Conferido automaticamente",
                        "reason": "Nova versão fictícia legível; a tentativa anterior foi preservada.",
                    }
                )
                doc["file_name"] = file_name
                doc["status"] = "Conferido automaticamente"
                doc["reason"] = ""
                doc["extraction_confirmed"] = False
                if doc_id == "identidade":
                    doc["extracted"] = {
                        "Nome": case["profile"]["full_name"],
                        "CPF": case["profile"]["cpf"],
                        "Nascimento": case["profile"]["birth_date"],
                    }
                elif doc_id == "residencia":
                    doc["extracted"] = {
                        "Endereço": case["profile"]["address"],
                        "CEP": case["profile"]["cep"],
                        "País": case["profile"]["tax_country"],
                    }
                elif doc_id == "residencia_fiscal":
                    doc["extracted"] = {"País declarado": case["profile"]["tax_country"]}
                elif doc_id == "origem":
                    doc["extracted"] = {"Origem declarada": case["profile"]["source_of_funds"]}
                if doc["expiry"]:
                    doc["expiry"] = date(date.today().year + 1, 12, 31).isoformat()
                case["state"] = "draft"
                case["decision"] = ""
                case["automatic_checks"] = []
                case["human_review_reasons"] = []
                self.publish_case(_session, case)
                self.send_json(200, {"ok": True, "case": case_payload(case)})
            elif path == "/api/documents/confirm":
                _session, case = self.require_investor()
                doc_ids = data.get("doc_ids")
                if not isinstance(doc_ids, list) or any(not isinstance(item, str) for item in doc_ids):
                    raise RequestError(400, "Selecione os campos extraídos que você conferiu.")
                documents = {doc["id"]: doc for doc in case["documents"]}
                if not set(doc_ids).issubset(documents):
                    raise RequestError(400, "A lista contém um documento desconhecido.")
                for doc_id in doc_ids:
                    if documents[doc_id]["status"] != "Ilegível":
                        documents[doc_id]["extraction_confirmed"] = True
                self.publish_case(_session, case)
                self.send_json(200, {"ok": True, "case": case_payload(case)})
            elif path == "/api/verification/run":
                _session, case = self.require_investor()
                if case["state"] == "pending_docs" and case.get("decision", "").startswith("Analista solicitou uma nova versão fictícia:"):
                    self.send_json(200, case_payload(case))
                    return
                if case["state"] in {"in_review", "approved", "rejected", "review_complete"}:
                    self.send_json(200, case_payload(case))
                    return
                if case["state"] not in {"draft", "pending_confirmation", "pending_docs"}:
                    raise RequestError(409, "Este cadastro já foi enviado para revisão humana.")
                errors = self.validate_profile(case["profile"], final=True)
                if errors:
                    raise RequestError(400, "Revise os campos marcados.", errors)
                if data.get("terms_reviewed") is not True:
                    raise RequestError(400, "Leia o resumo e confirme antes de enviar.", {"terms_reviewed": "Confirme a leitura do resumo."})
                case["terms_reviewed"] = True
                terms = next(doc for doc in case["documents"] if doc["id"] == "termos")
                terms["required"] = True
                terms["status"] = "Confirmado pelo investidor"
                terms["extraction_confirmed"] = True
                unconfirmed = [
                    doc["label"]
                    for doc in case["documents"]
                    if doc["required"] and doc["status"] != "Ilegível" and not doc["extraction_confirmed"]
                ]
                if unconfirmed:
                    case["state"] = "pending_confirmation"
                    case["decision"] = "Confira os campos lidos automaticamente antes de enviar."
                    case["automatic_checks"] = ["Leitura automática simulada aguardando confirmação do investidor"]
                    case["human_review_reasons"] = []
                    self.publish_case(_session, case)
                    self.send_json(200, case_payload(case))
                    return
                missing = missing_documents(case)
                if missing:
                    case["state"] = "pending_docs"
                    case["decision"] = "Cadastro pausado: há documento ilegível, faltante ou vencido."
                    case["automatic_checks"] = ["CPF, CEP e datas conferidos", "Documento ilegível, faltante ou vencido"]
                    case["human_review_reasons"] = []
                else:
                    extracted = {doc["id"]: doc["extracted"] for doc in case["documents"]}
                    comparisons = (
                        ("identidade", "Nome", "full_name", "Nome"),
                        ("identidade", "CPF", "cpf", "CPF"),
                        ("identidade", "Nascimento", "birth_date", "Data de nascimento"),
                        ("residencia", "Endereço", "address", "Endereço"),
                        ("residencia", "CEP", "cep", "CEP"),
                        ("residencia", "País", "tax_country", "País"),
                        ("residencia_fiscal", "País declarado", "tax_country", "Residência fiscal"),
                        ("origem", "Origem declarada", "source_of_funds", "Origem dos recursos"),
                    )
                    mismatches = []
                    documents = {doc["id"]: doc for doc in case["documents"]}
                    for doc_id, field, profile_key, label in comparisons:
                        document_value = extracted[doc_id].get(field, "").strip()
                        profile_value = case["profile"].get(profile_key, "").strip()
                        mismatch = ""
                        if not document_value:
                            mismatch = f"{label} não identificado no documento"
                        elif field in {"CPF", "CEP"}:
                            if re.sub(r"\D", "", document_value) != re.sub(r"\D", "", profile_value):
                                mismatch = f"{label} no documento difere do cadastro"
                        elif plain_text(document_value) != plain_text(profile_value):
                            # shortcut: address matching uses fixture text; add structured normalization before real OCR.
                            mismatch = f"{label} no documento difere do cadastro"
                        if mismatch:
                            mismatches.append(mismatch)
                            doc = documents[doc_id]
                            doc["status"] = "Divergência"
                            doc["reason"] = "; ".join(filter(None, (doc["reason"], mismatch)))
                    if any(doc["status"] == "Divergência" for doc in case["documents"]) and not mismatches:
                        mismatches.append("Documento marcado com divergência no cenário fictício")
                    completed_checks = [
                        "Campos obrigatórios preenchidos",
                        "Leitura automática simulada confirmada pela pessoa",
                    ]
                    if mismatches:
                        case["state"] = "in_review"
                        case["decision"] = "Divergências encaminhadas para revisão humana."
                        case["automatic_checks"] = completed_checks
                        case["human_review_reasons"] = mismatches
                    else:
                        case["state"] = "in_review"
                        case["decision"] = "Conferências automáticas concluídas; decisão humana pendente."
                        case["automatic_checks"] = [
                            *completed_checks,
                            "Dados do comprovante compatíveis com a ficha",
                        ]
                        case["human_review_reasons"] = []
                self.publish_case(_session, case)
                self.send_json(200, case_payload(case))
            elif path == "/api/analyst/review":
                session = self.require_analyst()
                profile_id = data.get("profile_id")
                action = data.get("action")
                cases = self.sync_analyst_cases(session)
                case = cases.get(profile_id) if isinstance(profile_id, str) else None
                if not case:
                    raise RequestError(404, "Perfil de teste não encontrado.")
                if action == "request_update":
                    if case["state"] not in {"in_review", "pending_docs"}:
                        raise RequestError(409, "Só é possível pedir nova versão depois do envio do cadastro para revisão.")
                    # shortcut: allow one active document request; accept retries until the investor resubmits.
                    if not (
                        case["state"] == "pending_docs"
                        and case.get("decision", "").startswith("Analista solicitou uma nova versão fictícia:")
                    ):
                        doc = next(
                            (
                                item for item in case["documents"]
                                if item["status"] in {"Ilegível", "Divergência", "Pendente"} or is_expired(item)
                            ),
                            None,
                        )
                        if not doc:
                            raise RequestError(409, "Este caso não tem documento que precise de correção.")
                        if doc["status"] == "Divergência":
                            doc["status"] = "Pendente"
                            doc["reason"] = "; ".join(
                                filter(None, (doc["reason"], "O analista solicitou uma nova versão para conferir a divergência."))
                            )
                        case["state"] = "pending_docs"
                        case["decision"] = f"Analista solicitou uma nova versão fictícia: {doc['label']}."
                        record_analyst_action(case, action, case["decision"])
                elif action in {"approve_case", "reject_case"}:
                    reason = data.get("reason")
                    if not isinstance(reason, str) or not 12 <= len(reason.strip()) <= 500:
                        raise RequestError(400, "Registre um motivo entre 12 e 500 caracteres.", {"reason": "Explique a decisão em pelo menos 12 caracteres e no máximo 500."})
                    reason = reason.strip()
                    target_state = "approved" if action == "approve_case" else "rejected"
                    if case["state"] != target_state:
                        if case["state"] != "in_review":
                            raise RequestError(409, "A decisão humana só pode ser registrada após as checagens e uma única vez.")
                        label = "aprovado" if action == "approve_case" else "recusado"
                        case["state"] = target_state
                        case["decision"] = f"Cadastro {label} apenas nesta simulação. Motivo: {reason} Nenhuma conta foi aberta nesta simulação."
                        record_analyst_action(case, action, reason.strip())
                else:
                    raise RequestError(400, "Ação de revisão inválida.")
                submissions = SUBMISSIONS.get(session["workspace_id"], {})
                if profile_id in submissions:
                    submissions[profile_id]["case"] = deepcopy(case)
                self.send_json(200, analyst_case_payload(case))
            else:
                self.send_error(404)
        except RequestError as error:
            self.send_json(error.status, {"error": str(error), "fields": error.fields})

    def do_PUT(self) -> None:
        path = urlsplit(self.path).path
        if path != "/api/profile":
            self.send_error(404)
            return
        try:
            data = self.read_json()
        except RequestError as error:
            self.send_json(error.status, {"error": str(error), "fields": error.fields})
            return
        with WRITE_LOCK:
            self._do_put(data)

    def _do_put(self, data: dict) -> None:
        try:
            _session, case = self.require_investor()
            if case["state"] not in {"draft", "pending_confirmation"}:
                raise RequestError(409, "Os dados não podem ser alterados após o envio para revisão.")
            allowed = {
                "experience",
                "full_name",
                "email",
                "cpf",
                "birth_date",
                "tax_country",
                "address",
                "cep",
                "source_of_funds",
            }
            unknown = set(data) - allowed
            if unknown:
                raise RequestError(400, "O formulário contém campos desconhecidos.")
            fields = {}
            for key, value in data.items():
                if not isinstance(value, str):
                    fields[key] = "Informe um texto válido."
                elif len(value) > 160:
                    fields[key] = "Use até 160 caracteres."
            if fields:
                raise RequestError(400, "Revise os campos marcados.", fields)
            updated = {key: value.strip() for key, value in data.items()}
            for key, value in updated.items():
                if value and key == "experience" and value not in EXPERIENCE:
                    fields[key] = "Selecione uma das opções."
                elif value and key == "tax_country" and value not in COUNTRIES:
                    fields[key] = "Selecione uma das opções."
                elif value and key == "source_of_funds" and value not in FUNDS:
                    fields[key] = "Selecione uma das opções."
                elif value and key == "email" and not EMAIL_RE.fullmatch(value):
                    fields[key] = "Informe um e-mail no formato nome@exemplo.com."
                elif value and key == "full_name" and len(value) < 3:
                    fields[key] = "Informe ao menos 3 caracteres."
                elif value and key == "cpf" and not valid_cpf(value):
                    fields[key] = "Confira os 11 dígitos do CPF fictício."
                elif value and key == "birth_date" and not valid_birth_date(value):
                    fields[key] = "Informe uma data válida para uma pessoa com 18 anos ou mais."
                elif value and key == "cep" and (
                    not re.fullmatch(r"[0-9]{5}-?[0-9]{3}", value) or len(set(re.sub(r"[^0-9]", "", value))) == 1
                ):
                    fields[key] = "Informe um CEP no formato 00000-000."
                elif key == "address" and value and len(value) < 5:
                    fields[key] = "Informe ao menos 5 caracteres."
            if fields:
                raise RequestError(400, "Revise os campos marcados.", fields)
            case["profile"].update(updated)
            self.publish_case(_session, case)
            self.send_json(200, {"ok": True, "profile": deepcopy(case["profile"])})
        except RequestError as error:
            self.send_json(error.status, {"error": str(error), "fields": error.fields})

    @staticmethod
    def validate_profile(profile: dict, final: bool = False) -> dict[str, str]:
        errors = {}
        required = {
            "experience": "Escolha uma opção de perfil.",
            "full_name": "Informe seu nome completo de demonstração.",
            "email": "Informe seu e-mail de demonstração.",
            "cpf": "Informe um CPF fictício válido.",
            "birth_date": "Informe uma data de nascimento válida.",
            "tax_country": "Informe a residência fiscal.",
            "address": "Informe o endereço fictício.",
            "cep": "Informe o CEP fictício.",
            "source_of_funds": "Escolha a origem dos recursos.",
        }
        if final:
            for key, message in required.items():
                if not profile.get(key):
                    errors[key] = message
        if profile.get("experience") and profile["experience"] not in EXPERIENCE:
            errors["experience"] = "Selecione uma das opções."
        if profile.get("full_name") and len(profile["full_name"]) < 3:
            errors["full_name"] = "Informe ao menos 3 caracteres."
        if profile.get("email") and not EMAIL_RE.fullmatch(profile["email"]):
            errors["email"] = "Informe um e-mail no formato nome@exemplo.com."
        if profile.get("cpf") and not valid_cpf(profile["cpf"]):
            errors["cpf"] = "Confira os 11 dígitos do CPF fictício."
        if profile.get("birth_date") and not valid_birth_date(profile["birth_date"]):
            errors["birth_date"] = "Informe uma data válida para uma pessoa com 18 anos ou mais."
        if profile.get("tax_country") and profile["tax_country"] not in COUNTRIES:
            errors["tax_country"] = "Selecione uma das opções."
        if profile.get("cep") and (
            not re.fullmatch(r"[0-9]{5}-?[0-9]{3}", profile["cep"])
            or len(set(re.sub(r"[^0-9]", "", profile["cep"]))) == 1
        ):
            errors["cep"] = "Informe um CEP no formato 00000-000."
        if profile.get("address") and len(profile["address"]) < 5:
            errors["address"] = "Informe ao menos 5 caracteres."
        if profile.get("source_of_funds") and profile["source_of_funds"] not in FUNDS:
            errors["source_of_funds"] = "Selecione uma das opções."
        return errors


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Servidor Faro ouvindo em {HOST}:{PORT}")
    print("Use apenas perfis fictícios. Pressione Ctrl+C para encerrar.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor encerrado.")
    finally:
        server.server_close()
