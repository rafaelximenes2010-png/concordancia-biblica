# SOLA nas lojas (App Store e Google Play)

Preparado em 27/12/2026 para o SOLA 3.92.0. Nada foi enviado às lojas e nenhuma conta foi criada.

## O que tem aqui
| Pasta | O que é |
|---|---|
| `ios/` | Projeto do app para iPhone e iPad (Capacitor 9). Abre https://solabiblia.net.br dentro do app, com lembrete diário por notificação local, áudio com a tela bloqueada, tela off-line em pt/en/es e manifesto de privacidade. ID: `br.net.solabiblia.app`. |
| `android/projeto/` | Projeto do app Android (Trusted Web Activity, gerado com Bubblewrap 1.28.1), target API 36. Roda o site no Chrome de verdade: notificações, off-line e tudo mais funcionam como no site. |
| `android/twa-manifest.json` | Configuração do Bubblewrap, para gerar o projeto de novo se precisar. |
| `android/assetlinks.modelo.json` | Modelo do arquivo que prova ao Google que o site é seu. |
| `assets/` | Ícone iOS 1024, ícone Play 512, imagem de destaque Play 1024×500 e capturas em pt, en e es (iPhone, iPad e Android). |
| `fichas/fichas-lojas.md` | Nome, subtítulo, descrições e palavras-chave em português, inglês e espanhol. |
| `fichas/privacidade-lojas.md` | Respostas prontas para a privacidade da Apple e a Segurança dos dados do Google, classificação etária e notas para a revisão da Apple. |

O arquivo `nativo.js` (na raiz do site, desde a 3.92.0) adapta o site quando ele roda dentro dos apps: esconde o convite "instale o app", esconde a área do administrador e, no iPhone, troca as notificações web pelo lembrete local.

O fluxo `.github/workflows/lojas-build.yml` compila os dois projetos (sem assinar) a cada envio para o ramo `lojas`.

## Passo a passo: App Store (iPhone e iPad)
1. Criar a conta no Apple Developer Program (US$ 99 por ano) como pessoa física, com o seu Apple ID e verificação de identidade.
2. Em um Mac com Xcode 26 ou mais novo (exigido desde 28/04/2026): `cd lojas/ios && npm ci && npx cap sync ios` (precisa de Node 24) e abrir `ios/App/App.xcodeproj`.
   Sem Mac: serviços de compilação na nuvem (Codemagic, Ionic Appflow ou GitHub Actions com macOS) fazem a mesma coisa, com o seu certificado.
3. No Xcode: Signing & Capabilities › escolher o seu Team; Product › Archive › Distribute App › App Store Connect.
4. No App Store Connect: criar o app (nome, idioma principal Português (Brasil), ID `br.net.solabiblia.app`), preencher a ficha (fichas/fichas-lojas.md), capturas (assets/capturas), privacidade (fichas/privacidade-lojas.md), classificação etária, preço grátis, países, e o campo de status de "trader" da União Europeia.
5. Testar com o TestFlight no seu iPhone e enviar para revisão.

## Passo a passo: Google Play
1. Criar a conta no Play Console (US$ 25, uma vez) como pessoa física, com verificação de identidade.
2. Gerar a chave de envio e o pacote. Opção simples: PWABuilder (https://www.pwabuilder.com › solabiblia.net.br › Android › ID `br.net.solabiblia.app`). Opção pelo projeto daqui: `npx @bubblewrap/cli build` na pasta `lojas/android` (pede para criar `sola-upload.keystore`). Guarde a chave e as senhas fora do repositório: sem elas não dá para atualizar o app.
3. Play Console: criar o app, ativar a Assinatura de apps do Google Play, enviar o `.aab` para um teste fechado.
4. Conta pessoal criada depois de 13/11/2023: teste fechado com pelo menos 12 testadores por 14 dias seguidos antes de pedir acesso à produção.
5. Copiar a impressão SHA-256 em Configuração › Integridade do app › Certificado da chave de assinatura do app para `assetlinks.modelo.json`, salvar como `.well-known/assetlinks.json` na raiz do site e publicar. Sem isso o app abre com a barra de endereço do Chrome.
6. Ficha da loja, Segurança dos dados, classificação de conteúdo, público-alvo, países e enviar para revisão.

## Só você pode fazer
- Criar as duas contas de desenvolvedor, pagar as taxas e aceitar os contratos das lojas.
- Assinar os apps (certificado da Apple e chave de envio do Google) e guardar essas chaves.
- Preencher e confirmar as declarações das lojas (privacidade, classificação etária, status de trader na UE, público-alvo) e enviar para revisão.
- Revisar os textos legais. Eles são modelos e não substituem a revisão de um advogado.
- Confirmar que o e-mail contato@solabiblia.net.br recebe mensagens (as lojas e a LGPD exigem um contato que funcione).

## Riscos na revisão
1. **Apple 4.2 (funcionalidade mínima):** apps que só abrem um site podem ser recusados. A favor do SOLA: conteúdo grande e próprio, lembrete local, áudio com tela bloqueada, uso off-line e compartilhamento. Se recusar, o caminho é pôr o app inteiro dentro do pacote e acrescentar mais recursos nativos (widget do Texto do dia, por exemplo).
2. **Apple 5.2.3 (áudio de terceiros):** as rádios ficam no app do iPhone (decidido em 28/12: as transmissões são abertas ao público). A Apple ainda pode pedir prova de que o app pode tocar essas transmissões; vale ter à mão o link oficial de cada emissora ou a permissão delas.
3. **Saltério da IPR Recife:** aprovado pela igreja (confirmado em 28/12). Guarde a autorização para o caso de a loja pedir.
4. **Novo Cântico e versões da SBB:** o app só tem os títulos do Novo Cântico e não tem ARA/NAA. Os pedidos de licença seguem sem resposta.
5. **Nome "SOLA":** pode já existir na App Store; o nome completo "SOLA: Bíblia e Teologia" diminui o risco.

## Alcance mundial
- **Países:** liberar todos, menos a China continental (a Apple exige licença do governo chinês e apps de Bíblia foram retirados de lá; o Google Play não funciona na China).
- **União Europeia:** na Apple, declarar o status de trader (como app grátis de pessoa física, você pode se declarar "não trader"; a decisão é sua). A política já cobre o GDPR.
- **Já pronto:** interface em português, inglês e espanhol, com idioma automático; Bíblia padrão por idioma (KJV, RV1909); política e termos nos três idiomas.
- **Falta para uso internacional:**
  - Conteúdo diário (Especial de Virada, parte dos devocionais, editoriais e notícias) ainda aparece em português ou depende da tradução automática.
  - Alguns rótulos da interface sem tradução (exemplo: "Avisos" no topo).
  - Versões modernas livres em inglês (por exemplo a World English Bible, em domínio público) e, se houver uma com licença livre, em espanhol, para quem não lê a linguagem de 1769/1909.
  - Página de créditos só em português.
  - Rádios e Spotify com programação brasileira e americana; vale ter opções em espanhol.
  - Datas e horas já seguem o idioma do aparelho; o devocional do dia muda à meia-noite do aparelho.
