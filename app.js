const app = document.getElementById("app");
const stepLabels = ["Perfil", "Identidade", "Residência", "Documentos", "Revisão"];
const experienceGuidance = {
  "Estou começando": "Vamos por partes: cada tela explica o pedido antes de você avançar.",
  "Já invisto": "Sua experiência não muda os campos nem as verificações; divergências ainda podem exigir análise humana.",
  "Tenho renda internacional": "País fiscal e origem dos recursos podem precisar de análise humana se os registros divergirem.",
};
const stopError = "Não foi possível concluir agora. Tente novamente.";
let session = { role: "anonymous" };
let caseData = null;
let resendError = null;
let resendSuccessId = "";
let resendingDocumentId = "";
let documentRequestVersion = 0;
let cases = [];
let vaultResults = [];
let selectedCase = "";
let analystRequestVersion = 0;
let attributeProofRequestVersion = 0;
let cepLookupVersion = 0;
let step = 1;
let startedAt = 0;
let clockHandle = null;
let saveHandle = null;
let saveQueue = Promise.resolve();
let sessionRevision = 0;
let sessionStartInProgress = false;

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
  });
}

async function api(path, options) {
  const settings = options || {};
  const response = await fetch(path, {
    method: settings.method || "GET",
    credentials: "same-origin",
    headers: settings.body ? { "Content-Type": "application/json" } : undefined,
    body: settings.body,
  });
  let payload = {};
  try {
    payload = await response.json();
  } catch (_) {
    payload = {};
  }
  if (!response.ok) {
    const error = new Error(payload.error || stopError);
    error.fields = payload.fields || {};
    error.status = response.status;
    throw error;
  }
  return payload;
}

function friendlyError(error) {
  return error && error.status ? error.message : stopError;
}

function showStatus(id, message, tone) {
  const status = document.getElementById(id);
  if (status) {
    if (tone) status.className = "notice " + tone + " top-gap";
    status.hidden = false;
    status.textContent = message;
  }
}

function shell(content, focusTarget) {
  if (clockHandle) {
    clearInterval(clockHandle);
    clockHandle = null;
  }
  const action = session.role === "anonymous"
    ? '<span class="demo-tag">Demonstração fictícia</span>'
    : '<button class="button tertiary" id="logout" type="button">Sair do perfil</button>';
  app.innerHTML =
    '<div class="shell">' +
      '<header class="site-header">' +
        '<a class="brand" href="/" aria-label="Faro, início">' +
          '<span class="brand-mark">FARO<span>.</span></span>' +
          '<span class="brand-caption">cadastro internacional com clareza</span>' +
        '</a>' + action +
      '</header>' +
      '<main id="main" tabindex="-1">' + content + '<div id="sessionEndStatus" class="notice error top-gap" role="status" aria-live="polite" hidden></div></main>' +
      '<footer class="site-footer">' +
        '<p>Use apenas dados fictícios. Cadastros enviados ficam visíveis a quem abrir o painel de analista desta demonstração.</p>' +
        '<p>Dados fictícios · somente o CEP vai ao ViaCEP · sem abertura de conta</p>' +
      '</footer>' +
    '</div>';
  if (resendingDocumentId) {
    app.querySelectorAll("button, input, select").forEach(function (control) { control.disabled = true; });
  }
  const logoutButton = document.getElementById("logout");
  if (logoutButton) logoutButton.addEventListener("click", logout);
  window.requestAnimationFrame(function () {
    const target = document.getElementById(focusTarget || "pageTitle");
    if (target) target.focus();
  });
}

function intro(eyebrow, title, description) {
  return '<section class="page-intro">' +
    '<span class="eyebrow">' + escapeHtml(eyebrow) + '</span>' +
    '<h1 id="pageTitle" tabindex="-1">' + escapeHtml(title) + '</h1>' +
    '<p>' + escapeHtml(description) + '</p>' +
  '</section>';
}

function badge(text, tone) {
  return '<span class="badge ' + tone + '">' + escapeHtml(text) + '</span>';
}

function statusInfo(value, expired) {
  if (expired || value === "Vencido") return { text: "Vencido", tone: "alert" };
  if (value === "Conferido automaticamente" || value === "Confirmado pelo investidor") {
    return { text: value, tone: "success" };
  }
  if (value === "Divergência") return { text: value, tone: "pending" };
  if (value === "Ilegível" || value === "Pendente" || value === "Aguardando confirmação") {
    return { text: value, tone: "alert" };
  }
  return { text: value, tone: "neutral" };
}

function renderStart() {
  const profiles = [
    {
      id: "TESTE-001",
      title: "Primeiro investimento",
      text: "Cadastro completo: os campos e documentos fictícios são compatíveis.",
      tag: "Jornada regular",
    },
    {
      id: "TESTE-002",
      title: "Já investe no exterior",
      text: "Comprovante cortado: corrija a pendência sem perder os outros dados.",
      tag: "Documento ilegível",
    },
    {
      id: "TESTE-003",
      title: "Renda internacional",
      text: "País divergente, declaração vencida e nome igual a um registro fictício: confira por que a revisão é humana.",
      tag: "Revisão humana",
    },
  ];
  const cards = profiles.map(function (profile, index) {
    const tone = index === 0 ? "success" : index === 1 ? "alert" : "pending";
    return '<article class="profile-card">' +
      '<span class="profile-number">' + profile.id + '</span>' +
      badge(profile.tag, tone) +
      '<h3>' + profile.title + '</h3>' +
      '<p>' + profile.text + '</p>' +
      '<button class="button" type="button" data-profile="' + profile.id + '">Começar: ' + escapeHtml(profile.title) + '</button>' +
    '</article>';
  }).join("");

  shell(
    intro(
      "Desafio 04 · onboarding em 5 minutos",
      "Investir fora pode começar com clareza.",
      "Um cadastro guiado para quem está começando: entenda cada pedido, confira os documentos e saiba quando uma pessoa precisa analisar."
    ) +
    '<div class="layout-two">' +
      '<section>' +
        '<div class="panel-title"><h2>Escolha um perfil fictício</h2><span class="badge neutral">3 casos de demonstração</span></div>' +
        '<div class="notice warning top-gap"><strong>Use apenas dados fictícios</strong><p>Cadastros enviados ficam visíveis a quem abrir o painel do analista.</p></div>' +
       '<div class="profile-list">' + cards + '</div>' +
       '<p class="hint top-gap" id="startStatus" role="status" aria-live="polite" hidden></p>' +
      '</section>' +
      '<aside class="panel">' +
        '<p class="eyebrow">Comece por aqui</p>' +
        '<h2>Uma jornada, sem atalhos na verificação.</h2>' +
        '<p>A meta é concluir em até cinco minutos. O cronômetro mostra o tempo decorrido e os campos ficam salvos no perfil de teste enquanto você avança.</p>' +
        '<div class="notice"><strong>O que esta demonstração faz</strong><p>Simula leitura de documentos, checagens de formato e a fila de revisão humana.</p></div>' +
        '<div class="notice warning top-gap"><strong>O que ela não faz</strong><p>Não recebe arquivos reais nem consulta bases de identidade, sanções ou regras regulatórias. Para sugerir o endereço, envia somente o CEP digitado ao ViaCEP. Não aprova investimentos nem abre uma conta.</p></div>' +
        '<p class="hint top-gap">A sessão de analista é simulada, sem autenticação; use somente dados fictícios.</p>' +
        '<button class="button secondary wide-button top-gap" id="openAnalyst" type="button">Abrir painel do analista</button>' +
      '</aside>' +
    '</div>'
  );
  document.querySelectorAll("[data-profile]").forEach(function (button) {
    button.addEventListener("click", function () { startProfile(button.dataset.profile); });
  });
  document.getElementById("openAnalyst").addEventListener("click", startAnalyst);
}

function renderSessionError() {
  shell(
    '<section class="panel status-panel">' +
      '<span class="eyebrow">Sessão de demonstração</span>' +
      '<h1 id="pageTitle" tabindex="-1">Não foi possível carregar os dados.</h1>' +
      '<p>Verifique a conexão com a demonstração e tente de novo. O progresso salvo no perfil fictício será mantido enquanto esta sessão estiver ativa.</p>' +
      '<div class="button-row"><button class="button" id="retrySession" type="button">Tentar novamente</button></div>' +
    '</section>'
  );
  document.getElementById("retrySession").addEventListener("click", boot);
}

