# Faro — pacote de submissão Hacklab Glina 2026

Rascunho de conteúdo e checklist para a página “Meu projeto”. Os links da demo e do repositório já estão públicos e foram conferidos; pitch/slides, formulário e selo de envio ainda dependem da equipe na Plataforma.

## Campos da página do projeto

**Nome:** Faro — onboarding internacional com clareza

**Desafio:** D-4 — Onboarding em 5 minutos

**Resumo:** Faro transforma o cadastro para investimento internacional em cinco etapas curtas, com motivo junto a cada informação, validação dos campos e conferência pela própria pessoa da leitura simulada dos documentos. Ela vê o que foi verificado automaticamente, o que falta e quando uma pessoa analista precisa decidir. Três perfis fictícios demonstram a jornada regular, um comprovante ilegível com reenvio e um alerta de possível homonímia em fontes sintéticas, com aprovação ou recusa humana justificada e auditada. No painel, uma demonstração opcional responde apenas ao atributo de residência fiscal e mostra quais campos não foram incluídos naquela resposta, sem alegar assinatura criptográfica. A demonstração usa dados e documentos fictícios, sem leitura automática de produção ou decisão financeira; para sugerir endereço, o navegador envia somente o CEP ao ViaCEP.

**Demo pública:** https://faro-onboarding-hacklab-d4.onrender.com/

**Repositório público:** https://github.com/millennium42/faro-onboarding-hacklab-d4

**Vídeo pitch de até 3 min ou slides:** `PREENCHER — URL pública ou não listada; nunca privada`

## Detalhes técnicos

- **Como testar localmente:** Python 3.10 ou mais recente; execute `python app.py` e abra `http://127.0.0.1:8765`. Para os testes automatizados, execute `python -B -m unittest discover -s tests -v` e `node --test tests/test_app_js.cjs`.
- **Tecnologias:** Python e biblioteca padrão no servidor; HTML, CSS e JavaScript sem framework ou dependências externas.
- **Interface do analista:** a página inicial mostra os três casos e indicadores; cada caso abre detalhes, documentos, evidências e decisão humana em um modal. A busca do cofre carrega resultados depois de uma pergunta, e Esc ou o botão Fechar retorna o foco ao caso.
- **Perfis de demonstração:** TESTE-001 percorre o caminho regular; TESTE-002 demonstra comprovante ilegível, reenvio e histórico; TESTE-003 reúne documento vencido, país divergente e possível homonímia em um cenário fictício, com links de evidência, pedido de nova versão e decisão humana.
- **Verificações:** CPF, CEP, data e campos obrigatórios; comparação simulada de identidade, endereço, residência fiscal e origem dos recursos; isolamento dos envios por workspace do navegador, compartilhado ao alternar entre cadastro e analista e removido ao sair ou expirar; confirmação da leitura antes do envio; checagens demonstrativas de papel na API, com sessão de analista selecionável e sem autenticação real; rota de divulgação seletiva que rejeita sessão de investidor, permite somente residência fiscal e não devolve os outros atributos; justificativa obrigatória, resultado humano explícito e trilha de auditoria com o parecer e os registros sintéticos usados como evidência.
- **Dados e serviços:** perfis, documentos e verificações de identidade são fictícios. Não há upload ou armazenamento de arquivo real, autenticação de produção, leitura automática real ou abertura de conta. A única consulta externa é ao ViaCEP, com os dígitos do CEP para sugerir endereço; não use CEP pessoal nesta demonstração, pois o valor e o endereço sugerido podem aparecer no painel de analista simulado.
- **Componentes e licenças:** nenhum pacote, fonte, imagem ou biblioteca de terceiros foi incorporado; o servidor usa apenas a biblioteca padrão do Python.
- **Uso de IA:** OpenAI Codex foi usado para revisar e alterar código, preparar testes automatizados e documentação. O parecer do produto é determinístico e usa apenas registros locais inventados para a demonstração; nenhum serviço de IA ou fonte externa de identidade, sanções ou notícias é consultado. O ViaCEP é usado somente para sugerir o endereço a partir do CEP digitado. O código e o material ainda devem ser revisados pelo responsável antes da submissão.

