# SOLA | Bíblia & Teologia

Aplicativo (PWA) de estudo bíblico para celular e computador.

**Abrir o app:** https://solabiblia.net.br/
**iPhone:** abra no Safari → Compartilhar → Adicionar à Tela de Início. **Android:** Chrome → menu ⋮ → Instalar app.

## Abas
- **Início** — texto do dia, devocional, estudo sugerido, notas, leitura e sequência de dias de estudo.
- **Busca bíblica** — busca por palavra, expressão, raiz, referência ou foto; filtros, favoritos, histórico, comentários e pesquisa externa (Perplexity, Google, DuckDuckGo).
- **Texto do dia** — passagem diária (lista em `VOTD`), na tradução indicada.
- **Devocional** — série original de demonstração (`DEVOS`), com reflexão e aplicação.
- **Estudos BibleProject** — catálogo com links para a fonte oficial (`BP`). Não afiliado ao BibleProject.
- **Minhas notas** — anotações de cultos e estudos salvas no aparelho (`NotesStore`, preparado para sincronização via `SyncAdapter`).

## O que depende de integração futura
- Sincronização de notas entre aparelhos: implementar `SyncAdapter` com conta e banco de dados.
- Versões bíblicas com direitos autorais (ARA, NVI etc.): exigem licença.

## Versões incluídas (`/biblias`)
| Código | Versão | Licença |
|---|---|---|
| BLIVRE | Bíblia Livre | Bíblia Livre (BLIVRE), Copyright © Diego Santos, Mario Sérgio e Marco Teles. Licença Creative Commons Atribuição (CC BY) Brasil. Baseada na tradução de João Ferreira de Almeida (1819). Reprodução permitida desde que mencionados fonte e autores. |
| BLIVRETR | Bíblia Livre — Textus Receptus | Bíblia Livre (BLIVRE-TR), Copyright © Diego Santos, Mario Sérgio e Marco Teles. Licença Creative Commons Atribuição (CC BY) Brasil. |
| BPM | Bíblia Portuguesa Mundial | Domínio público. Tradução para o português baseada na World English Bible (eBible.org). |
| BLT | Bíblia Livre Para Todos (NT) | Copyright © 2022 Free Bible Ministry, Inc. Licença Creative Commons Atribuição-CompartilhaIgual 4.0 (CC BY-SA). Fonte: eBible.org. |
| TFT | Tradução para Tradutores (NT, explicativa) | Tradução de Ellis W. Deibler Jr. Licença Creative Commons Atribuição-CompartilhaIgual 4.0 (CC BY-SA). Fonte: eBible.org. Traz explicações entre colchetes e alternativas entre chaves. |
| KJV | King James Version (1769) | Domínio público. |
| ASV | American Standard Version (1901) | Domínio público. |
| WLC | Westminster Leningrad Codex (hebraico, AT) | Domínio público. |
| TR | Textus Receptus (grego, NT, 1550/1894) | Domínio público. |
| VULG | Vulgata Clementina (latim) | Domínio público. Livros deuterocanônicos não incluídos neste app. |
| RV1909 | Reina-Valera 1909 (espanhol) | Domínio público. |
| MARTIN | Bible David Martin 1744 (francês) | Domínio público. |
| ELB1905 | Elberfelder 1905 (alemão) | Domínio público. |
| SV | Statenvertaling (holandês) | Domínio público. Livros apócrifos não incluídos neste app. |
| SYNOD | Tradução Sinodal (russo) | Domínio público. Livros deuterocanônicos não incluídos neste app. |
| CUV | 和合本 Chinese Union Version 1919 (chinês tradicional) | Domínio público. |
| VAMVAS | Neophytos Vamvas 1850 (grego moderno) | Domínio público. |
| KAROLI | Károli revisada 1908 (húngaro) | Domínio público. |
| GDANSKA | Biblia Gdańska 1881 (polonês) | Domínio público. |
| SWE1917 | Bíblia sueca de 1917 | Domínio público. Livros apócrifos não incluídos neste app. |

Versões com direitos autorais (ARA, ARC, NAA, NVI, NVT, NTLH, NBV, O Livro) não são incluídas: o app abre o mesmo capítulo no YouVersion ou na Bíblia Online (`EXT_PT` em index.html).

Textos obtidos de [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases) (MIT), que os reúne a partir de eBible.org/CrossWire.
Versões como ARA, ARC, NVI, NAA e NTLH têm direitos autorais e só podem ser incluídas com licença das detentoras (SBB, Biblica etc.).