function selectField(name, label, value, options, help, full) {
  const choices = options.map(function (option) {
    const selected = value === option[0] ? " selected" : "";
    return '<option value="' + escapeHtml(option[0]) + '"' + selected + '>' + escapeHtml(option[1]) + '</option>';
  }).join("");
  return '<div class="field' + (full ? " full" : "") + '">' +
    '<label for="' + name + '">' + escapeHtml(label) + '</label>' +
    '<select id="' + name + '" name="' + name + '" required aria-describedby="' + name + '-hint ' + name + '-error">' +
      '<option value="">Selecione uma opção</option>' + choices +
    '</select>' +
    '<p class="hint" id="' + name + '-hint">' + escapeHtml(help) + '</p>' +
    '<span class="field-error" id="' + name + '-error" aria-live="polite"></span>' +
  '</div>';
}

function textField(name, label, value, help, attrs, full, statusId) {
  return '<div class="field' + (full ? " full" : "") + '">' +
    '<label for="' + name + '">' + escapeHtml(label) + '</label>' +
    '<input id="' + name + '" name="' + name + '" value="' + escapeHtml(value) + '"' +
      ' aria-describedby="' + name + '-hint ' + name + '-error' + (statusId ? " " + statusId : "") + '" ' + (attrs || "") + '>' +
    '<p class="hint" id="' + name + '-hint">' + escapeHtml(help) + '</p>' +
    '<span class="field-error" id="' + name + '-error" aria-live="polite"></span>' +
    (statusId ? '<span class="hint lookup-status" id="' + statusId + '" role="status" aria-live="polite"></span>' : "") +
  '</div>';
}

function composeAddress(fields) {
  const locality = [fields.city, fields.state].filter(Boolean).join(" - ");
  return [fields.street, fields.number, fields.complement, fields.neighborhood, locality].filter(Boolean).join(", ");
}

function parseAddress(value) {
  const parts = String(value || "").split(",").map(function (part) { return part.trim(); });
  const result = { street: parts[0] || "", number: "", complement: "", neighborhood: "", city: "", state: "" };
  if (/^\d+[A-Za-z]?$/.test(parts[1] || "")) {
    result.number = parts[1];
    if (parts.length > 2) result.complement = parts[2];
    if (parts.length > 3) result.neighborhood = parts[3];
  } else if (parts.length > 1) {
    result.neighborhood = parts[1];
  }
  const locality = parts.slice(result.number ? 4 : 2).join(", ");
  const match = locality.match(/^(.+)\s-\s([A-Z]{2})$/);
  if (match) { result.city = match[1]; result.state = match[2]; }
  return result;
}

async function lookupAddressByCep(value, isAddressEdited, revision) {
  const requestVersion = ++cepLookupVersion;
  const raw = String(value || "").trim();
  const digits = raw.replace(/\D/g, "");
  const status = document.getElementById("cepLookupStatus");
  if (!/^[\d -]+$/.test(raw) || digits.length !== 8) {
    if (status) status.textContent = "";
    return;
  }
  if (status) status.textContent = "Buscando endereço no ViaCEP…";
  try {
    const response = await fetch("https://viacep.com.br/ws/" + digits + "/json/");
    const result = await response.json();
    const cepInput = document.getElementById("cep");
    if (requestVersion !== cepLookupVersion || revision !== sessionRevision || !cepInput || cepInput.value.replace(/\D/g, "") !== digits) return;
    if (!response.ok || result.erro) {
      if (status) status.textContent = "CEP não encontrado. Confira os números ou preencha o endereço manualmente.";
      return;
    }
    const locality = [result.localidade, result.uf].filter(Boolean).join(" - ");
    const address = [result.logradouro, result.bairro, locality].filter(Boolean).join(", ");
    const addressInput = document.getElementById("address");
    if (!address || !addressInput) {
      if (status) status.textContent = "Não foi possível montar o endereço. Preencha-o manualmente.";
      return;
    }
    if (isAddressEdited && isAddressEdited()) {
      if (status) status.textContent = "CEP localizado. Mantivemos o endereço que você digitou.";
      return;
    }
    const parts = { street: result.logradouro, neighborhood: result.bairro, city: result.localidade, state: result.uf };
    Object.keys(parts).forEach(function (key) {
      const field = document.getElementById(key);
      if (field) field.value = parts[key] || "";
    });
    const street = document.getElementById("street");
    const number = document.getElementById("number");
    const complement = document.getElementById("complement");
    addressInput.value = street ? composeAddress(Object.assign(parts, {
      number: number ? number.value : "",
      complement: complement ? complement.value : "",
    })) : address;
    addressInput.dispatchEvent(new Event("input", { bubbles: true }));
    if (status) status.textContent = "Endereço sugerido. Confira no comprovante e acrescente número e complemento.";
  } catch (_) {
    if (requestVersion === cepLookupVersion && revision === sessionRevision && status) {
      status.textContent = "Não foi possível consultar o ViaCEP. Você pode preencher o endereço manualmente.";
    }
  }
}

function progressMarkup() {
  const percent = Math.round(step / stepLabels.length * 100);
  const list = stepLabels.map(function (label, index) {
    const current = index + 1 === step ? ' aria-current="step"' : "";
    return '<li' + current + '>' + escapeHtml(label) + '</li>';
  }).join("");
  return '<div class="progress-wrap">' +
    '<div class="progress-meta"><span>Etapa ' + step + ' de ' + stepLabels.length + ' · ' + escapeHtml(stepLabels[step - 1]) + '</span>' +
    '<span>Estimativa total: até 5 min · Tempo decorrido: <strong id="elapsedTime">00:00</strong></span></div>' +
    '<p class="hint">Estimativa inicial; ainda não validada com iniciantes.</p>' +
    '<div class="progress-track" role="progressbar" aria-label="Progresso do cadastro" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + percent + '">' +
      '<div class="progress-value progress-step-' + step + '"></div>' +
    '</div>' +
    '<ol class="step-nav" aria-label="Etapas do cadastro">' + list + '</ol>' +
  '</div>';
}

function renderDocument(doc, userView, compact) {
  const state = statusInfo(doc.status, doc.expired);
  const extracted = Object.entries(doc.extracted || {}).filter(function (entry) { return entry[1]; });
  const values = extracted.length
    ? '<dl>' + extracted.map(function (entry) {
        return '<dt>' + escapeHtml(entry[0]) + '</dt><dd>' + escapeHtml(entry[1]) + '</dd>';
      }).join("") + '</dl>'
    : '<p>Nenhum campo pôde ser lido nesta versão.</p>';
  const expiryText = doc.expiry ? new Date(doc.expiry + "T12:00:00").toLocaleDateString("pt-BR") : "Sem vencimento neste cenário";
  const retryable = doc.status === "Ilegível" || doc.status === "Pendente" || doc.expired;
  const canRetry = userView && ["draft", "pending_confirmation", "pending_docs"].includes(caseData.state) && retryable;
  const isResending = resendingDocumentId === doc.id;
  const retryButton = canRetry
    ? '<button class="button secondary" type="button" data-resend="' + escapeHtml(doc.id) + '"' + (resendingDocumentId ? " disabled" : "") + '>' + (isResending ? "Reenviando…" : "Reenviar " + escapeHtml(doc.label) + " fictício") + '</button>'
    : "";
  const retryProgress = userView && isResending
    ? '<p class="hint" role="status">Aguarde a atualização. Seus outros dados permanecem salvos.</p>'
    : "";
  const retryError = userView && resendError && resendError.docId === doc.id
    ? '<div class="notice error top-gap" role="alert"><strong>Reenvio não concluído</strong><p>' + escapeHtml(resendError.message) + ' Confira se a pendência continua; seus outros dados permanecem salvos.</p></div>'
    : "";
  const retrySuccess = userView && resendSuccessId === doc.id
    ? '<p class="hint top-gap" role="status">Reenvio concluído. A leitura simulada foi atualizada; confira os campos antes de continuar.</p>'
    : "";
  const reason = doc.reason
    ? '<div class="notice top-gap ' + (state.tone === "alert" ? "error" : "warning") + '"><strong>O que aconteceu</strong><p>' + escapeHtml(doc.reason) + '</p>' +
      (userView && retryable ? '<p>Envie uma versão completa e legível para continuar. Os outros campos ficam preservados.</p>' : "") +
      '</div>'
    : "";
  const history = doc.history && doc.history.length
    ? '<details><summary>Histórico de versões (' + doc.history.length + ')</summary><ul>' +
      doc.history.map(function (item) {
        return '<li>v' + escapeHtml(item.version) + ' · ' + escapeHtml(item.file_name) + ' · ' + escapeHtml(item.status) +
          (item.reason ? ' · ' + escapeHtml(item.reason) : "") + '</li>';
      }).join("") + '</ul></details>'
    : "";
  if (compact) {
    return '<article class="doc-card doc-card-compact">' +
      '<div class="doc-head"><div><h3>' + escapeHtml(doc.label) + '</h3><p>' + escapeHtml(doc.purpose) + '</p></div>' + badge(state.text, state.tone) + '</div>' +
      reason + retryError + retrySuccess +
      '<div class="doc-card-actions"><button class="button secondary" type="button" data-document-detail="' + escapeHtml(doc.id) + '">Conferir leitura</button>' + retryButton + '</div>' + retryProgress +
    '</article>';
  }
  return '<article class="doc-card">' +
    '<div class="doc-head"><div><h3>' + escapeHtml(doc.label) + '</h3><p>' + escapeHtml(doc.purpose) + '</p></div>' +
      badge(state.text, state.tone) +
    '</div>' +
    '<div class="doc-meta"><span>Classe: ' + escapeHtml(doc.classification) + '</span><span>Validade: ' + escapeHtml(expiryText) + '</span>' +
      '<span>Arquivo: ' + escapeHtml(doc.file_name) + '</span></div>' +
    '<div class="extraction"><strong>Leitura automática simulada</strong>' + values + '</div>' +
    reason + history + retryError + retrySuccess + (retryButton ? '<div class="top-gap">' + retryButton + retryProgress + '</div>' : "") +
  '</article>';
}

