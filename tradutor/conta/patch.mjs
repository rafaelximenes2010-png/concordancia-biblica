/* Conta SOLA (login por e-mail + código) para o Worker tradutor (dez/2026).
   O worker.js do repositório NÃO é o publicado. As mudanças vêm como trocas exatas sobre o código PUBLICADO:
     node tradutor/conta/aplicar.mjs publicado.js > novo.js
   Cada troca precisa achar o trecho exatamente 1 vez; se não achar, nada é gerado. */
import { readFileSync } from "node:fs";
const CODIGO = readFileSync(new URL("./conta.js", import.meta.url), "utf8");
export const TROCAS = [
  { nome: "rota /conta/*",
    de: `    if (u0.pathname.startsWith("/push/")) return pushRoute(request, env, cors(request.headers.get("Origin") || "", env));`,
    para: `    if (u0.pathname.startsWith("/conta/")) return contaRoute(request, env, u0, ctx);   // Conta SOLA: e-mail + código de 6 números
    if (u0.pathname.startsWith("/push/")) return pushRoute(request, env, cors(request.headers.get("Origin") || "", env));` },
  { nome: "gaveta da conta no COTA",
    de: `    if (path === "cofre") {`,
    para: `    if (path === "conta") return contaCofre(this, b);         // Conta SOLA (uma por e-mail) e limites de envio
    if (path === "cofre") {` },
  { nome: "conta sem uso por 12 meses se apaga",
    de: `    try { this.sql.exec("DELETE FROM cofre"); } catch {}
  }`,
    para: `    try { this.sql.exec("DELETE FROM cofre"); } catch {}
    try { this.sql.exec("DELETE FROM conta"); this.sql.exec("DELETE FROM sessao"); this.sql.exec("DELETE FROM codigo"); } catch {}   // Conta SOLA sem uso por 12 meses
  }` },
  { nome: "funções da Conta SOLA",
    de: `export default {`,
    para: CODIGO + `\nexport default {` }
];
