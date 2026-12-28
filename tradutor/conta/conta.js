/* ---------- Conta SOLA: entrar com o e-mail e um código de 6 números, sem senha (dez/2026) ----------
   Rotas (POST, JSON):
     /conta/codigo  { email, lang }                 → manda o código por e-mail (vale 10 min, 5 tentativas)
     /conta/entrar  { email, codigo, sync, aparelho }→ { token, email, sync }  (sync = código do cofre de sincronização)
     /conta/eu      { token }                        → { email, sync, criada }
     /conta/sair    { token }                        → encerra a sessão deste aparelho
     /conta/apagar  { token }                        → apaga a conta, as sessões e os dados sincronizados na nuvem
   Cada conta é um Durable Object COTA "conta:<hash do e-mail>" (SQLite). O servidor guarda o e-mail (para mostrar
   "Entrou como …"), o código do cofre e o hash das sessões; nunca o código de 6 números nem o token em si.
   Sem uso por 12 meses, a conta se apaga sozinha (alarm do COTA).
   Envio do e-mail (Variables and Secrets do Worker):
     RESEND_KEY  (Secret)  chave da Resend (plano grátis: 3.000 e-mails/mês, 100/dia)
     CONTA_DE    (Text, opcional)  remetente, padrão "SOLA <entrar@solabiblia.net.br>"
     CONTA_CF    (Text, opcional)  "sim" usa o Email Sending do Cloudflare (binding EMAIL; precisa do Workers Paid)
     CONTA_MAX_DIA (Text, opcional) teto de códigos por dia para o SOLA inteiro, padrão 95 (a Resend grátis manda 100)
     CONTA_TESTE (Text)  "sim" só para testes em localhost: devolve o código na resposta e não manda e-mail */
