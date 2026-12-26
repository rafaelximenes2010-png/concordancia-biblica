// Gera o texto falado de cada capítulo da Bíblia Livre, com as mesmas regras do leitor do SOLA
// (rdaLimpa + speechClean + pronuncia + falaRefs), dividido em partes de até ~4.500 caracteres
// para caber num pedido do Azure Speech (máx. 10 min de áudio por pedido).
// Uso: node tools/biblia-fala.mjs . biblias/fala/BLIVRE   (refazer só se o texto da Bíblia Livre ou as regras do leitor mudarem)
import fs from "fs"; import path from "path";
const [repo, out] = process.argv.slice(2);
const html = fs.readFileSync(path.join(repo, "index.html"), "utf8");
function bloco(inicio) {                       // pega "const X = [ ... ];" ou "function f(){...}" contando chaves/colchetes
  const i = html.indexOf(inicio); if (i < 0) throw new Error("não achei " + inicio);
  let j = html.indexOf(inicio.startsWith("function") ? "{" : "[", i), d = 0, str = null;
  for (let k = j; k < html.length; k++) {
    const c = html[k];
    if (str) { if (c === "\\") { k++; continue; } if (c === str) str = null; continue; }
    if (c === '"' || c === "'" || c === "`") { str = c; continue; }
    if (c === "/" && /[(,=\[:;!&|?{}]\s*$/.test(html.slice(Math.max(0, k - 3), k))) {   // regex literal
      for (k++; k < html.length && html[k] !== "/"; k++) { if (html[k] === "\\") k++; else if (html[k] === "[") { while (html[++k] !== "]") if (html[k] === "\\") k++; } }
      continue; }
    if (c === "[" || c === "{" || c === "(") d++;
    if (c === "]" || c === "}" || c === ")") { d--; if (d === 0) return html.slice(i, k + 1); }
  }
  throw new Error("sem fim " + inicio);
}
const src = [bloco("const CANON = ["), bloco("const PRONUNCIA = ["), bloco("function pronuncia("),
  bloco("function speechClean("), bloco("function falaRefs("), bloco("function rdaLimpa(")].join(";\n");
const lib = new Function(src + "; return { CANON, pronuncia, speechClean, falaRefs, rdaLimpa };")();
const nome = Object.fromEntries(lib.CANON.map(b => [b[0], b[1]]));
const B = JSON.parse(fs.readFileSync(path.join(repo, "biblias/BLIVRE.json"), "utf8")).books;
const MAX = 4500, lista = []; let total = 0;
for (const [id, caps] of Object.entries(B)) {
  caps.forEach((vs, ci) => {
    const c = ci + 1, cab = lib.falaRefs(`${nome[id]} ${c}`) + ".";
    const cabFala = id === "PSA" ? `Salmo ${c}.` : `${nome[id].replace(/^([123]) (Coríntios|Tessalonicenses|Timóteo|Pedro|João)$/, (m, n, b) => ["", "Primeira", "Segunda", "Terceira"][+n] + " " + b).replace(/^([12]) (Reis|Samuel|Crônicas)$/, (m, n, b) => ["", "Primeiro", "Segundo"][+n] + " " + b)}, capítulo ${c}.`;
    const fr = vs.map(t => lib.pronuncia(lib.speechClean(lib.rdaLimpa(t || "", "pt")))).filter(Boolean);
    const partes = []; let cur = cabFala + "\n\n";
    for (const v of fr) { if ((cur + " " + v).length > MAX && cur.trim().length > cabFala.length) { partes.push(cur.trim()); cur = ""; } cur += (cur && !cur.endsWith("\n\n") ? " " : "") + v; }
    if (cur.trim()) partes.push(cur.trim());
    const dir = path.join(out, id); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, c + ".json"), JSON.stringify({ b: id, c, partes }));
    const n = partes.reduce((s, p) => s + p.length, 0); total += n; lista.push([id, c, n, partes.length]);
  });
}
fs.writeFileSync(path.join(out, "index.json"), JSON.stringify({ voz: "pt-BR-MacerioMultilingualNeural", caracteres: total, capitulos: lista.map(([b, c, n, p]) => [b, c, n, p]) }));
console.log("capítulos", lista.length, "caracteres", total, "maior", lista.sort((a, b) => b[2] - a[2])[0]);