function stepBody() {
  const profile = caseData.profile;
  if (step === 1) {
    return '<h2>Qual opção descreve melhor sua situação?</h2>' +
      '<p>A orientação desta etapa muda conforme sua escolha. Os campos e verificações são iguais para todos.</p>' +
      '<div class="form-fields">' +
        selectField("experience", "Sua experiência ou situação", profile.experience, [
          ["Estou começando", "Estou começando"],
          ["Já invisto", "Já invisto"],
          ["Tenho renda internacional", "Tenho renda internacional"],
        ], "Sua escolha ajusta somente a orientação desta etapa.", true) +
        '<div class="field full"><p class="hint" id="experienceGuidance" role="status">' + escapeHtml(experienceGuidance[profile.experience] || "Escolha a opção que melhor descreve sua experiência.") + '</p></div>' +
      '</div>';
  }
  if (step === 2) {
    return '<h2>Confirme sua identidade</h2>' +
      '<p>Use somente os valores fictícios deste teste. Os campos ficam temporariamente na memória do servidor desta demonstração.</p>' +
      '<div class="form-fields">' +
        textField("full_name", "Nome completo", profile.full_name, "O nome precisa coincidir com o documento de identidade.", 'type="text" autocomplete="off" required maxlength="100" minlength="3"') +
        textField("email", "E-mail de demonstração", profile.email, "Usamos o e-mail para informar o andamento do pedido; nenhum e-mail será enviado.", 'type="email" autocomplete="off" required maxlength="120"') +
        textField("cpf", "CPF fictício", profile.cpf, "O CPF relaciona a identidade à solicitação; conferimos se os números formam um CPF válido, sem consulta externa.", 'type="text" inputmode="numeric" autocomplete="off" required maxlength="14"') +
        textField("birth_date", "Data de nascimento fictícia", profile.birth_date, "A data ajuda a confirmar elegibilidade e deve coincidir com a identidade.", 'type="date" required') +
      '</div>';
  }
  if (step === 3) {
    const address = parseAddress(profile.address);
    return '<h2>Residência fiscal e origem dos recursos</h2>' +
      '<p>As informações definem quais comprovantes fazem sentido para este cenário.</p>' +
      '<div class="form-fields">' +
        selectField("tax_country", "País de residência fiscal", profile.tax_country, [
          ["Brasil", "Brasil"], ["Portugal", "Portugal"], ["Estados Unidos", "Estados Unidos"],
        ], "Informe o país em que você declara impostos; ele pode ser diferente da sua nacionalidade ou do endereço do comprovante.") +
        '<fieldset class="address-fieldset"><legend>Endereço</legend><p class="hint">O CEP sugere os campos disponíveis. Confira com seu comprovante e preencha o que faltar.</p>' +
        '<div class="address-grid">' +
        textField("cep", "CEP", profile.cep, "Só o CEP é consultado no ViaCEP.", 'type="text" inputmode="numeric" autocomplete="postal-code" required maxlength="9" pattern="[0-9]{5}-?[0-9]{3}" title="Informe oito dígitos, com ou sem hífen."', false, "cepLookupStatus") +
        textField("street", "Rua ou logradouro", address.street, "Confira se corresponde ao comprovante.", 'type="text" autocomplete="address-line1" required maxlength="100" minlength="2"') +
        textField("number", "Número", address.number, "Se não houver número, informe S/N.", 'type="text" autocomplete="off" required maxlength="20"') +
        textField("complement", "Complemento (opcional)", address.complement, "Apartamento, bloco ou sala, se houver.", 'type="text" autocomplete="address-line2" maxlength="80"') +
        textField("neighborhood", "Bairro (opcional)", address.neighborhood, "Confira no comprovante.", 'type="text" autocomplete="address-level3" maxlength="80"') +
        textField("city", "Cidade (opcional)", address.city, "Confira no comprovante.", 'type="text" autocomplete="address-level2" maxlength="80"') +
        textField("state", "Estado ou região (opcional)", address.state, "Use a sigla do estado no Brasil.", 'type="text" autocomplete="address-level1" maxlength="40"') +
        textField("address", "Endereço completo", profile.address, "Resumo usado para conferir o comprovante; atualizado pelos campos acima.", 'type="text" readonly required maxlength="240"', true) +
        '</div></fieldset>' +
        selectField("source_of_funds", "Origem dos recursos", profile.source_of_funds, [
          ["Salário", "Salário"], ["Reserva própria", "Reserva própria"], ["Venda de ativo", "Venda de ativo"],
        ], "Esta informação contextualiza o investimento e sempre pode exigir revisão humana.", true) +
      '</div>';
  }
  if (step === 4) {
    const confirmable = caseData.documents.filter(function (doc) {
      return doc.id !== "termos" && doc.status !== "Ilegível";
    });
    const confirmed = confirmable.length > 0 && confirmable.every(function (doc) { return doc.extraction_confirmed; });
    return '<h2>Confira os documentos lidos</h2>' +
      '<p>O sistema classificou os arquivos fictícios e extraiu estes campos. Confirme cada leitura antes do envio.</p>' +
      '<div class="notice warning"><strong>Leitura automática simulada</strong><p>Os campos são exemplos prontos para este teste. Eles não comprovam identidade nem aprovam o cadastro.</p></div>' +
      '<div class="document-list">' + caseData.documents.filter(function (doc) { return doc.id !== "termos"; }).map(function (doc) {
        return renderDocument(doc, true, true);
      }).join("") + '</div>' +
      '<dialog class="analyst-dialog document-dialog" id="documentDetailDialog" aria-labelledby="documentDetailTitle">' +
        '<div class="analyst-dialog-header"><div><span class="eyebrow">Leitura automática simulada</span><h2 id="documentDetailTitle">Detalhes do documento</h2></div>' +
          '<button class="button secondary" id="closeDocumentDialog" type="button" autofocus>Fechar</button></div>' +
        '<div class="analyst-dialog-body" id="documentDetailContent"></div>' +
      '</dialog>' +
      '<div class="check-line"><input id="confirmOcr" type="checkbox" ' + (confirmed ? "checked" : "") + ' required aria-describedby="confirmOcr-hint confirmOcr-error">' +
        '<div><label for="confirmOcr">Conferi os campos extraídos dos documentos legíveis.</label>' +
        '<p class="hint" id="confirmOcr-hint">Documentos ilegíveis ou vencidos continuam pendentes; você poderá reenviar uma versão fictícia.</p>' +
        '<span class="field-error" id="confirmOcr-error" aria-live="polite"></span></div>' +
      '</div>';
  }
  return reviewBody();
}

