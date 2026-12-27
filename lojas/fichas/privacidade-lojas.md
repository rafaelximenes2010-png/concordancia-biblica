# Respostas de privacidade para as lojas (rascunho)

Baseado no código do SOLA em 27/12/2026 (versão 3.92.0). Se o app ganhar função nova que envie dados, revise.

## App Store Connect › Privacidade do app ("Nutrition Label")
- **Rastreamento (tracking):** Não. O app não usa identificador de publicidade e não pede permissão de rastreamento (ATT não é necessário).
- **Dados coletados, não vinculados à identidade do usuário:**
  - Identificadores › ID do dispositivo (número aleatório criado pelo app): Análises; Funcionalidade do app (limite diário de traduções).
  - Uso › Interação com o produto (telas abertas): Análises. Pode ser desligado pelo usuário.
  - Conteúdo do usuário › Outro conteúdo do usuário (notas, grifos, favoritos): Funcionalidade do app. Só se o usuário ligar a sincronização.
  - Informações de contato › E-mail: Funcionalidade do app. Só se o usuário ligar "usar meu e-mail para mais traduções" (vai ao MyMemory).
- **Não coletados:** localização, contatos, fotos (lidas só no aparelho), áudio (o reconhecimento de voz é do sistema), saúde, financeiro, histórico de navegação, diagnóstico.
- O arquivo lojas/ios/ios/App/App/PrivacyInfo.xcprivacy já declara isso.

## Google Play Console › Segurança dos dados ("Data safety")
- **O app coleta ou compartilha dados?** Sim.
- **Todos os dados são criptografados em trânsito?** Sim (HTTPS).
- **Os usuários podem pedir a exclusão?** Sim: Configurações › Sincronizar › Apagar meus dados da nuvem, ou e-mail contato@solabiblia.net.br.
- **Contas:** o app não permite criar conta (pergunta sobre exclusão de conta: não se aplica).
- **Tipos:**
  - Atividade no app › Interações no app: coletado, não compartilhado, opcional, finalidade Análise.
  - Dispositivo ou outros IDs: coletado, não compartilhado, obrigatório, finalidades Análise e Funcionalidade do app (limite contra abuso).
  - Atividade no app › Outro conteúdo gerado pelo usuário: coletado, não compartilhado, opcional, Funcionalidade do app (sincronização).
  - Informações pessoais › Endereço de e-mail: compartilhado (MyMemory), opcional, Funcionalidade do app.
- **Público-alvo:** marcar 13+ ou "todas as idades sem foco em crianças". Evite marcar só "menores de 13" para não cair na política Famílias (exige SDKs certificados). O app é adequado para todos, mas não é feito para crianças.
- **Anúncios:** não contém anúncios.
- **Política de privacidade:** https://solabiblia.net.br/site/privacidade.html

## Classificação etária
- Apple (questionário novo de 2026): responder "Nenhum" para violência, conteúdo sexual, palavrões, drogas, jogos de azar, terror; "Não" para conteúdo gerado por usuários, mensagens entre usuários, navegador irrestrito e controles parentais. Resultado esperado: 4+.
- Google (IARC): app de referência/educação, sem interação entre usuários, sem compras. Resultado esperado: Livre / Everyone.

## Notas para a revisão da Apple (campo "Notes" do App Review)
SOLA is a free Reformed Bible study app. No login is required (there are no user accounts), so no demo account is needed.
Native features: daily devotional reminder via local notifications (Settings › Notifications and daily reminder), background audio for the audio Bible and devotionals, offline reading of downloaded Bibles, share sheet for verse cards, voice and photo search.
All Bible texts are public domain or openly licensed (credits at https://solabiblia.net.br/site/licencas.html). Copyrighted Bible versions are not included; links open the publisher's site. BibleProject videos are links to the official site only.
Content is updated from our own website (solabiblia.net.br), which this app is bound to (WKAppBoundDomains).
