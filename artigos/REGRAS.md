# Artigos do SOLA: regra de abastecimento mensal

## Regra
- O app mostra **até 5 artigos por tema**: os 5 mais recentes pelo campo `mes` (AAAA-MM).
- Os mais antigos não são apagados. Ficam em **"Edições anteriores"**, para não perder o que já foi lido, ouvido ou compartilhado.
- **Todo mês entram 2 artigos novos por tema**, ou seja, 38 por mês para os 19 temas (0 a 15 e 17 a 19; o 16 foi retirado). Com isso, em 2 a 3 meses cada tema renova o destaque por completo.
- Os artigos de um mês são publicados até o dia 25 do mês anterior, com `mes` igual ao mês seguinte. O app só exibe artigos com `mes` menor ou igual ao mês atual, então eles aparecem sozinhos no dia 1º.

## Temas (campo `t`)
| t | tema | t | tema |
|---|---|---|---|
| 0 | Graça e salvação | 8 | Igreja e culto |
| 1 | Soberania de Deus | 9 | Batismo e Santa Ceia |
| 2 | Oração | 10 | Evangelismo e missões |
| 3 | Santificação | 11 | As Escrituras |
| 4 | Família e casamento | 12 | Trindade |
| 5 | Criação de filhos | 13 | Pessoa de Cristo |
| 6 | Ansiedade, medo e fé | 14 | Espírito Santo |
| 7 | Sofrimento e consolo | 15 | Últimas coisas |
| 16 | (tema retirado: não usar) | 17 | Sexo antes do casamento |
| 18 | Aborto e a santidade da vida | 19 | Conselhos para o casamento |
| 20 | Especial de Natal (só em dezembro) | 21 | Missões contemporâneas (igreja perseguida, povos não alcançados, missão a partir do Sul global) |
| 22 | Violência doméstica (sempre com acolhimento à vítima, contatos 180/190 e chamado ao arrependimento do agressor) | | |

## Filosofia, política e economia (tema 24)
- Fica só em **Estudos › Artigos**, como um dos temas (pedido do Rafael em 28/12/2026: "Mantenha só em um lugar"). Sem aba própria e sem cartão em Pensadores.
- Artigos fortes de pensadores, economistas, administradores e filósofos reformados (Kuyper, Van Til, Schaeffer, Dooyeweerd, Groen van Prinsterer, Bavinck, Goudzwaard, Althusius, Rutherford e outros), mostrando que Cristo é o caminho e que a Reforma trouxe ordem, bons costumes, trabalho digno e boas universidades.
- Cada artigo apresenta o contexto histórico, as ideias centrais do autor, as referências bíblicas e a aplicação para hoje. Sem a regra de 2 por mês: entram conforme forem escritos, com `mes` do mês de publicação. O app mostra todos, do mais novo ao mais antigo.
- Política: apresentar o pensamento do autor e a Bíblia, sem tomar partido de candidatos ou partidos de hoje.

## Formato de cada item (em `artigos/sola.json` › `items`)
```json
{ "id": "autor-tema-curto", "t": 0, "mes": "2026-12",
  "title": "Título em português", "author": "Nome do autor",
  "work": "Obra de referência (título original, ano)",
  "min": 2, "body": "Parágrafo...\n\n## Subtítulo\n\nParágrafo...",
  "links": [ { "label": "Site ou busca", "url": "https://..." },
             { "label": "Romanos 8 na Bíblia do SOLA", "url": "bib:ROM.8" } ] }
```
- `id` deve ser único, em letras minúsculas e com hífens.
- `body`: a extensão e a estrutura variam conforme o tema (ver "Diversidade literária" abaixo). Subtítulos usam `## ` e são opcionais. O validador aceita de 100 a 5.000 palavras.
- `links`: um link externo (site oficial do autor ou ministério, CCEL só para obras em domínio público, ou uma busca do Google) e uma passagem bíblica `bib:LIVRO.CAP`, com os códigos usados no app (GEN, PSA, ROM, 1CO…). Para documentos do app, use `doc:heidelberg`, `doc:calcedonia` e similares.
- `min` = palavras ÷ 170, arredondado, no mínimo 1.

