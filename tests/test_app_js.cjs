const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8").replace(/\nboot\(\);\s*$/, "\n");

function response(payload, status = 200) {
  return { ok: status < 400, status, json: async () => payload };
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function loadApp(fetch) {
  const controls = Array.from({ length: 4 }, () => ({ disabled: false, addEventListener: () => {} }));
  const status = { hidden: true, textContent: "" };
  const statuses = {
    startStatus: status,
    sessionEndStatus: { hidden: true, textContent: "", className: "notice error top-gap" },
    outcomeStatus: { hidden: true, textContent: "" },
    analystReviewStatus: { hidden: true, textContent: "" },
    analystSearchStatus: { hidden: true, textContent: "", className: "notice error top-gap" },
    attributeProofStatus: { hidden: true, textContent: "", className: "notice top-gap" },
  };
  const alerts = [];
  const focus = { element: "" };
  const pageTitle = { focus: () => { focus.element = "pageTitle"; } };
  const openAnalystButton = { addEventListener: () => {} };
  const cepLookupStatus = { textContent: "" };
  const cepInput = { value: "12345-678" };
  const addressInput = { value: "Rua das Amostras, 100" };
  const analystDecisionReason = { value: "Comprovante fictício conferido." };
  const attributeProofButton = { disabled: false, textContent: "Mostrar somente residência fiscal" };
  const vaultQuery = { value: "CPF", focus: () => { focus.element = "vaultQuery"; } };
  const vaultSearch = {
    listeners: {},
    addEventListener(type, listener) { this.listeners[type] = listener; },
  };
  const app = {
    querySelectorAll: () => controls,
    set innerHTML(value) { this.html = value; },
  };
  const context = vm.createContext({
    document: {
      getElementById: (id) => id === "app" ? app : id === "pageTitle" ? pageTitle : id === "vaultSearch" ? vaultSearch : id === "vaultQuery" ? vaultQuery : id === "analystDecisionReason" ? analystDecisionReason : id === "attributeProofButton" ? (app.html && app.html.includes('id="attributeProofButton"') ? attributeProofButton : null) : id === "openAnalyst" ? openAnalystButton : id === "cepLookupStatus" ? cepLookupStatus : id === "cep" ? cepInput : id === "address" ? addressInput : statuses[id] || null,
      querySelectorAll: (selector) => selector === "[data-profile], #openAnalyst" ? controls : [],
    },
    window: { requestAnimationFrame: (callback) => callback() },
    fetch,
    clearTimeout: () => {},
    sessionStorage: { removeItem: () => {}, setItem: () => {} },
  });
  vm.runInContext(appSource, context);
  vm.runInContext("renderWizard = function () {}; renderOutcome = function () {};", context);
  return { context, controls, status, statuses, alerts, app, focus, vaultSearch, analystDecisionReason, attributeProofButton, cepInput, addressInput, cepLookupStatus };
}

function loadWizardApp(fetch) {
  const elements = {
    experience: { value: "Estou começando", getAttribute: () => "experience-hint", setAttribute: () => {}, addEventListener: () => {} },
    experienceGuidance: { textContent: "" },
    backStep: { addEventListener: () => {} },
    elapsedTime: { textContent: "" },
    saveState: { textContent: "" },
    address: { attributes: {}, focus() { this.focused = true; }, setAttribute(name, value) { this.attributes[name] = value; }, removeAttribute(name) { delete this.attributes[name]; } },
    "address-error": { textContent: "" },
    pageTitle: { focus: () => {} },
    cpf: { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, removeAttribute(name) { delete this.attributes[name]; } },
    "cpf-error": { textContent: "" },
    confirmOcr: { checked: true },
    termsReviewed: { checked: true },
  };
  const focus = { element: "" };
  const documentDetailButton = {
    dataset: { documentDetail: "identity" },
    listeners: {},
    addEventListener(type, listener) { this.listeners[type] = listener; },
    focus() { focus.element = "documentDetailButton"; },
  };
  const closeDocumentDialog = { listeners: {}, addEventListener(type, listener) { this.listeners[type] = listener; } };
  const documentDetailContent = { innerHTML: "" };
  const documentDialog = {
    open: false,
    listeners: {},
    addEventListener(type, listener) { this.listeners[type] = listener; },
    showModal() { this.open = true; },
    close() { this.open = false; this.listeners.close(); },
  };
  const submitButton = { disabled: false };
  const timers = [];
  let currentForm;
  const app = {
    querySelectorAll: () => [],
    set innerHTML(value) {
      this.html = value;
      currentForm = {
        fields: { experience: "Estou começando" },
        listeners: {},
        addEventListener(type, listener) { this.listeners[type] = listener; },
        reportValidity: () => true,
        querySelector: () => submitButton,
      };
    },
  };
  class TestFormData {
    constructor(form) { this.form = form; }
    entries() { return Object.entries(this.form.fields)[Symbol.iterator](); }
  }
  const context = vm.createContext({
    document: {
      getElementById: (id) => id === "app" ? app : id === "stepForm" ? currentForm : id === "documentDetailDialog" ? documentDialog : id === "documentDetailContent" ? documentDetailContent : id === "closeDocumentDialog" ? closeDocumentDialog : elements[id] || null,
      querySelector: () => null,
      querySelectorAll: (selector) => selector === "[data-document-detail]" ? [documentDetailButton] : [],
    },
    window: { requestAnimationFrame: (callback) => callback() },
    fetch,
    FormData: TestFormData,
    setInterval: () => 1,
    setTimeout: (callback) => { timers.push(callback); return timers.length; },
    clearInterval: () => {},
    clearTimeout: () => {},
    sessionStorage: { removeItem: () => {}, setItem: () => {} },
  });
  vm.runInContext(appSource, context);
  vm.runInContext("caseData = { id: 'TESTE-001', persona: 'Jornada regular', state: 'draft', profile: { experience: 'Estou começando' }, documents: [] }; step = 1; startedAt = Date.now(); renderWizard();", context);
  return { context, app, elements, focus, documentDetailButton, closeDocumentDialog, documentDetailContent, documentDialog, get form() { return currentForm; }, submitButton, timers };
}

test("explains analyst access is a demo without authentication", () => {
  const { context, app } = loadApp(() => Promise.resolve(response({})));
  vm.runInContext("renderStart()", context);
  assert.match(app.html, /sessão de analista é simulada, sem autenticação/i);
  assert.match(app.html, /use somente dados fictícios/i);
});

test("keeps the existing address when a CEP is not found", async () => {
  const { context, cepInput, addressInput, cepLookupStatus } = loadApp(async (url) => {
    assert.equal(url, "https://viacep.com.br/ws/12345678/json/");
    return response({ erro: true });
  });

  await vm.runInContext(
    "lookupAddressByCep('12345-678', function () { return false; }, sessionRevision)",
    context,
  );

  assert.equal(cepInput.value, "12345-678");
  assert.equal(addressInput.value, "Rua das Amostras, 100");
  assert.match(cepLookupStatus.textContent, /CEP não encontrado/);
});

test("composes structured addresses and parses existing demo addresses", () => {
  const { context } = loadApp(() => Promise.resolve(response({})));
  assert.equal(vm.runInContext("composeAddress({ street: 'Rua das Flores', number: '42', complement: 'apto 3', neighborhood: 'Centro', city: 'São Paulo', state: 'SP' })", context), "Rua das Flores, 42, apto 3, Centro, São Paulo - SP");
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("parseAddress('Rua das Amostras, 100')", context))), {
    street: "Rua das Amostras", number: "100", complement: "", neighborhood: "", city: "", state: "",
  });
});