## Perfis fictícios e hipóteses de abandono

Os perfis abaixo são cenários de demonstração, não personas pesquisadas:

| Perfil | Situação | O que a demonstração permite conferir |
| --- | --- | --- |
| **TESTE-001 — Primeiro investimento** | Dados fictícios compatíveis | Jornada regular, confirmação da leitura e encaminhamento para decisão humana. |
| **TESTE-002 — Já investe no exterior** | Comprovante de residência cortado | Explicação da falha, reenvio simulado e preservação do histórico. |
| **TESTE-003 — Renda internacional** | País divergente, declaração fiscal vencida e possível homonímia | Checklist de validade, evidência sintética com ressalva de homonímia e decisão final humana. |

Hipóteses a validar com pessoas iniciantes: repetição de dados e documentos torna o cadastro cansativo; pedidos sem motivo claro geram desconfiança; termos financeiros ou em outro idioma dificultam entender o consentimento; e uma pendência sem orientação de correção faz a pessoa desistir por medo de perder o que já preencheu. São hipóteses derivadas do enunciado, não resultados de pesquisa.

### Protocolo de validação pendente

Convidar cinco pessoas que nunca investiram fora do Brasil. Iniciar o servidor com `FARO_USABILITY_TEST_MODE=1` para deixar vazios os campos de TESTE-001; os documentos OCR continuam sendo dados fictícios. Dar à pessoa este cartão fictício para preencher: Marina Exemplo; marina.teste001@example.com; CPF 529.982.247-25; nascimento 12/04/1990; residência fiscal Brasil; Rua das Amostras, 100; CEP 12345-678; origem Salário; experiência Estou começando. O CEP da ficha é intencionalmente inexistente para observar a mensagem de falha e o preenchimento manual; a sugestão automática pode ser conferida separadamente com o CEP válido de demonstração 01001-000. Cronometrar do início ao envio e anotar conclusão, erros, pedidos de ajuda e dúvidas, sem coletar documentos reais ou gravar dados pessoais. Depois, conferir quatro pontos: por que os documentos foram pedidos; o que a pessoa autoriza ao confirmar o resumo; o que ela não está assinando; e quando uma pessoa analista decide. O sucesso individual é concluir em até cinco minutos e explicar corretamente os quatro pontos, sem ajuda. Reiniciar o servidor entre participantes: as submissões são mantidas em memória e o perfil regular volta ao estado inicial após reinício.

Em separado, usar o perfil TESTE-002 para observar se a pessoa entende que o comprovante está ilegível, identifica como corrigir e consegue reenviar sem perder o restante do cadastro. Perguntar em que momento pensaria em parar e por quê; isso testa a hipótese de abandono em uma exceção sem somar esse exercício ao tempo do fluxo regular. Relatar os resultados brutos dos cinco participantes; uma amostra pequena orienta ajustes, mas não prova redução de abandono. **Este teste ainda não foi realizado.**

#### Ficha de registro sem dados pessoais

Use somente IDs anônimos P1–P5. Registre o tempo e o que foi observado, sem nomes, contatos, gravações, documentos ou outros dados reais.

| ID | Tempo até envio | Até 5 min | Sem ajuda | Compreensão (0–4) | Dúvidas, erros ou pedidos de ajuda |
| --- | --- | --- | --- | --- | --- |
| P1 |  |  |  |  |  |
| P2 |  |  |  |  |  |
| P3 |  |  |  |  |  |
| P4 |  |  |  |  |  |
| P5 |  |  |  |  |  |

Para o exercício separado de TESTE-002, use os mesmos IDs e anote: entendeu o motivo da ilegibilidade, soube como corrigir, reenviou sem perder os demais dados e em que ponto pensou em desistir. Não transforme cinco observações em alegação de redução percentual do abandono.

## Roteiro de pitch (aprox. 2 min 30 s)

**0:00–0:20 — Problema**

“O desafio informa que metade dos cadastros para no meio. Ainda precisamos validar quanto disso vem da falta de clareza. Remover controles também cria risco. Nosso desafio é reduzir atrito sem perder verificação.”

**0:20–0:45 — Solução**