function reviewBody() {
  const profile = caseData.profile;
  const rows = [
    ["Perfil", profile.experience],
    ["Nome", profile.full_name],
    ["E-mail", profile.email],
    ["CPF", profile.cpf],
    ["Nascimento", new Date(profile.birth_date + "T12:00:00").toLocaleDateString("pt-BR")],
    ["Residência fiscal", profile.tax_country],
    ["Endereço", profile.address],
    ["CEP", profile.cep],
    ["Origem dos recursos", profile.source_of_funds],
  ];
  return '<h2>Revise antes de enviar</h2>' +
    '<p>Você ainda pode voltar e corrigir qualquer campo.</p>' +
    '<dl class="summary-list">' + rows.map(function (row) {
      return '<div class="summary-row"><dt>' + escapeHtml(row[0]) + '</dt><dd>' + escapeHtml(row[1]) + '</dd></div>';
    }).join("") + '</dl>' +
    '<div class="signed-summary"><h3>Resumo do que você confirma</h3>' +
      '<p>Este é um resumo em português de termos fictícios que poderiam estar em inglês. Não é o contrato da Glina nem uma assinatura eletrônica válida.</p>' +
      '<ul>' +
        '<li>Você solicita análise para uma conta de investimento internacional.</li>' +
        '<li>Os documentos são usados para conferir identidade, residência fiscal e origem dos recursos.</li>' +
        '<li>O sistema confere formato e legibilidade; divergências e a decisão final ficam com uma pessoa.</li>' +
        '<li>Enviar o cadastro não garante aprovação, não abre conta e não movimenta dinheiro.</li>' +
      '</ul>' +
    '</div>' +
    '<div class="check-line"><input id="termsReviewed" type="checkbox" required aria-describedby="termsReviewed-hint termsReviewed-error">' +
      '<div><label for="termsReviewed">Li o resumo e entendi o que será analisado.</label>' +
      '<p class="hint" id="termsReviewed-hint">A confirmação fica somente na sessão de demonstração.</p>' +
      '<span class="field-error" id="termsReviewed-error" aria-live="polite"></span></div>' +
    '</div>';
}

function renderWizard() {
  if (!caseData) return renderStart();
  const titles = [
    "",
    "Comece pelo seu perfil",
    "Seus dados básicos",
    "Residência e recursos",
    "Documentos e conferência",
    "Resumo e consentimento",
  ];
  const descriptions = [
    "",
    "Uma pergunta curta ajuda a explicar cada etapa.",
    "Pedimos somente o necessário para relacionar os dados à identidade.",
    "Cada informação tem um motivo visível.",
    "Confira o que foi lido e o que ainda exige correção.",
    "Entenda o envio antes de confirmar.",
  ];
  const body = '<div class="panel">' +
      '<div class="panel-title"><div><span class="eyebrow">' + escapeHtml(caseData.id) + ' · ' + escapeHtml(caseData.persona) + '</span>' +
      '<h1 id="pageTitle" tabindex="-1" class="heading-top-small">' + escapeHtml(titles[step]) + '</h1>' +
      '<p class="muted-tight">' + escapeHtml(descriptions[step]) + '</p></div>' +
      badge("Dados fictícios", "neutral") +
      '</div>' +
      progressMarkup() +
      '<div class="form-layout">' +
        '<form id="stepForm" class="panel form-card">' + stepBody() +
          '<div class="button-row">' +
            '<button class="button secondary" id="backStep" type="button"' + (step === 1 || resendingDocumentId ? " disabled" : "") + '>Voltar</button>' +
            '<button class="button" type="submit"' + (resendingDocumentId ? " disabled" : "") + '>' + (step === stepLabels.length ? "Enviar para verificação simulada" : "Salvar e continuar") + '</button>' +
          '</div>' +
          '<p class="hint" id="saveState" role="status">O progresso deste perfil é salvo na memória desta sessão.</p>' +
        '</form>' +
        '<aside class="side-note"><span class="eyebrow">Seu controle</span><h3>Verificação clara, sem promessa de aprovação.</h3>' +
          '<ul><li>Campos e legibilidade: conferência automática simulada.</li>' +
          '<li>Divergências e decisão: revisão humana.</li>' +
          '<li>Você pode interromper e voltar sem apagar o que já preencheu.</li></ul>' +
        '</aside>' +
      '</div>' +
    '</div>';
  shell(body);
  const experienceSelect = document.getElementById("experience");
  const experienceHint = document.getElementById("experienceGuidance");
  if (experienceSelect && experienceHint) {
    experienceSelect.setAttribute("aria-describedby", experienceSelect.getAttribute("aria-describedby") + " experienceGuidance");
    experienceSelect.addEventListener("change", function () {
      experienceHint.textContent = experienceGuidance[experienceSelect.value] || "Escolha a opção que melhor descreve sua experiência.";
    });
  }
  startClock();
  document.getElementById("backStep").addEventListener("click", function () {
    if (step > 1) {
      step -= 1;
      sessionStorage.setItem("faro-step", String(step));
      renderWizard();
    }
  });
  document.querySelectorAll("[data-resend]").forEach(function (button) {
    button.addEventListener("click", function () { resendDocument(button.dataset.resend); });
  });
  const documentDialog = document.getElementById("documentDetailDialog");
  const documentDetailContent = document.getElementById("documentDetailContent");
  const closeDocumentDialog = document.getElementById("closeDocumentDialog");
  let documentDetailTrigger = null;
  document.querySelectorAll("[data-document-detail]").forEach(function (button) {
    button.addEventListener("click", function () {
      const doc = caseData.documents.find(function (item) { return item.id === button.dataset.documentDetail; });
      if (!doc || !documentDialog || !documentDetailContent) return;
      documentDetailTrigger = button;
      documentDetailContent.innerHTML = renderDocument(doc, false);
      documentDialog.showModal();
    });
  });
  if (documentDialog && closeDocumentDialog) {
    closeDocumentDialog.addEventListener("click", function () { documentDialog.close(); });
    documentDialog.addEventListener("close", function () {
      if (documentDetailTrigger) documentDetailTrigger.focus();
      documentDetailTrigger = null;
    });
  }
  const form = document.getElementById("stepForm");
  const formSessionRevision = sessionRevision;
  let submissionInProgress = false;
  const cepInput = document.getElementById("cep");
  const addressInput = document.getElementById("address");
  let addressEdited = false;
  ["street", "number", "complement", "neighborhood", "city", "state"].forEach(function (id) {
    const field = document.getElementById(id);
    if (field) field.addEventListener("input", function () {
      addressEdited = true;
      const parts = {};
      ["street", "number", "complement", "neighborhood", "city", "state"].forEach(function (key) {
        const part = document.getElementById(key);
        parts[key] = part ? part.value.trim() : "";
      });
      addressInput.value = composeAddress(parts);
    });
  });
  if (cepInput) cepInput.addEventListener("input", function () {
    return lookupAddressByCep(cepInput.value, function () { return addressEdited; }, formSessionRevision);
  });
  form.addEventListener("input", function () {
    if (step > 3) return;
    clearTimeout(saveHandle);
    saveHandle = setTimeout(function () { saveCurrentFields(form, true, formSessionRevision); }, 500);
  });
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (submissionInProgress || !form.reportValidity()) return;
    submissionInProgress = true;
    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;
    try {
      if (step <= 3) {
        const ok = await saveCurrentFields(form, false, formSessionRevision);
        if (!ok) return;
        step += 1;
        sessionStorage.setItem("faro-step", String(step));
        renderWizard();
        return;
      }
      if (step === 4) {
        const checkbox = document.getElementById("confirmOcr");
        if (checkbox.checked) {
          try {
            const ids = caseData.documents.filter(function (doc) {
              return doc.id !== "termos" && doc.status !== "Ilegível";
            }).map(function (doc) { return doc.id; });
            const result = await api("/api/documents/confirm", {
              method: "POST",
              body: JSON.stringify({ doc_ids: ids }),
            });
            caseData = result.case;
          } catch (error) {
            showFormErrors(error.fields);
            if (!error.fields || !Object.keys(error.fields).length) {
              const status = document.getElementById("saveState");
              if (status) status.textContent = friendlyError(error);
            }
            return;
          }
        }
        step = 5;
        sessionStorage.setItem("faro-step", String(step));
        renderWizard();
        return;
      }
      await submitVerification();
    } finally {
      submissionInProgress = false;
      if (submitButton) submitButton.disabled = false;
    }
  });
}

function startClock() {
  if (!startedAt) startedAt = Date.now();
  sessionStorage.setItem("faro-started-at", String(startedAt));
  const update = function () {
    const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
    const minutes = String(Math.floor(elapsed / 60)).padStart(2, "0");
    const seconds = String(elapsed % 60).padStart(2, "0");
    const target = document.getElementById("elapsedTime");
    if (target) target.textContent = minutes + ":" + seconds;
  };
  update();
  clockHandle = setInterval(update, 1000);
}

