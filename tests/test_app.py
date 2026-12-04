import json
import threading
import unittest
from datetime import timedelta
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.parse import urlencode
from unittest.mock import patch
from urllib.request import HTTPCookieProcessor, Request, build_opener

import app


class OnboardingApiTests(unittest.TestCase):
    def setUp(self):
        self.usability_mode = patch.object(app, "FARO_USABILITY_TEST_MODE", False)
        self.usability_mode.start()
        self.addCleanup(self.usability_mode.stop)
        app.CASES = app.fresh_cases()
        app.SESSIONS.clear()
        app.SUBMISSIONS.clear()
        self.server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f"http://127.0.0.1:{self.server.server_port}"
        self.opener = self.new_opener()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        app.SESSIONS.clear()
        app.SUBMISSIONS.clear()

    @staticmethod
    def new_opener():
        return build_opener(HTTPCookieProcessor(CookieJar()))

    def request(self, opener, path, method="GET", payload=None, headers=None):
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        request_headers = {"Content-Type": "application/json"} if data is not None else {}
        request_headers.update(headers or {})
        request = Request(
            self.base_url + path,
            data=data,
            method=method,
            headers=request_headers,
        )
        try:
            response = opener.open(request, timeout=3)
        except HTTPError as error:
            response = error
        body = json.loads(response.read().decode("utf-8")) if response.headers.get_content_type() == "application/json" else {}
        return response.status, body, response.headers

    def start_profile(self, opener, profile_id):
        status, body, _ = self.request(opener, "/api/session/start", "POST", {"profile_id": profile_id})
        self.assertEqual(status, 200)
        return body

    def confirm_readable_documents(self, opener):
        _, case, _ = self.request(opener, "/api/profile")
        doc_ids = [
            doc["id"]
            for doc in case["documents"]
            if doc["id"] != "termos" and doc["status"] != "Ilegível"
        ]
        status, body, _ = self.request(
            opener,
            "/api/documents/confirm",
            "POST",
            {"doc_ids": doc_ids},
        )
        self.assertEqual(status, 200)
        return body["case"]

    def test_case_payload_holds_lock_while_copying_the_case(self):
        case = app.fresh_cases()["TESTE-001"]
        copying = threading.Event()
        resume_copy = threading.Event()
        payloads = []
        original_deepcopy = app.deepcopy

        def wait_before_copy(value):
            if value is case:
                copying.set()
                resume_copy.wait(timeout=2)
            return original_deepcopy(value)

        reader = threading.Thread(target=lambda: payloads.append(app.case_payload(case)))
        with patch.object(app, "deepcopy", wait_before_copy):
            reader.start()
            self.assertTrue(copying.wait(timeout=2))
            writer_acquired_lock = app.WRITE_LOCK.acquire(timeout=0.05)
            if writer_acquired_lock:
                app.WRITE_LOCK.release()
            resume_copy.set()
            reader.join(timeout=2)

        self.assertFalse(writer_acquired_lock)
        self.assertFalse(reader.is_alive())
        self.assertEqual(payloads[0]["id"], "TESTE-001")

    def test_validators_and_invalid_fields_do_not_replace_saved_data(self):
        self.assertTrue(app.valid_cpf("529.982.247-25"))
        self.assertFalse(app.valid_cpf("111.111.111-11"))
        unicode_cpf = "٥٢٩.٩٨٢.٢٤٧-٢٥"
        unicode_cep = "١٢٣٤٥-٦٧٨"
        self.assertFalse(app.valid_cpf(unicode_cpf))
        self.assertTrue(app.valid_birth_date("1990-04-12"))
        self.assertFalse(app.valid_birth_date("2020-02-31"))
        profile_cpfs = [case["profile"]["cpf"] for case in app.fresh_cases().values()]
        self.assertEqual(len(profile_cpfs), len(set(profile_cpfs)))
        self.assertTrue(all(app.valid_cpf(cpf) for cpf in profile_cpfs))
        self.start_profile(self.opener, "TESTE-001")

        status, body, _ = self.request(
            self.opener,
            "/api/profile",
            "PUT",
            {"cpf": "111.111.111-11"},
        )
        self.assertEqual(status, 400)
        self.assertIn("cpf", body["fields"])
        _, case, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(case["profile"]["cpf"], "529.982.247-25")

        status, body, _ = self.request(
            self.opener,
            "/api/profile",
            "PUT",
            {"cpf": unicode_cpf},
        )
        self.assertEqual(status, 400)
        self.assertIn("cpf", body["fields"])

        status, body, _ = self.request(
            self.opener,
            "/api/profile",
            "PUT",
            {"cep": unicode_cep},
        )
        self.assertEqual(status, 400)
        self.assertIn("cep", body["fields"])
        _, case, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(case["profile"]["cep"], "12345-678")

        investor_session = next(
            item for item in app.SESSIONS.values()
            if item.get("profile_id") == "TESTE-001"
        )
        investor_session["case"]["profile"]["cep"] = unicode_cep
        status, body, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 400)
        self.assertIn("cep", body["fields"])

    def test_usability_mode_starts_regular_profile_with_blank_fields(self):
        with patch.object(app, "FARO_USABILITY_TEST_MODE", True):
            self.start_profile(self.opener, "TESTE-001")
            _, case, _ = self.request(self.opener, "/api/profile")

        fields = (
            "experience", "full_name", "email", "cpf", "birth_date",
            "tax_country", "address", "cep", "source_of_funds",
        )
        self.assertEqual({field: case["profile"][field] for field in fields}, {field: "" for field in fields})
        identity = next(doc for doc in case["documents"] if doc["id"] == "identidade")
        self.assertEqual(identity["extracted"]["Nome"], "Marina Exemplo")
        self.assertEqual(app.CASES["TESTE-001"]["profile"]["full_name"], "Marina Exemplo")

        other_opener = self.new_opener()
        with patch.object(app, "FARO_USABILITY_TEST_MODE", True):
            self.start_profile(other_opener, "TESTE-002")
            _, other_case, _ = self.request(other_opener, "/api/profile")
        self.assertEqual(other_case["profile"]["full_name"], "Rafael Fictício")

    def test_usability_mode_preserves_an_existing_submission(self):
        with patch.object(app, "FARO_USABILITY_TEST_MODE", True):
            self.start_profile(self.opener, "TESTE-001")
            session = next(item for item in app.SESSIONS.values() if item.get("profile_id") == "TESTE-001")
            session["case"]["profile"]["full_name"] = "Marina Teste Persistida"
            session["case"]["state"] = "in_review"
            app.Handler.publish_case(session, session["case"])
            self.start_profile(self.opener, "TESTE-001")
            _, case, _ = self.request(self.opener, "/api/profile")

        self.assertEqual(case["state"], "in_review")
        self.assertEqual(case["profile"]["full_name"], "Marina Teste Persistida")

    def test_submitted_cases_are_isolated_and_cleared_when_the_session_ends(self):
        self.start_profile(self.opener, "TESTE-001")
        self.request(self.opener, "/api/profile", "PUT", {"full_name": "Marina Privada Ficticia"})
        self.confirm_readable_documents(self.opener)
        status, submitted, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(submitted["state"], "in_review")

        other = self.new_opener()
        self.start_profile(other, "TESTE-001")
        _, other_profile, _ = self.request(other, "/api/profile")
        self.assertEqual(other_profile["profile"]["full_name"], "Marina Exemplo")
        other_session = self.start_profile(other, "ANALISTA")
        self.assertEqual(other_session["return_profile_id"], "TESTE-001")
        _, other_cases, _ = self.request(other, "/api/cases")
        other_case = next(case for case in other_cases if case["id"] == "TESTE-001")
        self.assertEqual(other_case["profile"]["full_name"], "Marina Exemplo")

        analyst_session = self.start_profile(self.opener, "ANALISTA")
        self.assertEqual(analyst_session["return_profile_id"], "TESTE-001")
        _, current_session, _ = self.request(self.opener, "/api/session")
        self.assertEqual(current_session["return_profile_id"], "TESTE-001")
        _, own_cases, _ = self.request(self.opener, "/api/cases")
        own_case = next(case for case in own_cases if case["id"] == "TESTE-001")
        self.assertEqual(own_case["profile"]["full_name"], "Marina Privada Ficticia")
        self.assertEqual(own_case["state"], "in_review")

        self.request(self.opener, "/api/session/end", "POST", {})
        self.start_profile(self.opener, "TESTE-001")
        _, fresh_profile, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(fresh_profile["profile"]["full_name"], "Marina Exemplo")

    def test_starting_a_session_cleans_expired_demo_workspaces(self):
        expired_case = app.fresh_cases()["TESTE-001"]
        expired_case["profile"]["full_name"] = "Dado Fictício Expirado"
        app.SESSIONS["expired-token"] = {"expires": app.time.time() - 1, "workspace_id": "expired-workspace"}
        app.SUBMISSIONS["expired-workspace"] = {
            "TESTE-001": {"session_token": "expired-token", "case": expired_case}
        }

        self.start_profile(self.opener, "TESTE-001")

        self.assertNotIn("expired-token", app.SESSIONS)
        self.assertNotIn("expired-workspace", app.SUBMISSIONS)
        _, case, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(case["profile"]["full_name"], "Marina Exemplo")

    def test_profile_role_cannot_read_analyst_vault_or_other_cases(self):
        status, _, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(status, 401)
        self.start_profile(self.opener, "TESTE-001")

        status, _, _ = self.request(self.opener, "/api/cases")
        self.assertEqual(status, 403)
        status, _, _ = self.request(self.opener, "/api/vault")
        self.assertEqual(status, 403)
        status, _, _ = self.request(self.opener, "/api/cases/TESTE-002")
        self.assertEqual(status, 404)

    def test_session_cookie_is_secure_when_render_forwards_https(self):
        with patch.object(app, "COOKIE_SECURE", False):
            status, _, headers = self.request(
                self.opener,
                "/api/session/start",
                "POST",
                {"profile_id": "TESTE-001"},
                {"X-Forwarded-Proto": "https"},
            )

        self.assertEqual(status, 200)
        self.assertIn("; Secure", headers["Set-Cookie"])

    def test_selective_attribute_demo_is_analyst_only_and_returns_one_allowlisted_attribute(self):
        self.start_profile(self.opener, "TESTE-001")
        status, _, _ = self.request(
            self.opener,
            "/api/analyst/attribute-proof",
            "POST",
            {"profile_id": "TESTE-001", "attribute": "tax_country"},
        )
        self.assertEqual(status, 403)

        analyst = self.opener
        self.start_profile(analyst, "ANALISTA")
        status, proof, _ = self.request(
            analyst,
            "/api/analyst/attribute-proof",
            "POST",
            {"profile_id": "TESTE-001", "attribute": "tax_country"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(
            proof,
            {
                "profile_id": "TESTE-001",
                "attribute": "tax_country",
                "label": "Residência fiscal",
                "value": "Brasil",
                "withheld": ["Nome", "CPF", "Endereço", "Nascimento", "Origem dos recursos"],
                "assurance": "Demonstração simulada; sem assinatura criptográfica ou emissor verificado.",
            },
        )
        status, rejected, _ = self.request(
            analyst,
            "/api/analyst/attribute-proof",
            "POST",
            {"profile_id": "TESTE-001", "attribute": "cpf"},
        )
        self.assertEqual(status, 400)
        self.assertIn("atributo", rejected["error"])

    def test_investor_sessions_keep_independent_drafts(self):
        self.start_profile(self.opener, "TESTE-001")
        status, _, _ = self.request(
            self.opener,
            "/api/profile",
            "PUT",
            {"full_name": "Marina Sessão A"},
        )
        self.assertEqual(status, 200)

        other_opener = self.new_opener()
        self.start_profile(other_opener, "TESTE-001")
        _, other_case, _ = self.request(other_opener, "/api/profile")
        _, original_case, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(other_case["profile"]["full_name"], "Marina Exemplo")
        self.assertEqual(original_case["profile"]["full_name"], "Marina Sessão A")

    def test_invalid_profile_switch_keeps_the_existing_draft(self):
        self.start_profile(self.opener, "TESTE-001")
        self.request(self.opener, "/api/profile", "PUT", {"full_name": "Marina Rascunho"})

        status, _, _ = self.request(
            self.opener,
            "/api/session/start",
            "POST",
            {"profile_id": "PERFIL-INVALIDO"},
        )
        self.assertEqual(status, 400)
        _, case, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(case["profile"]["full_name"], "Marina Rascunho")

    def test_resend_rereads_document_and_preserves_history_and_form(self):
        self.start_profile(self.opener, "TESTE-002")
        _, before, _ = self.request(self.opener, "/api/profile")
        residence = next(doc for doc in before["documents"] if doc["id"] == "residencia")
        self.assertEqual(residence["status"], "Ilegível")
        self.assertFalse(any(residence["extracted"].values()))
        previous_history_length = len(residence["history"])
        status, _, _ = self.request(
            self.opener,
            "/api/profile",
            "PUT",
            {"address": "Rua Atualizada, 202", "cep": "22345-679"},
        )
        self.assertEqual(status, 200)

        status, body, _ = self.request(
            self.opener,
            "/api/documents/resend",
            "POST",
            {"doc_id": "residencia"},
        )
        self.assertEqual(status, 200)
        updated = body["case"]
        residence = next(doc for doc in updated["documents"] if doc["id"] == "residencia")
        self.assertEqual(residence["status"], "Conferido automaticamente")
        self.assertEqual(residence["extracted"]["Endereço"], updated["profile"]["address"])
        self.assertEqual(residence["extracted"]["CEP"], updated["profile"]["cep"])
        self.assertEqual(len(residence["history"]), previous_history_length + 1)
        self.assertEqual(updated["profile"]["full_name"], "Rafael Fictício")
        self.assertEqual(updated["missing_documents"], [])

        self.confirm_readable_documents(self.opener)
        _, submitted, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(submitted["state"], "in_review")

    def test_changed_identity_and_address_are_routed_to_human_review(self):
        self.start_profile(self.opener, "TESTE-001")
        status, _, _ = self.request(
            self.opener,
            "/api/profile",
            "PUT",
            {"full_name": "Marina Nome Diferente", "address": "Rua Alterada, 200"},
        )
        self.assertEqual(status, 200)
        self.confirm_readable_documents(self.opener)

        status, submitted, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(submitted["state"], "in_review")
        self.assertEqual(
            submitted["automatic_checks"],
            [
                "Campos obrigatórios preenchidos",
                "Leitura automática simulada confirmada pela pessoa",
            ],
        )
        self.assertEqual(
            submitted["human_review_reasons"],
            [
                "Nome no documento difere do cadastro",
                "Endereço no documento difere do cadastro",
            ],
        )

    def test_analyst_case_sync_returns_an_independent_snapshot(self):
        session = {"cases": app.fresh_cases()}
        cases = app.Handler.sync_analyst_cases(session)
        self.assertIsNot(cases, session["cases"])
        cases.pop("TESTE-001")
        self.assertIn("TESTE-001", session["cases"])

    def test_vault_intent_search_and_missing_expired_checklist(self):
        tax_doc = next(
            doc for doc in app.CASES["TESTE-003"]["documents"]
            if doc["id"] == "residencia_fiscal"
        )
        tax_doc["expiry"] = (app.date.today() - timedelta(days=1)).isoformat()
        analyst = self.new_opener()
        self.start_profile(analyst, "ANALISTA")

        status, address_results, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "qual o endereço do cliente?"}),
        )
        self.assertEqual(status, 200)
        self.assertTrue(any(item["profile_id"] == "TESTE-001" and item["id"] == "residencia" for item in address_results))

        status, tax_results, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "declaracao de residencia fiscal"}),
        )
        self.assertEqual(status, 200)
        self.assertTrue(any(item["profile_id"] == "TESTE-001" and item["id"] == "residencia_fiscal" for item in tax_results))
        self.assertFalse(any(item["id"] == "residencia" for item in tax_results))

        status, cpf_results, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "CPF da Marina"}),
        )
        self.assertEqual(status, 200)
        self.assertEqual(
            [(item["profile_id"], item["id"]) for item in cpf_results],
            [("TESTE-001", "identidade")],
        )

        status, exact_cpf_results, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "529.982.247-25"}),
        )
        self.assertEqual(status, 200)
        self.assertEqual(
            [(item["profile_id"], item["id"]) for item in exact_cpf_results],
            [("TESTE-001", "identidade")],
        )

        status, cep_results, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "CEP 12345-678"}),
        )
        self.assertEqual(status, 200)
        self.assertEqual(
            [(item["profile_id"], item["id"]) for item in cep_results],
            [("TESTE-001", "residencia")],
        )

        status, pending_results, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "o que falta ou venceu?"}),
        )
        self.assertEqual(status, 200)
        hits = {(item["profile_id"], item["id"]) for item in pending_results}
        self.assertIn(("TESTE-002", "residencia"), hits)
        self.assertIn(("TESTE-003", "residencia_fiscal"), hits)

        status, targeted_results, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "o que falta para TESTE-002?"}),
        )
        self.assertEqual(status, 200)
        self.assertTrue(any(item["profile_id"] == "TESTE-002" and item["id"] == "residencia" for item in targeted_results))

    def test_vault_searches_numbered_addresses(self):
        analyst = self.new_opener()
        self.start_profile(analyst, "ANALISTA")

        status, address_results, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "Rua das Amostras, 100"}),
        )
        self.assertEqual(status, 200)
        self.assertEqual(
            [(item["profile_id"], item["id"]) for item in address_results],
            [("TESTE-001", "residencia")],
        )

    def test_vault_rejects_ambiguous_profile_prefixes(self):
        analyst = self.new_opener()
        self.start_profile(analyst, "ANALISTA")

        status, body, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "TESTE-00"}),
        )
        self.assertEqual(status, 422)
        self.assertIn("ID completo", body["error"])

    def test_vault_matches_full_cpf_with_or_without_punctuation(self):
        similar_cpf = "529.982.000-36"
        self.assertTrue(app.valid_cpf(similar_cpf))
        with patch.object(app, "CASES", app.fresh_cases()):
            similar_identity = next(
                doc for doc in app.CASES["TESTE-002"]["documents"]
                if doc["id"] == "identidade"
            )
            app.CASES["TESTE-002"]["profile"]["cpf"] = similar_cpf
            similar_identity["extracted"]["CPF"] = similar_cpf

            analyst = self.new_opener()
            self.start_profile(analyst, "ANALISTA")
            queries = (
                ("529.982.247-25", [("TESTE-001", "identidade")]),
                ("52998224725", [("TESTE-001", "identidade")]),
                ("529 982 247 25", [("TESTE-001", "identidade")]),
                ("529.982.247-25 TESTE-002", []),
                ("TESTE-002 52998224725", []),
                ("TESTE-002 529 982 247 25", []),
            )
            for query, expected in queries:
                with self.subTest(query=query):
                    status, results, _ = self.request(
                        analyst,
                        "/api/vault?" + urlencode({"q": query}),
                    )
                    self.assertEqual(status, 200)
                    self.assertEqual(
                        [(item["profile_id"], item["id"]) for item in results],
                        expected,
                    )

    def test_vault_requires_full_cpf_when_partial_query_names_cpf(self):
        analyst = self.new_opener()
        self.start_profile(analyst, "ANALISTA")

        status, body, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "CPF 529.982"}),
        )

        self.assertEqual(status, 422)
        self.assertIn("11 dígitos completos", body["error"])

    def test_vault_rejects_unlabelled_partial_cpf_tokens(self):
        analyst = self.new_opener()
        self.start_profile(analyst, "ANALISTA")

        for query in ("529", "Marina 529", "12345", "529.982", "529.982.247-2", "5299822472", "529 982"):
            with self.subTest(query=query):
                status, body, _ = self.request(
                    analyst,
                    "/api/vault?" + urlencode({"q": query}),
                )
                self.assertEqual(status, 422)
                self.assertIn("11 dígitos completos", body["error"])

    def test_vault_keeps_full_cpf_query_valid_when_profile_id_contains_digits(self):
        analyst = self.new_opener()
        self.start_profile(analyst, "ANALISTA")

        status, results, _ = self.request(
            analyst,
            "/api/vault?" + urlencode({"q": "CPF 529.982.247-25 TESTE-002"}),
        )

        self.assertEqual(status, 200)
        self.assertEqual(results, [])

    def test_analyst_opinion_exposes_fictional_evidence_and_unverified_limits(self):
        tax_doc = next(doc for doc in app.CASES["TESTE-003"]["documents"] if doc["id"] == "residencia_fiscal")
        tax_doc["expiry"] = (app.date.today() + timedelta(days=30)).isoformat()
        self.start_profile(self.opener, "TESTE-003")
        self.confirm_readable_documents(self.opener)
        status, submitted, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(submitted["state"], "in_review")

        analyst = self.opener
        self.start_profile(analyst, "ANALISTA")
        status, case, _ = self.request(analyst, "/api/cases/TESTE-003")
        self.assertEqual(status, 200)
        opinion = case["synthetic_opinion"]
        self.assertEqual(opinion["risk_level"], "Revisão reforçada")
        self.assertIn("possível correspondência nominal", opinion["summary"])
        self.assertIn("comprovante de residência fiscal: divergência", opinion["summary"].casefold())
        self.assertIn("não confirmam identidade", opinion["summary"].casefold())
        self.assertTrue(any(item["source_id"] == "SAN-GLINA-SYN-001" for item in opinion["evidence"]))
        self.assertTrue(any("fictícia" in item["source_title"].casefold() for item in opinion["evidence"]))
        self.assertTrue(any("real" in item.casefold() for item in opinion["unknowns"]))

        self.start_profile(self.opener, "TESTE-003")
        _, investor_case, _ = self.request(self.opener, "/api/profile")
        self.assertNotIn("synthetic_opinion", investor_case)
        self.assertNotIn("audit_log", investor_case)

    def test_analyst_opinion_labels_expired_document_as_expired(self):
        case = app.fresh_cases()["TESTE-003"]
        case["state"] = "pending_docs"
        tax_doc = next(doc for doc in case["documents"] if doc["id"] == "residencia_fiscal")
        self.assertEqual(tax_doc["status"], "Conferido automaticamente")
        tax_doc["expiry"] = (app.date.today() - timedelta(days=1)).isoformat()

        opinion = app.synthetic_opinion(case)

        self.assertIn("comprovante de residência fiscal: divergência", opinion["summary"].casefold())
        self.assertIn("declaração de residência fiscal: vencido", opinion["summary"].casefold())

    def test_analyst_rejection_requires_reason_and_is_audited_idempotently(self):
        self.start_profile(self.opener, "TESTE-001")
        self.confirm_readable_documents(self.opener)
        self.request(self.opener, "/api/verification/run", "POST", {"terms_reviewed": True})
        analyst = self.opener
        self.start_profile(analyst, "ANALISTA")

        status, invalid, _ = self.request(
            analyst,
            "/api/analyst/review",
            "POST",
            {"profile_id": "TESTE-001", "action": "reject_case", "reason": " "},
        )
        self.assertEqual(status, 400)
        self.assertIn("reason", invalid["fields"])

        payload = {"profile_id": "TESTE-001", "action": "reject_case", "reason": "Comprovante não confirma o endereço informado."}
        status, rejected, _ = self.request(analyst, "/api/analyst/review", "POST", payload)
        self.assertEqual(status, 200)
        self.assertEqual(rejected["state"], "rejected")
        self.assertEqual(rejected["audit_log"][-1]["action"], "reject_case")
        self.assertEqual(rejected["audit_log"][-1]["reason"], payload["reason"])
        self.assertRegex(rejected["audit_log"][-1]["occurred_at"], r"\.\d{6}\+00:00$")
        self.assertEqual(rejected["audit_log"][-1]["source_ids"], ["SAN-GLINA-SYN-001", "NEWS-GLINA-SYN-001", "DOC-GLINA-SYN-001"])

        status, replayed, _ = self.request(analyst, "/api/analyst/review", "POST", payload)
        self.assertEqual(status, 200)
        self.assertEqual(len(replayed["audit_log"]), 1)
        status, conflict, _ = self.request(
            analyst,
            "/api/analyst/review",
            "POST",
            {"profile_id": "TESTE-001", "action": "approve_case", "reason": "The documents look consistent."},
        )
        self.assertEqual(status, 409)
        self.assertIn("decisão humana", conflict["error"])
        _, final_case, _ = self.request(analyst, "/api/cases/TESTE-001")
        self.assertEqual(final_case["state"], "rejected")
        self.start_profile(self.opener, "TESTE-001")
        _, investor_case, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(investor_case["state"], "rejected")

    def test_analyst_can_request_and_review_a_corrected_divergent_document(self):
        tax_doc = next(
            doc for doc in app.CASES["TESTE-003"]["documents"]
            if doc["id"] == "residencia_fiscal"
        )
        tax_doc["expiry"] = (app.date.today() - timedelta(days=1)).isoformat()
        self.start_profile(self.opener, "TESTE-003")
        self.confirm_readable_documents(self.opener)

        status, first_submission, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(first_submission["state"], "pending_docs")
        first_doc_states = [
            (doc["id"], doc["status"], doc["reason"])
            for doc in first_submission["documents"]
        ]
        status, retried_submission, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(retried_submission["state"], "pending_docs")
        self.assertEqual(
            [(doc["id"], doc["status"], doc["reason"]) for doc in retried_submission["documents"]],
            first_doc_states,
        )

        status, _, _ = self.request(
            self.opener,
            "/api/documents/resend",
            "POST",
            {"doc_id": "residencia_fiscal"},
        )
        self.assertEqual(status, 200)
        self.confirm_readable_documents(self.opener)
        status, second_submission, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(second_submission["state"], "in_review")
        self.assertIn("País no documento difere do cadastro", second_submission["human_review_reasons"])

        analyst = self.opener
        self.start_profile(analyst, "ANALISTA")
        stale_analyst = self.new_opener()
        self.start_profile(stale_analyst, "ANALISTA")
        status, review, _ = self.request(
            analyst,
            "/api/analyst/review",
            "POST",
            {"profile_id": "TESTE-003", "action": "request_update"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(review["state"], "pending_docs")
        self.assertIn("Comprovante de residência fiscal", review["missing_documents"])
        audit_count = len(review["audit_log"])
        self.start_profile(self.opener, "TESTE-003")
        status, repeated_verification, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(repeated_verification["state"], "pending_docs")
        self.assertEqual(repeated_verification["decision"], review["decision"])
        self.start_profile(self.opener, "ANALISTA")
        _, after_retry, _ = self.request(analyst, "/api/cases/TESTE-003")
        self.assertEqual(len(after_retry["audit_log"]), audit_count)

        status, retried_review, _ = self.request(
            analyst,
            "/api/analyst/review",
            "POST",
            {"profile_id": "TESTE-003", "action": "request_update"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(retried_review["state"], "pending_docs")
        self.assertEqual(retried_review["decision"], review["decision"])
        self.assertEqual(len(retried_review["audit_log"]), audit_count)

        status, rejected_stale_review, _ = self.request(
            stale_analyst,
            "/api/analyst/review",
            "POST",
            {"profile_id": "TESTE-003", "action": "approve_case", "reason": "Revisão efetuada pelo analista."},
        )
        self.assertEqual(status, 409)
        self.assertIn("decisão humana", rejected_stale_review["error"])
        status, latest_for_stale_analyst, _ = self.request(stale_analyst, "/api/cases/TESTE-003")
        self.assertEqual(status, 200)
        self.assertEqual(latest_for_stale_analyst["state"], "draft")

        resumed_investor = self.opener
        self.start_profile(resumed_investor, "TESTE-003")
        _, investor_case, _ = self.request(resumed_investor, "/api/profile")
        self.assertEqual(investor_case["state"], "pending_docs")
        residence = next(doc for doc in investor_case["documents"] if doc["id"] == "residencia")
        self.assertEqual(residence["status"], "Pendente")
        status, corrected, _ = self.request(
            resumed_investor,
            "/api/documents/resend",
            "POST",
            {"doc_id": "residencia"},
        )
        self.assertEqual(status, 200)
        residence = next(doc for doc in corrected["case"]["documents"] if doc["id"] == "residencia")
        self.assertEqual(residence["extracted"]["País"], "Brasil")
        self.assertEqual(residence["history"][0]["extracted"]["País"], "Portugal")

        resumed_again = self.opener
        self.start_profile(resumed_again, "TESTE-003")
        _, reopened_case, _ = self.request(resumed_again, "/api/profile")
        self.assertEqual(reopened_case["state"], "draft")
        reopened_residence = next(doc for doc in reopened_case["documents"] if doc["id"] == "residencia")
        self.assertEqual(reopened_residence["file_name"], residence["file_name"])
        self.assertEqual(reopened_residence["history"][0]["extracted"]["País"], "Portugal")

        self.confirm_readable_documents(resumed_again)
        status, final_submission, _ = self.request(
            resumed_again,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(final_submission["state"], "in_review")
        self.assertEqual(
            final_submission["automatic_checks"],
            [
                "Campos obrigatórios preenchidos",
                "Leitura automática simulada confirmada pela pessoa",
                "Dados do comprovante compatíveis com a ficha",
            ],
        )
        self.assertEqual(final_submission["human_review_reasons"], [])

    def test_analyst_cannot_request_document_update_before_submission(self):
        analyst = self.new_opener()
        self.start_profile(analyst, "ANALISTA")
        status, before, _ = self.request(analyst, "/api/cases/TESTE-003")
        self.assertEqual(status, 200)
        self.assertEqual(before["state"], "draft")
        tax_doc_before = next(doc for doc in before["documents"] if doc["id"] == "residencia_fiscal")

        status, rejected, _ = self.request(
            analyst,
            "/api/analyst/review",
            "POST",
            {"profile_id": "TESTE-003", "action": "request_update"},
        )
        self.assertEqual(status, 409)
        self.assertIn("depois do envio", rejected["error"])

        status, after, _ = self.request(analyst, "/api/cases/TESTE-003")
        self.assertEqual(status, 200)
        self.assertEqual(after["state"], "draft")
        tax_doc = next(doc for doc in after["documents"] if doc["id"] == "residencia_fiscal")
        self.assertEqual(tax_doc["status"], tax_doc_before["status"])

    def test_submission_requires_terms_and_confirmation_then_human_decision(self):
        self.start_profile(self.opener, "TESTE-001")
        status, rejected, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": False},
        )
        self.assertEqual(status, 400)
        self.assertIn("terms_reviewed", rejected["fields"])

        status, pending, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(pending["state"], "pending_confirmation")

        self.confirm_readable_documents(self.opener)
        _, submitted, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(submitted["state"], "in_review")
        self.assertIn("decisão humana pendente", submitted["decision"])
        status, retried_submission, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(retried_submission["state"], submitted["state"])
        self.assertEqual(retried_submission["decision"], submitted["decision"])

        analyst = self.opener
        self.start_profile(analyst, "ANALISTA")
        status, completed, _ = self.request(
            analyst,
            "/api/analyst/review",
            "POST",
            {"profile_id": "TESTE-001", "action": "approve_case", "reason": "Documentos fictícios conferidos."},
        )
        self.assertEqual(status, 200)
        self.assertEqual(completed["state"], "approved")
        self.assertIn("nenhuma conta foi aberta", completed["decision"].casefold())
        status, retried_review, _ = self.request(
            analyst,
            "/api/analyst/review",
            "POST",
            {"profile_id": "TESTE-001", "action": "approve_case", "reason": "Documentos fictícios conferidos."},
        )
        self.assertEqual(status, 200)
        self.assertEqual(retried_review["state"], completed["state"])
        self.assertEqual(retried_review["decision"], completed["decision"])
        self.assertEqual(len(retried_review["audit_log"]), 1)
        self.start_profile(self.opener, "TESTE-001")
        _, updated_for_investor, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(updated_for_investor["state"], "approved")
        status, repeated_verification, _ = self.request(
            self.opener,
            "/api/verification/run",
            "POST",
            {"terms_reviewed": True},
        )
        self.assertEqual(status, 200)
        self.assertEqual(repeated_verification["state"], "approved")
        self.assertEqual(repeated_verification["decision"], completed["decision"])
        _, updated_for_investor, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(updated_for_investor["state"], "approved")

        investor_session = next(item for item in app.SESSIONS.values() if item.get("profile_id") == "TESTE-001")
        submitted_case = app.SUBMISSIONS[investor_session["workspace_id"]]["TESTE-001"]["case"]
        identity_doc = next(doc for doc in submitted_case["documents"] if doc["id"] == "identidade")
        identity_doc["status"] = "Pendente"
        _, updated_for_investor, _ = self.request(self.opener, "/api/profile")
        self.assertEqual(updated_for_investor["state"], "approved")
        status, rejected_resend, _ = self.request(
            self.opener,
            "/api/documents/resend",
            "POST",
            {"doc_id": "identidade"},
        )
        self.assertEqual(status, 409)
        self.assertIn("já foi enviado", rejected_resend["error"])

        status, _, _ = self.request(
            self.opener,
            "/api/profile",
            "PUT",
            {"address": "Endereço alterado após a revisão"},
        )
        self.assertEqual(status, 409)


if __name__ == "__main__":
    unittest.main()