const CONTA_COD_MIN = 10, CONTA_SESS_MAX = 20, CONTA_IP_HORA = 10;
function contaEmailOk(s){ s = String(s || "").trim().toLowerCase(); return s.length <= 254 && /^[^\s@<>()",;]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/.test(s) ? s : ""; }
function contaHex(n){ return [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, "0")).join(""); }
function contaSeis(){ const a = new Uint32Array(1); do { crypto.getRandomValues(a); } while (a[0] >= 4294000000); return String(a[0] % 1000000).padStart(6, "0"); }
function contaIgual(a, b){ a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function contaSyncOk(c){ c = String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); return c.length >= 16 && c.length <= 40 ? c : ""; }
function contaNovoSync(){ const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", r = crypto.getRandomValues(new Uint8Array(20)); return [...r].map(x => A[x % A.length]).join("").replace(/(.{4})(?=.)/g, "$1-"); }
async function contaStub(env, nome){ return env.COTA.get(env.COTA.idFromName(nome)); }
async function contaPede(env, nome, body){ const st = await contaStub(env, nome); const r = await st.fetch("https://cota/conta", { method: "POST", body: JSON.stringify(body) }); return r.json(); }
function contaToken(t){ const m = String(t || "").match(/^([a-f0-9]{32})\.([a-f0-9]{48})$/); return m ? { id: m[1], rnd: m[2] } : null; }

/* dentro do Durable Object (this = instância do Cota) */
async function contaCofre(self, b){
  const q = self.sql, agora = Date.now(), resp = o => new Response(JSON.stringify(o), { headers: { "Content-Type": "application/json" } });
  q.exec("CREATE TABLE IF NOT EXISTS conta (k TEXT PRIMARY KEY, v TEXT)");
  q.exec("CREATE TABLE IF NOT EXISTS sessao (h TEXT PRIMARY KEY, criada INTEGER, usada INTEGER, nome TEXT)");
  q.exec("CREATE TABLE IF NOT EXISTS codigo (id INTEGER PRIMARY KEY CHECK (id = 1), h TEXT, exp INTEGER, tent INTEGER, envios TEXT)");
  const get = k => { const r = [...q.exec("SELECT v FROM conta WHERE k = ?", k)][0]; return r ? r.v : null; };
  const set = (k, v) => q.exec("INSERT INTO conta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, String(v));
  const vivo = async () => { try { await self.state.storage.setAlarm(agora + 365 * 864e5); } catch {} };   // sem uso por 12 meses: apaga sozinha
  if (b.op === "limite") {                                   // limites do SOLA inteiro (um objeto só): por IP por hora e por dia
    q.exec("CREATE TABLE IF NOT EXISTS lim (k TEXT PRIMARY KEY, n INTEGER, ate INTEGER)");
    const conta = (k, max, ms) => { const r = [...q.exec("SELECT n, ate FROM lim WHERE k = ?", k)][0];
      if (r && r.ate > agora && r.n >= max) return false;
      if (!r || r.ate <= agora) q.exec("INSERT OR REPLACE INTO lim (k, n, ate) VALUES (?, 1, ?)", k, agora + ms); else q.exec("UPDATE lim SET n = n + 1 WHERE k = ?", k);
      return true; };
    if (Math.random() < 0.05) q.exec("DELETE FROM lim WHERE ate < ?", agora);
    if (!conta("ip:" + b.ip, CONTA_IP_HORA, 3600e3)) return resp({ ok: false, erro: "muitos" });
    if (!conta("dia:" + b.dia, b.maxDia, 36 * 3600e3)) return resp({ ok: false, erro: "limite-dia" });
    return resp({ ok: true });
  }
  if (b.op === "pedir") {                                    // novo código: 1 por minuto e 5 por hora para o mesmo e-mail
    const c = [...q.exec("SELECT envios FROM codigo WHERE id = 1")][0];
    const envios = (c ? JSON.parse(c.envios || "[]") : []).filter(t => t > agora - 3600e3);
    if (envios.length && agora - envios[envios.length - 1] < 60e3) return resp({ ok: false, erro: "espere", seg: Math.ceil((60e3 - (agora - envios[envios.length - 1])) / 1000) });
    if (envios.length >= 5) return resp({ ok: false, erro: "muitos" });
    envios.push(agora);
    q.exec("INSERT OR REPLACE INTO codigo (id, h, exp, tent, envios) VALUES (1, ?, ?, 0, ?)", String(b.h), agora + CONTA_COD_MIN * 60e3, JSON.stringify(envios));
    return resp({ ok: true });
  }
  if (b.op === "cancelar") { q.exec("UPDATE codigo SET h = NULL WHERE id = 1"); return resp({ ok: true }); }
  if (b.op === "entrar") {
    const c = [...q.exec("SELECT h, exp, tent FROM codigo WHERE id = 1")][0];
    if (!c || !c.h || c.exp < agora) return resp({ ok: false, erro: "expirado" });
    if (!contaIgual(c.h, b.h)) {
      const t = (c.tent || 0) + 1;
      if (t >= 5) q.exec("UPDATE codigo SET h = NULL, tent = ? WHERE id = 1", t); else q.exec("UPDATE codigo SET tent = ? WHERE id = 1", t);
      return resp({ ok: false, erro: t >= 5 ? "expirado" : "errado", restam: Math.max(0, 5 - t) });
    }
    q.exec("UPDATE codigo SET h = NULL WHERE id = 1");      // cada código vale uma vez
    const nova = !get("email");
    if (nova) { set("email", b.email); set("criada", agora); }
    let sync = get("sync"); if (!sync) { sync = contaSyncOk(b.sync) ? String(b.sync) : contaNovoSync(); set("sync", sync); }
    set("usada", agora);
    q.exec("INSERT INTO sessao (h, criada, usada, nome) VALUES (?, ?, ?, ?)", String(b.sh), agora, agora, String(b.nome || "").slice(0, 60));
    q.exec("DELETE FROM sessao WHERE h NOT IN (SELECT h FROM sessao ORDER BY usada DESC LIMIT ?)", CONTA_SESS_MAX);
    await vivo();
    return resp({ ok: true, email: get("email"), sync, nova });
  }
  const s = [...q.exec("SELECT h, usada FROM sessao WHERE h = ?", String(b.sh || ""))][0];
  if (!s || !get("email")) return resp({ ok: false, erro: "sessao" });
  if (b.op === "eu") {
    if (agora - (s.usada || 0) > 864e5) { q.exec("UPDATE sessao SET usada = ? WHERE h = ?", agora, s.h); set("usada", agora); await vivo(); }   // grava no máximo 1 vez por dia
    return resp({ ok: true, email: get("email"), sync: get("sync"), criada: Number(get("criada")) || null,
                  aparelhos: [...q.exec("SELECT COUNT(*) AS n FROM sessao")][0].n });
  }
  if (b.op === "sair") { q.exec("DELETE FROM sessao WHERE h = ?", s.h); return resp({ ok: true }); }
  if (b.op === "sair-todos") { q.exec("DELETE FROM sessao"); return resp({ ok: true }); }
  if (b.op === "apagar") {
    const sync = get("sync");
    q.exec("DELETE FROM conta"); q.exec("DELETE FROM sessao"); q.exec("DELETE FROM codigo");
    try { await self.state.storage.deleteAlarm(); } catch {}
    return resp({ ok: true, sync });
  }
  return resp({ ok: false, erro: "op" });
}

function contaTextos(lang, cod){
  const T = {
    pt: { s: `${cod} é o seu código para entrar no SOLA`, l1: "Seu código para entrar no SOLA | Bíblia & Teologia:", l2: `Ele vale por ${CONTA_COD_MIN} minutos e só pode ser usado uma vez.`, l3: "Se não foi você que pediu, é só ignorar este e-mail. Ninguém entra na sua conta sem este código." },
    en: { s: `${cod} is your code to sign in to SOLA`, l1: "Your code to sign in to SOLA | Bible & Theology:", l2: `It is valid for ${CONTA_COD_MIN} minutes and can be used only once.`, l3: "If you didn't ask for it, just ignore this email. No one can sign in to your account without this code." },
    es: { s: `${cod} es tu código para entrar en SOLA`, l1: "Tu código para entrar en SOLA | Biblia y Teología:", l2: `Vale por ${CONTA_COD_MIN} minutos y solo se puede usar una vez.`, l3: "Si no lo pediste, ignora este correo. Nadie entra en tu cuenta sin este código." }
  }[lang] || null;
  const t = T || contaTextos("pt", cod);
  if (!T) return t;
  t.text = `${t.l1}\n\n${cod}\n\n${t.l2}\n${t.l3}\n\nSOLA | Bíblia & Teologia · https://solabiblia.net.br/`;
  t.html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1d2433">
<p style="margin:0 0 6px;font-size:15px">${t.l1}</p>
<p style="margin:12px 0;font:700 34px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:6px;color:#0f1b33">${cod}</p>
<p style="margin:0 0 6px;font-size:14px;color:#4a5468">${t.l2}</p><p style="margin:0 0 18px;font-size:14px;color:#4a5468">${t.l3}</p>
<p style="margin:0;font-size:12px;color:#8a93a6">SOLA | Bíblia &amp; Teologia · solabiblia.net.br</p></div>`;
  return t;
}
async function contaEnvia(env, para, cod, lang){
  const t = contaTextos(lang, cod), de = env.CONTA_DE || "SOLA <entrar@solabiblia.net.br>";
  if (env.RESEND_KEY) {
    const r = await fetch("https://api.resend.com/emails", { method: "POST",
      headers: { "Authorization": "Bearer " + env.RESEND_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: de, to: [para], subject: t.s, text: t.text, html: t.html }) });
    if (!r.ok) throw new Error("resend " + r.status);
    return;
  }
  if (env.CONTA_CF === "sim" && env.EMAIL && typeof env.EMAIL.send === "function") {   // Email Sending do Cloudflare (Workers Paid)
    await env.EMAIL.send({ from: de, to: para, subject: t.s, text: t.text, html: t.html });
    return;
  }
  throw new Error("sem-envio");
}

async function contaRoute(request, env, u0, ctx){
  const h = { ...cors(request.headers.get("Origin") || "", env), "Cache-Control": "no-store" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (request.method !== "POST") return json({ ok: false, erro: "metodo" }, 405, h);
  if (!env.COTA) return json({ ok: false, erro: "config" }, 503, h);
  const raw = await request.text(); if (raw.length > 4000) return json({ ok: false, erro: "grande" }, 413, h);
  let b; try { b = JSON.parse(raw); } catch { return json({ ok: false, erro: "json" }, 400, h); }
  const acao = u0.pathname.slice("/conta/".length);
  const teste = env.CONTA_TESTE === "sim" && /^(localhost|127\.0\.0\.1)$/.test(u0.hostname);
  if (acao === "codigo" || acao === "entrar") {
    const email = contaEmailOk(b.email); if (!email) return json({ ok: false, erro: "email" }, 400, h);
    const id = (await sha("sola-conta:" + email)).slice(0, 32), nome = "conta:" + id;
    if (acao === "codigo") {
      if (!teste && !env.RESEND_KEY && env.CONTA_CF !== "sim") return json({ ok: false, erro: "sem-envio" }, 503, h);
      const ip = (await sha("sola-ip:" + (request.headers.get("CF-Connecting-IP") || "?"))).slice(0, 24);
      const lim = await contaPede(env, "conta:limites", { op: "limite", ip, dia: new Date().toISOString().slice(0, 10), maxDia: Number(env.CONTA_MAX_DIA) || 95 });
      if (!lim.ok) return json(lim, 429, h);
      const cod = contaSeis();
      const p = await contaPede(env, nome, { op: "pedir", h: await sha("sola-cod:" + id + ":" + cod) });
      if (!p.ok) return json(p, 429, h);
      const lang = ["pt", "en", "es"].includes(String(b.lang || "").slice(0, 2)) ? String(b.lang).slice(0, 2) : "pt";
      if (teste) return json({ ok: true, teste: cod }, 200, h);
      try { await contaEnvia(env, email, cod, lang); }
      catch (e) { console.log("conta envio", e.message); await contaPede(env, nome, { op: "cancelar" }); return json({ ok: false, erro: "envio" }, 502, h); }
      return json({ ok: true }, 200, h);
    }
    const cod = String(b.codigo || "").replace(/\D/g, ""); if (cod.length !== 6) return json({ ok: false, erro: "errado" }, 400, h);
    const rnd = contaHex(24);
    const r = await contaPede(env, nome, { op: "entrar", email, h: await sha("sola-cod:" + id + ":" + cod), sh: await sha("sola-sess:" + rnd),
                                           sync: contaSyncOk(b.sync) ? String(b.sync).toUpperCase() : "", nome: String(b.aparelho || "") });
    if (!r.ok) return json(r, r.erro === "errado" || r.erro === "expirado" ? 400 : 500, h);
    return json({ ok: true, token: id + "." + rnd, email: r.email, sync: r.sync, nova: r.nova }, 200, h);
  }
  const tk = contaToken(b.token); if (!tk) return json({ ok: false, erro: "sessao" }, 401, h);
  const sh = await sha("sola-sess:" + tk.rnd);
  if (acao === "eu" || acao === "sair" || acao === "sair-todos") {
    const r = await contaPede(env, "conta:" + tk.id, { op: acao, sh });
    return json(r, r.ok ? 200 : 401, h);
  }
  if (acao === "apagar") {
    const r = await contaPede(env, "conta:" + tk.id, { op: "apagar", sh });
    if (!r.ok) return json(r, 401, h);
    const code = contaSyncOk(r.sync);
    if (code) {                                              // apaga também o cofre de sincronização e as cópias semanais
      const sid = await sha("sola-sync:" + code);
      try { await (env.COTA.get(env.COTA.idFromName("sync:" + sid))).fetch("https://cota/cofre", { method: "POST", body: JSON.stringify({ apagar: true }) }); } catch (e) { console.log("conta apagar cofre", e.message); }
      if (typeof cota === "function" && ctx && ctx.waitUntil) ctx.waitUntil(cota(env, "conta", { sync: 1, syncId: sid.slice(0, 24), syncBytes: 0 }));
    }
    return json({ ok: true }, 200, h);
  }
  return json({ ok: false, erro: "rota" }, 404, h);
}
