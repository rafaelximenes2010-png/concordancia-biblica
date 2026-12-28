/* Pacote "100 celulares" para o Worker tradutor (28/12/2026).
   O worker.js deste repositório NÃO é o que está publicado (tem mudanças antigas não publicadas).
   Por isso o pacote vem como trocas exatas sobre o código PUBLICADO:
     node tradutor/capacidade/aplicar.mjs publicado.js > novo.js
   Cada troca precisa achar o trecho exatamente 1 vez; se não achar, nada é gerado. */
export const TROCAS = [
  { nome: "vozes: lê primeiro o cache novo (SQLite do COTA)",
    de: `  if (env.TR_CACHE) { const hit = await env.TR_CACHE.get(key, "arrayBuffer"); if (hit) return new Response(hit, { headers: { ...h, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000" } }); }`,
    para: `  { const dh = await ttsGet(env, key); if (dh) return new Response(dh, { headers: { ...h, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000" } }); }   // capacidade: cache novo das vozes
  if (env.TR_CACHE) { const hit = await env.TR_CACHE.get(key, "arrayBuffer"); if (hit) return new Response(hit, { headers: { ...h, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000" } }); }   // vozes antigas continuam no KV, só para leitura` },
  { nome: "vozes: grava no SQLite do COTA, não no KV",
    de: `  if (env.TR_CACHE) { try { await env.TR_CACHE.put(key, audio); } catch (e) { console.log("kv", e.message); } }   // cada devocional é gerado uma única vez`,
    para: `  try { await ttsPut(env, key, audio); }   // capacidade: SQLite do COTA (100 mil gravações/dia) em vez do KV (1.000/dia, divididas com os outros apps)
  catch (e) { console.log("ttsc", e.message); if (env.TR_CACHE) { try { await env.TR_CACHE.put(key, audio); } catch (e2) { console.log("kv", e2.message); } } }   // cada devocional é gerado uma única vez` },
  { nome: "vozes: funções do cache novo",
    de: `export class Cota {`,
    para: `/* Cache das vozes naturais no SQLite dos Durable Objects (256 gavetas pelo fim do hash), em partes de até 1,5 MB
   (uma linha do SQLite aceita até 2 MB; um devocional passa disso). */
const TTS_PARTE = 1500000;
function ttsStub(env, key){ return env.COTA ? env.COTA.get(env.COTA.idFromName("tts:" + key.slice(-2))) : null; }
async function ttsGet(env, key){ const st = ttsStub(env, key); if (!st) return null;
  try { const r = await st.fetch("https://cota/tts-get?k=" + encodeURIComponent(key), { method: "POST" }); return r.ok ? await r.arrayBuffer() : null; } catch { return null; } }
async function ttsPut(env, key, audio){ const st = ttsStub(env, key); if (!st) throw new Error("sem COTA");
  const n = Math.max(1, Math.ceil(audio.byteLength / TTS_PARTE));
  for (let p = 0; p < n; p++) {
    const r = await st.fetch(\`https://cota/tts-put?k=\${encodeURIComponent(key)}&p=\${p}&n=\${n}\`, { method: "POST", body: audio.slice(p * TTS_PARTE, (p + 1) * TTS_PARTE) });
    if (!r.ok) throw new Error("tts-put " + r.status);
  } }

export class Cota {` },
  { nome: "vozes: rota do cache novo no COTA",
    de: `    if (path === "bib-put" || path === "bib-get") return this.bibAudio(path, request);`,
    para: `    if (path === "bib-put" || path === "bib-get") return this.bibAudio(path, request);
    if (path === "tts-put" || path === "tts-get") return this.ttsAudio(path, request);` },
  { nome: "vozes: gaveta do cache novo",
    de: `  async bibAudio(path, request){`,
    para: `  async ttsAudio(path, request){                           // capacidade: gaveta do cache das vozes naturais
    this.sql.exec("CREATE TABLE IF NOT EXISTS tts (k TEXT, p INTEGER, n INTEGER, v BLOB, PRIMARY KEY (k, p))");
    const q = new URL(request.url).searchParams, k = String(q.get("k") || "");
    if (path === "tts-put") {
      const a = await request.arrayBuffer(); if (!a.byteLength || !k) return new Response("vazio", { status: 400 });
      this.sql.exec("INSERT OR REPLACE INTO tts (k, p, n, v) VALUES (?, ?, ?, ?)", k, Number(q.get("p")) || 0, Math.max(1, Number(q.get("n")) || 1), a);
      return new Response("ok");
    }
    const rows = [...this.sql.exec("SELECT p, n, v FROM tts WHERE k = ? ORDER BY p", k)];
    if (!rows.length || rows.length !== rows[0].n) return new Response("sem", { status: 404 });
    return new Response(new Blob(rows.map(r => r.v)), { headers: { "Content-Type": "audio/mpeg" } });
  }
  async bibAudio(path, request){` },
  { nome: "limite de vozes novas por aparelho: 15 → 5 por dia",
    de: `ttsDev: n(env.LIM_TTS_DEV, 15)`, para: `ttsDev: n(env.LIM_TTS_DEV, 5)` },
  { nome: "comentário do limite de vozes",
    de: `LIM_TTS_DEV (15) vozes novas por aparelho/dia`, para: `LIM_TTS_DEV (5) vozes novas por aparelho/dia` },
  { nome: "contador: guarda o estado antes",
    de: `    const D = this.tot("d:" + dia), M = this.tot("m:" + mes);`,
    para: `    const D = this.tot("d:" + dia), M = this.tot("m:" + mes), D0 = JSON.stringify(D), M0 = JSON.stringify(M);` },
  { nome: "contador: só grava os totais que mudaram",
    de: `    this.setTot("d:" + dia, D); this.setTot("m:" + mes, M);`,
    para: `    if (JSON.stringify(D) !== D0) this.setTot("d:" + dia, D); if (JSON.stringify(M) !== M0) this.setTot("m:" + mes, M);   // capacidade: menos linhas gravadas` },
  { nome: "contador de telas: aparelho do dia gravado uma vez",
    de: `const novo = !this.linha(dia, "vis:" + b.dev).r; this.soma(dia, "vis:" + b.dev, 0, 1);`,
    para: `const novo = !this.linha(dia, "vis:" + b.dev).r; if (novo) this.soma(dia, "vis:" + b.dev, 0, 1);` },
  { nome: "alertas: conferidos no máximo 1 vez por minuto",
    de: `  async alertas(D, M, L, dia){
`,
    para: `  async alertas(D, M, L, dia){
    if (Date.now() - (this._alT || 0) < 60000) return; this._alT = Date.now();   // capacidade: cada conferência lê a tabela do dia inteira (linhas lidas: 5 milhões/dia grátis)
` }
];
