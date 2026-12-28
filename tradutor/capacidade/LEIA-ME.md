# Pacote "100 celulares" (28/12/2026)

Prepara o SOLA para pelo menos 100 pessoas ao mesmo tempo sem pagar nada. Detalhes e números no doc
"SOLA para 100 pessoas ao mesmo tempo".

## O que muda
- **App (index.html, 3.94.0):** a checagem de versão lê o sw.js (6 KB) e só baixa o index.html (1,4 MB) quando há versão nova; o contador anônimo de telas envia a cada 2 minutos (antes 20 s) e ao sair do app.
- **Servidor (Worker tradutor):** vozes naturais novas ficam no SQLite do COTA (em partes de 1,5 MB) e não no KV; vozes antigas continuam sendo lidas do KV; limite de vozes novas por aparelho cai de 15 para 5 por dia; o contador grava só o que mudou; os alertas de limite são conferidos no máximo 1 vez por minuto (cada conferência lia a tabela do dia inteira).

## Como publicar o servidor
O tradutor/worker.js do repositório não é o publicado. Baixe o código publicado do Cloudflare e aplique as trocas:

    node tradutor/capacidade/aplicar.mjs worker-publicado.js > worker-novo.js

Cada troca precisa achar o trecho exatamente 1 vez; se o publicado mudou, nada é gerado. Testado em 28/12 contra o publicado de 27/12 20h38 (11 de 11 trechos encontrados). Depois de publicar, conferir em /uso que "pedidos" e "linhas" continuam normais e ouvir uma voz nova.

## Testes
    node tests/capacidade-versao.mjs
    node --no-warnings tradutor/capacidade/teste.mjs