“Faro organiza esse processo em cinco etapas. Cada campo explica seu motivo. O progresso e o tempo decorrido ficam visíveis. Antes do envio, a pessoa confere o que foi lido e entende o que o sistema verifica e o que precisa de um analista.”

**0:45–1:25 — Caminho regular**

“No perfil de primeiro investimento, escolho uma experiência fictícia. CPF, CEP e data passam por validações no servidor; nenhuma consulta externa é simulada como se fosse real. Na etapa de documentos, vejo classificação e campos extraídos, confirmo a leitura e reviso, em português, o que estou autorizando. O envio não aprova uma conta: ele encaminha o caso para decisão humana.”

**1:25–2:05 — Exceções e controle**

“Agora escolho o perfil com comprovante ilegível. A mensagem explica o que falhou e permite simular um novo documento sem apagar o restante do cadastro; o histórico preserva a tentativa anterior e a leitura automática de demonstração mostra os campos relidos. No terceiro perfil, a validade vencida aparece no checklist e a diferença entre residência declarada e documento segue para análise humana.”

**2:05–2:30 — Painel e impacto**

“No painel, o analista pesquisa os documentos em português, confere extrações, validade e pendências, e registra uma revisão simulada. Faro demonstra como explicar cada pedido e manter o controle visível para os dois lados. Nossa meta é que uma pessoa iniciante conclua em até cinco minutos e saiba o que confirmou. A demonstração usa apenas dados fictícios; medir esse tempo com usuários iniciantes é a próxima validação.”

## Mapa de evidências para a banca

| Critério | O que mostrar | Evidência e limite atual |
| --- | --- | --- |
| Impacto | Menos abandono com pedidos compreensíveis e recuperação sem perder dados | Hipótese alinhada ao problema do desafio; ainda não há estudo de tempo ou abandono com participantes. |
| Criatividade | Motivo contextual, leitura confirmada, parecer rastreável, decisão humana explícita e resposta com divulgação seletiva simulada | Além do benchmark documental de páginas oficiais listado no README, o painel liga evidências a registros sintéticos, expõe limites e exige motivo para aprovar ou recusar. A resposta de atributo retorna apenas o país fiscal solicitado; a rota recusa CPF e outros atributos e a interface informa que não há assinatura criptográfica. Busca e parecer são determinísticos; não há consulta real a listas de risco nem modelo/agente em produção. A única consulta externa é o ViaCEP para sugerir endereço. Isso demonstra uma abordagem explicável e uma aplicação limitada de minimização de dados, mas não prova novidade de mercado nem superioridade. |
| Validação | Caminho regular, validações, isolamento de workspace, reenvio, divergências, revisão humana e falha de resposta | Na revisão de 04/12/2026 passaram 27/27 testes Python, 30/30 JavaScript, `python -B -m py_compile app.py`, `node --check app.js` e `git diff --check`. No navegador público, testei CEP válido com autopreenchimento, CEP inexistente com preservação do endereço, cadastro fictício, modal de análise por Esc, retorno ao cadastro e viewports de 1280, 375 e 320 px sem overflow horizontal. No Chrome local, o novo resumo documental abriu os campos completos no modal, Esc fechou e devolveu o foco ao botão de origem, e 375 px não teve overflow horizontal. Regressões cobrem isolamento e limpeza do workspace, cookie `Secure` atrás de HTTPS e erro recuperável ao falhar o encerramento. Faltam estudo com iniciantes e teste com leitor de tela; OCR e fontes continuam simulados. |
| Relevância | Jornada completa em cinco etapas e três perfis: um regular e dois de exceção | Demo pública sem login conferida no deploy do código `164ae3d`, em 04/12/2026. A aderência funcional está demonstrada, mas a facilidade de uso para iniciantes ainda não foi observada; estimativa interna: 19/20. |
| Apresentação | Contar problema → solução → exceção → decisão humana | Roteiro acima; gravar ou criar slides e testar o link público antes do prazo. |

**Auditoria interna dos quatro critérios de produto (não oficial): 63/80 — Impacto 11/20, Criatividade 14/20, Validação 19/20 e Relevância 19/20.** A nota máxima não está demonstrada: faltam observações com iniciantes para sustentar impacto, compreensão e facilidade de uso; uma comparação mais ampla também seria necessária para sustentar novidade. A Apresentação fica fora desta auditoria porque será preparada por uma pessoa, como definido pela equipe.