async function saveCurrentFields(form, quiet, revision) {
  if (revision !== sessionRevision) return false;
  clearTimeout(saveHandle);
  const fields = Object.fromEntries(new FormData(form).entries());
  const status = document.getElementById("saveState");
  if (fields.street !== undefined) {
    fields.address = composeAddress(fields);
    ["street", "number", "complement", "neighborhood", "city", "state"].forEach(function (key) { delete fields[key]; });
    if (fields.address.length > 160) {
      showFormErrors({ address: "O endereço completo ultrapassa 160 caracteres. Encurte os campos opcionais." });
      if (status && !quiet) status.textContent = "Revise o endereço antes de salvar.";
      return false;
    }
  }
  if (status && !quiet) status.textContent = "Salvando...";
  try {
    const save = saveQueue.catch(function () {}).then(function () {
      if (revision !== sessionRevision) return null;
      return api("/api/profile", { method: "PUT", body: JSON.stringify(fields) });
    });
    saveQueue = save;
    const result = await save;
    if (revision !== sessionRevision || !result) return false;
    caseData.profile = Object.assign({}, caseData.profile, result.profile);
    if (status && !quiet) status.textContent = "Salvo nesta sessão.";
    clearFormErrors();
    return true;
  } catch (error) {
    if (revision !== sessionRevision) return false;
    showFormErrors(error.fields);
    if (status) status.textContent = friendlyError(error);
    return false;
  }
}

function clearFormErrors() {
  document.querySelectorAll(".field-error").forEach(function (element) { element.textContent = ""; });
  document.querySelectorAll("[aria-invalid=true]").forEach(function (element) { element.removeAttribute("aria-invalid"); });
}

function showFormErrors(errors) {
  if (!errors) return;
  Object.entries(errors).forEach(function (entry) {
    const input = document.getElementById(entry[0]);
    const error = document.getElementById(entry[0] + "-error");
    if (input) input.setAttribute("aria-invalid", "true");
    if (error) error.textContent = entry[1];
  });
  const first = document.querySelector('[aria-invalid="true"]');
  if (first) first.focus();
}

async function submitVerification() {
  const requestRevision = sessionRevision;
  const profileId = caseData && caseData.id;
  const status = document.getElementById("saveState");
  if (status) status.textContent = "Enviando para verificação…";
  try {
    const result = await api("/api/verification/run", {
      method: "POST",
      body: JSON.stringify({ terms_reviewed: document.getElementById("termsReviewed").checked }),
    });
    if (requestRevision !== sessionRevision || session.role !== "investor" || !caseData || caseData.id !== profileId) return;
    caseData = result;
    sessionStorage.removeItem("faro-step");
    renderOutcome();
  } catch (error) {
    if (requestRevision !== sessionRevision || session.role !== "investor" || !caseData || caseData.id !== profileId) return;
    showFormErrors(error.fields);
    if (status) status.textContent = friendlyError(error);
  }
}

function outcomeCopy() {
  if (caseData.state === "pending_docs") {
    return {
      eyebrow: "Pendência que você pode resolver",
      title: "Falta corrigir um documento.",
      body: "Os campos preenchidos continuam salvos. Confira a lista abaixo e reenvie uma versão fictícia legível ou válida.",
      tone: "warning",
    };
  }
  if (caseData.state === "pending_confirmation") {
    return {
      eyebrow: "Confirmação necessária",
      title: "Confira os campos extraídos.",
      body: "O sistema leu os documentos de demonstração, mas você ainda não confirmou os campos.",
      tone: "warning",
    };
  }
  if (caseData.state === "review_complete") {
    return {
      eyebrow: "Revisão simulada concluída",
      title: "A análise terminou neste cenário.",
      body: "Nenhuma conta foi aberta. Esta demonstração apenas mostra como a decisão humana é comunicada.",
      tone: "success",
    };
  }
  if (caseData.state === "approved") {
    return {
      eyebrow: "Decisão humana registrada",
      title: "Cadastro aprovado neste cenário.",
      body: "A aprovação é fictícia e não abre uma conta nem autoriza investimentos reais.",
      tone: "success",
    };
  }
  if (caseData.state === "rejected") {
    return {
      eyebrow: "Decisão humana registrada",
      title: "Cadastro recusado neste cenário.",
      body: "O motivo aparece abaixo. Esta simulação não recusa uma conta real.",
      tone: "warning",
    };
  }
  return {
    eyebrow: "Decisão humana pendente",
    title: "Seu cadastro está em análise.",
    body: "As checagens automáticas terminaram. Uma pessoa precisa avaliar os documentos e decidir o próximo passo.",
    tone: "success",
  };
}

function renderOutcome() {
  const copy = outcomeCopy();
  const automaticChecks = (caseData.automatic_checks || []).map(function (item) {
    return '<li><span class="check-icon" aria-hidden="true">✓</span><span>' + escapeHtml(item) + '</span></li>';
  }).join("");
  const humanReviewReasons = (caseData.human_review_reasons || []).map(function (reason) {
    return '<li>' + escapeHtml(reason) + '</li>';
  }).join("");
  const humanReview = humanReviewReasons
    ? '<div class="notice warning top-gap"><strong>Motivos encaminhados para revisão humana</strong><ul>' + humanReviewReasons + '</ul></div>'
    : "";
  const missing = caseData.missing_documents && caseData.missing_documents.length
    ? '<div class="notice error"><strong>Falta ou venceu</strong><ul>' +
      caseData.missing_documents.map(function (item) { return '<li>' + escapeHtml(item) + '</li>'; }).join("") +
      '</ul></div>'
    : "";
  const pendingConfirmation = caseData.state === "pending_confirmation"
    ? '<button class="button secondary" id="confirmAgain" type="button">Voltar à leitura dos documentos</button>'
    : "";
  shell(
    '<section class="panel status-panel">' +
      '<span class="eyebrow">' + escapeHtml(copy.eyebrow) + ' · ' + escapeHtml(caseData.id) + '</span>' +
      '<h1 id="pageTitle" tabindex="-1">' + escapeHtml(copy.title) + '</h1>' +
      '<p>' + escapeHtml(copy.body) + '</p>' +
      '<div class="notice ' + (copy.tone === "warning" ? "warning" : "") + '"><strong>' + escapeHtml(caseData.decision) + '</strong>' +
        '<p>Verificado automaticamente: formato dos campos, leitura simulada e itens obrigatórios. Revisão humana: divergências e decisão final.</p></div>' +
      '<h2 class="section-gap">Verificações automáticas simuladas</h2>' +
      '<ul class="check-list">' + (automaticChecks || '<li>Ainda não executadas.</li>') + '</ul>' +
      humanReview +
      missing +
      '<div class="button-row">' + pendingConfirmation +
        '<button class="button secondary" id="refreshStatus" type="button">Atualizar status</button>' +
        '<button class="button secondary" id="openAnalyst" type="button">Abrir painel do analista simulado</button>' +
        '<button class="button" id="backToStart" type="button">Ver os outros perfis fictícios</button>' +
      '</div>' +
      '<div class="notice error top-gap" id="outcomeStatus" role="status" aria-live="polite" hidden></div>' +
      '<div class="document-list">' + caseData.documents.map(function (doc) { return renderDocument(doc, true); }).join("") + '</div>' +
    '</section>'
  );
  document.querySelectorAll("[data-resend]").forEach(function (button) {
    button.addEventListener("click", function () { resendDocument(button.dataset.resend); });
  });
  const confirmationButton = document.getElementById("confirmAgain");
  if (confirmationButton) confirmationButton.addEventListener("click", function () {
    step = 4;
    sessionStorage.setItem("faro-step", String(step));
    renderWizard();
  });
  document.getElementById("refreshStatus").addEventListener("click", refreshProfile);
  const openAnalystButton = document.getElementById("openAnalyst");
  if (openAnalystButton) openAnalystButton.addEventListener("click", startAnalyst);
  document.getElementById("backToStart").addEventListener("click", logout);
}

async function resendDocument(docId) {
  if (resendingDocumentId) return;
  const requestVersion = ++documentRequestVersion;
  const returnToWizard = caseData && caseData.state === "draft";
  resendError = null;
  resendSuccessId = "";
  resendingDocumentId = docId;
  if (returnToWizard) renderWizard();
  else renderOutcome();
  try {
    const result = await api("/api/documents/resend", {
      method: "POST",
      body: JSON.stringify({ doc_id: docId }),
    });
    if (requestVersion !== documentRequestVersion) return;
    caseData = result.case;
    resendError = null;
    resendSuccessId = docId;
    resendingDocumentId = "";
    step = 4;
    screen = "wizard";
    renderWizard();
  } catch (error) {
    if (requestVersion !== documentRequestVersion) return;
    resendSuccessId = "";
    resendingDocumentId = "";
    resendError = { docId: docId, message: friendlyError(error) };
    if (returnToWizard) renderWizard();
    else renderOutcome();
    await refreshProfile();
  }
}

