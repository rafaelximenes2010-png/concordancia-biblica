# Conta SOLA: entrar com e-mail e código (dez/2026)

Pedido do Rafael (27/12): o site do SOLA com todos os recursos do app, mas com usuário para entrar.
Decidido por ele: e-mail + código de 6 números, sem senha; o site pede a conta; o app instalado abre sem login
(conta opcional, para sincronizar); Google e Apple ficam para depois (se entrar Google, entra Apple também).

## O que muda
- **App (index.html):** tela de entrada `#contaGate` no navegador em solabiblia.net.br (não aparece no app instalado,
  no App Store/Google Play nem em localhost; `?entrar=1` mostra para testar). Cartão **Configurações › Conta SOLA**:
  entrar (opcional no app), sair e **excluir minha conta** (exigência da Apple e do Google). Entrar liga a sincronização
  que já existia (`Sync`): a conta guarda o código do cofre. Sair, no navegador, tira as notas daquele navegador.
- **Servidor (Worker tradutor):** rotas `/conta/codigo`, `/conta/entrar`, `/conta/eu`, `/conta/sair`, `/conta/apagar`
  (código em `conta.js`). Cada conta é um Durable Object COTA `conta:<hash do e-mail>`; nada vai para o KV.
- **Páginas legais (pt/en/es):** item 2C da privacidade e 3A dos termos.

## Envio do e-mail (escolha do Rafael antes de ligar)
Proposta: **Resend**, plano grátis: 3.000 e-mails por mês e 100 por dia, sem marca da Resend no e-mail.
O servidor para em 95 códigos por dia (`CONTA_MAX_DIA`) para não passar do grátis.
Alternativas: Brevo grátis (300/dia, mas põe "Sent with Brevo" no e-mail); Email Sending do Cloudflare
(só manda para qualquer endereço no Workers Paid, US$ 5/mês com 3.000 e-mails incluídos; ligar com `CONTA_CF = sim`).

Passos para ligar a Resend (a conta na Resend é do Rafael):
1. Criar a conta em resend.com e adicionar o domínio `solabiblia.net.br` (região São Paulo, se houver).
2. Pôr no DNS do Cloudflare os registros que a Resend mostrar (DKIM e SPF de um subdomínio de envio; não mexem no e-mail que já recebe).
3. Criar uma API key com permissão só de envio e guardar no Worker como Secret `RESEND_KEY`.

## Como publicar o servidor
O tradutor/worker.js do repositório não é o publicado. Baixe o publicado do Cloudflare e aplique as trocas:

    node tradutor/conta/aplicar.mjs worker-publicado.js > worker-novo.js

Cada troca precisa achar o trecho exatamente 1 vez. Testado em 28/12 contra o publicado (4 de 4 trechos encontrados, nenhum nome repetido).
Publicar o servidor antes do app: sem `RESEND_KEY`, `/conta/codigo` responde "sem-envio" e a tela avisa que não conseguiu enviar.

## Testes
    node --no-warnings tradutor/conta/teste.mjs     # servidor (simulador com SQLite do Node)
    python3 tests/smoke.py                          # app no navegador, inclusive a tela de entrada (?entrar=1)
