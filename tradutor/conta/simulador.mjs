/* Simulador do Worker só com a Conta SOLA, para testes (Node 22+, SQLite do próprio Node no lugar dos Durable Objects).
   criar({ CONTA_TESTE:"sim" }) → { fetch(Request), dos, enviados } */
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
const CODIGO = readFileSync(new URL("./conta.js", import.meta.url), "utf8");
export function criar(vars = {}){
  const dos = new Map(), enviados = [];
  function sqlDe(db){ return { exec(q, ...a){ const st = db.prepare(q); if (/^\s*SELECT/i.test(q)) return st.all(...a); st.run(...a); return []; } }; }
  function obj(nome){
    if (dos.has(nome)) return dos.get(nome);
    const db = new DatabaseSync(":memory:"); const o = { nome, db, sql: sqlDe(db), alarme: null, cofre: {},
      state: { storage: { setAlarm: t => { o.alarme = t; }, deleteAlarm: () => { o.alarme = null; } } } };
    dos.set(nome, o); return o;
  }
  const base = { sha: async t => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, "0")).join(""),
    json: (o, s, h) => new Response(JSON.stringify(o), { status: s, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } }),
    cors: () => ({ "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" }),
    cota: async () => ({ ok: true }) };
  const fab = new Function(...Object.keys(base), CODIGO + "\nreturn { contaRoute, contaCofre, contaTextos };");
  const M = fab(...Object.values(base));
  const env = { ...vars, COTA: { idFromName: n => n, get: n => ({ fetch: async (u, o) => {
    const path = new URL(u).pathname.slice(1), b = JSON.parse(o.body || "{}"), d = obj(n);
    if (path === "conta") return M.contaCofre(d, b);
    if (path === "cofre") { if (b.apagar) d.cofre = { apagado: true }; return new Response(JSON.stringify({ ok: true })); }
    return new Response("{}", { status: 404 }); } }) } };
  if (vars.RESEND_KEY) {                                    // troca a Resend por uma caixa de saída local
    const f0 = globalThis.fetch;
    globalThis.fetch = async (u, o) => { if (String(u).startsWith("https://api.resend.com/")) { enviados.push(JSON.parse(o.body)); return new Response(JSON.stringify({ id: "x" }), { status: vars.RESEND_FALHA ? 500 : 200 }); } return f0(u, o); };
  }
  return { env, dos, enviados, M, fetch: req => M.contaRoute(req, env, new URL(req.url), { waitUntil(){} }) };
}