async function refreshProfile() {
  if (resendingDocumentId) return;
  const requestVersion = ++documentRequestVersion;
  try {
    const updatedCase = await api("/api/profile");
    if (requestVersion !== documentRequestVersion) return;
    caseData = updatedCase;
    if (updatedCase.state === "draft") {
      step = 4;
      screen = "wizard";
      sessionStorage.setItem("faro-step", String(step));
      resendSuccessId = resendError ? resendError.docId : "";
      resendError = null;
      renderWizard();
      return;
    }
    renderOutcome();
  } catch (error) {
    if (requestVersion !== documentRequestVersion) return;
    showStatus("outcomeStatus", friendlyError(error));
  }
}

async function withSessionStart(action) {
  if (sessionStartInProgress) return;
  sessionStartInProgress = true;
  const controls = document.querySelectorAll("[data-profile], #openAnalyst");
  const status = document.getElementById("startStatus") || document.getElementById("sessionEndStatus");
  controls.forEach(function (button) { button.disabled = true; });
  if (status) {
    status.hidden = false;
    status.textContent = "Abrindo a demonstração...";
  }
  try {
    await action();
  } catch (error) {
    const message = error && error.status ? error.message : "Não foi possível abrir a demonstração. Tente novamente.";
    if (status) status.textContent = message;
  } finally {
    sessionStartInProgress = false;
    controls.forEach(function (button) { button.disabled = false; });
  }
}

async function startProfile(profileId) {
  await withSessionStart(async function () {
    resendError = null;
    resendSuccessId = "";
    resendingDocumentId = "";
    session = await api("/api/session/start", {
      method: "POST",
      body: JSON.stringify({ profile_id: profileId }),
    });
    sessionRevision += 1;
    saveQueue = Promise.resolve();
    caseData = await api("/api/profile");
    step = 1;
    sessionStorage.removeItem("faro-step");
    startedAt = Date.now();
    sessionStorage.setItem("faro-started-at", String(startedAt));
    if (caseData.state === "draft") renderWizard();
    else renderOutcome();
  });
}

async function startAnalyst() {
  await withSessionStart(async function () {
    session = await api("/api/session/start", {
      method: "POST",
      body: JSON.stringify({ profile_id: "ANALISTA" }),
    });
    sessionRevision += 1;
    saveQueue = Promise.resolve();
    if (await loadAnalystData() && session.role === "analyst") renderAnalyst();
  });
}

async function logout() {
  if (resendingDocumentId) return;
  sessionRevision += 1;
  clearTimeout(saveHandle);
  saveHandle = null;
  saveQueue = Promise.resolve();
  documentRequestVersion += 1;
  analystRequestVersion += 1;
  app.querySelectorAll("button, input, select").forEach(function (control) { control.disabled = true; });
  try {
    await api("/api/session/end", { method: "POST", body: "{}" });
  } catch (_) {
    app.querySelectorAll("button, input, select").forEach(function (control) { control.disabled = false; });
    showStatus("sessionEndStatus", "Não foi possível encerrar a sessão. Verifique a conexão e tente novamente.", "error");
    return;
  }
  session = { role: "anonymous" };
  caseData = null;
  resendError = null;
  resendSuccessId = "";
  resendingDocumentId = "";
  cases = [];
  vaultResults = [];
  startedAt = 0;
  sessionStorage.removeItem("faro-started-at");
  sessionStorage.removeItem("faro-step");
  renderStart();
}

async function loadAnalystData(query) {
  const requestVersion = ++analystRequestVersion;
  const searchQuery = String(query || "").trim();
  let results;
  try {
    results = await Promise.all([
      api("/api/cases"),
      ...(searchQuery ? [api("/api/vault?q=" + encodeURIComponent(searchQuery))] : []),
    ]);
  } catch (error) {
    if (requestVersion !== analystRequestVersion) return false;
    throw error;
  }
  if (requestVersion !== analystRequestVersion) return false;
  cases = results[0];
  vaultResults = searchQuery ? results[1] : [];
  if (!selectedCase || !cases.some(function (item) { return item.id === selectedCase; })) {
    selectedCase = cases.length ? cases[0].id : "";
  }
  return true;
}

function renderVaultCard(doc) {
  const state = statusInfo(doc.status, doc.expired);
  const values = Object.entries(doc.extracted || {}).filter(function (entry) { return entry[1]; });
  return '<article class="vault-card">' +
    '<div class="doc-head"><div><span class="eyebrow">' + escapeHtml(doc.profile_id) + ' · ' + escapeHtml(doc.person) + '</span>' +
      '<h3>' + escapeHtml(doc.label) + '</h3></div>' + badge(state.text, state.tone) + '</div>' +
    '<p>Classe: ' + escapeHtml(doc.classification) + ' · ' + escapeHtml(doc.file_name) + '</p>' +
    '<p>' + escapeHtml(doc.purpose) + '</p>' +
    '<div class="extraction"><strong>Campos extraídos na simulação</strong>' +
      '<dl>' + (values.length ? values.map(function (entry) {
        return '<dt>' + escapeHtml(entry[0]) + '</dt><dd>' + escapeHtml(entry[1]) + '</dd>';
      }).join("") : '<dd>Nenhum campo legível.</dd>') + '</dl></div>' +
    (doc.reason ? '<p><strong>Motivo:</strong> ' + escapeHtml(doc.reason) + '</p>' : "") +
  '</article>';
}

function renderSyntheticOpinion(opinion) {
  if (!opinion) return "";
  const tone = opinion.risk_level === "Revisão reforçada" || opinion.risk_level === "Atenção documental" ? " warning" : "";
  const evidence = (opinion.evidence || []).map(function (item) {
    return '<li><a href="#source-' + escapeHtml(item.source_id) + '">' + escapeHtml(item.source_title) + '</a><p>' + escapeHtml(item.finding) + '</p></li>';
  }).join("");
  const sources = (opinion.sources || []).map(function (source) {
    return '<article class="source-card" id="source-' + escapeHtml(source.id) + '"><h4>' + escapeHtml(source.title) + '</h4><p>' + escapeHtml(source.id) + ' · fonte sintética da demonstração</p><p>' + escapeHtml(source.description) + '</p></article>';
  }).join("");
  const unknowns = (opinion.unknowns || []).map(function (item) { return '<li>' + escapeHtml(item) + '</li>'; }).join("");
  return '<section class="analyst-opinion' + tone + ' top-gap"><div class="opinion-heading"><div><span class="eyebrow">Parecer orientativo</span><h3>Fontes fictícias · decisão humana</h3></div>' + badge(opinion.risk_level, tone ? "alert" : "success") + '</div>' +
    '<p>' + escapeHtml(opinion.summary) + '</p>' +
    '<details class="analyst-details"><summary>Ver evidências e fontes (' + (opinion.evidence || []).length + ')</summary>' +
      (evidence ? '<h4>Evidências</h4><ul class="check-list">' + evidence + '</ul>' : '') + (sources ? '<h4>Fontes sintéticas vinculadas</h4>' + sources : '') +
    '</details><details class="analyst-details"><summary>O que não foi possível verificar (' + (opinion.unknowns || []).length + ')</summary><ul>' + unknowns + '</ul></details>' +
    '<p class="hint"><strong>A decisão final permanece com a pessoa analista.</strong> Nenhuma lista real é consultada.</p></section>';
}

function renderAuditLog(entries) {
  if (!entries || !entries.length) return '<p class="hint">Nenhuma decisão foi registrada nesta sessão.</p>';
  return '<details class="audit-log top-gap"><summary>Trilha de auditoria (' + entries.length + ')</summary><ol>' +
    entries.map(function (entry) {
      const actionLabel = ({ approve_case: "Aprovou (simulação)", reject_case: "Recusou (simulação)", request_update: "Solicitou nova versão" })[entry.action] || entry.action;
      return '<li><time datetime="' + escapeHtml(entry.occurred_at) + '">' + escapeHtml(entry.occurred_at) + '</time> · ' +
        escapeHtml(entry.actor) + ' · ' + escapeHtml(actionLabel) + ' · ' + escapeHtml(entry.reason) +
        ' · risco considerado: ' + escapeHtml(entry.risk_level) + ' · fontes: ' + escapeHtml((entry.source_ids || []).join(", ")) + '</li>';
    }).join("") + '</ol></details>';
}

