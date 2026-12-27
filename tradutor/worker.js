/* =====================================================================
   Ponte de tradução e voz do app "SOLA | Bíblia & Teologia"
   ---------------------------------------------------------------------
   Roda grátis no Cloudflare Workers. Recebe um texto do app, traduz com o
   Microsoft Translator (plano gratuito F0) e guarda cada tradução no KV,
   para que o mesmo trecho nunca precise ser traduzido (e cobrado) de novo.

   Configuração no painel do Cloudflare (Settings › Variables and Secrets):
     AZURE_KEY     (Secret)  chave do recurso Translator no Azure
     AZURE_REGION  (Text)    região do recurso, ex.: brazilsouth ou eastus
     AZURE_KEY2    (Secret, opcional) chave de um 2º recurso Translator, PAGO (S1, US$ 10 por milhão).
                   Só é usado depois que os 2 milhões grátis do mês (AZURE_KEY) acabam.
     AZURE_REGION2 (Text, opcional)   região do recurso pago (padrão: a mesma do AZURE_REGION)
     AZ_PAGO_MES   (Text, opcional)   teto mensal do recurso pago, em caracteres (padrão 2000000 = US$ 20/mês)
     ALLOWED       (Text, opcional) origens permitidas, separadas por vírgula
     TG_TOKEN      (Secret)  token do robô do Telegram (do @BotFather)
     TG_CHANNEL    (Text)    canal do Telegram, ex.: @solabiblia
   Gatilho Cron (Settings › Triggers › Cron Triggers): 0,15,30,45 * * * *
     = a cada 15 minutos: posta o devocional no Telegram (uma vez, a partir das 5h
       de Brasília), envia as notificações push do devocional no horário escolhido
       por cada pessoa e avisa sobre versões novas do app.
     EMAIL         (Binding "Send email", opcional) + ADMIN_EMAIL (Text): “Esqueci a senha” do administrador
                   manda um código para esse e-mail (precisa estar verificado no Email Routing do domínio)
     PUSH_ADMIN    (Secret, opcional) senha da página de envio de avisos
                   (site/enviar-aviso.html). Sem ela, vale a senha do teste do
                   Telegram: os 6 últimos caracteres do TG_TOKEN.
   Ligação (Bindings) KV opcional, mas recomendada:
     TR_CACHE      namespace KV para guardar as traduções
   ===================================================================== */

const DEFAULT_ALLOWED = [
  "https://solabiblia.net.br",
  "https://www.solabiblia.net.br",
  "https://rafaelximenes2010-png.github.io",
  "https://concordanciabiblica.github.io",
  "https://comentariosbiblicos.github.io",
  "http://localhost:8781"
];
const MAX_CHARS = 30000;                       // por pedido
const LANG = { pt: "pt", "pt-br": "pt", en: "en", es: "es", fr: "fr", de: "de", nl: "nl", ru: "ru",
               zh: "zh-Hans", he: "he", el: "el", grc: "el", hu: "hu", pl: "pl", sv: "sv", la: "la" };