test("keeps overlong composed addresses from failing silently at the API", async () => {
  const calls = [];
  const { context, elements } = loadWizardApp((url) => { calls.push(url); return Promise.resolve(response({})); });
  const fields = { street: "R".repeat(100), number: "1", complement: "C".repeat(80), neighborhood: "Bairro", city: "Cidade", state: "SP" };
  const form = { fields };

  assert.equal(await vm.runInContext("saveCurrentFields(form, false, sessionRevision)", Object.assign(context, { form })), false);
  assert.match(elements["address-error"].textContent, /ultrapassa 160 caracteres/);
  assert.equal(elements.address.attributes["aria-invalid"], "true");
  assert.deepEqual(calls, []);
});

test("opens extracted document fields in a modal and restores focus", () => {
  const { context, app, focus, documentDetailButton, closeDocumentDialog, documentDetailContent, documentDialog } = loadWizardApp(() => Promise.resolve(response({})));
  vm.runInContext("caseData = { id: 'TESTE-001', persona: 'Jornada regular', state: 'draft', profile: { experience: 'Estou começando' }, documents: [{ id: 'identity', label: 'Identidade fictícia', purpose: 'Confirma os dados de identidade.', status: 'Legível', expired: false, classification: 'identidade', file_name: 'identidade.png', extraction_confirmed: false, extracted: { Nome: 'Ana Exemplo', CPF: '123.456.789-09' } }] }; step = 4; renderWizard()", context);

  assert.match(app.html, /id="documentDetailDialog"/);
  assert.match(app.html, /data-document-detail="identity"/);
  assert.doesNotMatch(app.html, /Ana Exemplo|123\.456\.789-09/);
  documentDetailButton.listeners.click();
  assert.equal(documentDialog.open, true);
  assert.match(documentDetailContent.innerHTML, /Ana Exemplo/);
  closeDocumentDialog.listeners.click();
  assert.equal(documentDialog.open, false);
  assert.equal(focus.element, "documentDetailButton");
});

