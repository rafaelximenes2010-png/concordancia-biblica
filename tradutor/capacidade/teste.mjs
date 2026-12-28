// Teste das partes novas do Worker: cache de vozes em partes (SQLite real do Node) e alertas 1x/min
import { DatabaseSync } from "node:sqlite";
import { TROCAS } from "./patch.mjs";
const fn = TROCAS.find(t => t.nome.startsWith("vozes: funções")).para.replace("export class Cota {", "");
const met = TROCAS.find(t => t.nome.startsWith("vozes: gaveta")).para.replace("  async bibAudio(path, request){", "");
const db = new DatabaseSync(":memory:");
const sql = { exec(q, ...a){ const st = db.prepare(q); if (/^\s*SELECT/i.test(q)) return st.all(...a.map(x => x instanceof ArrayBuffer ? new Uint8Array(x) : x)); st.run(...a.map(x => x instanceof ArrayBuffer ? new Uint8Array(x) : x)); return []; } };
const Cls = new Function("sql", `return class { constructor(){ this.sql = sql; } ${met} }`)(sql);
const obj = new Cls();
const env = { COTA: { idFromName: n => n, get: id => ({ fetch: (u, o) => { const path = new URL(u).pathname.slice(1); return obj.ttsAudio(path, new Request(u, o)); } }) } };
const { ttsGet, ttsPut, TTS_PARTE } = new Function("env", `${fn}; return { ttsGet, ttsPut, TTS_PARTE };`)();
let falhas = 0; const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) falhas++; };
const key = "tts2:pt-BR-MacerioMultilingualNeural:-4%:" + "ab".repeat(32);
ok(await ttsGet(env, key) === null, "sem cache: devolve null");
const audio = new Uint8Array(3_400_000).map((_, i) => i % 251).buffer;   // ~3,4 MB = 3 partes
await ttsPut(env, key, audio);
const n = db.prepare("SELECT COUNT(*) c FROM tts").get().c; ok(n === 3, `gravou em 3 partes (${n})`);
const back = new Uint8Array(await ttsGet(env, key)); const orig = new Uint8Array(audio);
ok(back.length === orig.length && back.every((v, i) => v === orig[i]), "áudio volta idêntico");
db.prepare("DELETE FROM tts WHERE p = 1").run();
ok(await ttsGet(env, key) === null, "parte faltando: não devolve áudio cortado");
const peq = new Uint8Array(1000).fill(7).buffer, k2 = key.replace(/ab$/, "cd");
await ttsPut(env, k2, peq); ok(new Uint8Array(await ttsGet(env, k2)).length === 1000, "áudio pequeno: 1 parte");
// alertas: 1 vez por minuto
const al = TROCAS.find(t => t.nome.startsWith("alertas")).para;
const A = new Function(`return class { ${al} this.vezes = (this.vezes||0) + 1; } }`)(); const a = new A();
await a.alertas(); await a.alertas(); ok(a.vezes === 1, "alertas: 2ª conferência no mesmo minuto é pulada");
a._alT = Date.now() - 61000; await a.alertas(); ok(a.vezes === 2, "alertas: volta a conferir depois de 1 minuto");
process.exit(falhas ? 1 : 0);
