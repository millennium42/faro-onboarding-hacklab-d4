# Guia de uso da demonstração

Acesse a [demo Faro](https://faro-onboarding-hacklab-d4.onrender.com/). Use apenas os perfis e dados fictícios apresentados. A leitura de documentos e as verificações são simulações; a sessão do analista não tem autenticação de produção.

## Cadastro

1. Escolha **Primeiro investimento** para a jornada regular, **Já investe no exterior** para um comprovante ilegível ou **Renda internacional** para uma revisão com divergências.
2. Confirme o perfil e os dados de identidade. Cada campo explica seu propósito.
3. Na residência, digite o CEP de teste `01001-000`. O ViaCEP sugere o endereço; confira e complete número e complemento. Somente o CEP é enviado ao serviço externo.
4. Em **Documentos**, abra **Conferir leitura** para examinar os campos extraídos. Para o comprovante ilegível, use **Reenviar** para simular uma nova versão. Confirme a conferência dos documentos legíveis.
5. Leia o resumo, confirme seu entendimento e envie para verificação simulada. A tela informa as pendências e o que precisa de decisão humana.

## Painel do analista

Abra o painel pela tela inicial ou pelo resultado do cadastro. Selecione **Abrir análise** em um caso para examinar documentos, verificações, evidências fictícias e pendências. A busca aceita perguntas simples como “qual o endereço do cliente?” e consultas com CPF completo. A decisão exige justificativa e fica na trilha de auditoria da sessão.

O botão **Mostrar somente residência fiscal** demonstra uma resposta com atributo limitado; não é credencial assinada nem prova criptográfica. Para sair e apagar o workspace da sessão, use **Sair do perfil**.

## Instalação local

Com Python 3.10 ou superior, execute `python app.py` e abra `http://127.0.0.1:8765`. Encerre com Ctrl+C. O estado fica em memória e é apagado ao reiniciar. O [README](../README.md) contém comandos de teste e cenários de falha de rede.