test("keeps the session active and gives a retry message when logout fails", async () => {
  const { context, controls, statuses } = loadApp(async () => { throw new Error("network unavailable"); });

  await vm.runInContext("session = { role: 'investor' }; logout()", context);

  assert.equal(vm.runInContext("session.role", context), "investor");
  assert.equal(statuses.sessionEndStatus.hidden, false);
  assert.match(statuses.sessionEndStatus.textContent, /tente novamente/i);
  assert.ok(controls.every((control) => control.disabled === false));
});

test("prevents profile and analyst session starts from racing", async () => {
  const start = deferred();
  const calls = [];
  const { context, controls, status } = loadApp((url) => {
    calls.push(url);
    if (url === "/api/session/start") return start.promise;
    if (url === "/api/profile") return Promise.resolve(response({ state: "draft", profile: {} }));
    throw new Error(`Unexpected request: ${url}`);
  });

  const profileStart = vm.runInContext("startProfile('TESTE-001')", context);
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, "Abrindo a demonstração...");
  const analystStart = vm.runInContext("startAnalyst()", context);
  const startsBeforeResolve = calls.filter((url) => url === "/api/session/start").length;
  start.resolve(response({ role: "investor", profile_id: "TESTE-001" }));
  await Promise.all([profileStart, analystStart]);
  assert.equal(startsBeforeResolve, 1);
  assert.equal(calls.filter((url) => url === "/api/session/start").length, 1);
  assert.ok(controls.every((control) => !control.disabled));
});

test("re-enables profile actions after a failed session start", async () => {
  const calls = [];
  let attempt = 0;
  const { context, controls, status } = loadApp((url) => {
    calls.push(url);
    if (url === "/api/session/start" && attempt++ === 0) {
      return Promise.resolve(response({ error: "Temporary failure" }, 503));
    }
    if (url === "/api/session/start") return Promise.resolve(response({ role: "investor", profile_id: "TESTE-002" }));
    if (url === "/api/profile") return Promise.resolve(response({ state: "draft", profile: {} }));
    throw new Error(`Unexpected request: ${url}`);
  });

  await vm.runInContext("startProfile('TESTE-001')", context);
  assert.ok(controls.every((control) => !control.disabled));
  assert.equal(status.textContent, "Temporary failure");
  await vm.runInContext("startProfile('TESTE-002')", context);
  assert.equal(calls.filter((url) => url === "/api/session/start").length, 2);
  assert.ok(controls.every((control) => !control.disabled));
});