function renderCaseDetail(item) {
  if (!item) return '<div class="panel"><p>Selecione um caso para ver o parecer.</p></div>';
  const state = item.state === "approved" ? "Aprovado na simulação" :
    item.state === "rejected" ? "Recusado na simulação" :
    item.state === "in_review" ? "Em revisão humana" :
    item.state === "pending_docs" ? "Aguardando correção" :
    item.state === "review_complete" ? "Revisão simulada concluída" : "Rascunho";
  const tone = ["approved", "review_complete"].includes(item.state) ? "success" :
    item.state === "rejected" || item.state === "pending_docs" ? "alert" :
    item.state === "in_review" ? "pending" :
    "neutral";
  const decisionTone = item.state === "in_review" ? " warning" : ["pending_docs", "rejected"].includes(item.state) ? " error" : "";
  const docs = item.documents.map(function (doc) {
    return '<details class="analyst-document"><summary><span>' + escapeHtml(doc.label) + '</span>' + badge(statusInfo(doc.status, doc.expired).text, statusInfo(doc.status, doc.expired).tone) + '</summary>' + renderDocument(doc, false) + '</details>';
  }).join("");
  const canRequestUpdate = ["in_review", "pending_docs"].includes(item.state) && item.documents.some(function (doc) {
    return doc.status === "Ilegível" || doc.status === "Divergência" || doc.status === "Pendente" || doc.expired;
  });
  const autoChecks = (item.automatic_checks || []).map(function (check) { return '<li>' + escapeHtml(check) + '</li>'; }).join("");
  const humanReviewReasons = (item.human_review_reasons || []).map(function (reason) {
    return '<li>' + escapeHtml(reason) + '</li>';
  }).join("");
  const humanReview = humanReviewReasons
    ? '<div class="notice warning top-gap"><strong>Motivos para revisão humana</strong><ul>' + humanReviewReasons + '</ul></div>'
    : "";
  const missing = item.missing_documents && item.missing_documents.length
    ? '<div class="notice error"><strong>Checklist: faltando ou vencido</strong><ul>' +
      item.missing_documents.map(function (label) { return '<li>' + escapeHtml(label) + '</li>'; }).join("") +
      '</ul></div>'
    : '<div class="notice"><strong>Checklist</strong><p>Não há documentos faltantes ou vencidos neste caso.</p></div>';
  const decisionControls = item.state === "in_review"
    ? '<div class="analyst-decision"><label for="analystDecisionReason">Motivo da decisão humana</label><textarea class="search-input" id="analystDecisionReason" required minlength="12" maxlength="500" aria-describedby="decisionReasonHint"></textarea><p class="hint" id="decisionReasonHint">Registre de 12 a 500 caracteres; esta justificativa fica no histórico de auditoria.</p><div class="analyst-actions">' +
      (canRequestUpdate ? '<button class="button secondary" type="button" data-review="request_update" data-case="' + escapeHtml(item.id) + '">Solicitar nova versão fictícia</button>' : '') +
      '<button class="button" type="button" data-review="approve_case" data-case="' + escapeHtml(item.id) + '">Aprovar (simulação)</button><button class="button danger" type="button" data-review="reject_case" data-case="' + escapeHtml(item.id) + '">Recusar (simulação)</button></div></div>'
    : canRequestUpdate ? '<div class="analyst-actions"><button class="button secondary" type="button" data-review="request_update" data-case="' + escapeHtml(item.id) + '">Solicitar nova versão fictícia</button></div>' : '';
  return '<section class="panel analyst-case-detail">' +
    '<div class="panel-title"><div><span class="eyebrow">' + escapeHtml(item.id) + ' · ' + escapeHtml(item.persona) + '</span>' +
      '<h2 class="heading-top-small">' + escapeHtml(item.profile.full_name) + '</h2><p>' + escapeHtml(item.profile.email) + '</p></div>' + badge(state, tone) + '</div>' +
    '<section class="analyst-section"><h3>Dados principais</h3><dl class="summary-list analyst-facts">' +
      '<div class="summary-row"><dt>CPF fictício</dt><dd>' + escapeHtml(item.profile.cpf) + '</dd></div>' +
      '<div class="summary-row"><dt>Residência fiscal</dt><dd>' + escapeHtml(item.profile.tax_country) + '</dd></div>' +
      '<div class="summary-row"><dt>CEP</dt><dd>' + escapeHtml(item.profile.cep) + '</dd></div>' +
      '<div class="summary-row"><dt>Origem declarada</dt><dd>' + escapeHtml(item.profile.source_of_funds) + '</dd></div>' +
    '</dl></section>' +
    '<div class="notice' + decisionTone + ' top-gap"><strong>Decisão humana simulada</strong><p>' + escapeHtml(item.decision || "A pessoa ainda não enviou o cadastro.") + '</p></div>' +
    '<section class="analyst-section"><h3>Checagens automáticas</h3>' +
    '<ul class="check-list">' + (autoChecks || '<li>Ainda não executadas.</li>') + '</ul>' +
    humanReview + '</section>' + renderSyntheticOpinion(item.synthetic_opinion) +
    '<section class="analyst-section"><h3>Documentos <span class="badge neutral">' + item.documents.length + '</span></h3>' + missing + '<div class="analyst-document-list">' + docs + '</div></section>' +
    '<section class="analyst-section"><h3>Decisão e histórico</h3>' + decisionControls + renderAuditLog(item.audit_log) + '</section>' +
    '<div class="notice error top-gap" id="analystReviewStatus" role="status" aria-live="polite" hidden></div>' +
    '<p class="hint">A decisão registrada neste painel não aprova uma conta real.</p>' +
  '</section>';
}

function renderSelectiveDisclosure(item) {
  if (!item) return "";
  return '<section class="analyst-section analyst-selective"><span class="eyebrow">Divulgação seletiva · demonstração</span>' +
    '<h3 class="heading-top-small">Prova de atributo (simulação)</h3>' +
    '<p>Peça somente a residência fiscal do perfil fictício selecionado.</p>' +
    '<button class="button secondary" id="attributeProofButton" type="button">Mostrar somente residência fiscal</button>' +
    '<div class="notice top-gap" id="attributeProofStatus" role="status" aria-live="polite" hidden></div>' +
    '<p class="hint">A resposta fica limitada a esse atributo; a ficha completa permanece disponível separadamente no painel.</p>' +
    '<p class="hint">Demonstração simulada, sem credencial assinada, assinatura criptográfica ou emissor verificado.</p></section>';
}

async function requestSelectiveDisclosure(profileId) {
  if (session.role !== "analyst") return;
  const button = document.getElementById("attributeProofButton");
  if (!button || button.disabled) return;
  const currentSession = session;
  const requestVersion = ++attributeProofRequestVersion;
  button.disabled = true;
  button.textContent = "Preparando resposta…";
  try {
    const proof = await api("/api/analyst/attribute-proof", {
      method: "POST",
      body: JSON.stringify({ profile_id: profileId, attribute: "tax_country" }),
    });
    if (session !== currentSession || session.role !== "analyst" || selectedCase !== profileId || requestVersion !== attributeProofRequestVersion) return;
    const status = document.getElementById("attributeProofStatus");
    if (status) {
      status.className = "notice success top-gap";
      status.hidden = false;
      status.textContent = "Resposta limitada: " + proof.label + " · " + proof.value + ". Não incluídos nesta resposta: " + proof.withheld.join(", ") + ". " + proof.assurance;
    }
  } catch (error) {
    if (session !== currentSession || session.role !== "analyst" || selectedCase !== profileId || requestVersion !== attributeProofRequestVersion) return;
    showStatus("attributeProofStatus", friendlyError(error), "error");
  } finally {
    if (session === currentSession && session.role === "analyst" && selectedCase === profileId && requestVersion === attributeProofRequestVersion) {
      const currentButton = document.getElementById("attributeProofButton");
      if (currentButton) {
        currentButton.disabled = false;
        currentButton.textContent = "Mostrar somente residência fiscal";
      }
    }
  }
}

function openAnalystCase(profileId) {
  const item = cases.find(function (candidate) { return candidate.id === profileId; });
  const dialog = document.getElementById("caseDetailDialog");
  const content = document.getElementById("caseDetailContent");
  if (!item || !dialog || !content) return;
  selectedCase = profileId;
  content.innerHTML = renderCaseDetail(item) + renderSelectiveDisclosure(item);
  document.getElementById("closeCaseDialog").addEventListener("click", function () { dialog.close(); });
  const attributeProofButton = document.getElementById("attributeProofButton");
  if (attributeProofButton) attributeProofButton.addEventListener("click", function () { requestSelectiveDisclosure(item.id); });
  document.querySelectorAll("[data-review]").forEach(function (button) {
    button.addEventListener("click", function () { reviewCase(button.dataset.case, button.dataset.review); });
  });
  dialog.showModal();
}