## Regras de conteúdo
0. **Referências bíblicas viram link sozinhas** (regra do Rafael, 27/12/2026: "Sempre que tiver uma referência bíblica já faça o link com a palavra"). Desde a 3.91.0 o app liga ao texto toda referência escrita em artigos, devocionais, estudos, planos, Pensadores, editorial, catecismos, mapas e notícias. Para isso, escrever sempre **Livro capítulo:versículo**, com o nome do livro com inicial maiúscula: `Romanos 8:28-30`, `1 Coríntios 13:4-7`, `Salmo 23`, `Jo 3.16`, `Rm 3:23; 6:23`, `Rm 8:28, 29`. Abreviaturas que também são palavras comuns (Os, Ex, At, Am, Is, Ed, Ne, Na, Ag, Ob, Et, Ct, Ec, Jl, Jn, Hc, Sf, Tt, Fm, Jd) só viram link com o versículo (`Is 53:5`, `At 2:42`); para citar o capítulo inteiro desses livros, usar o nome completo (`Isaías 53`, `Atos 2`). Não é preciso pôr link manual no corpo do texto.
1. **Português do Brasil**, com tom que varia conforme o texto (ver "Diversidade literária"), sempre claro e pastoral no cuidado com o leitor.
2. **Textos originais do SOLA.** Nunca copiar nem traduzir artigos protegidos. Apresentar as ideias do autor com palavras próprias. Citações diretas só de obras em domínio público, com no máximo uma frase curta.
3. **Precisão.** Só citar obras, datas e fatos de que se tenha certeza. Na dúvida, falar do tema do autor sem citar um título. Nunca atribuir a um pensador uma frase ou texto escrito pelo SOLA: deixar claro o que é citação (só domínio público), tradução, paráfrase, síntese ou comentário editorial do SOLA.
4. **Variedade.** Não repetir no mesmo tema uma obra já usada. Alternar autores contemporâneos (Piper, Tripp, Packer, Keller, Sproul, DeYoung, Ferguson, Reeves, Ortlund, Horton, Augustus Nicodemus, Hernandes Dias Lopes, Franklin Ferreira e outros), clássicos em domínio público (Calvino, Lutero, Agostinho, puritanos, Spurgeon, Ryle, Edwards, Bavinck, Kuyper) e, com leitura reformada crítica, vozes fora da tradição, como Jordan Peterson e C. S. Lewis.
5. **Fidelidade confessional:** de acordo com os Padrões de Westminster, as Três Formas de Unidade e a Confissão Batista de 1689, respeitando as diferenças entre elas.
6. Validar antes de publicar: `python3 tools/validar-artigos.py`.

## Diversidade literária, extensão e humanização
A unidade do SOLA está na verdade proclamada, não na uniformidade da escrita. O SOLA deve ter a riqueza literária de uma biblioteca, e não a previsibilidade de uma linha de produção. Vale para artigos, estudos bíblicos, textos de pensadores e devocionais.

**1. Extensão.** Não há tamanho uniforme: cada assunto determina a extensão necessária. Não prolongar artificialmente um texto breve nem cortar uma reflexão que pede profundidade. Referências flexíveis (nunca metas):

| Formato | Extensão sugerida |
|---|---|
| Breve meditação | 100–250 palavras |
| Reflexão contemplativa | 250–600 palavras |
| Devocional | 150–900 palavras |
| Texto de pensador cristão | variável |
| Artigo teológico | 600–2.500 palavras |
| Ensaio teológico e filosófico | 1.500–4.000 palavras |
| Estudo bíblico aprofundado | 800–5.000 palavras |

Em cada lote mensal ou semanal, alternar extensões: reflexões breves e densas, textos curtos de impacto, artigos intermediários, ensaios aprofundados, estudos expositivos e doutrinários, reflexões filosóficas e existenciais, textos históricos, apologéticos e confessionais.