test("one in-flight submit cannot skip an onboarding step", async () => {
  const saves = [];
  const { context, form, submitButton } = loadWizardApp((url) => {
    if (url === "/api/profile") {
      const save = deferred();
      saves.push(save);
      return save.promise;
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  const submit = form.listeners.submit;
  const first = submit({ preventDefault: () => {} });
  const second = submit({ preventDefault: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  const disabledDuringSave = submitButton.disabled;

  saves[0].resolve(response({ profile: { experience: "Estou começando" } }));
  await first;
  await new Promise((resolve) => setImmediate(resolve));
  const requestCount = saves.length;
  saves.slice(1).forEach((save) => save.resolve(response({ profile: { experience: "Estou começando" } })));
  await second;

  assert.equal(requestCount, 1);
  assert.equal(vm.runInContext("step", context), 2);
  assert.equal(disabledDuringSave, true);
  assert.equal(submitButton.disabled, false);
});

test("announces a verification request while the response is pending", async () => {
  const verification = deferred();
  const { context, elements, form, submitButton } = loadWizardApp((url) =>
    url === "/api/verification/run" ? verification.promise : Promise.resolve(response({}))
  );
  vm.runInContext("session = { role: 'investor' }; step = 5", context);
  vm.runInContext("renderOutcome = function () {}", context);

  const pending = form.listeners.submit({ preventDefault: () => {} });

  assert.equal(elements.saveState.textContent, "Enviando para verificação…");
  assert.equal(submitButton.disabled, true);
  verification.resolve(response({ id: "TESTE-001", state: "in_review" }));
  await pending;
  assert.equal(submitButton.disabled, false);
});

test("ignores a verification response after its investor session ends", async () => {
  const verification = deferred();
  const { context, form, elements } = loadWizardApp((url) =>
    url === "/api/verification/run" ? verification.promise : Promise.resolve(response({}))
  );
  let renderedOutcomes = 0;
  vm.runInContext("session = { role: 'investor' }; step = 5; renderOutcome = function () { renderedOutcomes += 1; }; renderedOutcomes = 0", context);

  const pending = form.listeners.submit({ preventDefault: () => {} });
  vm.runInContext("sessionRevision += 1; session = { role: 'anonymous' }; caseData = null", context);
  verification.resolve(response({ id: "TESTE-001", state: "in_review" }));
  await pending;

  assert.equal(vm.runInContext("renderedOutcomes", context), 0);
  assert.equal(elements.saveState.textContent, "Enviando para verificação…");
});

test("a pending autosave from one profile cannot write into the next profile", async () => {
  const calls = [];
  const { context, form, timers } = loadWizardApp((url, options = {}) => {
    calls.push({ url, method: options.method || "GET" });
    if (url === "/api/session/end" || url === "/api/session/start") {
      return Promise.resolve(response({ role: "investor", profile_id: "TESTE-002" }));
    }
    if (url === "/api/profile" && options.method === "PUT") {
      return Promise.resolve(response({ profile: { full_name: "Dados antigos" } }));
    }
    if (url === "/api/profile") {
      return Promise.resolve(response({
        id: "TESTE-002",
        state: "draft",
        profile: { experience: "Estou começando", full_name: "Perfil dois" },
        documents: [],
      }));
    }
    throw new Error(`Unexpected request: ${url}`);
  });

  vm.runInContext("session = { role: 'investor', profile_id: 'TESTE-001' }; caseData = { id: 'TESTE-001', state: 'draft', profile: { experience: 'Estou começando', full_name: 'Perfil um' }, documents: [] }; step = 2; renderWizard(); renderStart = function () {};", context);
  form.listeners.input();
  const oldAutosave = timers.at(-1);

  await vm.runInContext("logout()", context);
  await vm.runInContext("startProfile('TESTE-002')", context);
  oldAutosave();
  await vm.runInContext("saveQueue", context);

  assert.equal(calls.filter((call) => call.url === "/api/profile" && call.method === "PUT").length, 0);
  assert.equal(vm.runInContext("caseData.id", context), "TESTE-002");
  assert.equal(vm.runInContext("caseData.profile.full_name", context), "Perfil dois");
});

test("an old autosave failure cannot invalidate the next profile", async () => {
  const save = deferred();
  const { context, elements } = loadWizardApp((url, options = {}) => {
    if (url === "/api/profile" && options.method === "PUT") return save.promise;
    if (url === "/api/session/end" || url === "/api/session/start") {
      return Promise.resolve(response({ role: "investor", profile_id: "TESTE-002" }));
    }
    if (url === "/api/profile") return Promise.resolve(response({
      id: "TESTE-002",
      state: "draft",
      profile: { experience: "Estou começando", full_name: "Perfil dois" },
      documents: [],
    }));
    throw new Error(`Unexpected request: ${url}`);
  });
  vm.runInContext("session = { role: 'investor', profile_id: 'TESTE-001' }; sessionRevision = 1; caseData.id = 'TESTE-001'; renderStart = function () {};", context);
  const oldSave = vm.runInContext("saveCurrentFields(document.getElementById('stepForm'), false, sessionRevision)", context);
  await new Promise((resolve) => setImmediate(resolve));
  await vm.runInContext("logout()", context);
  await vm.runInContext("startProfile('TESTE-002')", context);
  save.resolve(response({ error: "CPF inválido", fields: { cpf: "Confira o CPF." } }, 400));
  await oldSave;

  assert.equal(vm.runInContext("caseData.id", context), "TESTE-002");
  assert.equal(elements.cpf.attributes["aria-invalid"], undefined);
  assert.equal(elements["cpf-error"].textContent, "");
});

test("uses a contextual message when opening the demo fails without a server response", async () => {
  const { context, status } = loadApp(() => Promise.reject(new Error("Network unavailable")));
  await vm.runInContext("startProfile('TESTE-001')", context);
  assert.equal(status.textContent, "Não foi possível abrir a demonstração. Tente novamente.");
});

test("shows a retry message when starting from a screen without the chooser status", async () => {
  const { context, statuses } = loadApp(() => Promise.reject(new Error("Network unavailable")));
  delete statuses.startStatus;

  await vm.runInContext("startAnalyst()", context);

  assert.equal(statuses.sessionEndStatus.hidden, false);
  assert.equal(statuses.sessionEndStatus.textContent, "Não foi possível abrir a demonstração. Tente novamente.");
});

test("recovers a lost resend response from the saved profile", async () => {
  const calls = [];
  const updatedCase = { id: "TESTE-002", state: "draft", profile: {}, documents: [] };
  const { context } = loadApp((url, options = {}) => {
    calls.push({ url, method: options.method || "GET" });
    if (url === "/api/documents/resend") return Promise.reject(new Error("Network unavailable"));
    if (url === "/api/profile") return Promise.resolve(response(updatedCase));
    throw new Error(`Unexpected request: ${url}`);
  });
  context.uiEvents = [];
  vm.runInContext("session = { role: 'investor' }; caseData = { id: 'TESTE-002', state: 'pending_docs', profile: {}, documents: [] }; renderOutcome = function () { uiEvents.push('outcome'); }; renderWizard = function () { uiEvents.push(JSON.stringify({ screen, step, resendSuccessId, resendError })); }", context);

  await vm.runInContext("resendDocument('residencia')", context);

  assert.deepEqual(calls, [
    { url: "/api/documents/resend", method: "POST" },
    { url: "/api/profile", method: "GET" },
  ]);
  assert.equal(vm.runInContext("caseData.state", context), "draft");
  const recovery = JSON.parse(context.uiEvents.at(-1));
  assert.equal(recovery.screen, "wizard");
  assert.equal(recovery.step, 4);
  assert.equal(recovery.resendSuccessId, "residencia");
  assert.equal(recovery.resendError, null);
});

test("retries profile reconciliation after the resend status read also fails", async () => {
  let profileReads = 0;
  const updatedCase = { id: "TESTE-002", state: "draft", profile: {}, documents: [] };
  const { context, statuses } = loadApp((url, options = {}) => {
    if (url === "/api/documents/resend") return Promise.reject(new Error("Network unavailable"));
    if (url === "/api/profile" && profileReads++ === 0) return Promise.reject(new Error("Network unavailable"));
    if (url === "/api/profile") return Promise.resolve(response(updatedCase));
    throw new Error(`Unexpected request: ${url}`);
  });
  context.uiEvents = [];
  vm.runInContext("session = { role: 'investor' }; caseData = { id: 'TESTE-002', state: 'pending_docs', profile: {}, documents: [] }; renderOutcome = function () { uiEvents.push('outcome'); }; renderWizard = function () { uiEvents.push(JSON.stringify({ screen, step, resendSuccessId, resendError })); }", context);

  await vm.runInContext("resendDocument('residencia')", context);
  assert.equal(vm.runInContext("caseData.state", context), "pending_docs");
  assert.equal(statuses.outcomeStatus.hidden, false);

  await vm.runInContext("refreshProfile()", context);

  assert.equal(vm.runInContext("caseData.state", context), "draft");
  const recovery = JSON.parse(context.uiEvents.at(-1));
  assert.equal(recovery.screen, "wizard");
  assert.equal(recovery.step, 4);
  assert.equal(recovery.resendSuccessId, "residencia");
  assert.equal(recovery.resendError, null);
});

test("shows a retry message when document confirmation loses its network", async () => {
  const { context, elements, form, submitButton } = loadWizardApp((url) => {
    assert.equal(url, "/api/documents/confirm");
    return Promise.reject(new Error("Network unavailable"));
  });
  vm.runInContext("caseData.documents = [{ id: 'identity', status: 'Legível' }]; step = 4; renderWizard();", context);

  await form.listeners.submit({ preventDefault: () => {} });

  assert.equal(vm.runInContext("step", context), 4);
  assert.match(elements.saveState.textContent, /Tente novamente/);
  assert.equal(submitButton.disabled, false);
});

test("an older analyst search cannot replace newer results", async () => {
  const requests = [];
  const { context } = loadApp((url) => {
    const request = deferred();
    requests.push({ url, ...request });
    return request.promise;
  });

  const older = vm.runInContext("loadAnalystData('address')", context);
  const newer = vm.runInContext("loadAnalystData('CPF')", context);
  assert.equal(requests.length, 4);
  requests[2].resolve(response([{ id: "TESTE-001" }]));
  requests[3].resolve(response([{ marker: "newer" }]));
  await newer;
  requests[0].resolve(response([{ id: "TESTE-002" }]));
  requests[1].resolve(response([{ marker: "older" }]));
  await older;

  const result = JSON.parse(vm.runInContext("JSON.stringify({ selectedCase, cases, vaultResults })", context));
  assert.equal(result.selectedCase, "TESTE-001");
  assert.equal(result.vaultResults[0].marker, "newer");
});

test("a slower profile refresh cannot overwrite a newer result", async () => {
  const requests = [];
  const { context } = loadApp(() => {
    const request = deferred();
    requests.push(request);
    return request.promise;
  });
  context.renderedCases = [];
  vm.runInContext("caseData = { id: 'TESTE-001' }; renderOutcome = function () { renderedCases.push(caseData.id); };", context);

  const older = vm.runInContext("refreshProfile()", context);
  const newer = vm.runInContext("refreshProfile()", context);
  requests[1].resolve(response({ id: "newer" }));
  await newer;
  requests[0].resolve(response({ id: "older" }));
  await older;

  assert.equal(vm.runInContext("caseData.id", context), "newer");
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(renderedCases)", context)), ["newer"]);
});

test("shows profile, analyst review, and search failures inline", async () => {
  const { context, statuses, alerts, vaultSearch } = loadApp(() => Promise.reject(new Error("Network unavailable")));

  await vm.runInContext("refreshProfile()", context);
  assert.equal(statuses.outcomeStatus.hidden, false);
  assert.match(statuses.outcomeStatus.textContent, /Tente novamente/);

  vm.runInContext("session = { role: 'analyst' }", context);
  await vm.runInContext("reviewCase('TESTE-001', 'approve_case')", context);
  assert.equal(statuses.analystReviewStatus.hidden, false);
  assert.match(statuses.analystReviewStatus.textContent, /Tente novamente/);

  vm.runInContext("cases = []; selectedCase = ''; vaultResults = []; renderAnalyst()", context);
  await vaultSearch.listeners.submit({ preventDefault: () => {} });
  assert.equal(statuses.analystSearchStatus.hidden, false);
  assert.match(statuses.analystSearchStatus.textContent, /Tente novamente/);
  assert.deepEqual(alerts, []);
});

test("clears stale vault results and explains an incomplete CPF search", async () => {
  const message = "Para buscar por CPF, informe os 11 dígitos completos.";
  const { context, statuses, vaultSearch } = loadApp((url) => {
    if (url === "/api/cases") return Promise.resolve(response([]));
    if (url.startsWith("/api/vault?")) return Promise.resolve(response({ error: message }, 422));
    throw new Error(`Unexpected request: ${url}`);
  });
  vm.runInContext("session = { role: 'analyst' }; cases = []; selectedCase = ''; vaultResults = []; renderAnalyst(); document.getElementById('vaultQuery').value = 'CPF 529.982'; vaultResults = [{ id: 'stale-result' }]", context);

  await vaultSearch.listeners.submit({ preventDefault: () => {} });

  assert.equal(statuses.analystSearchStatus.hidden, false);
  assert.equal(statuses.analystSearchStatus.textContent, message);
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(vaultResults)", context)), []);
});

test("announces vault results, associates the hint, and keeps focus on search", async () => {
  const documentResult = {
    id: "residencia",
    profile_id: "TESTE-001",
    person: "Marina Exemplo",
    label: "Comprovante de residência",
    status: "Conferido automaticamente",
    expired: false,
    classification: "Endereço",
    file_name: "comprovante_ficticio_001.png",
    purpose: "Confirma o endereço.",
    extracted: { CEP: "12345-678" },
  };
  const { context, statuses, app, focus, vaultSearch } = loadApp((url) => {
    if (url === "/api/cases") return Promise.resolve(response([]));
    if (url.startsWith("/api/vault?")) return Promise.resolve(response([documentResult]));
    throw new Error(`Unexpected request: ${url}`);
  });
  const frames = [];
  context.window.requestAnimationFrame = (callback) => frames.push(callback);
  vm.runInContext("session = { role: 'analyst' }; cases = []; selectedCase = ''; vaultResults = []; renderAnalyst(); document.getElementById('vaultQuery').value = 'CEP 12345-678'", context);

  await vaultSearch.listeners.submit({ preventDefault: () => {} });
  frames.forEach((callback) => callback());

  assert.equal(statuses.analystSearchStatus.hidden, false);
  assert.equal(statuses.analystSearchStatus.textContent, "1 documento encontrado.");
  assert.equal(statuses.analystSearchStatus.className, "notice success top-gap");
  assert.equal(focus.element, "vaultQuery");
  assert.match(app.html, /aria-describedby="vaultQueryHint"/);
  assert.match(app.html, /id="vaultQueryHint"/);
  assert.ok(app.html.includes("Para CEP, inclua “CEP” na busca."));
});

test("announces when a vault search has no matching documents", async () => {
  const { context, statuses, vaultSearch } = loadApp((url) => {
    if (url === "/api/cases") return Promise.resolve(response([]));
    if (url.startsWith("/api/vault?")) return Promise.resolve(response([]));
    throw new Error(`Unexpected request: ${url}`);
  });
  vm.runInContext("session = { role: 'analyst' }; cases = []; selectedCase = ''; vaultResults = []; renderAnalyst(); document.getElementById('vaultQuery').value = 'endereço desconhecido'", context);

  await vaultSearch.listeners.submit({ preventDefault: () => {} });

  assert.equal(statuses.analystSearchStatus.hidden, false);
  assert.equal(statuses.analystSearchStatus.textContent, "Nenhum documento encontrado.");
  assert.equal(statuses.analystSearchStatus.className, "notice warning top-gap");
});

test("keeps a recorded analyst decision when refreshing the panel fails", async () => {
  const updatedCase = { id: "TESTE-001", state: "approved", decision: "Cadastro aprovado apenas nesta simulação." };
  const { context, statuses } = loadApp((url) => {
    if (url === "/api/analyst/review") return Promise.resolve(response(updatedCase));
    return Promise.reject(new Error("Refresh unavailable"));
  });
  vm.runInContext("session = { role: 'analyst' }; cases = [{ id: 'TESTE-001', state: 'in_review' }]; renderAnalyst = function () { renderedCases.push(cases[0].state); }; renderedCases = [];", context);

  await vm.runInContext("reviewCase('TESTE-001', 'approve_case')", context);

  assert.equal(vm.runInContext("cases[0].state", context), "approved");
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(renderedCases)", context)), ["approved"]);
  assert.equal(statuses.analystReviewStatus.hidden, false);
  assert.match(statuses.analystReviewStatus.textContent, /ação foi registrada/);
  assert.doesNotMatch(statuses.analystReviewStatus.textContent, /Tente novamente/);
});

test("analyst opinion links synthetic evidence and offers explicit decisions", () => {
  const { context } = loadApp(() => Promise.resolve(response({})));
  const item = {
    id: "TESTE-003",
    state: "in_review",
    persona: "Renda internacional",
    profile: { full_name: "Nina Demonstração", email: "nina@example.com", cpf: "987.654.321-00", tax_country: "Brasil", cep: "34567-890", source_of_funds: "Venda de ativo" },
    documents: [{ id: "residencia", label: "Comprovante de residência", status: "Pendente", expired: false, extracted: {}, reason: "Aguardando conferência humana." }],
    automatic_checks: ["Formato conferido"],
    human_review_reasons: ["Possível homonímia"],
    missing_documents: [],
    synthetic_opinion: {
      risk_level: "Revisão reforçada",
      summary: "Correspondência apenas fictícia.",
      evidence: [{ source_id: "SAN-GLINA-SYN-001", source_title: "Lista fictícia", finding: "Possível homonímia." }],
      sources: [{ id: "SAN-GLINA-SYN-001", title: "Lista fictícia", description: "Registro inventado." }],
      unknowns: ["Nenhuma fonte real consultada."],
    },
    audit_log: [{ occurred_at: "2026-12-03T15:04:05.123456+00:00", actor: "Analista (simulação)", action: "reject_case", reason: "Motivo verificável.", risk_level: "Baixo neste cenário fictício", source_ids: ["SAN-GLINA-SYN-001"] }],
  };
  const html = vm.runInContext("renderCaseDetail(" + JSON.stringify(item) + ")", context);
  assert.match(html, /class="analyst-section"><h3>Checagens automáticas/);
  assert.match(html, /class="analyst-document"><summary><span>Comprovante/);
  assert.match(html, /Ver evidências e fontes/);
  assert.match(html, /href="#source-SAN-GLINA-SYN-001"/);
  assert.match(html, /id="source-SAN-GLINA-SYN-001"/);
  const audit = html.slice(html.indexOf('<details class="audit-log'));
  assert.match(audit, /Recusou \(simulação\)/);
  assert.doesNotMatch(audit, /reject_case/);
  assert.match(html, /data-review="approve_case"/);
  assert.match(html, /data-review="reject_case"/);
  assert.match(html, /2026-12-03T15:04:05\.123456\+00:00/);
  assert.match(html, /decisão final é humana|decisão final permanece com a pessoa analista/i);
});

test("selective attribute demo states its scope and cryptographic limits", () => {
  const { context } = loadApp(() => Promise.resolve(response({})));
  const html = vm.runInContext("renderSelectiveDisclosure({ id: 'TESTE-001' })", context);
  assert.match(html, /Prova de atributo \(simulação\)/);
  assert.match(html, /Mostrar somente residência fiscal/);
  assert.match(html, /assinatura criptográfica/);
  assert.match(html, /ficha completa permanece disponível/);
});

test("selective attribute request sends only the allowlisted attribute and reports withheld fields", async () => {
  const proof = {
    profile_id: "TESTE-001",
    attribute: "tax_country",
    label: "Residência fiscal",
    value: "Brasil",
    withheld: ["Nome", "CPF", "Endereço", "Nascimento", "Origem dos recursos"],
    assurance: "Demonstração simulada; sem assinatura criptográfica ou emissor verificado.",
  };
  let request;
  const { context, statuses, app, attributeProofButton } = loadApp((url, options) => {
    request = { url, options };
    return Promise.resolve(response(proof));
  });
  app.innerHTML = '<button id="attributeProofButton"></button>';
  vm.runInContext("session = { role: 'analyst' }; selectedCase = 'TESTE-001'", context);

  await vm.runInContext("requestSelectiveDisclosure('TESTE-001')", context);

  assert.equal(request.url, "/api/analyst/attribute-proof");
  assert.deepEqual(JSON.parse(request.options.body), { profile_id: "TESTE-001", attribute: "tax_country" });
  assert.equal(statuses.attributeProofStatus.hidden, false);
  assert.match(statuses.attributeProofStatus.textContent, /Residência fiscal · Brasil/);
  assert.match(statuses.attributeProofStatus.textContent, /Nome, CPF, Endereço/);
  assert.equal(attributeProofButton.disabled, false);
  assert.equal(attributeProofButton.textContent, "Mostrar somente residência fiscal");
});

test("selective attribute request reports network failure and re-enables its button", async () => {
  const { context, statuses, app, attributeProofButton } = loadApp(() => Promise.reject(new Error("Network unavailable")));
  app.innerHTML = '<button id="attributeProofButton"></button>';
  vm.runInContext("session = { role: 'analyst' }; selectedCase = 'TESTE-001'", context);

  await vm.runInContext("requestSelectiveDisclosure('TESTE-001')", context);

  assert.equal(statuses.attributeProofStatus.hidden, false);
  assert.match(statuses.attributeProofStatus.textContent, /Tente novamente/);
  assert.equal(attributeProofButton.disabled, false);
  assert.equal(attributeProofButton.textContent, "Mostrar somente residência fiscal");
});

test("does not display a delayed attribute response under a different selected case", async () => {
  const request = deferred();
  const { context, statuses, app } = loadApp(() => request.promise);
  app.innerHTML = '<button id="attributeProofButton"></button>';
  vm.runInContext("session = { role: 'analyst' }; selectedCase = 'TESTE-001'", context);
  const pending = vm.runInContext("requestSelectiveDisclosure('TESTE-001')", context);
  vm.runInContext("selectedCase = 'TESTE-002'", context);

  request.resolve(response({
    label: "Residência fiscal",
    value: "Brasil",
    withheld: ["Nome", "CPF"],
    assurance: "Demonstração simulada.",
  }));
  await pending;

  assert.equal(statuses.attributeProofStatus.hidden, true);
});

test("investor outcome copy distinguishes human approval from refusal", () => {
  const { context } = loadApp(() => Promise.resolve(response({})));
  vm.runInContext("caseData = { state: 'approved' }", context);
  const approved = JSON.parse(vm.runInContext("JSON.stringify(outcomeCopy())", context));
  assert.match(approved.title, /aprovado neste cenário/i);
  assert.match(approved.body, /não abre uma conta/i);

  vm.runInContext("caseData = { state: 'rejected' }", context);
  const rejected = JSON.parse(vm.runInContext("JSON.stringify(outcomeCopy())", context));
  assert.match(rejected.title, /recusado neste cenário/i);
  assert.match(rejected.body, /motivo aparece abaixo/i);
});

test("labels total onboarding estimate separately from elapsed time", () => {
  const { app } = loadWizardApp(() => Promise.resolve(response({})));
  assert.match(app.html, /Estimativa total: até 5 min/);
  assert.match(app.html, /Estimativa inicial; ainda não validada com iniciantes/);
  assert.match(app.html, /Tempo decorrido: <strong id="elapsedTime">00:00<\/strong>/);
});