## Como adicionar uma versão
Gere `biblias/CODIGO.json` no formato `{ code, name, lang, dir, license, books: { GEN: [[v1, v2, …], …] } }` e acrescente a entrada em `biblias/index.json`.
Ao publicar uma nova versão do app, altere `CACHE` em `sw.js`.

## Notificações (push)
- No app: Estudos › Devocional › “Notificações e lembrete diário” (devocional no horário escolhido, versões novas, avisos). Sininho no alto = central de notificações.
- Servidor: rotas `/push/*` no Worker (`tradutor/worker.js`); configuração em `tradutor/LEIA-ME.md`, item 5.
- Versão nova é avisada sozinha ao mudar `APP_VERSION` (e `CACHE` no `sw.js`); o 1º item do `CHANGELOG` vira o texto da notificação.
- Aviso especial: `site/enviar-aviso.html`.

## Site, privacidade e termos

- Site: `site/index.html` → https://solabiblia.net.br/site/
- Política de privacidade: `site/privacidade.html` · Termos de uso: `site/termos.html`

## Devocionais mensais

Cada mês tem um arquivo `devocionais/AAAA-MM.json` com um devocional por dia (`title`, `ref`, `art`, `theme`, `reflection`, `story`, `close`, `application`) e a paleta do mês. Sem o arquivo, o app usa a coleção básica.

## Pendências (deixadas para depois)

| Item | Situação | O que falta |
|---|---|---|
| **Voz masculina natural** (locutor Antônio, CarPlay/Bluetooth) | **Concluído em 09/11/2026** | Worker `tradutor.rafael-ximenes-2010.workers.dev` com SPEECH_KEY, SPEECH_REGION e KV TR_CACHE. |
| **App na App Store** (iPhone, inclusive tela no CarPlay) | Não iniciado | Conta Apple Developer (US$ 99/ano), Mac ou compilação na nuvem, empacotamento (política de privacidade e termos já prontos em `site/`) do app, telas e textos da loja. |
| **Tradutor sem limite** (Microsoft Translator F0) | **Concluído em 09/11/2026** | Recurso `sola-tradutor` (Brazil South) com AZURE_KEY e AZURE_REGION no Worker; traduções guardadas no KV. |
| **Canal no Telegram** (t.me/solabiblia) | **Concluído em 09/11/2026** (chave do robô renovada em 14/11) | Worker confere a cada 15 min e posta uma vez por dia a partir das 5h; TG_TOKEN e TG_CHANNEL. |
| **Artigos para ler e ouvir** | **Concluído em 09/11/2026** | 48 artigos (3 por tema) em `artigos/sola.json`; rotação mensal conforme `artigos/REGRAS.md`, tarefa agendada todo dia 20. |
| Endereço próprio | Site pronto em `site/` | Registrar um domínio (ex.: `solabiblia.com.br` no Registro.br) e apontá-lo para o GitHub Pages. |
| Tradução revisada das confissões | Breve Catecismo, Heidelberg e Catecismo Maior prontos | Confissão de Westminster, Belga, Dort, Escocesa, Segunda Helvética e Batista de 1689 (hoje em tradução automática no app). |
| Devocionais de janeiro em diante | Novembro e dezembro prontos; calendário em `devocionais/series.json` | Escrever `devocionais/2027-01.json` (“Recomeços com Deus”) e os meses seguintes. |
| Estatísticas de uso | Código pronto | Conta GoatCounter e o código do site. |
| Canal de sugestões | Usando GitHub | E-mail ou WhatsApp do SOLA. |
| **App em espanhol e inglês** (Configurações › Idioma: Português / Español / English) | Pedido em 14/11/2026 — não iniciado | **Fase 1:** traduzir a interface inteira (menus, botões, avisos, notificações, sininho) com arquivo de textos por idioma; a Bíblia padrão muda junto (EN: KJV/ASV · ES: Reina-Valera 1909 — já no app). **Fase 2:** conteúdo — devocionais, artigos e comentários pelo tradutor do Worker (guardado no KV, uma vez por texto); catecismos com os textos oficiais em inglês/espanhol. Continuam em português: canais do Telegram/WhatsApp e páginas do site. |
| Envio automático no Canal do WhatsApp e aos VIPs às 5h15 | Envio manual pronto (`site/whatsapp.html`, agenda + VIPs) | Rotina diária precisa do Google Chrome com a extensão Claude no computador (o WhatsApp Web não abre no navegador do app Claude). |

