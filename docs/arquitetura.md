# Arquitetura do Faro

O Faro é uma demonstração com HTML, CSS e JavaScript no navegador e servidor Python da biblioteca padrão. Os dados e documentos são fictícios, mantidos na memória do processo. O serviço hospedado não constitui infraestrutura de produção para dados pessoais.

```mermaid
flowchart LR
    U[Pessoa usuária] --> B[Navegador: HTML, CSS e JavaScript]
    B -->|CEP, quando preenchido| V[ViaCEP]
    B -->|HTTPS e cookie de sessão| S[Servidor Python]
    S --> M[Workspaces e documentos fictícios em memória]
    S --> R[Validação e parecer por regras locais]
    A[Analista simulado] --> B
    R --> M
```

O navegador consulta o ViaCEP diretamente e permite corrigir o endereço. O servidor valida os dados, associa o caso ao workspace da sessão, simula leitura e classificação documental e registra verificações e decisões. Busca e parecer são determinísticos; fontes de risco e documentos são fictícios. A decisão final é humana na simulação.

```mermaid
sequenceDiagram
    actor Pessoa
    participant Navegador
    participant API as Servidor Python
    participant Analista as Analista simulado
    Pessoa->>Navegador: Preenche cadastro e confere documentos
    Navegador->>API: Salva dados e confirmação
    Pessoa->>Navegador: Confirma resumo e envia
    Navegador->>API: Solicita verificação simulada
    API-->>Navegador: Pendências ou revisão humana
    Analista->>API: Consulta caso e registra decisão
    API-->>Analista: Resultado e trilha da sessão
```

O processo usa memória volátil: reinício ou suspensão pode apagar sessões. O isolamento do workspace e as verificações existentes servem à demonstração; autenticação robusta, persistência, cofre seguro, OCR real e integrações regulatórias exigiriam projeto e validação específicos. O [guia de uso](guia-de-uso.md) descreve os cenários e o [README](../README.md) documenta rotas e execução.