**2. Estrutura.** Evitar que todos os textos tenham a mesma arquitetura. Uns começam por uma passagem bíblica; outros por uma inquietação humana, uma pergunta teológica, uma narrativa histórica, uma cena do cotidiano ou uma citação de domínio público. Alternar prosa contínua, ensaio argumentativo, meditação contemplativa, exposição bíblica, narrativa histórica, reflexão na primeira pessoa do plural, textos com ou sem subtítulos e textos construídos em torno de uma única verdade. Introdução, seções, aplicação prática, conclusão e oração não são obrigatórias em todos.

**3. Humanidade.** Cada texto deve soar como fruto de reflexão genuína diante das Escrituras e da condição humana. Variar a atmosfera: reverência, assombro, consolo, melancolia, esperança, confrontação, solenidade, contemplação, inquietação intelectual, alegria. Alternar frases breves e contundentes com frases mais longas e meditativas. Nem todo texto precisa dar respostas: alguns devem deixar o leitor diante do mistério e da grandeza de Deus. Nunca inventar experiências pessoais, testemunhos ou memórias para simular humanidade.

**4. Voz dos pensadores.** Preservar as particularidades de cada autor (época, estilo, vocabulário, tradição, ênfase): Agostinho não soa como Calvino, nem Edwards como Spurgeon, Bavinck, Kuyper ou C. S. Lewis. Distinguir claramente citação, tradução, adaptação, paráfrase e comentário do SOLA. Nunca atribuir ao pensador um texto produzido pelo SOLA. As frases dos Pensadores (ideias do mês e ânimo) são sínteses do SOLA e aparecem identificadas assim no app e nas imagens.

**5. Sem fórmulas.** Evitar aberturas e fechamentos repetidos, conclusões previsíveis, excesso de tópicos, perguntas retóricas em série, frases motivacionais genéricas e o mesmo esqueleto em textos vizinhos. Antes de publicar um lote, reler os textos lado a lado e mudar os que se parecem demais.

**6. Alcance.** Vale para os conteúdos novos e para a revisão do acervo, sempre respeitando a integridade das obras originais e das referências bibliográficas.

## Devocionais (`devocionais/AAAA-MM.json`)
Inspirados no espírito dos devocionais de Charles Swindoll (Insight for Living), mas sempre com texto ORIGINAL: nunca copiar, traduzir ou parafrasear de perto textos dele ou de outro autor protegido. O app mostra, nesta ordem, `reflection` (introdução curta), `story` ("A história por trás do texto") e `texto` ("Para o seu dia"); o áudio lê as três partes.
- **`story`, a história por trás do texto:** 4 a 6 itens com contexto histórico, literário e bíblico, no estilo do BibleProject: quem escreveu, para quem, em que época, como o texto se liga ao restante da Bíblia. Um dos itens começa com "Na língua original:" e explica uma palavra hebraica ou grega do texto (transliterada e com o sentido), só quando houver certeza do termo e do significado.
- **`texto`, para o seu dia:** prosa contínua, sem subtítulos nem quebras artificiais. Dentro da própria redação, entra a história REAL e verificável de um personagem marcante da fé ou da história (reformadores, puritanos, missionários, compositores, cientistas, mártires, atletas, homens e mulheres conhecidos), contada em um ou dois parágrafos que fluem com o resto do texto. Dar lugar frequente aos reformadores e puritanos (Lutero, Calvino, Zuínglio, Knox, Tyndale, Cranmer, Beza, Bunyan, Baxter, Owen, Rutherford e outros), com episódios belos e pouco conhecidos das suas biografias. Não é obrigatório em todo dia: alguns dias abrem por uma cena do cotidiano, uma observação da natureza, uma pergunta ou o próprio texto bíblico. Ser criativo e não repetir o mesmo esqueleto nem o mesmo personagem no mês. Só fatos de que se tenha certeza; quando a fonte for tradição oral, dizer "conta-se" ou "há relatos". Nunca inventar memórias ou experiências pessoais.
- **Ritmo:** frases curtas que batem, às vezes uma palavra ou uma frase sozinha num parágrafo; reticências para pausar; contrastes em pares; uma cena do cotidiano; versículos de apoio citados no meio do texto, em itálico (`*texto*`), da Bíblia Livre (BLIVRE) com a referência entre parênteses; um toque de humor quando couber; e um fechamento seco, numa linha que fica na memória. Variar a extensão (cerca de 150 a 900 palavras), a abertura e a atmosfera de um dia para o outro.
- Os campos `ponder`, `close`, `questions` e `application` continuam no arquivo (usados quando não há `texto` e na tradução), mas o conteúdo principal está em `story` e `texto`.

