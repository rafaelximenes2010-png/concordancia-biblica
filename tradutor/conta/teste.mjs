// Testes da Conta SOLA (servidor): node --no-warnings tradutor/conta/teste.mjs
import { criar } from "./simulador.mjs";
let falhas = 0; const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) falhas++; };
const post = (S, rota, body, ip = "1.1.1.1", host = "localhost") => S.fetch(new Request(`http://${host}/conta/${rota}`, { method: "POST", headers: { "CF-Connecting-IP": ip }, body: JSON.stringify(body) })).then(async r => ({ st: r.status, ...(await r.json()) }));

{ // modo de teste: código volta na resposta
  const S = criar({ CONTA_TESTE: "sim" });
  let r = await post(S, "codigo", { email: "x" }); ok(r.st === 400 && r.erro === "email", "e-mail inválido é recusado");
  r = await post(S, "codigo", { email: " Ana@Exemplo.com.br ", lang: "pt" }); ok(r.ok && /^\d{6}$/.test(r.teste), "pede código (6 números)");
  const cod = r.teste;
  r = await post(S, "codigo", { email: "ana@exemplo.com.br" }); ok(r.st === 429 && r.erro === "espere", "segundo pedido em menos de 1 min: espere");
  r = await post(S, "entrar", { email: "ana@exemplo.com.br", codigo: cod === "000000" ? "111111" : "000000" }); ok(r.st === 400 && r.erro === "errado" && r.restam === 4, "código errado: restam 4 tentativas");
  r = await post(S, "entrar", { email: "ANA@exemplo.com.br", codigo: cod, sync: "ABCD-EFGH-JKLM-NPQR-STUV", aparelho: "iPhone" });
  ok(r.ok && /^[a-f0-9]{32}\.[a-f0-9]{48}$/.test(r.token) && r.email === "ana@exemplo.com.br", "entra com o código certo (e-mail sem maiúsculas)");
  ok(r.sync === "ABCD-EFGH-JKLM-NPQR-STUV" && r.nova === true, "conta nova adota o código de sincronização do aparelho");
  const tok = r.token;
  r = await post(S, "entrar", { email: "ana@exemplo.com.br", codigo: cod }); ok(r.st === 400 && r.erro === "expirado", "o mesmo código não vale 2 vezes");
  r = await post(S, "eu", { token: tok }); ok(r.ok && r.email === "ana@exemplo.com.br" && r.sync === "ABCD-EFGH-JKLM-NPQR-STUV" && r.aparelhos === 1, "/eu devolve e-mail e sincronização");
  r = await post(S, "eu", { token: tok.slice(0, 33) + "0".repeat(48) }); ok(r.st === 401, "token falso não entra");
  // segundo aparelho: a conta já tem cofre, não adota outro
  const d = [...S.dos.values()].find(x => x.nome.startsWith("conta:") && x.nome !== "conta:limites");
  d.db.prepare("UPDATE codigo SET envios = '[]'").run();
  r = await post(S, "codigo", { email: "ana@exemplo.com.br" }); const c2 = r.teste;
  r = await post(S, "entrar", { email: "ana@exemplo.com.br", codigo: c2, sync: "ZZZZ-ZZZZ-ZZZZ-ZZZZ" });
  ok(r.ok && r.sync === "ABCD-EFGH-JKLM-NPQR-STUV" && r.nova === false, "segundo aparelho recebe o cofre da conta");
  const tok2 = r.token;
  r = await post(S, "sair", { token: tok2 }); ok(r.ok, "sair encerra só esta sessão");
  r = await post(S, "eu", { token: tok2 }); ok(r.st === 401, "sessão encerrada não vale mais");
  r = await post(S, "eu", { token: tok }); ok(r.ok, "a outra sessão continua");
  ok(d.alarme > Date.now() + 360 * 864e5, "conta marcada para se apagar após 12 meses sem uso");
  r = await post(S, "apagar", { token: tok }); ok(r.ok, "apagar a conta");
  const cofre = [...S.dos.values()].find(x => x.nome.startsWith("sync:")); ok(cofre && cofre.cofre.apagado, "apagar a conta apaga o cofre da nuvem");
  r = await post(S, "eu", { token: tok }); ok(r.st === 401, "depois de apagar, a sessão não vale");
  ok(d.alarme === null && [...d.db.prepare("SELECT COUNT(*) n FROM conta").all()][0].n === 0, "nada da conta fica guardado");
}
{ // 5 erros invalidam o código
  const S = criar({ CONTA_TESTE: "sim" });
  const c = (await post(S, "codigo", { email: "b@b.com" })).teste, errado = c === "123456" ? "654321" : "123456";
  let r; for (let i = 0; i < 5; i++) r = await post(S, "entrar", { email: "b@b.com", codigo: errado });
  ok(r.erro === "expirado", "5 tentativas erradas: código cancelado");
  r = await post(S, "entrar", { email: "b@b.com", codigo: c }); ok(!r.ok, "depois disso nem o código certo entra");
}
{ // limites por IP e por dia
  const S = criar({ CONTA_TESTE: "sim", CONTA_MAX_DIA: "3" });
  let r; for (let i = 0; i < 3; i++) r = await post(S, "codigo", { email: `p${i}@x.com` }, "9.9.9." + i); ok(r.ok, "3 códigos no dia");
  r = await post(S, "codigo", { email: "p9@x.com" }, "8.8.8.8"); ok(r.st === 429 && r.erro === "limite-dia", "teto do dia para o SOLA inteiro");
  const S2 = criar({ CONTA_TESTE: "sim" });
  for (let i = 0; i < 10; i++) r = await post(S2, "codigo", { email: `q${i}@x.com` }); ok(r.ok, "10 códigos do mesmo IP na hora");
  r = await post(S2, "codigo", { email: "q99@x.com" }); ok(r.st === 429 && r.erro === "muitos", "11º do mesmo IP: recusado");
}
{ // sem modo de teste: manda pela Resend e não devolve o código
  const S = criar({ RESEND_KEY: "re_teste" });
  let r = await post(S, "codigo", { email: "c@c.com", lang: "en" });
  ok(r.ok && !("teste" in r), "produção: o código não vem na resposta");
  const m = S.enviados[0]; ok(m && m.to[0] === "c@c.com" && /^\d{6} is your code/.test(m.subject) && m.from === "SOLA <entrar@solabiblia.net.br>", "e-mail em inglês enviado pela Resend");
  const cod = m.subject.slice(0, 6); r = await post(S, "entrar", { email: "c@c.com", codigo: cod }); ok(r.ok, "entra com o código do e-mail");
  const S3 = criar({}); r = await post(S3, "codigo", { email: "d@d.com" }, "1.1.1.1", "solabiblia.net.br"); ok(r.st === 503 && r.erro === "sem-envio", "sem serviço de e-mail ligado: avisa e não cria código");
  const S4 = criar({ CONTA_TESTE: "sim" }); r = await post(S4, "codigo", { email: "d@d.com" }, "1.1.1.1", "tradutor.exemplo.workers.dev"); ok(r.st === 503, "CONTA_TESTE não vale fora de localhost");
}
{ const S = criar({}); const t = S.M.contaTextos("es", "123456"); ok(/123456/.test(t.html) && /Biblia y Teología/.test(t.text), "e-mail em espanhol"); ok(/código para entrar no SOLA/.test(S.M.contaTextos("fr", "1").s), "idioma desconhecido: português"); }
process.exit(falhas ? 1 : 0);
