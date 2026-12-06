#!/usr/bin/env python3
"""Valida estudos/pensadores-mes.json (frases novas de cada mês dos Pensadores).
Formato: { "AAAA-MM": { "Nome do pensador": { "fr": ["ideia 1", "ideia 2"], "an": "frase de ânimo" } } }
Uso: python3 tools/validar-pensadores.py [AAAA-MM]   (com o mês, exige todos os pensadores nesse mês)"""
import json, re, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / "index.html").read_text(encoding="utf-8")
seg = html[html.index("const PENSADORES"):]
seg = seg[:seg.index("];")]
nomes = re.findall(r'name:"([^"]+)"', seg)
mes = json.loads((root / "estudos/pensadores-mes.json").read_text(encoding="utf-8"))
base = json.loads((root / "estudos/pensadores-frases.json").read_text(encoding="utf-8"))
anim = json.loads((root / "estudos/pensadores-animo.json").read_text(encoding="utf-8"))
erros, vistas = [], set()
for v in base.values(): vistas.update(x.strip().lower() for x in v)
vistas.update(x.strip().lower() for x in anim.values())
for m in sorted(mes):
    if not re.fullmatch(r"20\d\d-(0[1-9]|1[0-2])", m): erros.append(f"{m}: chave de mês inválida (AAAA-MM)")
    for nome, e in mes[m].items():
        tag = f"{m} · {nome}"
        if nome not in nomes: erros.append(f"{tag}: pensador não existe na lista do app")
        fr, an = e.get("fr"), e.get("an")
        if not (isinstance(fr, list) and len(fr) == 2 and all(isinstance(x, str) for x in fr)): erros.append(f"{tag}: 'fr' deve ter 2 frases"); fr = []
        if not isinstance(an, str): erros.append(f"{tag}: falta 'an' (frase de ânimo)"); an = ""
        for x in fr + ([an] if an else []):
            if not 40 <= len(x) <= 200: erros.append(f"{tag}: frase com {len(x)} caracteres (40–200): {x[:50]}")
            k = x.strip().lower()
            if k in vistas: erros.append(f"{tag}: frase repetida: {x[:60]}")
            vistas.add(k)
if len(sys.argv) > 1:
    alvo = sys.argv[1]
    faltam = [n for n in nomes if n not in mes.get(alvo, {})]
    if faltam: erros.append(f"{alvo}: faltam {len(faltam)} pensadores: {', '.join(faltam)}")
print(f"{len(nomes)} pensadores · meses: {', '.join(sorted(mes)) or '(nenhum)'}")
if erros:
    print("ERROS:"); [print(" -", e) for e in erros]; sys.exit(1)
print("OK")