## Pronúncia na voz
Nomes estrangeiros são reescritos só no áudio pela lista `PRONUNCIA` em `index.html` (por exemplo, John Piper vira "Djón Páiper"). Ao incluir um autor novo com nome estrangeiro, acrescente a forma falada a essa lista.

## Temas sensíveis (17 e 18)
Apresentar a ética sexual e a defesa da vida segundo a fé reformada histórica, com firmeza bíblica e compaixão pastoral. Nunca usar linguagem de desprezo ou de ódio. Sempre oferecer o evangelho, o perdão de Cristo e o cuidado da igreja a quem luta ou já passou por essas situações.

## Especial de Natal (tema 20)
- De 1º a 25 de dezembro, entra **um artigo por dia**. Cada item tem `t: 20`, `mes: "AAAA-12"` e `dia: "AAAA-12-DD"`.
- O app mostra só os dias que já chegaram, em destaque no topo dos Artigos ("dia N de 25"); os anteriores ficam em "Dias anteriores".
- Os 25 artigos são publicados de uma vez, até o fim de novembro; o app libera um por dia.
- Percurso sugerido do Advento: promessas do Antigo Testamento (Gn 3:15, Is 7, Is 9, Mq 5), Zacarias e Isabel, Maria, José, o nome Jesus e Emanuel, Belém, os pastores, os anjos, Simeão e Ana, os magos, Herodes e a fuga para o Egito, a encarnação (Jo 1, Fp 2, Hb 2), o Natal na história da igreja e na Reforma, hinos de Natal, o Natal e o sofrimento, o Natal e a família, o Natal e a segunda vinda, e, no dia 25, "Hoje vos nasceu o Salvador" (Lc 2:11).
- Autores: Lutero (sermões de Natal), Calvino, Spurgeon (sermões de Natal), Agostinho, Atanásio (*A Encarnação do Verbo*), Tim Keller (*Hidden Christmas*, 2016), John Piper (*Good News of Great Joy*, leituras de Advento), Sinclair Ferguson, R. C. Sproul, Nancy Guthrie, além de autores brasileiros. As mesmas regras de originalidade, precisão e pronúncia valem aqui.

## Pensadores · artigo do dia (tema 23)
- **Um artigo por dia**, cada dia de um pensador diferente, em destaque no topo de **Estudos › Pensadores** (o app mostra o do dia; os anteriores ficam em "Dias anteriores"). Cada item tem `t: 23`, `mes: "AAAA-MM"` e `dia: "AAAA-MM-DD"`.
- **Temas:** sentido da vida, ânimo, fé, família, paz, eternidade, esperança, propósito, descanso, consolo e afins.
- **Sempre à luz de Filipenses 4:8:** "tudo o que é verdadeiro, tudo o que é respeitável, tudo o que é justo, tudo o que é puro, tudo o que é amável, tudo o que é de boa fama… seja isso o que ocupe o vosso pensamento". O texto aponta para o que é verdadeiro e belo em Deus. Pode terminar com um passo prático para o dia, uma pergunta para levar, uma oração ou simplesmente uma verdade para contemplar, variando de um dia para o outro.
- **Pensadores:** de preferência os da lista de Pensadores do app (Edwards, Kuyper, Bavinck, Schaeffer, Keller, Sproul, Lloyd-Jones, Welch, Powlison, Tripp, Calvino…) e outros autores reformados. Não repetir o mesmo autor em menos de 7 dias.
- Mesmas regras de conteúdo dos demais artigos (textos originais do SOLA, extensão e estrutura variadas conforme "Diversidade literária", um link externo e uma passagem `bib:`). Na semana, alternar meditações breves, reflexões médias e pelo menos um texto mais longo, e respeitar a voz própria de cada pensador. Publicar os artigos da semana seguinte até a quinta-feira anterior.