## Idiomas (português, inglês e espanhol)

- Configurações › Idioma: Automático (segue o idioma do aparelho/navegador, com variações regionais; sem pt/en/es nas preferências, usa português), Português, English ou Español. A escolha fica salva e a troca vale na hora.
- Traduções centralizadas em `i18n/src/*.tsv` (português ⇥ inglês ⇥ espanhol; linhas `re:` são padrões com partes variáveis). Gere os catálogos com `python3 tools/i18n-build.py` → `i18n/en.json` e `i18n/es.json`. Texto ausente cai no português.
- `i18n/i18n.js` traduz a interface no próprio DOM e acompanha o que o app desenha depois. No código: `_t("texto em português", {var})` e `LOC()` para datas e números.
- A Bíblia acompanha o idioma (KJV em inglês, RV1909 em espanhol), mantendo livro e capítulo. Tradução automática de texto bíblico aparece sempre identificada como tal.

## Google Play (app Android a partir do PWA)
1. Crie a conta de desenvolvedor em https://play.google.com/console (taxa única de US$ 25; conta pessoal pede verificação de identidade e, para contas novas, um teste fechado com 12 testadores por 14 dias antes de publicar).
2. Em https://www.pwabuilder.com digite `https://solabiblia.net.br` › **Package for stores** › **Android** › Package ID `br.net.solabiblia.app`, nome `SOLA | Bíblia & Teologia`. Baixe o .zip e **guarde o arquivo `signing.keystore` e as senhas** (sem eles não dá para atualizar o app depois).
3. O .zip traz `assetlinks.json`: copie para `.well-known/assetlinks.json` neste repositório (prova à Google que o site é seu e tira a barra de endereço do app).
4. No Play Console: criar app › enviar o `.aab` › ficha da loja (ícone 512, imagem de destaque 1024×500, ao menos 2 capturas de tela do celular) › classificação de conteúdo › política de privacidade: https://solabiblia.net.br/site/privacidade.html.
5. Atualizações do conteúdo não precisam de nova versão na loja: o app Android abre o próprio site.

## Bíblia em 1 ano, link do versículo, sincronização e uso anônimo
- **Bíblia em 1 ano** (`BA` em index.html): 1.189 capítulos em 365 dias, ordem canônica ou cronológica (`BA.CRONO`). Progresso em `bibliaAno`.
- **Link do versículo**: `?v=JHN.15.5-7&t=BLIVRE` abre o leitor na passagem e convida a instalar.
- **Sincronização** (`Sync`): código secreto, rota `POST /sync` no Worker (um Durable Object por código). Sem e-mail e sem senha.
- **Uso anônimo** (`Uso`): rota `POST /stat` no Worker; resumo em `site/uso.html`.
- As rotas `/sync` e `/stat` só funcionam depois de publicar o `tradutor/worker.js` atualizado.

## Teste automático antes de publicar
- A cada envio ao `main`, o GitHub roda `tests/smoke.py`: abre o app num navegador de celular e confere Início, Bíblia, link do versículo, Busca, Planos/Bíblia em 1 ano, Ouvir (hinos e arranjos), Configurações, os 5 temas e as demais telas, além de qualquer erro de JavaScript.
- **Se algo falhar, o site não é atualizado**: o app no ar continua na versão anterior, que funcionava. O erro aparece em GitHub › Actions › “Publicar app no GitHub Pages”.
- Para rodar no computador: `pip install playwright` e `python3 tests/smoke.py`.

## Custos e cópias da sincronização
- `/uso` mostra o espaço da sincronização (soma dos cofres × 5, contando as 4 cópias semanais), com alerta em 70% e 90% de 1 GB (`LIM_SYNC_BYTES` muda o limite). Cada pessoa tem até 2 MB.
- Cada cofre guarda sozinho uma cópia por semana (as 4 últimas), antes de gravar mudanças. No app: Configurações › Sincronizar › Cópias semanais › Restaurar.
- Sem a voz natural (cota, internet ou servidor fora), o app lê com a voz do aparelho em vez de parar.

## Cache das traduções e teto diário da tradução automática
- Traduções novas ficam no SQLite dos Durable Objects (256 gavetas `trc:xx`, 100 mil gravações/dia no plano grátis), e não mais no KV (1.000 gravações/dia). As antigas continuam sendo lidas do KV.
- A tradução automática do GitHub (`lote`) tem teto de 40 mil caracteres por dia (`LIM_LOTE_DIA`); passando disso, o script para e continua no dia seguinte.