function cors(origin, env) {
  const list = (env.ALLOWED ? env.ALLOWED.split(",").map(s => s.trim()) : DEFAULT_ALLOWED);
  const ok = list.includes(origin) || /\.claudeusercontent\.com$|\.claude\.ai$/.test(new URL(origin || "http://x").hostname);
  return {
    "Access-Control-Allow-Origin": ok ? origin : list[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
const json = (obj, status, headers) =>
  new Response(JSON.stringify(obj), { status, headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });

async function sha(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/* Divide em blocos de até ~9.000 caracteres, sem cortar parágrafos ao meio quando possível */
function chunks(text, size = 9000) {
  const out = []; let cur = "";
  for (const par of text.split(/(\n+)/)) {
    if ((cur + par).length > size && cur) { out.push(cur); cur = ""; }
    if (par.length > size) { for (let i = 0; i < par.length; i += size) out.push(par.slice(i, i + size)); }
    else cur += par;
  }
  if (cur) out.push(cur);
  return out;
}

async function azure(texts, from, to, env, pago) {
  const url = `https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=${encodeURIComponent(to)}` +
              (from ? `&from=${encodeURIComponent(from)}` : "");
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": pago ? env.AZURE_KEY2 : env.AZURE_KEY,
      "Ocp-Apim-Subscription-Region": (pago ? env.AZURE_REGION2 || env.AZURE_REGION : env.AZURE_REGION) || "global",
      "Content-Type": "application/json; charset=UTF-8"
    },
    body: JSON.stringify(texts.map(Text => ({ Text })))
  });
  if (r.status === 429 || r.status === 403) throw new Error("quota");
  if (!r.ok) throw new Error("azure " + r.status);
  const d = await r.json();
  return d.map(x => x.translations?.[0]?.text || "");
}

/* ---------- Voz natural (Azure Speech, voz masculina neural pt-BR) ---------- */
const VOICES = ["pt-BR-MacerioMultilingualNeural","pt-BR-AntonioNeural","pt-BR-FabioNeural","pt-BR-HumbertoNeural","pt-BR-JulioNeural","pt-BR-NicolauNeural","pt-BR-ValerioNeural","pt-BR-DonatoNeural"];
const FEMALE = /Francisca|Thalita|Brenda|Elza|Giovanna|Leila|Leticia|Manuela|Yara/;
const xml = t => t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
/* Leitura de locutor: frases marcadas, pausas de respiração depois de títulos e
   entre parágrafos, ritmo calmo e sem alterar o tom natural da voz. */
function ssml(text, voice, rate){
  const paras = text.split(/\n{2,}/).map(p=>p.trim()).filter(Boolean);
  const body = paras.map((p,i)=>{
    const sents = (p.match(/[^.!?…]+[.!?…”"]*\s*/g) || [p]).map(x=>x.trim()).filter(Boolean);
    const heading = sents.length === 1 && p.length <= 45;   // títulos curtos ("Para pensar.")
    const inner = sents.map(x=>`<s>${xml(x)}</s>`).join("");
    const pause = i===0 ? "1100ms" : heading ? "650ms" : "950ms";
    return (heading ? `<prosody rate="-8%">${inner}</prosody>` : inner) + `<break time="${pause}"/>`;
  }).join("");
  const inner = `<prosody rate="${rate}">${body}</prosody>`;
  const content = /Multilingual/.test(voice) ? `<lang xml:lang="pt-BR">${inner}</lang>` : inner;  // sotaque brasileiro garantido
  return `<speak version="1.0" xml:lang="pt-BR" xmlns="http://www.w3.org/2001/10/synthesis"><voice name="${voice}">${content}</voice></speak>`;
}
async function synth(text, voice, rate, env){
  return fetch(`https://${env.SPEECH_REGION || "brazilsouth"}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: { "Ocp-Apim-Subscription-Key": env.SPEECH_KEY, "Content-Type": "application/ssml+xml",
               "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3", "User-Agent": "sola-biblia" },
    body: ssml(text, voice, rate)
  });
}
async function tts(request, env, h){
  if (!env.SPEECH_KEY) return json({ error: "config", message: "SPEECH_KEY não configurada" }, 500, h);
  let body; try { body = await request.json(); } catch { return json({ error: "json" }, 400, h); }
  const text = String(body.text || "").slice(0, 9000);
  const voice = (VOICES.includes(body.voice) || /^pt-BR-[A-Za-z]+Neural$/.test(body.voice||"")) ? body.voice : (env.SPEECH_VOICE || VOICES[0]);
  const rate = /^-?\d{1,2}%$/.test(body.rate||"") ? body.rate : "-4%";
  if (!text.trim()) return json({ error: "empty" }, 400, h);
  const key = `tts2:${voice}:${rate}:${await sha(text)}`;
  if (env.TR_CACHE) { const hit = await env.TR_CACHE.get(key, "arrayBuffer"); if (hit) return new Response(hit, { headers: { ...h, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000" } }); }
  const q = quem(request, body), res = await cota(env, "reserva", { tipo: "tts", dev: q.dev, ip: q.ip, chars: text.length });
  if (res && !res.ok) return json(limiteMsg(res.motivo, true), 429, h);
  let r = await synth(text, voice, rate, env);
  // Se a voz escolhida não existir nesta região, usa a Francisca (feminina) ou o Antônio (masculina)
  const reserva = FEMALE.test(voice) ? "pt-BR-FranciscaNeural" : "pt-BR-AntonioNeural";
  if (!r.ok && r.status !== 429 && r.status !== 403 && voice !== reserva) r = await synth(text, reserva, rate, env);
  if (!r.ok) { ISO.azErr++; if (res && res.ok) await cota(env, "estorno", { tipo: "tts", dev: q.dev, ip: q.ip, chars: text.length }); }
  if (r.status === 429 || r.status === 403) return json({ error: "quota" }, 429, h);
  if (!r.ok) return json({ error: "upstream", status: r.status }, 502, h);
  const audio = await r.arrayBuffer();
  if (env.TR_CACHE) { try { await env.TR_CACHE.put(key, audio); } catch (e) { console.log("kv", e.message); } }   // cada devocional é gerado uma única vez
  return new Response(audio, { headers: { ...h, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000" } });
}

/* ---------- Devocional diário no Canal do Telegram ---------- */
const SITE = "https://solabiblia.net.br/";
function brToday(){ return new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); }   // Brasília (UTC-3)
async function tg(env, method, payload){
  const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const j = await r.json(); if (!j.ok) throw new Error(`${method}: ${j.description}`); return j;
}
async function postDevocional(env, force){
  if (!env.TG_TOKEN || !env.TG_CHANNEL) return "Configure TG_TOKEN e TG_CHANNEL.";
  const day = brToday(), flag = "tg-posted:" + day;
  if (!force && new Date(Date.now() - 3 * 3600e3).getUTCHours() < 5) return "Antes das 5h.";
  if (!force && await flagGet(env, flag)) return "Já postado hoje.";
  const r = await fetch(`${SITE}devocionais/canal/${day.slice(0, 7)}.json`, { cf: { cacheTtl: 300 } });
  if (!r.ok) return "Mês ainda sem devocionais publicados.";
  const item = (await r.json())[day]; if (!item) return "Sem devocional para hoje.";
  const photo = SITE + item.img + "?v=" + day;
  const plain = item.caption.replace(/<[^>]+>/g, "");
  if (plain.length <= 1024) {
    await tg(env, "sendPhoto", { chat_id: env.TG_CHANNEL, photo, caption: item.caption, parse_mode: "HTML" });
  } else {
    await tg(env, "sendPhoto", { chat_id: env.TG_CHANNEL, photo });
    await tg(env, "sendMessage", { chat_id: env.TG_CHANNEL, text: item.caption, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  }
  await flagSet(env, flag, 3 * 86400);
  return "Postado: " + item.title;
}

/* =====================================================================
   NOTIFICAÇÕES PUSH (Web Push) — aparecem na tela do celular com o app
   fechado: devocional do dia, versões novas e avisos do SOLA.
   ---------------------------------------------------------------------
   Sem configuração extra: as chaves VAPID são criadas pelo próprio Worker
   na primeira vez e guardadas no KV (TR_CACHE). Cada inscrição fica em
   push:sub:<hash> com os dados nos metadados (uma listagem lê todas).
   Rotas:  GET  /push/key          chave pública para o app se inscrever
           POST /push/subscribe    { sub, time:"07:30", topics:{devo,versao,aviso} }
           POST /push/unsubscribe  { endpoint }
           POST /push/test         { endpoint } notificação de teste no próprio aparelho
           GET  /push/feed         últimos avisos (central de notificações do app)
           POST /push/send         { k, title, body, url, topic } (administrador)
           GET  /push/status?k=…   contagem de inscritos (administrador)
   ===================================================================== */
const B64 = {
  enc(buf){ const b = new Uint8Array(buf); let s = ""; for (const x of b) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); },
  dec(str){ const s = atob(String(str).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(str).length + 3) % 4));
    return Uint8Array.from(s, c => c.charCodeAt(0)); }
};
const te = new TextEncoder();
const cat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
async function hmac(key, data){ const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data)); }

/* Chaves VAPID: criadas uma vez e guardadas no KV */
let VAPID = null;
async function vapid(env){
  if (VAPID) return VAPID;
  let v = env.TR_CACHE ? await env.TR_CACHE.get("push:vapid", "json") : null;
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    v = { jwk: await crypto.subtle.exportKey("jwk", kp.privateKey), pub: B64.enc(await crypto.subtle.exportKey("raw", kp.publicKey)) };
    if (env.TR_CACHE) await env.TR_CACHE.put("push:vapid", JSON.stringify(v));
  }
  v.key = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return VAPID = v;
}
async function vapidAuth(endpoint, env){
  const v = await vapid(env), aud = new URL(endpoint).origin;
  const head = B64.enc(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = B64.enc(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.PUSH_CONTACT || "https://solabiblia.net.br/" })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, v.key, te.encode(head + "." + body));
  return `vapid t=${head}.${body}.${B64.enc(sig)}, k=${v.pub}`;
}

/* Criptografia da mensagem (RFC 8291, aes128gcm) */
async function encrypt(payload, p256dh, auth){
  const ua = B64.dec(p256dh), secret = B64.dec(auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const prkKey = await hmac(secret, shared);
  const ikm = await hmac(prkKey, cat(te.encode("WebPush: info\0"), ua, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(te.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(te.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(te.encode(payload), new Uint8Array([2]))));
  const header = new Uint8Array(21); header.set(salt, 0); new DataView(header.buffer).setUint32(16, 4096); header[20] = 65;
  return cat(header, asPub, ct);
}
async function sendPush(s, msg, env){
  const r = await fetch(s.e, { method: "POST", headers: {
      "Authorization": await vapidAuth(s.e, env), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
      "TTL": String(msg.ttl || 86400), "Urgency": msg.urgency || "normal", ...(msg.tag ? { "Topic": msg.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) } : {}) },
    body: await encrypt(JSON.stringify(msg), s.p, s.a) });
  return r.status;
}

/* Inscrições */
async function subKey(endpoint){ return "push:sub:" + (await sha(endpoint)).slice(0, 32); }
function slotOf(time){ const m = /^(\d{1,2}):(\d{2})$/.exec(time || "") || [0, 7, 30]; return { h: Math.min(23, +m[1]), q: Math.floor(Math.min(59, +m[2]) / 15) }; }
async function allSubs(env){
  const out = []; let cursor;
  do {
    const page = await env.TR_CACHE.list({ prefix: "push:sub:", cursor });
    for (const k of page.keys) { const m = k.metadata || await env.TR_CACHE.get(k.name, "json"); if (m && m.e) out.push({ ...m, key: k.name }); }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out;
}

/* Envia para uma lista, respeitando o limite de pedidos por execução; o resto vai para a fila */
const BUDGET = 40;
async function deliver(env, subs, msg, ctx){
  let sent = 0, gone = 0, i = 0;
  for (; i < subs.length && ctx.left > 0; i++) {
    ctx.left--;
    try { const st = await sendPush(subs[i], msg, env);
      if (st === 404 || st === 410) { gone++; await env.TR_CACHE.delete(subs[i].key); } else if (st < 300) sent++; }
    catch (e) { console.log("push", e.message); }
  }
  return { sent, gone, rest: subs.slice(i).map(s => s.key) };
}
async function enqueue(env, msg, keys){
  if (!keys.length) return;
  const q = await env.TR_CACHE.get("push:queue", "json") || [];
  q.push({ msg, keys }); await env.TR_CACHE.put("push:queue", JSON.stringify(q));
}
async function drainQueue(env, ctx){
  const q = await env.TR_CACHE.get("push:queue", "json"); if (!q || !q.length) return;
  const left = [];
  for (const job of q) {
    if (ctx.left <= 0) { left.push(job); continue; }
    const subs = []; for (const k of job.keys) { const m = await env.TR_CACHE.get(k, "json"); if (m) subs.push({ ...m, key: k }); }
    const r = await deliver(env, subs, job.msg, ctx);
    if (r.rest.length) left.push({ msg: job.msg, keys: r.rest });
  }
  if (left.length) await env.TR_CACHE.put("push:queue", JSON.stringify(left)); else await env.TR_CACHE.delete("push:queue");
}
async function broadcast(env, msg, topic, ctx){
  const subs = (await allSubs(env)).filter(s => !s.t || s.t[topic] !== false);
  const r = await deliver(env, subs, msg, ctx); await enqueue(env, msg, r.rest);
  return { total: subs.length, ...r, rest: r.rest.length };
}

/* Central de notificações: últimos 30 avisos */
async function addFeed(env, item){
  const f = await env.TR_CACHE.get("push:feed", "json") || [];
  f.unshift({ id: item.id || ("a" + Date.now()), kind: item.kind, title: item.title, body: item.body, url: item.url, date: new Date().toISOString() });
  await env.TR_CACHE.put("push:feed", JSON.stringify(f.slice(0, 30)));
}

/* Versão nova: compara o sw.js publicado (pequeno) e, se mudou, lê a versão e a novidade no index.html */
async function checkVersion(env, ctx){
  const sw = await fetch(SITE + "sw.js?t=" + Date.now()).then(r => r.ok ? r.text() : "").catch(() => "");
  const cache = (sw.match(/const CACHE = "([^"]+)"/) || [])[1]; if (!cache) return;
  if (await env.TR_CACHE.get("push:swcache") === cache) return;
  await env.TR_CACHE.put("push:swcache", cache);
  const html = await fetch(SITE + "index.html?t=" + Date.now()).then(r => r.ok ? r.text() : "").catch(() => "");
  const ver = (html.match(/const APP_VERSION = "([^"]+)"/) || [])[1]; if (!ver) return;
  const last = await env.TR_CACHE.get("push:version");
  await env.TR_CACHE.put("push:version", ver);
  if (!last || last === ver) return;                    // primeira vez: só registra, não avisa
  const esc = ver.replace(/\./g, "\\.");
  const item = (html.match(new RegExp(`v:"${esc}"[^\\n]*?items:\\["((?:[^"\\\\]|\\\\.)*)"`)) || [])[1] || "Melhorias e correções.";
  const body = item.replace(/\\"/g, '"').replace(/\s+/g, " ");
  const msg = { kind: "versao", title: `SOLA ${ver} chegou`, body: body.length > 170 ? body.slice(0, 167) + "…" : body,
                url: "./index.html#config", tag: "versao", ttl: 7 * 86400 };
  await addFeed(env, { ...msg, id: "v" + ver });
  await broadcast(env, msg, "versao", ctx);
}

/* Devocional no horário de cada pessoa (blocos de 15 minutos, horário de Brasília) */
async function devoTick(env, ctx){
  const br = new Date(Date.now() - 3 * 3600e3), h = br.getUTCHours(), q = Math.floor(br.getUTCMinutes() / 15), day = brToday();
  const flag = `push:devo:${day}:${h}:${q}`;
  if (await flagGet(env, flag)) return;
  await flagSet(env, flag, 86400);
  const subs = (await allSubs(env)).filter(s => s.t && s.t.devo && s.h === h && s.q === q);
  if (!subs.length) return;
  let title = "Devocional de hoje", ref = "";
  try {
    const d = await fetch(`${SITE}devocionais/${day.slice(0, 7)}.json`, { cf: { cacheTtl: 3600 } }).then(r => r.json());
    const it = (d.days || []).find(x => x.day === +day.slice(8)); if (it) { title = it.title; ref = it.ref || ""; }
  } catch {}
  const msg = { kind: "devo", title: "Hora do seu tempo com a Palavra", body: `Devocional de hoje: ${title}`, ref,
                url: "./index.html#devocional", tag: "devo-" + day, ttl: 6 * 3600 };
  const r = await deliver(env, subs, msg, ctx); await enqueue(env, msg, r.rest);
}

async function pushTick(env){
  if (!env.TR_CACHE) return;
  const ctx = { left: BUDGET };
  await drainQueue(env, ctx);
  await devoTick(env, ctx);
  await checkVersion(env, ctx);
}

async function isAdmin(k, env){
  if (!k) return false;
  if ((env.PUSH_ADMIN && k === env.PUSH_ADMIN) || (env.TG_TOKEN && k === env.TG_TOKEN.slice(-6))) return true;
  if (!env.TR_CACHE) return false;
  const h = await env.TR_CACHE.get("adm:hash");                         // senha nova, criada pelo “Esqueci a senha”
  if (h && h === await sha("sola-adm:" + k)) return true;
  return /^[a-f0-9]{48}$/.test(k) && !!(await env.TR_CACHE.get("adm:tok:" + await sha("sola-tok:" + k)));   // aparelho que entrou pelo código do e-mail
}

/* ---------- Esqueci a senha do administrador: código por e-mail ----------
   Precisa no Cloudflare: Binding "Send email" com o nome EMAIL (destino = o Gmail do administrador,
   já verificado no Email Routing) e a variável ADMIN_EMAIL com esse mesmo endereço.
   O código vale 15 minutos e só pode ser tentado 5 vezes. */
async function admEmail(env, codigo){
  const EmailMessage = env._EmailMessage || (await import("cloudflare:email")).EmailMessage;   // _EmailMessage: só nos testes
  const de = env.ADMIN_FROM || "nao-responda@solabiblia.net.br", para = env.ADMIN_EMAIL;
  const b64 = t => btoa(unescape(encodeURIComponent(t)));
  const corpo = `Olá, Rafael.\r\n\r\nSeu código para criar uma nova senha de administrador do SOLA é:\r\n\r\n    ${codigo}\r\n\r\nEle vale por 15 minutos. Se não foi você que pediu, ignore este e-mail: a senha atual continua valendo.\r\n\r\nSOLA | Bíblia & Teologia`;
  const raw = [`From: SOLA | Biblia & Teologia <${de}>`, `To: <${para}>`, `Subject: =?UTF-8?B?${b64("SOLA · código para nova senha de administrador")}?=`,
    `Message-ID: <${crypto.randomUUID()}@solabiblia.net.br>`, `Date: ${new Date().toUTCString()}`, "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(corpo).replace(/.{76}/g, "$&\r\n")].join("\r\n");
  await env.EMAIL.send(new EmailMessage(de, para, raw));
}
const mascara = e => String(e || "").replace(/^(.)(.*)(.@.*)$/, (m, a, b, c) => a + "*".repeat(Math.min(6, b.length)) + c);

/* Resumo do contador de instalações (lê só os metadados das chaves st:*) */
async function statsResumo(env){
  const devs = []; let cursor;
  do { const page = await env.TR_CACHE.list({ prefix: "st:", cursor }); page.keys.forEach(k => k.metadata && devs.push(k.metadata)); cursor = page.list_complete ? null : page.cursor; } while (cursor);
  const hoje = brToday(), dias = n => { const d = new Date(hoje + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const d7 = dias(6), d30 = dias(29), porDia = {};
  for (let i = 29; i >= 0; i--) porDia[dias(i)] = 0;
  devs.forEach(m => { if (m.f in porDia) porDia[m.f]++; });
  const cnt = f => devs.filter(f).length;
  return { aparelhos: devs.length, instalados: cnt(m => m.i), iphone: cnt(m => m.o === "ios"), android: cnt(m => m.o === "android"), computador: cnt(m => m.o === "desktop"),
           novosHoje: cnt(m => m.f === hoje), novos7: cnt(m => m.f >= d7), novos30: cnt(m => m.f >= d30), ativos30: cnt(m => m.l >= d30),
           inscritosPush: (await allSubs(env)).length, porDia, desde: devs.reduce((a, m) => !a || m.f < a ? m.f : a, "") };
}

async function pushRoute(request, env, h){
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (!env.TR_CACHE) return json({ error: "config", message: "Ligue o KV TR_CACHE no Worker." }, 500, h);
  const path = new URL(request.url).pathname, qs = new URL(request.url).searchParams;
  if (path === "/push/key") return json({ key: (await vapid(env)).pub }, 200, { ...h, "Cache-Control": "public, max-age=3600" });
  if (path === "/push/feed") return json({ items: await env.TR_CACHE.get("push:feed", "json") || [] }, 200, { ...h, "Cache-Control": "public, max-age=300" });
  if (path === "/push/status") {
    if (!await isAdmin(qs.get("k"), env)) return json({ error: "auth" }, 403, h);
    const subs = await allSubs(env);
    return json({ inscritos: subs.length, devocional: subs.filter(s => s.t?.devo).length, fila: (await env.TR_CACHE.get("push:queue", "json") || []).length,
                  versao: await env.TR_CACHE.get("push:version") }, 200, h);
  }
  if (path === "/push/stats") {                        // contagem de instalações (só administrador)
    if (!await isAdmin(qs.get("k"), env)) return json({ error: "auth" }, 403, h);
    return json(await statsResumo(env), 200, h);
  }
  if (request.method !== "POST") return json({ error: "method" }, 405, h);
  let b; try { b = await request.json(); } catch { return json({ error: "json" }, 400, h); }
  if (path === "/push/recuperar") {                      // envia um código para o e-mail do administrador
    if (!env.EMAIL || !env.ADMIN_EMAIL) return json({ error: "email-off" }, 503, h);
    if (await env.TR_CACHE.get("adm:rc:espera")) return json({ error: "espere" }, 429, h);
    const codigo = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    await env.TR_CACHE.put("adm:code", JSON.stringify({ h: await sha("sola-cod:" + codigo), t: 0 }), { expirationTtl: 900 });
    await env.TR_CACHE.put("adm:rc:espera", "1", { expirationTtl: 60 });
    try { await admEmail(env, codigo); } catch (e) { return json({ error: "email", detalhe: String(e.message || e).slice(0, 80) }, 502, h); }
    return json({ ok: true, para: mascara(env.ADMIN_EMAIL) }, 200, h);
  }
  if (path === "/push/entrar") {                         // entrar sem senha: código do e-mail → chave própria deste aparelho
    const c = await env.TR_CACHE.get("adm:code", "json"); if (!c) return json({ error: "expirado" }, 400, h);
    if (c.h !== await sha("sola-cod:" + String(b.codigo || "").trim())) {
      c.t = (c.t || 0) + 1; if (c.t >= 5) await env.TR_CACHE.delete("adm:code"); else await env.TR_CACHE.put("adm:code", JSON.stringify(c), { expirationTtl: 900 });
      return json({ error: "codigo", restam: Math.max(0, 5 - c.t) }, 400, h);
    }
    const tok = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, "0")).join("");
    await env.TR_CACHE.put("adm:tok:" + await sha("sola-tok:" + tok), JSON.stringify({ em: brToday() })); await env.TR_CACHE.delete("adm:code");
    return json({ ok: true, chave: tok }, 200, h);
  }
  if (path === "/push/redefinir") {                      // código certo + senha nova (mínimo 8 caracteres)
    const c = await env.TR_CACHE.get("adm:code", "json"); if (!c) return json({ error: "expirado" }, 400, h);
    const nova = String(b.nova || "");
    if (nova.length < 8) return json({ error: "curta" }, 400, h);
    if (c.h !== await sha("sola-cod:" + String(b.codigo || "").trim())) {
      c.t = (c.t || 0) + 1; if (c.t >= 5) await env.TR_CACHE.delete("adm:code"); else await env.TR_CACHE.put("adm:code", JSON.stringify(c), { expirationTtl: 900 });
      return json({ error: "codigo", restam: Math.max(0, 5 - c.t) }, 400, h);
    }
    await env.TR_CACHE.put("adm:hash", await sha("sola-adm:" + nova)); await env.TR_CACHE.delete("adm:code");
    return json({ ok: true }, 200, h);
  }
  if (path === "/push/ping") {                          // contador anônimo: um código aleatório por aparelho, sem dados pessoais
    const id = String(b.id || ""); if (!/^[a-f0-9]{16,32}$/.test(id)) return json({ error: "id" }, 400, h);
    const os = ["ios","android","desktop"].includes(b.os) ? b.os : "outro", inst = b.inst ? 1 : 0, hoje = brToday(), key = "st:" + id;
    const old = (await env.TR_CACHE.getWithMetadata(key)).metadata;
    const m = { f: old?.f || hoje, l: hoje, i: (old?.i || inst) ? 1 : 0, o: os, v: String(b.v || "").slice(0, 12) };
    if (!old || old.l !== m.l || old.i !== m.i || old.o !== m.o) await env.TR_CACHE.put(key, "1", { metadata: m });
    return json({ ok: true }, 200, h);
  }
  if (path === "/push/subscribe") {
    const s = b.sub || {}, e = String(s.endpoint || ""), p = s.keys?.p256dh, a = s.keys?.auth;
    if (!/^https:\/\//.test(e) || !p || !a || e.length > 800) return json({ error: "sub" }, 400, h);
    const { h: hh, q } = slotOf(b.time), t = { devo: b.topics?.devo !== false, versao: b.topics?.versao !== false, aviso: b.topics?.aviso !== false };
    const meta = { e, p, a, h: hh, q, t, d: brToday() };
    const key = await subKey(e), str = JSON.stringify(meta);
    await env.TR_CACHE.put(key, str, str.length < 1000 ? { metadata: meta } : {});
    return json({ ok: true }, 200, h);
  }
  if (path === "/push/test") {                         // "Testar notificação": só para o próprio aparelho
    const subs = (await allSubs(env)).filter(x => x.e === String(b.endpoint || ""));
    if (!subs.length) return json({ error: "nao-inscrito" }, 404, h);
    const st = await sendPush(subs[0], { kind: "aviso", title: "SOLA | Bíblia & Teologia", body: "Pronto! As notificações estão chegando neste aparelho.", url: "./index.html#config", tag: "teste" }, env);
    return json({ ok: st < 300, status: st }, 200, h);
  }
  if (path === "/push/unsubscribe") { if (b.endpoint) await env.TR_CACHE.delete(await subKey(String(b.endpoint))); return json({ ok: true }, 200, h); }
  if (path === "/push/send") {
    if (!await isAdmin(b.k, env)) return json({ error: "auth" }, 403, h);
    const title = String(b.title || "").slice(0, 80).trim(), body = String(b.body || "").slice(0, 240).trim();
    if (!title) return json({ error: "title" }, 400, h);
    const topic = ["aviso", "versao", "devo"].includes(b.topic) ? b.topic : "aviso";
    const msg = { kind: topic, title, body, url: /^\.\/index\.html#[a-z0-9-]*$/i.test(b.url || "") ? b.url : "./index.html#inicio", tag: "aviso-" + Date.now(), ttl: 3 * 86400 };
    if (b.test) { const subs = (await allSubs(env)).filter(s => s.e === b.endpoint); const r = await deliver(env, subs, msg, { left: 5 }); return json({ ok: true, teste: true, ...r, rest: 0 }, 200, h); }
    if (b.feed !== false) await addFeed(env, msg);
    return json({ ok: true, ...await broadcast(env, msg, topic, { left: BUDGET }) }, 200, h);
  }
  return json({ error: "rota" }, 404, h);
}

/* =====================================================================
   LIMITES DE USO E ALERTAS — para o SOLA não "estourar" com muita gente
   ---------------------------------------------------------------------
   Um Durable Object (COTA, grátis no plano gratuito) conta, por dia:
     · traduções novas (que custam cota do Microsoft Translator) por aparelho e por rede (IP);
     · vozes novas (Azure Speech) por aparelho;
     · pedidos ao Worker e leituras/gravações no KV (limites do plano grátis da Cloudflare).
   Quando passa de 70% de algum limite, avisa o administrador:
     · em mensagem privada no Telegram (/telegram/vincular?k=<senha do admin>); o canal público só se ALERTA_CANAL = "sim";
     · e o GitHub abre um "issue" de alerta (workflow monitor-uso.yml), que chega por e-mail.
   GET /uso  → resumo público, só números (sem nenhum dado pessoal).
   Limites podem ser ajustados em Settings › Variables, sem mexer no código:
     LIM_DEV_CHARS (40000)  caracteres novos por aparelho/dia  · LIM_DEV_REQ (600) pedidos por aparelho/dia
     LIM_IP_CHARS (150000)  caracteres novos por rede/dia      · LIM_TTS_DEV (15) vozes novas por aparelho/dia
     AZ_MES (2000000) cota mensal do Translator  · SPEECH_MES (500000) cota mensal do Speech
   ===================================================================== */
const ALERTA = 0.7;
function limiteMsg(motivo, voz){
  const o = voz ? "vozes naturais novas" : "traduções novas";
  const m = motivo === "mensal" ? `A cota mensal de ${o} do SOLA está quase no fim. Volta a funcionar no início do próximo mês.`
          : motivo === "rede" ? `Esta rede atingiu o limite diário de ${o} do SOLA. Renova amanhã.`
          : `Este aparelho atingiu o limite diário de ${o} do SOLA. Renova amanhã (meia-noite).`;
  return { error: "limite", motivo, message: m };
}
function limites(env){
  const n = (v, d) => (Number(v) > 0 ? Number(v) : d);
  return { devChars: n(env.LIM_DEV_CHARS, 40000), devReq: n(env.LIM_DEV_REQ, 600), ipChars: n(env.LIM_IP_CHARS, 150000),
           ipReq: n(env.LIM_IP_REQ, 3000), ttsDev: n(env.LIM_TTS_DEV, 15), azMes: n(env.AZ_MES, 2000000), spMes: n(env.SPEECH_MES, 500000),
           kvW: 1000, kvR: 100000, kvL: 1000, req: 100000, syncBytes: n(env.LIM_SYNC_BYTES, 1000000000),
           pago: !!env.AZURE_KEY2, pagoMes: env.AZURE_KEY2 ? n(env.AZ_PAGO_MES, 2000000) : 0,
           loteDia: n(env.LIM_LOTE_DIA, env.AZURE_KEY2 || brToday() <= "2026-12-31" ? 80000 : 40000) };   // 27/12: dobrado até 31/12 a pedido do Rafael (já publicado), volta a 40 mil em 1º/1   // com o recurso pago, o lote diário dobra   // tradução automática do GitHub: até 40 mil caracteres por dia (~1,2 milhão/mês)   // 1 GB (o plano grátis da Cloudflare tem 5 GB)
}
/* contadores do KV e de pedidos deste isolado, enviados ao COTA junto com a próxima chamada */
const ISO = { req: 0, kvR: 0, kvW: 0, kvL: 0, kvErr: 0, trCache: 0, azErr: 0, dia: "", porDev: new Map(), porIp: new Map(), ultimo: 0 };
const ISO_K = ["req", "kvR", "kvW", "kvL", "kvErr", "trCache", "azErr"];
/* limite de pedidos por aparelho/rede contado neste isolado (traduções do cache não chamam o COTA a cada vez) */
function pedidoLocal(q, L){
  const d = brToday(); if (ISO.dia !== d) { ISO.dia = d; ISO.porDev.clear(); ISO.porIp.clear(); }
  if (q.dev) { const n = (ISO.porDev.get(q.dev) || 0) + 1; ISO.porDev.set(q.dev, n); if (n > L.devReq) return "aparelho"; }
  if (q.ip) { const n = (ISO.porIp.get(q.ip) || 0) + 1; ISO.porIp.set(q.ip, n); if (n > L.ipReq) return "rede"; }
  return "";
}
/* envia os contadores acumulados ao COTA de vez em quando (a cada ~60 pedidos ou 2 minutos) */
function talvezEnviar(env, ctx){ if (ISO.req >= 60 || Date.now() - ISO.ultimo > 120000) { ISO.ultimo = Date.now(); const p = cota(env, "conta", {}); if (ctx && ctx.waitUntil) ctx.waitUntil(p); } }
function wrapKV(kv){
  if (!kv || kv.__w) return kv;
  return { __w: true,
    get: (...a) => { ISO.kvR++; return kv.get(...a); },
    getWithMetadata: (...a) => { ISO.kvR++; return kv.getWithMetadata(...a); },
    list: (...a) => { ISO.kvL++; return kv.list(...a); },
    put: async (...a) => { ISO.kvW++; try { return await kv.put(...a); } catch (e) { ISO.kvErr++; throw e; } },
    delete: async (...a) => { ISO.kvW++; try { return await kv.delete(...a); } catch (e) { ISO.kvErr++; throw e; } } };
}
function wrapEnv(env){ return env.TR_CACHE && !env.TR_CACHE.__w ? { ...env, TR_CACHE: wrapKV(env.TR_CACHE) } : env; }
function cotaStub(env){ return env.COTA ? env.COTA.get(env.COTA.idFromName("sola-global")) : null; }
async function cota(env, path, body){
  const st = cotaStub(env); if (!st) return null;
  const iso = {}; for (const k of ISO_K) { iso[k] = ISO[k]; ISO[k] = 0; }
  try { const r = await st.fetch("https://cota/" + path, { method: "POST", body: JSON.stringify({ ...body, iso }) }); return await r.json(); }
  catch (e) { for (const k of ISO_K) ISO[k] += iso[k]; return null; }
}
const devOk = id => (/^[a-f0-9]{16,32}$/.test(String(id || "")) ? String(id) : "");
const quem = (request, body) => ({ dev: devOk(body && body.dev), ip: request.headers.get("CF-Connecting-IP") || "" });
/* Marcas "já feito hoje" (devocional, push) no COTA, para não gastar gravações do KV a cada 15 minutos */
async function flagGet(env, k){ const r = await cota(env, "flag", { op: "get", k }); if (r) return !!r.v; return env.TR_CACHE ? !!(await env.TR_CACHE.get(k)) : false; }
async function flagSet(env, k, ttl){ const r = await cota(env, "flag", { op: "set", k, ttl }); if (r && r.ok) return; if (env.TR_CACHE) await env.TR_CACHE.put(k, "1", { expirationTtl: ttl || 86400 }); }

/* Cache das traduções em Durable Objects (SQLite), dividido em 256 gavetas pelo começo do hash da chave */
function trcStub(env, key){ if (!env.COTA) return null; const h = key.slice(-2); return env.COTA.get(env.COTA.idFromName("trc:" + h)); }
async function trcGet(env, key){ const st = trcStub(env, key); if (!st) return null;
  try { const r = await st.fetch("https://cota/trc", { method: "POST", body: JSON.stringify({ op: "get", k: key }) }); const j = await r.json(); return typeof j.v === "string" ? j.v : null; } catch { return null; } }
async function trcPut(env, key, v){ const st = trcStub(env, key); if (!st) return;
  try { await st.fetch("https://cota/trc", { method: "POST", body: JSON.stringify({ op: "put", k: key, v }) }); } catch (e) { console.log("trc", e.message); } }

export class Cota {
  constructor(state, env){
    this.state = state; this.env = env; this.sql = state.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS uso (dia TEXT, k TEXT, c INTEGER DEFAULT 0, r INTEGER DEFAULT 0, PRIMARY KEY (dia, k))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS tot (p TEXT PRIMARY KEY, j TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS flag (k TEXT PRIMARY KEY, ate INTEGER)");
  }
  tot(p){ const r = [...this.sql.exec("SELECT j FROM tot WHERE p = ?", p)][0]; return r ? JSON.parse(r.j) : {}; }
  setTot(p, o){ this.sql.exec("INSERT INTO tot (p, j) VALUES (?, ?) ON CONFLICT(p) DO UPDATE SET j = excluded.j", p, JSON.stringify(o)); }
  linha(dia, k){ const r = [...this.sql.exec("SELECT c, r FROM uso WHERE dia = ? AND k = ?", dia, k)][0]; return r || { c: 0, r: 0 }; }
  soma(dia, k, c, r){ this.sql.exec("INSERT INTO uso (dia, k, c, r) VALUES (?, ?, ?, ?) ON CONFLICT(dia, k) DO UPDATE SET c = c + excluded.c, r = r + excluded.r", dia, k, c, r); }
  async fetch(request){
    const path = new URL(request.url).pathname.slice(1);
    if (path === "bib-put" || path === "bib-get") return this.bibAudio(path, request);
    let b = {}; try { b = await request.json(); } catch {}
    if (path === "trc") {                                    // gaveta do cache de traduções
      this.sql.exec("CREATE TABLE IF NOT EXISTS trc (k TEXT PRIMARY KEY, v TEXT)");
      if (b.op === "put" && typeof b.v === "string") this.sql.exec("INSERT OR REPLACE INTO trc (k, v) VALUES (?, ?)", String(b.k), b.v);
      const r = b.op === "get" ? [...this.sql.exec("SELECT v FROM trc WHERE k = ?", String(b.k))][0] : null;
      return new Response(JSON.stringify({ ok: true, v: r ? r.v : null }), { headers: { "Content-Type": "application/json" } });
    }
    if (path === "cofre") {                                  // cofre de sincronização: cada chave fica com a versão mais recente
      this.sql.exec("CREATE TABLE IF NOT EXISTS cofre (k TEXT PRIMARY KEY, j TEXT, ts INTEGER)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS copia (sem TEXT PRIMARY KEY, j TEXT, ts INTEGER, b INTEGER)");   // cópias semanais (as 4 últimas)
      const resp = o => new Response(JSON.stringify(o), { headers: { "Content-Type": "application/json" } });
      const tudo = () => { const data = {}, ts = {}; for (const r of this.sql.exec("SELECT k, j, ts FROM cofre")) { data[r.k] = JSON.parse(r.j); ts[r.k] = r.ts; } return { data, ts }; };
      const tamanho = () => [...this.sql.exec("SELECT COALESCE(SUM(LENGTH(j)),0) AS n FROM cofre")][0].n;
      if (b.apagar) {                                         // "Apagar meus dados da nuvem": apaga também as cópias semanais
        this.sql.exec("DELETE FROM cofre"); this.sql.exec("DELETE FROM copia"); try { await this.state.storage.deleteAlarm(); } catch {}
        return resp({ ok: true, apagado: true, bytes: 0 });
      }
      if (b.copias) return resp({ ok: true, copias: [...this.sql.exec("SELECT sem, ts, b FROM copia ORDER BY ts DESC")].map(r => ({ sem: r.sem, ts: r.ts, bytes: r.b })) });
      if (b.restaurar) { const r = [...this.sql.exec("SELECT j FROM copia WHERE sem = ?", String(b.restaurar))][0];
        return resp(r ? { ok: true, ...JSON.parse(r.j) } : { ok: false, message: "cópia não encontrada" }); }
      try { await this.state.storage.setAlarm(Date.now() + 365 * 864e5); } catch {}   // sem uso por 12 meses: apaga sozinho
      /* cópia semanal ANTES de gravar as mudanças: se um aparelho estragar os dados, dá para voltar à semana anterior */
      const ult = [...this.sql.exec("SELECT MAX(ts) AS t FROM copia")][0].t || 0, atual = tamanho();
      if (atual > 0 && Date.now() - ult > 7 * 864e5) {
        this.sql.exec("INSERT OR REPLACE INTO copia (sem, j, ts, b) VALUES (?, ?, ?, ?)", new Date().toISOString().slice(0, 10), JSON.stringify(tudo()), Date.now(), atual);
        this.sql.exec("DELETE FROM copia WHERE sem NOT IN (SELECT sem FROM copia ORDER BY ts DESC LIMIT 4)");
      }
      const ok = /^[A-Za-z0-9]{1,24}$/, LIM = 2000000;          // até 2 MB por pessoa
      for (const [k, v] of Object.entries(b.data || {})) {
        if (!ok.test(k)) continue; const ts = Number((b.ts || {})[k]) || 1, j = JSON.stringify(v);
        const r = [...this.sql.exec("SELECT ts, LENGTH(j) AS n FROM cofre WHERE k = ?", k)][0];
        if (tamanho() - (r ? r.n : 0) + j.length > LIM) continue;
        if (!r || ts > r.ts) this.sql.exec("INSERT INTO cofre (k, j, ts) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET j = excluded.j, ts = excluded.ts", k, j, ts);
      }
      return resp({ ok: true, ...tudo(), bytes: tamanho() });
    }
    const dia = brToday(), mes = dia.slice(0, 7), L = limites(this.env);
    const D = this.tot("d:" + dia), M = this.tot("m:" + mes);
    const add = (o, k, v) => { o[k] = (o[k] || 0) + (v || 0); };
    if (b.iso) { for (const k of ISO_K) add(D, k, b.iso[k]); }
    let out = { ok: true };
    if (path === "flag") {
      const now = Date.now();
      if (b.op === "set") this.sql.exec("INSERT INTO flag (k, ate) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET ate = excluded.ate", String(b.k), now + (b.ttl || 86400) * 1000);
      else { const r = [...this.sql.exec("SELECT ate FROM flag WHERE k = ?", String(b.k))][0]; out = { ok: true, v: !!(r && r.ate > now) }; }
      if (Math.random() < 0.02) this.sql.exec("DELETE FROM flag WHERE ate < ?", now);
    } else if (path === "reserva") {                         // antes de chamar o Azure: ainda cabe na cota?
      const tipo = b.tipo === "tts" ? "tts" : "tr", n = Math.max(0, Number(b.chars) || 0); let pago = false;
      const dv = b.dev ? this.linha(dia, tipo + ":d:" + b.dev) : { c: 0, r: 0 }, ip = b.ip ? this.linha(dia, tipo + ":i:" + b.ip) : { c: 0, r: 0 };
      let motivo = "";
      if (tipo === "tr") {
        if (b.lote && (D.loteChars || 0) + n > L.loteDia) motivo = "lote";
        else if (b.dev && dv.c + n > L.devChars) motivo = "aparelho";
        else if (b.ip && ip.c + n > L.ipChars) motivo = "rede";
        else if ((M.trChars || 0) - (M.trPago || 0) + n > L.azMes * 0.97) {        // acabou o grátis do mês
          if (L.pago && (M.trPago || 0) + n <= L.pagoMes) pago = true;          // passa para o recurso pago (até o teto)
          else motivo = "mensal";
        }
      } else {
        if (b.dev && dv.r + 1 > L.ttsDev) motivo = "aparelho";
        else if (b.ip && ip.r + 1 > L.ttsDev * 10) motivo = "rede";
        else if ((M.spChars || 0) + n > L.spMes * 0.97) motivo = "mensal";
      }
      if (motivo) { add(D, tipo === "tr" ? "trBloq" : "ttsBloq", 1); if (b.dev) this.soma(dia, "bloq:" + b.dev, 0, 1); out = { ok: false, motivo }; }
      else {
        if (b.dev) this.soma(dia, tipo + ":d:" + b.dev, n, 1); if (b.ip) this.soma(dia, tipo + ":i:" + b.ip, n, 1);
        if (tipo === "tr") { add(D, "trNovo", 1); add(D, "trChars", n); add(M, "trChars", n); if (b.lote) add(D, "loteChars", n); if (pago) add(M, "trPago", n); }
        else { add(D, "ttsNovo", 1); add(D, "spChars", n); add(M, "spChars", n); }
        out = { ok: true, pago, resta: tipo === "tr" ? Math.max(0, L.devChars - dv.c - n) : Math.max(0, L.ttsDev - dv.r - 1) };
      }
    } else if (path === "estorno") {                        // o Azure falhou: devolve o que foi reservado
      const tipo = b.tipo === "tts" ? "tts" : "tr", n = Math.max(0, Number(b.chars) || 0);
      if (b.dev) this.soma(dia, tipo + ":d:" + b.dev, -n, -1); if (b.ip) this.soma(dia, tipo + ":i:" + b.ip, -n, -1);
      if (tipo === "tr") { add(D, "trNovo", -1); add(D, "trChars", -n); add(M, "trChars", -n); if (b.lote) add(D, "loteChars", -n); if (b.pago) add(M, "trPago", -n); }
      else { add(D, "ttsNovo", -1); add(D, "spChars", -n); add(M, "spChars", -n); }
    } else if (path === "pago") {                            // o grátis acabou antes da nossa conta: o trecho foi para o recurso pago
      const n = Math.max(0, Number(b.chars) || 0); if (L.pago) add(M, "trPago", n);
    } else if (path === "conta") {                           // só os contadores acumulados (vêm em b.iso)
      if (b.sync) add(D, "syncReq", 1);
      if (b.syncId && typeof b.syncBytes === "number") {      // espaço ocupado pela sincronização (soma de todos os cofres)
        this.sql.exec("CREATE TABLE IF NOT EXISTS syncsz (id TEXT PRIMARY KEY, b INTEGER, ts INTEGER)");
        if (b.syncBytes > 0) this.sql.exec("INSERT INTO syncsz (id, b, ts) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET b = excluded.b, ts = excluded.ts", String(b.syncId), b.syncBytes, Date.now());
        else this.sql.exec("DELETE FROM syncsz WHERE id = ?", String(b.syncId));
        this.sql.exec("DELETE FROM syncsz WHERE ts < ?", Date.now() - 366 * 864e5);
      }
      if (b.bloqueio) { add(D, "trBloq", 1); if (b.dev) this.soma(dia, "bloq:" + b.dev, 0, 1); }
    } else if (path === "stat") {                            // uso anônimo do app: telas abertas e aparelhos por dia
      const A = this.tot("app:" + dia), T = b.telas && typeof b.telas === "object" ? b.telas : {};
      A.telas = A.telas || {};
      for (const [k, v] of Object.entries(T).slice(0, 30)) { if (/^[a-z0-9-]{1,24}$/.test(k)) A.telas[k] = (A.telas[k] || 0) + Math.min(50, Math.max(0, Number(v) || 0)); }
      if (b.dev) { const novo = !this.linha(dia, "vis:" + b.dev).r; this.soma(dia, "vis:" + b.dev, 0, 1);
        if (novo) { add(A, "aparelhos", 1); if (b.inst) add(A, "instalados", 1); if (b.lang) { A.idiomas = A.idiomas || {}; add(A.idiomas, b.lang, 1); } } }
      this.setTot("app:" + dia, A);
    } else if (path === "admin") {
      if (b.chat) { const A = this.tot("admin"); A.chat = String(b.chat); this.setTot("admin", A); out = { ok: true }; }
    } else if (path === "biblia") {
      out = this.biblia(b, D, M, L, dia);
    } else if (path === "uso") {
      out = this.resumo(D, M, L, dia);
    }
    this.setTot("d:" + dia, D); this.setTot("m:" + mes, M);
    if (Math.random() < 0.01) { const velho = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10); this.sql.exec("DELETE FROM uso WHERE dia < ?", velho); this.sql.exec("DELETE FROM tot WHERE p LIKE 'd:%' AND p < ?", "d:" + velho); }
    await this.alertas(D, M, L, dia);
    return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
  }
  async bibAudio(path, request){                           // gaveta do áudio de um livro da Bíblia (um capítulo pode ter várias partes)
    this.sql.exec("CREATE TABLE IF NOT EXISTS aud (c TEXT, p INTEGER, v BLOB, PRIMARY KEY (c, p))");
    const q = new URL(request.url).searchParams, c = String(q.get("c") || "");
    if (path === "bib-put") {
      const a = await request.arrayBuffer(); if (!a.byteLength) return new Response("vazio", { status: 400 });
      this.sql.exec("INSERT OR REPLACE INTO aud (c, p, v) VALUES (?, ?, ?)", c, Number(q.get("p")) || 0, a);
      return new Response("ok");
    }
    const rows = [...this.sql.exec("SELECT v FROM aud WHERE c = ? ORDER BY p", c)];
    if (!rows.length) return new Response("não gravado", { status: 404 });
    return new Response(new Blob(rows.map(r => r.v)), { headers: { "Content-Type": "audio/mpeg" } });
  }
  biblia(b, D, M, L, dia){                                  // progresso e ritmo da gravação da Bíblia em áudio
    const P = this.tot("biblia"), add = (o, k, v) => { o[k] = (o[k] || 0) + (v || 0); }, n = Math.max(0, Number(b.chars) || 0);
    const reserva = Number(this.env.BIB_RESERVA) > 0 ? Number(this.env.BIB_RESERVA) : 60000, teto = L.spMes * 0.97 - reserva;
    const hoje = new Date(dia + "T12:00:00Z"), diasMes = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, 0)).getUTCDate();
    const resta = diasMes - hoje.getUTCDate() + 1;
    if (b.op === "estado") return { ...P, mes: { biblia: M.bibChars || 0, vozNaturalTotal: M.spChars || 0, teto: Math.round(teto) } };
    if (b.op === "reserva") {
      if (Number(b.i) !== (P.i || 0)) return { ok: false, motivo: "ordem" };
      const livre = teto - (M.spChars || 0), cotaDia = (livre + (D.bibChars || 0)) / resta;
      if (n > livre) return { ok: false, motivo: "mes" };
      if ((D.bibChars || 0) > 0 && (D.bibChars || 0) + n > cotaDia) return { ok: false, motivo: "dia" };
      add(D, "spChars", n); add(M, "spChars", n); add(D, "bibChars", n); add(M, "bibChars", n);
      return { ok: true };
    }
    if (b.op === "amostra") { P.amostra = true; this.setTot("biblia", P); return { ok: true }; }
    if (b.op === "espera") { P.espera = { motivo: String(b.motivo || "").slice(0, 20), em: new Date().toISOString() }; this.setTot("biblia", P); return { ok: true }; }
    if (b.op === "estorno" || b.op === "erro") {
      if (b.op === "estorno") { add(D, "spChars", -n); add(M, "spChars", -n); add(D, "bibChars", -n); add(M, "bibChars", -n); }
      P.erros = (P.erros || 0) + 1; P.ultimoErro = { msg: String(b.msg || "").slice(0, 60), em: new Date().toISOString() };
      if (b.pausa) P.pausa = Date.now() + 6 * 36e5;
      this.setTot("biblia", P); return { ok: true };
    }
    if (b.op === "feito" && Number(b.i) === (P.i || 0)) {
      P.i = (P.i || 0) + 1; P.feitos = P.i; add(P, "chars", n); add(P, "bytes", Number(b.bytes) || 0);
      P.ultimo = { cap: `${b.b} ${b.c}`, partes: b.partes, em: new Date().toISOString() }; if (!P.inicio) P.inicio = dia;
      this.setTot("biblia", P);
    }
    return { ok: true };
  }
  async alarm(){                                              // cofre de sincronização sem uso há 12 meses
    try { this.sql.exec("DELETE FROM cofre"); } catch {}
  }
    syncTotal(){ try { this.sql.exec("CREATE TABLE IF NOT EXISTS syncsz (id TEXT PRIMARY KEY, b INTEGER, ts INTEGER)"); return [...this.sql.exec("SELECT COALESCE(SUM(b),0) AS n, COUNT(*) AS c FROM syncsz")][0].n; } catch { return 0; } }
  syncPessoas(){ try { return [...this.sql.exec("SELECT COUNT(*) AS c FROM syncsz")][0].c; } catch { return 0; } }
  medidas(D, M, L){
    const dm = new Date(); const diaMes = Number(brToday().slice(8, 10)), diasMes = new Date(dm.getUTCFullYear(), dm.getUTCMonth() + 1, 0).getDate();
    return [
      ["Tradução (Microsoft) no mês", (M.trChars || 0) - (M.trPago || 0), L.azMes, "caracteres"],
      ...(L.pago ? [["Tradução paga no mês (≈ US$ " + ((M.trPago || 0) / 1e6 * 10).toFixed(2) + ")", M.trPago || 0, L.pagoMes, "caracteres"]] : []),
      ["Voz natural (Azure Speech) no mês", M.spChars || 0, L.spMes, "caracteres"],
      ["Bíblia em áudio gravada no mês (já somada na voz natural)", M.bibChars || 0, L.spMes, "caracteres"],
      ["Pedidos ao servidor hoje", D.req || 0, L.req, "pedidos"],
      ["Leituras do KV hoje", D.kvR || 0, L.kvR, "leituras"],
      ["Gravações do KV hoje", D.kvW || 0, L.kvW, "gravações"],
      ["Listagens do KV hoje", D.kvL || 0, L.kvL, "listagens"],
      ["Espaço da sincronização (com as cópias semanais)", this.syncTotal() * 5, L.syncBytes, "bytes"],
      ["Tradução automática do GitHub hoje", D.loteChars || 0, L.loteDia, "caracteres"],
      ["Ritmo da tradução (projeção do mês)", Math.round((M.trChars || 0) / Math.max(1, diaMes) * diasMes), L.azMes + L.pagoMes, "caracteres"]
    ].map(([nome, v, lim, un]) => ({ nome, valor: v, limite: lim, unidade: un, pct: Math.round(v / lim * 100) }));
  }
  resumo(D, M, L, dia){
    const med = this.medidas(D, M, L), max = Math.max(...med.filter(m => alertavel(m, M)).map(m => m.pct));
    const bloq = [...this.sql.exec("SELECT COUNT(*) AS n FROM uso WHERE dia = ? AND k LIKE 'bloq:%'", dia)][0].n;
    const aparelhos = [...this.sql.exec("SELECT COUNT(*) AS n FROM uso WHERE dia = ? AND k LIKE 'tr:d:%'", dia)][0].n;
    const status = max >= 90 || (D.kvErr || 0) > 0 ? "critico" : max >= ALERTA * 100 || bloq >= 10 || (D.azErr || 0) >= 5 ? "atencao" : "ok";
    return { status, dia, medidas: med,
      hoje: { traducoesDoCache: D.trCache || 0, traducoesNovas: D.trNovo || 0, caracteresNovos: D.trChars || 0, vozesNovas: D.ttsNovo || 0,
              aparelhosQueTraduziram: aparelhos, aparelhosNoLimite: bloq, pedidosRecusadosPorLimite: (D.trBloq || 0) + (D.ttsBloq || 0), errosDoAzure: D.azErr || 0, falhasDeGravacaoKV: D.kvErr || 0 },
      limitesPorAparelho: { caracteresPorDia: L.devChars, pedidosPorDia: L.devReq, vozesNovasPorDia: L.ttsDev },
      alertasHoje: (this.tot("al:" + dia).lista || []), telegramAtivo: !!this.tot("admin").chat, app: this.usoApp(dia), sincronizacoesHoje: D.syncReq || 0, pessoasComSincronizacao: this.syncPessoas() };
  }
  usoApp(dia){
    const dias = []; const t0 = new Date(dia + "T12:00:00Z");
    for (let i = 6; i >= 0; i--) { const d = new Date(t0.getTime() - i * 864e5).toISOString().slice(0, 10), A = this.tot("app:" + d);
      dias.push({ dia: d, aparelhos: A.aparelhos || 0, instalados: A.instalados || 0, telas: A.telas || {}, idiomas: A.idiomas || {} }); }
    const telas = {}; dias.forEach(x => { for (const [k, v] of Object.entries(x.telas)) telas[k] = (telas[k] || 0) + v; });
    return { dias: dias.map(({ telas, ...r }) => r), telas7d: Object.entries(telas).sort((a, b) => b[1] - a[1]).slice(0, 20) };
  }
  async alertas(D, M, L, dia){
    const A = this.tot("al:" + dia); A.lista = A.lista || []; const novos = [];
    const marca = (id, txt) => { if (!A.lista.some(x => x.id === id)) { const a = { id, txt, ts: Date.now() }; A.lista.push(a); novos.push(a); } };
    for (const m of this.medidas(D, M, L).filter(m => alertavel(m, M))) {   // o teto diário do GitHub é esperado: não é alerta
      if (m.pct >= 90) marca("90:" + m.nome, `🔴 ${m.nome}: ${m.pct}% do limite (${m.valor.toLocaleString("pt-BR")} de ${m.limite.toLocaleString("pt-BR")} ${m.unidade}).`);
      else if (m.pct >= ALERTA * 100) marca("70:" + m.nome, `🟠 ${m.nome}: ${m.pct}% do limite (${m.valor.toLocaleString("pt-BR")} de ${m.limite.toLocaleString("pt-BR")} ${m.unidade}).`);
    }
    if ((D.kvErr || 0) > 0) marca("kvErr", "🔴 O KV da Cloudflare recusou gravações hoje (limite do plano grátis). Traduções novas e inscrições podem falhar até a meia-noite UTC.");
    if ((D.azErr || 0) >= 5) marca("azErr", `🟠 O Microsoft Translator/Speech recusou ${D.azErr} pedidos hoje (cota esgotada ou chave com problema).`);
    const bloq = [...this.sql.exec("SELECT COUNT(*) AS n FROM uso WHERE dia = ? AND k LIKE 'bloq:%'", dia)][0].n;
    if (bloq >= 10) marca("bloq10", `🟠 ${bloq} aparelhos atingiram o limite diário de tradução hoje. Pode ser uso intenso legítimo ou abuso.`);
    if (!novos.length) return;
    this.setTot("al:" + dia, A);
    /* destinos: só a mensagem privada do administrador (ligue em /telegram/vincular).
       O canal público (TG_CHANNEL) só recebe alertas se ALERTA_CANAL = "sim" (pedido do Rafael, 27/11/2026). */
    const destinos = [this.tot("admin").chat, this.env.ALERTA_CANAL === "sim" ? this.env.TG_CHANNEL : ""].filter(Boolean);
    if (destinos.length && this.env.TG_TOKEN) {
      const text = "⚠️ <b>SOLA · alerta de uso</b>\n\n" + novos.map(a => a.txt).join("\n") + "\n\nPainel: https://solabiblia.net.br/site/uso.html";
      for (const chat_id of [...new Set(destinos.map(String))]) {
        try { await fetch(`https://api.telegram.org/bot${this.env.TG_TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } }) }); } catch {}
      }
    }
  }
}

export default {
  async scheduled(event, env, ctx) {
    env = wrapEnv(env);
    ctx.waitUntil((async () => {
      if (new Date(event.scheduledTime || Date.now()).getUTCMinutes() % 15 !== 0) { await bibliaTick(env, event.scheduledTime).catch(e => console.log("biblia", e.message)); return; }   // minutos 7, 22, 37 e 52: só a Bíblia em áudio
      await postDevocional(env, false).catch(e => console.log("telegram", e.message));
      await pushTick(env).catch(e => console.log("push", e.message));
      await cota(env, "conta", {});
    })());
  },
  async fetch(request, env, ctx) {
    env = wrapEnv(env); ISO.req++; talvezEnviar(env, ctx);
    const u0 = new URL(request.url);
    if (u0.pathname.startsWith("/biblia-audio/")) return bibliaRoute(request, env, u0);
    if (u0.pathname === "/uso") {                         // resumo público de uso (só números, sem dados pessoais)
      const h0 = cors(request.headers.get("Origin") || "", env);
      const r = await cota(env, "uso", {});
      return json(r || { status: "sem-contador", mensagem: "Ligue o Durable Object COTA no Worker." }, r ? 200 : 503, { ...h0, "Cache-Control": "no-store" });
    }
    if (u0.pathname === "/telegram/vincular") {           // liga os alertas no Telegram: mande /start ao robô e abra este endereço
      const k = u0.searchParams.get("k");
      if (!env.TG_TOKEN || !await isAdmin(k, env)) return new Response("Não autorizado.", { status: 403 });
      try {
        const me = await tg(env, "getMe", {}), up = await tg(env, "getUpdates", { allowed_updates: ["message"] });
        const msgs = (up.result || []).map(u => u.message).filter(m => m && m.chat && m.chat.type === "private");
        if (!msgs.length) return new Response(`Abra o Telegram, procure @${me.result.username}, toque em Iniciar (ou mande "oi") e abra este endereço de novo.`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
        const chat = msgs[msgs.length - 1].chat;
        await cota(env, "admin", { chat: chat.id });
        await tg(env, "sendMessage", { chat_id: chat.id, text: "✅ Alertas de uso do SOLA ligados. Vou avisar aqui quando algum limite passar de 70%." });
        return new Response(`Pronto: alertas ligados para ${chat.first_name || "você"} no Telegram.`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
      } catch (e) { return new Response("Erro: " + e.message, { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
    }
    if (u0.pathname === "/sync" || u0.pathname === "/stat") {   // sincronização opcional entre aparelhos e contagem anônima de uso
      const h1 = cors(request.headers.get("Origin") || "", env);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h1 });
      if (request.method !== "POST") return json({ error: "method" }, 405, h1);
      const raw = await request.text(); if (raw.length > 1500000) return json({ ok: false, message: "dados grandes demais" }, 413, h1);
      let b; try { b = JSON.parse(raw); } catch { return json({ ok: false }, 400, h1); }
      if (!env.COTA) return json({ ok: false, message: "Ligue o Durable Object COTA no Worker." }, 503, h1);
      if (u0.pathname === "/stat") { ctx.waitUntil(cota(env, "stat", { dev: devOk(b.dev), inst: !!b.inst, telas: b.telas, lang: String(b.lang || "").slice(0, 2) })); return json({ ok: true }, 200, h1); }
      const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (code.length < 16 || code.length > 40) return json({ ok: false, message: "código inválido" }, 400, h1);
      const pedido = b.apagar ? { apagar: true } : b.copias ? { copias: true } : b.restaurar ? { restaurar: String(b.restaurar) } : { data: b.data || {}, ts: b.ts || {} };
      const id = await sha("sola-sync:" + code);
      const r = await (env.COTA.get(env.COTA.idFromName("sync:" + id))).fetch("https://cota/cofre", { method: "POST", body: JSON.stringify(pedido) });
      const txt = await r.text(); let bytes = null; try { bytes = JSON.parse(txt).bytes; } catch {}
      ctx.waitUntil(cota(env, "conta", { sync: 1, syncId: id.slice(0, 24), syncBytes: typeof bytes === "number" ? bytes : null }));
      return new Response(txt, { status: r.status, headers: { ...h1, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }
    if (u0.pathname.startsWith("/push/")) return pushRoute(request, env, cors(request.headers.get("Origin") || "", env));
    if (u0.pathname === "/telegram/teste") {             // teste manual: /telegram/teste?k=<últimos 6 caracteres do TG_TOKEN>
      if (!env.TG_TOKEN || u0.searchParams.get("k") !== env.TG_TOKEN.slice(-6)) return new Response("Não autorizado.", { status: 403 });
      try { return new Response(await postDevocional(env, u0.searchParams.get("forcar") === "1"), { headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
      catch (e) { return new Response("Erro: " + e.message, { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
    }
    const origin = request.headers.get("Origin") || "";
    const h = cors(origin, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (request.method === "POST" && new URL(request.url).pathname.endsWith("/tts")) return tts(request, env, h);
    if (request.method === "GET") return json({ ok: true, service: "tradutor-comentarios-biblicos" }, 200, h);
    if (request.method !== "POST") return json({ error: "method" }, 405, h);
    if (!env.AZURE_KEY) return json({ error: "config", message: "AZURE_KEY não configurada" }, 500, h);

    let body; try { body = await request.json(); } catch { return json({ error: "json" }, 400, h); }
    const text = String(body.text || "");
    const from = LANG[String(body.from || "en").toLowerCase()] ?? String(body.from || "");
    const to = LANG[String(body.to || "pt").toLowerCase()] ?? "pt";
    if (!text.trim()) return json({ text: "" }, 200, h);
    if (text.length > MAX_CHARS) return json({ error: "size" }, 413, h);
    const q = quem(request, body), L = limites(env);
    const lim = pedidoLocal(q, L);
    if (lim) { if (lim === "aparelho" && ISO.porDev.get(q.dev) === L.devReq + 1) ctx && ctx.waitUntil && ctx.waitUntil(cota(env, "conta", { bloqueio: 1, dev: q.dev })); return json(limiteMsg(lim), 429, h); }

    const lote = body.lote === true;   // tradução em lote do GitHub (traduzir-conteudo.mjs): já guarda tudo no repositório, então não grava no KV
    const key = `v1:${from}>${to}:${await sha(text)}`;
    if (env.TR_CACHE) {                                       // traduções antigas (até 28/11/2026) continuam no KV, só para leitura
      const hit = await env.TR_CACHE.get(key);
      if (hit !== null) { ISO.trCache++; return json({ text: hit, cached: true }, 200, h); }
    }
    const dc = await trcGet(env, key);                         // traduções novas ficam no banco SQLite (100 mil gravações/dia grátis)
    if (dc !== null) { ISO.trCache++; return json({ text: dc, cached: true }, 200, h); }
    const res = await cota(env, "reserva", { tipo: "tr", dev: q.dev, ip: q.ip, chars: text.length, lote });
    if (res && !res.ok) return json(limiteMsg(res.motivo), 429, h);
    try {
      const parts = chunks(text);
      const out = [];
      for (let i = 0; i < parts.length; i += 20) {           // até 20 blocos por chamada
        const blk = parts.slice(i, i + 20);
        try { out.push(...await azure(blk, from, to, env, res && res.pago)); }
        catch (e) {                                           // o grátis acabou antes do previsto: tenta no recurso pago
          if (e.message !== "quota" || !env.AZURE_KEY2 || (res && res.pago)) throw e;
          out.push(...await azure(blk, from, to, env, true)); if (res) res.pago = true;
          const p = cota(env, "pago", { chars: text.length }); if (ctx && ctx.waitUntil) ctx.waitUntil(p);
        }
      }
      const result = out.join("");
      const gp = trcPut(env, key, result); if (ctx && ctx.waitUntil) ctx.waitUntil(gp); else await gp;   // guardado para sempre (no SQLite, não no KV)
      return json({ text: result, cached: false }, 200, h);
    } catch (e) {
      ISO.azErr++;
      if (res && res.ok) { const p = cota(env, "estorno", { tipo: "tr", dev: q.dev, ip: q.ip, chars: text.length, lote, pago: !!res.pago }); if (ctx && ctx.waitUntil) ctx.waitUntil(p); }
      return json({ error: e.message === "quota" ? "quota" : "upstream", detalhe: String(e.message || "").slice(0, 60) }, e.message === "quota" ? 429 : 502, h);
    }
  }
};


/* ---------- Bíblia inteira em áudio (Macério), gravada aos poucos com a sobra do limite grátis ----------
   Nos minutos 7, 22, 37 e 52 de cada hora, grava no máximo 1 capítulo da Bíblia Livre, de Gênesis a Apocalipse.
   Texto falado: solabiblia.net.br/biblias/fala/BLIVRE/LIVRO/CAP.json (tools/biblia-fala.mjs, mesmas regras do leitor).
   Áudio: Durable Object COTA "bib:LIVRO" (SQLite, MP3 48 kbps). Progresso e contas: COTA "sola-global", caminho "biblia".
   Ritmo: só usa a cota de voz natural do mês que sobra depois de guardar BIB_RESERVA (padrão 60 mil caracteres)
   para o app (versículos marcados, Texto do dia, artigos), dividida pelos dias que faltam no mês.
   Variables opcionais: BIBLIA_AUDIO = "nao" pausa a gravação · BIB_RESERVA muda a folga do app.
   GET /biblia-audio/estado → progresso · GET /biblia-audio/ouvir/GEN/1 → MP3 do capítulo (ainda não ligado ao app) */
const BIB_LIVROS = [["GEN",50],["EXO",40],["LEV",27],["NUM",36],["DEU",34],["JOS",24],["JDG",21],["RUT",4],["1SA",31],["2SA",24],["1KI",22],["2KI",25],["1CH",29],["2CH",36],["EZR",10],["NEH",13],["EST",10],["JOB",42],["PSA",150],["PRO",31],["ECC",12],["SNG",8],["ISA",66],["JER",52],["LAM",5],["EZK",48],["DAN",12],["HOS",14],["JOL",3],["AMO",9],["OBA",1],["JON",4],["MIC",7],["NAM",3],["HAB",3],["ZEP",3],["HAG",2],["ZEC",14],["MAL",4],["MAT",28],["MRK",16],["LUK",24],["JHN",21],["ACT",28],["ROM",16],["1CO",16],["2CO",13],["GAL",6],["EPH",6],["PHP",4],["COL",4],["1TH",5],["2TH",3],["1TI",6],["2TI",4],["TIT",3],["PHM",1],["HEB",13],["JAS",5],["1PE",5],["2PE",3],["1JN",5],["2JN",1],["3JN",1],["JUD",1],["REV",22]];
const BIB_VOZ = "pt-BR-MacerioMultilingualNeural", BIB_RITMO = "-4%", BIB_FONTE = "https://solabiblia.net.br/biblias/fala/BLIVRE/";
const BIB_TOTAL = BIB_LIVROS.reduce((s, x) => s + x[1], 0);
function bibCap(i){ for (const [b, n] of BIB_LIVROS) { if (i < n) return [b, i + 1]; i -= n; } return null; }
const alertavel = (m, M) => !m.nome.startsWith("Tradução automática") && !m.nome.startsWith("Bíblia em áudio") &&
  !(m.nome.startsWith("Voz natural") && (M.bibChars || 0) > 0 && m.pct < 97);   // a gravação da Bíblia usa a sobra do mês de propósito
async function bibPost(env, body){ const r = await cotaStub(env).fetch("https://cota/biblia", { method: "POST", body: JSON.stringify(body) }); return r.json(); }
async function bibliaTick(env, quando){
  try { await bibliaGrava(env); }
  finally {                                              // uma vez por hora, o estado vai para o KV (bib:estado), para conferir pela API do Cloudflare
    if (env.TR_CACHE) { try {
      const E = await bibPost(env, { op: "estado" });
      if ((E.feitos || 0) > 0 && !E.amostra) {                // amostra de Gênesis 1 no KV (bib:amostra:GEN.1, 30 dias) para ouvir antes de aprovar
        const g = await env.COTA.get(env.COTA.idFromName("bib:GEN")).fetch("https://cota/bib-get?c=GEN.1", { method: "POST" });
        if (g.ok) { await env.TR_CACHE.put("bib:amostra:GEN.1", await g.arrayBuffer(), { expirationTtl: 30 * 86400 }); await bibPost(env, { op: "amostra" }); }
      }
      if (new Date(quando || Date.now()).getUTCMinutes() < 15) await env.TR_CACHE.put("bib:estado", JSON.stringify({ ...E, em: new Date().toISOString() }));
    } catch (e) { console.log("biblia estado", e.message); } }
  }
}
async function bibliaGrava(env){
  if (!env.SPEECH_KEY || !env.COTA || env.BIBLIA_AUDIO === "nao") return;
  const st = await bibPost(env, { op: "estado" });
  if (st.pausa && st.pausa > Date.now()) return;
  const i = st.i || 0, cap = bibCap(i); if (!cap) return;
  const [b, c] = cap;
  const tr = await fetch(BIB_FONTE + b + "/" + c + ".json");
  if (!tr.ok) { await bibPost(env, { op: "erro", msg: "texto " + tr.status }); return; }
  const t = await tr.json(), partes = (t.partes || []).filter(Boolean), n = partes.reduce((s, p) => s + p.length, 0);
  if (!n) { await bibPost(env, { op: "erro", msg: "texto vazio" }); return; }
  const res = await bibPost(env, { op: "reserva", chars: n, i });
  if (!res.ok) { if (res.motivo !== "dia") await bibPost(env, { op: "espera", motivo: res.motivo }); return; }
  const gaveta = env.COTA.get(env.COTA.idFromName("bib:" + b)), audios = [];
  let usado = 0;
  for (let p = 0; p < partes.length; p++) {
    const r = await fetch(`https://${env.SPEECH_REGION || "brazilsouth"}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST", body: ssml(partes[p], BIB_VOZ, BIB_RITMO),
      headers: { "Ocp-Apim-Subscription-Key": env.SPEECH_KEY, "Content-Type": "application/ssml+xml",
                 "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "sola-biblia" } });
    if (!r.ok) { await bibPost(env, { op: "estorno", chars: n - usado, msg: "azure " + r.status, pausa: r.status === 429 || r.status === 403 }); return; }
    const a = await r.arrayBuffer(); usado += partes[p].length; audios.push(a);
    const w = await gaveta.fetch(`https://cota/bib-put?c=${b}.${c}&p=${p}`, { method: "POST", body: a });
    if (!w.ok) { await bibPost(env, { op: "estorno", chars: n - usado, msg: "gravar " + w.status }); return; }
  }
  const bytes = audios.reduce((s, a) => s + a.byteLength, 0);
  await bibPost(env, { op: "feito", i, b, c, partes: partes.length, bytes, chars: n });
}
async function bibliaRoute(request, env, u0){
  const h = { ...cors(request.headers.get("Origin") || "", env), "Cache-Control": "no-store" };
  if (!env.COTA) return json({ error: "config" }, 503, h);
  const m = u0.pathname.match(/^\/biblia-audio\/ouvir\/([1-3A-Z]{3})\/(\d{1,3})(?:\.mp3)?$/);
  if (m) {
    const r = await env.COTA.get(env.COTA.idFromName("bib:" + m[1])).fetch(`https://cota/bib-get?c=${m[1]}.${+m[2]}`, { method: "POST" });
    if (!r.ok) return new Response("Capítulo ainda não gravado.", { status: 404, headers: { ...h, "Content-Type": "text/plain; charset=utf-8" } });
    const a = new Uint8Array(await r.arrayBuffer()), rg = /bytes=(\d*)-(\d*)/.exec(request.headers.get("Range") || "");
    const base = { ...h, "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400" };
    if (rg && (rg[1] || rg[2])) {                            // o iPhone pede o áudio em pedaços
      let ini = rg[1] ? +rg[1] : Math.max(0, a.length - +rg[2]), fim = rg[1] && rg[2] ? Math.min(+rg[2], a.length - 1) : a.length - 1;
      if (ini >= a.length) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${a.length}` } });
      return new Response(a.slice(ini, fim + 1), { status: 206, headers: { ...base, "Content-Range": `bytes ${ini}-${fim}/${a.length}` } });
    }
    return new Response(a, { headers: base });
  }
  if (u0.pathname === "/biblia-audio/estado") {
    const P = await bibPost(env, { op: "estado" }), prox = bibCap(P.i || 0);
    return json({ voz: BIB_VOZ, capitulosGravados: P.feitos || 0, capitulosTotal: BIB_TOTAL, proximo: prox ? prox.join(" ") : null, pronta: !prox,
      caracteresGravados: P.chars || 0, megabytes: Math.round((P.bytes || 0) / 104857.6) / 10, comecou: P.inicio || null, ultimo: P.ultimo || null,
      erros: P.erros || 0, ultimoErro: P.ultimoErro || null, pausada: env.BIBLIA_AUDIO === "nao", mes: P.mes || null }, 200, h);
  }
  return json({ error: "rota" }, 404, h);
}