function renderAnalyst(focusTarget, reopenCase) {
  const needsHelp = cases.filter(function (item) { return item.missing_documents && item.missing_documents.length; }).length;
  const human = cases.filter(function (item) { return item.state === "in_review"; }).length;
  const caseCards = cases.map(function (item) {
    const state = item.state === "approved" ? "Aprovado na simulação" :
      item.state === "rejected" ? "Recusado na simulação" :
      item.state === "in_review" ? "Em revisão humana" :
      item.state === "pending_docs" ? "Pendente" :
      item.state === "review_complete" ? "Concluído na simulação" : "Rascunho";
    const tone = ["approved", "review_complete"].includes(item.state) ? "success" :
      item.state === "rejected" ? "alert" :
      item.state === "in_review" ? "pending" :
      item.state === "pending_docs" ? "alert" :
      "neutral";
    return '<article class="case-card">' +
      '<span class="eyebrow">' + escapeHtml(item.id) + '</span>' +
      '<h3>' + escapeHtml(item.profile.full_name) + '</h3>' +
      '<p>' + escapeHtml(item.persona) + '</p>' +
      badge(state, tone) +
      '<button class="button secondary" type="button" data-select-case="' + item.id + '">Abrir análise</button>' +
    '</article>';
  }).join("");
  const returnButton = session.return_profile_id
    ? '<button class="button secondary" id="returnToApplicant" type="button">Voltar ao cadastro</button>'
    : '<button class="button secondary" id="returnToProfiles" type="button">Escolher outro perfil</button>';
  shell(
    intro(
      "Painel do analista · dados fictícios",
      "O que foi conferido e o que ainda precisa de uma pessoa?",
      "Consulte a classificação e os campos extraídos, encontre um documento por pergunta e veja o checklist de pendências."
    ) +
    '<div class="analyst-toolbar"><span class="badge neutral">Sessão de analista simulada</span><span>Somente este navegador · sem autenticação de produção</span>' + returnButton + '</div>' +
    '<div class="metric-grid">' +
      '<div class="metric"><strong>' + cases.length + '</strong><span>casos fictícios</span></div>' +
      '<div class="metric"><strong>' + needsHelp + '</strong><span>com documento faltando ou vencido</span></div>' +
      '<div class="metric"><strong>' + human + '</strong><span>em revisão humana</span></div>' +
    '</div>' +
    '<div class="analyst-grid">' +
      '<aside><h2>Casos</h2><div class="case-list top-gap">' + caseCards + '</div></aside>' +
      '<div class="vault-area">' +
        '<section class="panel top-gap"><div class="panel-title"><div><span class="eyebrow">Busca no cofre</span><h2 class="heading-top-small">Pergunte pelos documentos</h2></div>' +
          '<span class="badge neutral">Busca por campos do cofre</span></div>' +
          '<form class="vault-search" id="vaultSearch"><label class="sr-only" for="vaultQuery">Pergunta de busca</label>' +
            '<input class="search-input" id="vaultQuery" name="q" type="search" required aria-describedby="vaultQueryHint" placeholder="Ex.: qual o endereço do cliente?" value="' + escapeHtml(document.getElementById("vaultQuery") ? document.getElementById("vaultQuery").value : "") + '">' +
            '<button class="button" type="submit">Buscar</button></form>' +
          '<div class="notice error top-gap" id="analystSearchStatus" role="status" aria-live="polite" hidden></div>' +
          '<p class="hint" id="vaultQueryHint">Entende perguntas simples sobre endereço, pendências e validade. Para buscar por CPF, informe os 11 dígitos completos. Para CEP, inclua “CEP” na busca.</p>' +
          '<div class="vault-results" id="vaultResults">' + vaultResults.map(renderVaultCard).join("") + '</div>' +
        '</section>' +
      '</div>' +
    '</div>' +
    '<dialog class="analyst-dialog" id="caseDetailDialog" aria-labelledby="caseDetailDialogTitle">' +
      '<div class="analyst-dialog-header"><div><span class="eyebrow">Revisão individual</span><h2 id="caseDetailDialogTitle">Análise do cadastro</h2></div>' +
        '<button class="button secondary" id="closeCaseDialog" type="button" aria-label="Fechar análise" autofocus>Fechar</button></div>' +
      '<div class="analyst-dialog-body" id="caseDetailContent"></div>' +
    '</dialog>',
    reopenCase ? "closeCaseDialog" : focusTarget
  );
  const caseDetailDialog = document.getElementById("caseDetailDialog");
  if (caseDetailDialog) caseDetailDialog.addEventListener("close", function () {
    const trigger = Array.from(document.querySelectorAll("[data-select-case]")).find(function (button) {
      return button.dataset.selectCase === selectedCase;
    });
    if (trigger) trigger.focus();
  });
  const returnToApplicantButton = document.getElementById("returnToApplicant");
  if (returnToApplicantButton) returnToApplicantButton.addEventListener("click", function () {
    startProfile(session.return_profile_id);
  });
  const returnToProfilesButton = document.getElementById("returnToProfiles");
  if (returnToProfilesButton) returnToProfilesButton.addEventListener("click", renderStart);
  document.querySelectorAll("[data-select-case]").forEach(function (button) {
    button.addEventListener("click", function () {
      openAnalystCase(button.dataset.selectCase);
    });
  });
  if (reopenCase && selectedCase) openAnalystCase(selectedCase);
  const search = document.getElementById("vaultSearch");
  search.addEventListener("submit", async function (event) {
    event.preventDefault();
    const query = document.getElementById("vaultQuery").value.trim();
    if (!query) {
      showStatus("analystSearchStatus", "Digite uma pergunta para buscar no cofre.", "warning");
      return;
    }
    try {
      if (!(await loadAnalystData(query)) || session.role !== "analyst") return;
      renderAnalyst("vaultQuery");
      const count = vaultResults.length;
      showStatus(
        "analystSearchStatus",
        count === 0 ? "Nenhum documento encontrado." : count === 1 ? "1 documento encontrado." : count + " documentos encontrados.",
        count === 0 ? "warning" : "success"
      );
    } catch (error) {
      if (session.role !== "analyst") return;
      vaultResults = [];
      renderAnalyst("vaultQuery");
      showStatus("analystSearchStatus", friendlyError(error), "error");
    }
  });
}

async function reviewCase(profileId, action) {
  let updatedCase;
  const reasonField = document.getElementById("analystDecisionReason");
  const reason = reasonField ? reasonField.value.trim() : "";
  if (["approve_case", "reject_case"].includes(action) && reason.length < 12) {
    showStatus("analystReviewStatus", "Escreva um motivo com pelo menos 12 caracteres antes de decidir.");
    if (reasonField) reasonField.focus();
    return;
  }
  try {
    updatedCase = await api("/api/analyst/review", {
      method: "POST",
      body: JSON.stringify({ profile_id: profileId, action: action, reason: reason }),
    });
  } catch (error) {
    showStatus("analystReviewStatus", friendlyError(error));
    return;
  }
  if (session.role !== "analyst") return;
  try {
    if (!(await loadAnalystData())) return;
  } catch (_) {
    const index = cases.findIndex(function (item) { return item.id === profileId; });
    if (index < 0) cases.push(updatedCase);
    else cases[index] = updatedCase;
    selectedCase = profileId;
    renderAnalyst("closeCaseDialog", true);
    showStatus("analystReviewStatus", "A ação foi registrada. O painel não atualizou; recarregue a página antes de tomar outra ação.");
    return;
  }
  selectedCase = profileId;
  renderAnalyst("closeCaseDialog", true);
}

async function boot() {
  try {
    session = await api("/api/session");
    if (session.role === "investor") {
      caseData = await api("/api/profile");
      startedAt = Number(sessionStorage.getItem("faro-started-at")) || Date.now();
      const savedStep = Number(sessionStorage.getItem("faro-step"));
      step = Number.isInteger(savedStep) && savedStep >= 1 && savedStep <= stepLabels.length ? savedStep : 1;
      if (caseData.state === "draft") renderWizard();
      else renderOutcome();
    } else if (session.role === "analyst") {
      if (await loadAnalystData() && session.role === "analyst") renderAnalyst();
    } else {
      renderStart();
    }
  } catch (_) {
    if (session.role === "anonymous") renderStart();
    else renderSessionError();
  }
}

boot();
