import { readFileSync } from "node:fs";
import { TROCAS } from "./patch.mjs";
const arq = process.argv[2]; if (!arq) { console.error("uso: node aplicar.mjs worker-publicado.js > novo.js"); process.exit(2); }
let s = readFileSync(arq, "utf8");
for (const t of TROCAS) {
  const n = s.split(t.de).length - 1;
  if (n !== 1) { console.error(`✗ ${t.nome}: trecho encontrado ${n} vez(es). Nada foi gerado.`); process.exit(1); }
  s = s.replace(t.de, () => t.para); console.error(`✓ ${t.nome}`);
}
process.stdout.write(s);