### Benchmark documental público — 04/12/2026

| Fonte oficial | O que a página pública documenta | Implicação para Faro |
| --- | --- | --- |
| [Avenue: passo a passo de abertura](https://avenue.us/duvidas/qual-o-passo-a-passo-para-abertura-de-conta/) | Etapas de acesso e contato, dados pessoais e financeiros, documentação, revisão e validação automática; documentos adicionais podem ser pedidos após a análise. | Reforça a necessidade de explicar as etapas e indicar como responder a uma solicitação documental. |
| [Charles Schwab: abertura de conta internacional](https://international.schwab.com/content/how-to-open-international-account) | Estimativa publicada de 15–20 minutos, documentos de identidade e residência, perguntas regulatórias, envio de documentos e revisão que pode levar de 3 dias a 2 semanas. | Dá contexto público para a meta de cinco minutos e para mostrar o estado da revisão; os contextos e requisitos não são diretamente equivalentes. |
| [Wise: verificação de endereço](https://wise.com/help/articles/2949804/how-do-i-verify-my-address?origin=search-address) | Requisitos de nome, endereço, data e emissor; tipos aceitos e não aceitos; motivos comuns de rejeição e prazo indicado de até 2 dias úteis. | Sustenta mensagens específicas de correção e reenvio, em vez de um erro genérico. |

O benchmark cobre apenas páginas públicas consultadas, não jornadas autenticadas, funcionalidades não documentadas nem testes comparativos. Ele ajuda a justificar a escolha de tornar motivos, pendências e revisão visíveis, mas não prova novidade ou superioridade de Faro; por isso, a estimativa interna de Criatividade permanece em 14/20.

**Conferência pública de 04/12/2026, código `164ae3d`:** no fluxo de TESTE-001 usei o CEP válido `01001-000`, e o campo Endereço foi preenchido automaticamente com “Praça da Sé, Sé, São Paulo - SP”. Depois, com o CEP indisponível `12345-678`, a interface explicou o erro e preservou o endereço manual. A ficha fictícia completou o envio, apareceu “Em revisão humana” no painel, abriu no modal de análise e voltou ao cadastro com o estado preservado. Pressionar Esc fechou o modal e devolveu o foco ao botão do caso. Em 1280 px, a página ocupou 1265 px; em 375 e 320 px, o documento mediu 360 e 305 px; em todos os viewports `scrollWidth == clientWidth`. Encerrei a sessão de teste ao final para remover a submissão fictícia.

**Atualização técnica anterior de 03/12/2026:** após corrigir a invalidação de autosave entre perfis, substituir `alert()` por avisos inline e preservar a decisão registrada após falha de recarga, além de permitir repetir com segurança a conclusão do analista, a suíte passou com 13 testes Python e 9 JavaScript. Dois percursos automatizados de TESTE-001 chegaram à revisão humana pendente em 00:19 e 00:51, tempos que não representam participantes. Com a API indisponível, atualizar status e buscar no cofre apresentaram instruções locais de nova tentativa; a porta 8765 terminou sem listener. O estudo com pessoas, a validação com leitor de tela e um E2E sob latência real continuam pendentes.

**Rodada adicional de 03/12/2026:** o painel agora apresenta parecer determinístico com links internos para fontes fictícias, mostra o que não foi possível verificar e exige justificativa para aprovação ou recusa humana. A trilha guarda ator simulado, data/hora UTC, motivo, nível sugerido e IDs dos registros sintéticos consultados; repetir a mesma decisão é idempotente. No Chrome, a jornada automatizada regular chegou à revisão em 00:25 e uma recusa simulada apareceu no perfil do analista e na trilha — isso continua sendo evidência técnica, não pesquisa com usuários. Inspecionei o layout em 320 e 375 px: depois de remover uma largura mínima global que criava overflow, a largura do documento coincidiu com a área visível nos dois tamanhos.

**Rodada técnica anterior de concorrência, auditoria e mensagens:** 16/16 testes Python e 13/13 JavaScript passaram naquela versão. O painel mantém o timestamp UTC com microssegundos; retries repetidos de solicitação de documento não duplicam eventos, e o snapshot é copiado sob trava. Autosaves antigos com falha não marcam o perfil seguinte como inválido; nomes de ações da trilha aparecem em português; e a falha ao abrir a demonstração dá uma instrução contextual sem afirmar que há dados salvos. A inspeção de interface anterior percorreu o onboarding fictício até o envio em 00:15 no cronômetro técnico, depois confirmou recusa e trilha com justificativa e fontes. Esse tempo não vem de participantes e não comprova a meta de cinco minutos.

## Checklist obrigatório de submissão

**Complemento técnico da busca:** a API agora recusa fragmentos numéricos isolados de 1 a 10 dígitos (`529`, `Marina 529`, `12345`) com HTTP 422 e orientação para usar CPF completo ou escrever “CEP”. No Chrome, `529` exibiu o aviso e limpou os resultados anteriores; `Rua das Amostras, 100` retornou só o comprovante; `TESTE-00` mostrou que o ID está incompleto, enquanto `TESTE-001` retornou somente os cinco documentos do perfil; `CEP 12345-678` retornou apenas o comprovante e o CPF completo, apenas a identidade. O filtro preserva o foco no campo. Após os novos casos, as suítes completas passaram com 23/23 testes Python e 16/16 JavaScript, e `node --check app.js` passou. A porta 8765 foi encerrada após a conferência.

**Revisão manual de teclado e campos, 04/12/2026:** no Chrome local, os passos do onboarding, confirmação documental, consentimento, painel do analista e busca foram alcançáveis por teclado. CPF inválido recebeu `aria-invalid="true"`, erro associado por `aria-describedby` e foco preservado; sem marcar o consentimento, a mensagem apareceu e o foco foi para o checkbox. A busca “qual o endereço da Marina?” retornou um documento e manteve o foco no campo. Uma captura estreita (~304 px) mostrou busca empilhada e foco visível, sem corte aparente. Após essa revisão, o indicador separa a estimativa total de até cinco minutos do tempo decorrido e informa: “Estimativa inicial; ainda não validada com iniciantes.” Dados fictícios; não é teste de leitor de tela nem com participantes, e não mede sucesso em cinco minutos.

**Revalidação responsiva, 04/12/2026:** no navegador local, configurei viewports de 1139×900 e 375×812. Em desktop, o documento mediu 1124 px na largura útil e os três cartões ficaram dentro dela; em celular, mediu 360 px e cada cartão ficou entre x=12 e x=348 em uma coluna. No onboarding, a nova legenda ocupou 1018 px por 21 px em desktop e 296 px por 43 px no celular, onde quebrou em duas linhas. Em ambos, documentElement.scrollWidth == clientWidth. A captura anterior que parecia cortar a terceira ficha foi truncada na apresentação da ferramenta; não reproduziu overflow no site e nenhum CSS precisou mudar.

**Perda da resposta após o commit no navegador, 04/12/2026:** pelo Chrome em `http://127.0.0.1:8766`, completei TESTE-001 com os dados fictícios pré-preenchidos e confirmei os documentos e o resumo. O proxy recebeu HTTP 200 do endpoint `/api/verification/run`, fechou a conexão antes de responder e registrou `drop-after-commit: upstream_status=200`; a página exibiu “Não foi possível concluir agora. Tente novamente.” e manteve o consentimento marcado. Ao repetir a ação, o navegador mostrou “Seu cadastro está em análise”, com checagens automáticas concluídas e decisão humana pendente. Isso confirma recuperação de uma resposta perdida depois do commit e combina a interface com a API real; não injetei latência prolongada nem perda durante outras etapas. Os servidores e a porta local foram encerrados após o exercício. Instruções e proxy local estão no README e em `tests/manual_network_fault_proxy.py`.

**Perda da resposta de reenvio, 04/12/2026:** com TESTE-002 em `http://127.0.0.1:8766`, o proxy descartou a resposta HTTP 200 após aceitar `/api/documents/resend`. A interface consultou o perfil persistido na sessão, retornou à etapa de documentos e mostrou o arquivo fictício v2 com campos relidos para conferência. O teste cobre a resposta perdida após o commit; não usa arquivo real nem OCR real.

**Resposta de verificação atrasada, 04/12/2026:** no Chrome, repeti TESTE-001 por `http://127.0.0.1:8766` com o proxy em `--delay-ms 5000`. O registro `delay-after-commit: upstream_status=200 path=/api/verification/run delay_ms=5000` confirma que o servidor já havia aceitado o envio antes de o proxy esperar cinco segundos. Durante a espera, a página anunciou “Enviando para verificação…” e manteve desabilitado “Enviar para verificação simulada”; depois mostrou “Seu cadastro está em análise” com decisão humana pendente. O atraso foi injetado somente nessa resposta, não em todas as chamadas nem em serviços reais. Encerrei app e proxy e confirmei as portas 8765 e 8766 livres.

**Divulgação seletiva simulada, 04/12/2026:** o painel oferece a pergunta opcional “Mostrar somente residência fiscal”. Para TESTE-001, o POST autenticado pelo papel analista retorna apenas o país declarado (“Brasil”), os nomes dos atributos não incluídos naquela resposta e uma declaração explícita de que não há assinatura criptográfica nem emissor verificado. A rota rejeita papéis de investidor e atributos fora da lista permitida; os testes verificam que CPF não é aceito. No Chrome, a resposta apareceu em região `aria-live="polite"`; no viewport de 1280 px, `scrollWidth` do documento foi igual a `clientWidth` (1265 px) e a seção coube no painel. A ficha completa continua separada e disponível ao analista, então esta é uma demonstração de formato e minimização da resposta, não uma barreira de acesso, credencial verificável ou proteção de produção.

**CEP e modal documental na versão local, 04/12/2026:** ao completar `01001-000`, o Chrome recebeu a sugestão “Praça da Sé, Sé, São Paulo - SP”. No passo 4, os cartões ficaram resumidos; “Conferir leitura” mostrou campos, validade e nome do arquivo. Esc fechou o diálogo e retornou o foco ao cartão. Em 375×812, o documento mediu 360 px de largura, igual ao `clientWidth`; o modal permaneceu dentro da janela. Foram usados somente os dados fictícios do cenário.

- [ ] O desafio D-4 está selecionado na composição definitiva da Equipe e a equipe tem de 1 a 4 participantes.
- [x] Link para repositório público incluído e testado sem login.
- [x] Link da demo HTTPS incluído; abre no navegador, começa pelo seletor de perfis fictícios e não pede conta, dados pessoais, download ou instalação.
- [ ] Link público ou não listado do vídeo pitch de até 3 minutos, ou link dos slides; testar em janela anônima.
- [ ] Nome, resumo, demo, pitch/slides, repositório, detalhes técnicos e declaração de uso de IA preenchidos na Plataforma.
- [ ] Links permanecem públicos e funcionais até a divulgação do resultado.
- [ ] A Plataforma mostra o selo “Projeto enviado” antes do encerramento em **4 de dezembro de 2026, às 23h59 (horário de Brasília)**.
- [ ] Confirmar se alguém da Equipe fez o check-in ao vivo em 27 de novembro. A bonificação de 10 pontos só se aplica se a composição definitiva incluir essa pessoa; assistir à gravação não vale.
- [ ] O responsável confirmou que a solução não foi submetida anteriormente a outro concurso ou contrato e revisou os termos da ferramenta de IA em relação à licença/cessão prevista no edital.

## Direitos da solução

O edital prevê cessão exclusiva e definitiva dos direitos patrimoniais da solução à GLINA e empresas do grupo para equipes nas três primeiras colocações; para as demais, prevê licença gratuita, mundial, irrevogável e por prazo indeterminado. O repositório público exigido pode permanecer aberto até a divulgação do resultado, e a GLINA poderá solicitar que uma solução premiada seja tornada privada ou transferida. Cada integrante aceita individualmente essas condições. A Equipe deve ler e decidir se aceita esse regime antes de submeter.

## Fontes do edital

Edital nº 01/2026, versão 2, de 30/11/2026: itens 9.2–9.6, 12.1–12.5, 13.1–13.8; Anexo I, D-4; Anexo III.
