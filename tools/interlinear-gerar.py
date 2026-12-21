#!/usr/bin/env python3
"""Gera estudos/interlinear/LIVRO/CAP.json a partir dos textos marcados do STEPBible.org (CC BY):
TAHOT (hebraico, Codex de Leningrado) e TAGNT (grego; usa as palavras do Textus Receptus/KJV).

Uso: python3 tools/interlinear-gerar.py "pasta/Translators Amalgamated OT+NT"
Saída: lista de versículos (índice 0 = versículo 1); cada versículo é uma lista de palavras na ordem
do original; cada palavra é "original|transliteração|Strong|prefixos|sufixos|glosa" (prefixos e sufixos do
hebraico já em português, ex.: "e+o"; glosa curta em português quando a palavra está em tools/glosas-pt.tsv). Os títulos dos Salmos (versículo 0) ficam de fora, como na
numeração das versões em português. O significado vem dos dicionários do app (estudos/lexico-*.json).
"""
import glob, json, os, re, sys
from collections import defaultdict

PT = {  # prefixos e sufixos do hebraico (números de Strong 9000+ do STEPBible)
 "H9001":"e","H9002":"e","H9003":"em","H9004":"como","H9005":"para","H9006":"de","H9007":"que","H9008":"?",
 "H9009":"o","H9010":"o","H9011":"para","H9020":"meu","H9021":"teu","H9022":"teu","H9023":"dele","H9024":"dela",
 "H9025":"nosso","H9026":"vosso","H9027":"vosso","H9028":"deles","H9029":"delas","H9030":"me","H9031":"te",
 "H9032":"te","H9033":"o","H9034":"a","H9035":"nos","H9036":"vos","H9037":"vos","H9038":"os","H9039":"as",
 "H9040":"eu","H9041":"tu","H9042":"tu","H9043":"ele","H9044":"ela","H9045":"nós","H9046":"vós","H9047":"vós",
 "H9048":"eles","H9049":"elas"}
IGNORA = {"H9012","H9013","H9014","H9015","H9016","H9017","H9018","H9019"}
REF = re.compile(r"^([1-3]?[A-Z][a-z]{1,2})\.(\d+)\.(\d+)(?:\([^)]*\))?#\d+=(\S+)")

def num(s):
    m = re.match(r"([GH])0*(\d+)", s); return (m.group(1) + m.group(2)) if m else ""

def main():
    pasta = sys.argv[1]
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    # glosas curtas em português das ~800 palavras mais frequentes (tools/glosas-pt.tsv, feitas para o SOLA)
    GL = {}
    with open(os.path.join(raiz, "tools", "glosas-pt.tsv"), encoding="utf-8") as f:
        for ln in f:
            if "\t" in ln: k, v = ln.rstrip("\n").split("\t", 1); GL[k] = v
    dados = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    for arq in sorted(glob.glob(os.path.join(pasta, "TA[GH]*T *.txt"))):
        heb = os.path.basename(arq).startswith("TAHOT")
        with open(arq, encoding="utf-8") as f:
            for ln in f:
                m = REF.match(ln)
                if not m: continue
                livro, c, v, tipo = m.group(1).upper(), int(m.group(2)), int(m.group(3)), m.group(4)
                if v == 0: continue
                col = ln.rstrip("\n").split("\t")
                if heb:
                    if not tipo.startswith(("L", "Q")): continue
                    pal = re.sub(r"[/\\׃׀]", "", col[1]).replace("־", "").strip()
                    pal = re.sub(r"\s+[פס]$", "", pal)                 # marcas de parágrafo (פ / ס) no fim
                    tr = col[2].replace(".", "").replace("/", "").replace("\\", "").lower().strip()
                    partes = re.split(r"[/\\]", col[4])
                    i = next((k for k, p in enumerate(partes) if p.startswith("{")), None)
                    if i is None: continue
                    principal = num(partes[i].strip("{}"))
                    pre = [PT[p] for p in partes[:i] if p in PT and p not in IGNORA]
                    suf = [PT[p] for p in partes[i+1:] if p in PT and p not in IGNORA]
                    if partes[i].strip("{}") in PT:              # palavra que é só partícula com sufixo (ex.: "a ele")
                        suf = [PT[partes[i].strip("{}")]] + suf; principal = ""
                    dados[livro][c][v].append("|".join([pal, tr, principal, "+".join(pre), "+".join(suf), GL.get(principal, "")]))
                else:
                    if "k" not in tipo.lower(): continue           # texto do Textus Receptus / KJV
                    gm = re.match(r"(.+?)\s*\((.+)\)\s*$", col[1])
                    pal, tr = (gm.group(1), gm.group(2)) if gm else (col[1], "")
                    pal = re.sub(r"[,.;·;:¶\[\]⸀⸁⸂⸃⸄⸅]", "", pal).strip()
                    principal = num(col[3].split("=")[0])
                    dados[livro][c][v].append("|".join([pal, tr.strip(), principal, "", "", GL.get(principal, "")]))
    saida = os.path.join(raiz, "estudos", "interlinear"); total = 0
    for livro, caps in dados.items():
        os.makedirs(os.path.join(saida, livro), exist_ok=True)
        for c, vs in caps.items():
            n = max(vs); lista = [vs.get(k, []) for k in range(1, n + 1)]; total += sum(map(len, lista))
            with open(os.path.join(saida, livro, f"{c}.json"), "w", encoding="utf-8") as f:
                json.dump(lista, f, ensure_ascii=False, separators=(",", ":"))
    print("livros:", len(dados), "palavras:", total)

if __name__ == "__main__":
    main()
