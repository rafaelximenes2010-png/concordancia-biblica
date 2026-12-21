#!/usr/bin/env python3
"""Gera estudos/xref/LIVRO.json (referências cruzadas) a partir do arquivo aberto do OpenBible.info.

Fonte: https://www.openbible.info/labs/cross-references/ (CC BY), baseada no Treasury of
Scripture Knowledge (domínio público) com votos de leitores; cópia em scrollmapper/bible_databases
(sources/extras/cross_references.txt).

Uso: python3 tools/xref-gerar.py caminho/cross_references.txt [max_por_versiculo]
Formato de saída: lista de capítulos; cada capítulo é uma lista de versículos; cada versículo é uma
string "LIV.c.v;LIV.c.v-v2;…" já ordenada pelos votos (as mais votadas primeiro). Vazio = sem referência.
"""
import json, os, sys
from collections import defaultdict

OSIS = "Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev".split()
SOLA = "GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV".split()
MAP = dict(zip(OSIS, SOLA))

def ref(s):
    b, c, v = s.split(".")
    return MAP[b], int(c), int(v)

def alvo(s):
    if "-" not in s:
        b, c, v = ref(s); return f"{b}.{c}.{v}"
    a, z = s.split("-", 1)
    b1, c1, v1 = ref(a); b2, c2, v2 = ref(z)
    if b1 != b2: return f"{b1}.{c1}.{v1}"
    if c1 == c2: return f"{b1}.{c1}.{v1}-{v2}"
    return f"{b1}.{c1}.{v1}-{c2}.{v2}"

def main():
    src = sys.argv[1]; maxn = int(sys.argv[2]) if len(sys.argv) > 2 else 12
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    biblia = json.load(open(os.path.join(raiz, "biblias", "KJV.json"), encoding="utf-8"))["books"]
    porv = defaultdict(list)
    with open(src, encoding="utf-8") as f:
        next(f)
        for ln in f:
            p = ln.rstrip("\n").split("\t")
            if len(p) < 3: continue
            try: votos = int(p[2])
            except ValueError: continue
            if votos < 1: continue          # votos negativos ou zero: ligações fracas, ficam de fora
            try: porv[ref(p[0])].append((votos, alvo(p[1])))
            except (KeyError, ValueError): continue
    os.makedirs(os.path.join(raiz, "estudos", "xref"), exist_ok=True)
    total = 0
    for b in SOLA:
        caps = biblia.get(b) or []
        out = []
        for ci, cap in enumerate(caps, 1):
            linha = []
            for vi in range(1, len(cap) + 1):
                L = sorted(porv.get((b, ci, vi), []), key=lambda x: -x[0])
                vistos, sel = set(), []
                for _, a in L:
                    if a in vistos: continue
                    vistos.add(a); sel.append(a)
                    if len(sel) >= maxn: break
                total += len(sel); linha.append(";".join(sel))
            out.append(linha)
        with open(os.path.join(raiz, "estudos", "xref", f"{b}.json"), "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("referências gravadas:", total)

if __name__ == "__main__":
    main()
