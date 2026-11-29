#!/usr/bin/env python3
"""Paisagens do Texto do dia / Texto da noite (cartão do Início e imagem para postar).

Baixa fotos reais e calmas (céu, mar, névoa, campos, desertos, Terra Santa) do Wikimedia Commons,
reduz para 1280 px e guarda no próprio site em paisagens/, com o crédito do fotógrafo em
paisagens/lista.json. Assim o app não depende de buscar a foto na hora: a imagem sai do mesmo
endereço do app, abre rápido, funciona offline e sempre pode ir para a imagem de postar.

Rodado pelo workflow .github/workflows/paisagens.yml (toda segunda-feira e manualmente).
"""
import io, json, os, re, sys, time, urllib.parse, urllib.request, html
from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASTA = os.path.join(RAIZ, "paisagens")
API = "https://commons.wikimedia.org/w/api.php"
UA = "SOLA-Biblia-Teologia/1.0 (https://solabiblia.net.br; contato@solabiblia.net.br)"
POR_CENA = 2  # fotos por cena (dá variedade sem pesar o site)

DIA = [("Céu com nuvens", "cumulus clouds blue sky"), ("Mar calmo", "calm sea horizon"), ("Névoa nas montanhas", "misty mountains layers"),
       ("Campo de trigo", "wheat field sky"), ("Dunas do deserto", "sand dunes desert"), ("Lago sereno", "calm lake reflection mist"),
       ("Lençóis Maranhenses", "Lençóis Maranhenses"), ("Mar da Galileia", "Sea of Galilee"), ("Horizonte no oceano", "ocean horizon"),
       ("Colinas verdes", "green rolling hills"), ("Deserto da Judeia", "Judaean Desert"), ("Nascer do sol nas nuvens", "sunrise above clouds"),
       ("Neblina na floresta", "foggy forest"), ("Praia deserta", "empty beach sea"), ("Salar de Uyuni", "Salar de Uyuni"),
       ("Campo de lavanda", "lavender field"), ("Neve nas montanhas", "snowy mountains"), ("Vale enevoado", "misty valley morning"),
       ("Lago no Alasca", "Alaska lake mountains"), ("Mar Morto", "Dead Sea")]
NOITE = [("Céu estrelado", "starry night sky"), ("Pôr do sol no mar", "sunset over sea"), ("Crepúsculo", "twilight sky"),
         ("Mar da Galileia ao entardecer", "Sea of Galilee sunset"), ("Via Láctea", "Milky Way night sky"), ("Aurora boreal", "aurora borealis"),
         ("Lua sobre o mar", "moon over sea"), ("Entardecer no deserto", "desert dunes sunset"), ("Lago ao anoitecer", "lake dusk"),
         ("Nuvens ao pôr do sol", "sunset clouds"), ("Horizonte ao anoitecer", "dusk horizon ocean"), ("Lua cheia", "full moon landscape")]


def api(params):
    q = urllib.parse.urlencode({"format": "json", "formatversion": "2", **params})
    req = urllib.request.Request(API + "?" + q, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)


def baixa(url):
    for i in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception as e:  # 429/5xx: espera e tenta de novo
            print("  tentando de novo:", e, file=sys.stderr); time.sleep(4 * (i + 1))
    return None


def limpa(h):
    t = re.sub(r"<[^>]+>", " ", h or ""); t = html.unescape(t)
    return re.sub(r"\s+", " ", t).strip()


def candidatos(q):
    out = []
    for extra in (" incategory:Quality_images", " incategory:Featured_pictures", ""):
        try:
            j = api({"action": "query", "generator": "search", "gsrnamespace": "6", "gsrlimit": "20",
                     "gsrsearch": q + extra + " filetype:bitmap", "prop": "imageinfo",
                     "iiprop": "url|size|mime|extmetadata", "iiurlwidth": "1280",
                     "iiextmetadatafilter": "Artist|LicenseShortName"})
        except Exception as e:
            print("  busca falhou:", e, file=sys.stderr); continue
        pgs = sorted((j.get("query") or {}).get("pages") or [], key=lambda p: p.get("index", 0))
        for pg in pgs:
            ii = (pg.get("imageinfo") or [{}])[0]
            if not ii.get("thumburl") or "jpeg" not in (ii.get("mime") or ""): continue
            w, h = ii.get("width", 0), ii.get("height", 0)
            if w < 1400 or w > h * 2.2 or h > w * 1.6: continue  # paisagem comum, sem panorâmicas extremas
            if pg["title"] not in [c[0] for c in out]: out.append((pg["title"], ii))
        if len(out) >= POR_CENA * 3: break
    return out


def gera(lista, pref):
    res = []
    for n, (nome, q) in enumerate(lista):
        print(f"{pref}{n:02d} {nome}…")
        feitas = 0
        for titulo, ii in candidatos(q):
            if feitas >= POR_CENA: break
            dados = baixa(ii["thumburl"])
            if not dados: continue
            try:
                im = Image.open(io.BytesIO(dados)).convert("RGB")
            except Exception:
                continue
            if im.width > 1280: im = im.resize((1280, round(im.height * 1280 / im.width)), Image.LANCZOS)
            arq = f"{pref}{n:02d}-{feitas}.jpg"
            im.save(os.path.join(PASTA, arq), "JPEG", quality=80, optimize=True, progressive=True)
            md = ii.get("extmetadata") or {}
            autor = limpa((md.get("Artist") or {}).get("value"))[:40] or "Wikimedia Commons"
            lic = limpa((md.get("LicenseShortName") or {}).get("value"))
            res.append({"arq": arq, "nome": nome, "cred": f"{nome} · Foto: {autor}{' · ' + lic if lic else ''} · Wikimedia Commons",
                        "fonte": "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(titulo.replace(' ', '_'))})
            feitas += 1
            time.sleep(1)
        if not feitas: print("  (sem foto para esta cena)", file=sys.stderr)
    return res


def main():
    os.makedirs(PASTA, exist_ok=True)
    for f in os.listdir(PASTA):
        if f.endswith(".jpg"): os.remove(os.path.join(PASTA, f))
    dia, noite = gera(DIA, "d"), gera(NOITE, "n")
    if len(dia) < 5 or len(noite) < 3:
        sys.exit(f"Poucas fotos ({len(dia)} dia, {len(noite)} noite) — não publica.")
    with open(os.path.join(PASTA, "lista.json"), "w", encoding="utf-8") as f:
        json.dump({"gerado": time.strftime("%Y-%m-%d"), "dia": dia, "noite": noite}, f, ensure_ascii=False, indent=1)
    print(f"OK: {len(dia)} fotos de dia e {len(noite)} de noite.")


if __name__ == "__main__":
    main()
