# Faro — desafio 04: onboarding em 5 minutos

Protótipo funcional para uma pessoa iniciante preencher um cadastro internacional, entender cada pedido, conferir a leitura simulada dos documentos e saber quando a decisão depende de uma pessoa.

## Demo pública

[Abrir Faro no Render](https://faro-onboarding-hacklab-d4.onrender.com/). A demonstração usa apenas perfis e documentos fictícios; não envie dados reais. A sessão de analista é simulada e não tem autenticação de produção.

A hospedagem usa o plano Free do Render: após 15 minutos sem tráfego, o serviço suspende; a próxima abertura pode levar cerca de um minuto. O estado fica em memória e reinicia quando o serviço volta. Veja as [limitações do plano Free](https://render.com/docs/free).

## Rodar localmente

Veja também o [guia de uso](docs/guia-de-uso.md) e os [diagramas de arquitetura](docs/arquitetura.md).

Requer Python 3.10 ou mais recente. Não há dependências externas.

    python app.py

Abra http://127.0.0.1:8765. O servidor aceita conexões somente do próprio computador. Ctrl+C encerra e apaga as sessões mantidas em memória.

Para um estudo com participantes, ative o modo de teste antes de iniciar: no PowerShell, `$env:FARO_USABILITY_TEST_MODE='1'; python app.py`; no macOS/Linux, `FARO_USABILITY_TEST_MODE=1 python app.py`. TESTE-001 começa com os campos em branco, mas mantém os documentos OCR fictícios para conferência. Reinicie o servidor entre participantes para limpar sessões e submissões. Sem essa variável, o fluxo permanece pré-preenchido para demonstração.

O padrão é local. Em um host HTTPS, configure `HOST=0.0.0.0` e `PORT` conforme o host; se o proxy informar `X-Forwarded-Proto: https`, o cookie de sessão recebe `Secure` automaticamente. Em outro host, configure `COOKIE_SECURE=1`; nunca use esse endereço de escuta em uma rede pública sem HTTPS.

Para executar as verificações automatizadas, rode `python -B -m unittest discover -s tests -v` e `node --test tests/test_app_js.cjs`. Na revisão local de 04/12/2026, passaram 27/27 testes Python, 30/30 JavaScript, `python -B -m py_compile app.py`, `node --check app.js` e `git diff --check`.

### E2E manual: resposta de envio perdida

Em dois terminais locais, inicie `python app.py` e `python tests/manual_network_fault_proxy.py`. No navegador, abra `http://127.0.0.1:8766`, escolha TESTE-001, avance pelas cinco etapas e envie. O proxy descarta uma vez a resposta de `/api/verification/run` somente depois de receber HTTP 200 do servidor; a tela deve oferecer nova tentativa sem apagar o consentimento. Clique em enviar de novo e confirme “Seu cadastro está em análise” com decisão humana pendente. Encerre ambos os processos com Ctrl+C. O proxy escuta apenas em `127.0.0.1`; este exercício cobre a perda da primeira resposta após o commit. O atraso é coberto separadamente abaixo, sem teste com participantes.

Para reproduzir uma resposta perdida no reenvio, mantenha o app em `8765` e inicie o proxy com `python tests/manual_network_fault_proxy.py --path /api/documents/resend`. No cadastro TESTE-002, reenvie o comprovante ilegível fictício. Mesmo descartando a resposta após o servidor aceitar o POST, a interface consulta o perfil salvo, volta à etapa de documentos e mostra a versão atualizada para conferência.

Para testar resposta lenta em vez de perda, mantenha o app em `8765` e inicie o proxy com `python tests/manual_network_fault_proxy.py --delay-ms 5000`. A primeira resposta de verificação demora cinco segundos após o servidor retornar HTTP 200; durante a espera, a interface deve anunciar “Enviando para verificação…” e manter o botão desabilitado. Depois, confirme o estado de análise com decisão humana pendente. O modo de atraso não descarta a resposta.

## Demonstrações

No cadastro, a etapa de documentos mostra um resumo por arquivo; “Conferir leitura” abre os campos extraídos, validade e histórico em um modal que fecha pelo botão ou por Esc. No painel do analista, a página inicial mostra os casos e indicadores; “Abrir análise” reúne dados, documentos, evidências e decisão em um modal. A busca do cofre carrega resultados somente após uma pergunta.

- **TESTE-001 — Primeiro investimento:** dados e documentos fictícios compatíveis. Depois das conferências automáticas, o caso segue para revisão humana.
- **TESTE-002 — Já investe no exterior:** comprovante de residência cortado. A mensagem explica o problema, preserva os outros campos e permite simular o envio de uma nova versão, mantendo o histórico.
- **TESTE-003 — Renda internacional:** além do país divergente e da declaração fiscal vencida, a fonte sintética contém um registro com o mesmo nome e ano de nascimento. O painel identifica isso como possível homonímia fictícia, lista o que não foi verificado e deixa a decisão à pessoa analista. O analista pode pedir uma nova versão; o reenvio preserva o documento anterior e relê os campos.
- **Painel do analista:** mostra classificações, extrações, validade, checagens automáticas e um parecer determinístico com fontes inventadas para a demonstração; ele também informa o que não foi possível verificar. Links internos abrem esses registros sintéticos. O analista registra aprovação ou recusa com motivo e trilha de auditoria. Experimente as buscas “qual o endereço do cliente?”, `Rua das Amostras, 100` (endereço com número), “CPF da Marina”, `52998224725` e `529 982 247 25` (CPF completo, com ou sem pontuação ou espaços), `CPF 529.982`, `529`, `Marina 529`, `12345`, `529.982`, `529 982` e `5299822472` (fragmentos parciais recusados com orientação), `TESTE-001`, `TESTE-00` (ID incompleto recusado), `CEP 12345-678` e “o que falta ou venceu?”.
- **Divulgação seletiva:** no painel, “Mostrar somente residência fiscal” retorna o país declarado e os nomes dos demais atributos que não foram incluídos nessa resposta. É uma demonstração local, não uma credencial assinada nem uma prova criptográfica; a ficha completa continua disponível separadamente ao analista.

Perfis, documentos e campos pré-preenchidos são fictícios. Ao completar um CEP brasileiro válido, o navegador envia somente seus dígitos ao ViaCEP e usa o resultado como sugestão de endereço. Não digite seu CEP pessoal nesta demonstração: o valor e o endereço sugerido podem ficar visíveis no painel simulado do analista. Os arquivos são registros simulados; não envie documentos ou outros dados reais.

## O que foi implementado

| Informação ou etapa | Por que é pedida |
| --- | --- |
| Perfil de investidor | Muda a orientação da primeira etapa; os dados pedidos e as verificações são iguais para todos. |
| Nome, CPF e nascimento | Relacionam o cadastro à identidade; há validação do CPF e da data no navegador e no servidor. |
| E-mail | Identifica o canal de retorno; nenhum e-mail é enviado. |
| País de residência fiscal | Indica qual declaração fiscal faz sentido e quais casos podem exigir análise humana. |
| Endereço e CEP | Permitem conferir os dados com o comprovante; ao completar oito dígitos, o navegador consulta o ViaCEP e sugere logradouro, bairro, cidade e UF. A pessoa confere e completa número e complemento. |
| Origem dos recursos | Contextualiza o investimento e permanece sujeita à revisão humana. |
| Identidade, comprovante, declaração fiscal e origem dos recursos | A leitura, classificação e extração são simuladas; a pessoa confere os campos antes do envio. |
| Resumo dos termos | Explica em português o pedido de análise, os usos dos documentos e o limite da autorização demonstrativa. |
| Residência fiscal na divulgação seletiva | A demonstração mostra como responder a uma pergunta de atributo sem incluir nome, CPF, endereço, nascimento ou origem dos recursos naquela resposta. |

O fluxo tem cinco etapas, progresso visível, estimativa inicial total de até cinco minutos e cronômetro decorrido. A interface informa que a estimativa ainda não foi validada com iniciantes. Validações mostram o campo e a correção esperada. O cofre filtra por classificação, validade, campos extraídos e perguntas simples em português. O servidor associa os envios a um workspace aleatório da sessão de demonstração: alternar entre cadastro e painel no mesmo navegador preserva o caso; outros navegadores ficam isolados. Sair apaga esse workspace; sessões expiradas são limpas no próximo acesso e o servidor reiniciado apaga todo o estado em memória.

## Preparação para submissão

O edital exige repositório público, demo pública testável sem cadastro, vídeo pitch de até 3 minutos ou slides por link público, campos da página do projeto completos e selo “Projeto enviado”. O código precisa ser declarado original e os componentes de terceiros devem ter licença permissiva. O protótipo usa somente a biblioteca padrão do Python e HTML/CSS/JavaScript sem dependências externas. Veja `docs/entrega-hacklab.md` para um rascunho da página do projeto, roteiro de pitch e checklist dos cinco critérios da banca.

**Uso de IA:** OpenAI Codex auxiliou na revisão e alteração de código, nos testes automatizados e na documentação. Nenhum agente ou serviço de IA é chamado durante a execução; o parecer usa regras determinísticas e fontes fictícias locais.

## API local

| Rota | Uso |
| --- | --- |
| POST /api/session/start | Abre um perfil fictício ou a sessão de analista. |
| GET /api/profile, PUT /api/profile | Lê e salva o rascunho do próprio perfil. |
| POST /api/documents/confirm | Registra que a pessoa conferiu campos extraídos na simulação. |
| POST /api/documents/resend | Troca um documento fictício ilegível, pendente de correção ou vencido, preservando o histórico. |
| POST /api/verification/run | Executa a verificação simulada de campos e documentos. |
| GET /api/cases, GET /api/vault?q=... | Consultas exclusivas do painel do analista. |
| POST /api/analyst/attribute-proof | Demonstração restrita de resposta ao atributo `tax_country`; outros atributos são recusados. Não cria prova criptográfica. |
| POST /api/analyst/review | Registra pedido de nova versão ou aprovação/recusa humana simulada com motivo e trilha de auditoria. |

## Limites desta versão

- A leitura automática de documentos e a API de verificação são simulações; não há upload, armazenamento ou leitura de arquivos reais.
- A busca em linguagem natural e o parecer usam regras determinísticas locais. Os registros de sanções, PEP, notícias e documentos são dados sintéticos da demonstração, vinculados dentro do painel; nenhum agente de IA executa na aplicação e nenhuma fonte de identidade, sanções ou notícias é consultada. A única consulta externa é ao ViaCEP, limitada aos dígitos do CEP para sugerir endereço.
- A divulgação seletiva apenas limita a resposta de demonstração a um atributo permitido. Não verifica emissor, assinatura ou credencial criptográfica, e não substitui o acesso completo do analista ao caso.
- CPF, idade e formatos são validados localmente. O endereço sugerido pelo ViaCEP não verifica residência nem substitui o comprovante. Não há consulta de identidade, sanções ou regras regulatórias.
- A sessão do analista pode ser solicitada por qualquer cliente a `/api/session/start`. A checagem de papel demonstra separação de fluxo, não autentica usuários nem é uma barreira de segurança. Use apenas os dados fictícios incluídos; vincule o papel a uma identidade autenticada antes de processar dados reais.
- Estado, sessões e histórico ficam apenas na memória do processo e são reiniciados quando o servidor é encerrado.
- Não abre conta, não assina contrato, não movimenta valores e não produz aprovação de investimento.

## Referências do desafio

- Enunciado oficial — Onboarding em 5 minutos: https://www.hacklabglina.com/#onboarding-em-5-minutos
- Vídeo oficial do desafio 04: https://www.hacklabglina.com/assets/video/desafios/desafio-04-br.mp4
- Guia de recursos fornecido para o desafio: 04-guia (1).md (mantido fora do repositório).
- Jornada de abertura de conta da Avenue: https://avenue.us/duvidas/qual-o-passo-a-passo-para-abertura-de-conta/
- Conta internacional da Schwab: https://international.schwab.com/content/how-to-open-international-account
- Verificação de endereço da Wise: https://wise.com/help/articles/2949804/how-does-wise-verify-my-address?origin=search-address
- ViaCEP, webservice público de consulta de CEP: https://viacep.com.br/
- Verificação de origem dos recursos da Revolut: https://help.revolut.com/help/profile-and-plan/profile-plan/verifying-identity/documents-for-the-source-of-funds-verification/

O comparativo dessas páginas é documental: não cobre toda a interface autenticada e não prova que recursos não descritos estejam ausentes em outros produtos.
