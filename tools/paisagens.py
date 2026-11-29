#!/usr/bin/env python3
"""Paisagens do Texto do dia / Texto da noite (cartão do Início e imagem para postar).
Organizadas por TEMA (pastor, mar, rocha, deserto, estrelas…): o app escolhe a foto que combina com o versículo.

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
POR_TEMA = 4  # fotos por tema: dias seguidos com o mesmo tema nunca repetem a foto
LARG = 1080

# Temas: cada um combina com um tipo de texto bíblico (o app escolhe o tema pelas palavras do versículo).
# (id, nome, noite?, buscas no Wikimedia Commons)
TEMAS = [
 ("pastor", "Pastagens com ovelhas", False, ["flock of sheep meadow", "sheep grazing hills", "sheep pasture mountains"]),
 ("lago", "Águas tranquilas", False, ["calm lake reflection", "still lake morning mist", "mountain lake reflection"]),
 ("mar", "Mar", False, ["calm sea horizon", "ocean waves shore", "sea coast cliffs"]),
 ("montanhas", "Montanhas", False, ["mountain range panorama", "alpine peaks", "misty mountains"]),
 ("rocha", "Rocha firme", False, ["rock cliff", "granite cliff", "rock formation canyon"]),
 ("amanhecer", "Amanhecer", False, ["sunrise landscape", "sunrise over mountains", "sunrise sea"]),
 ("ceu", "Céu", False, ["cumulus clouds blue sky", "clouds sky", "sunbeams clouds"]),
 ("deserto", "Deserto", False, ["sand dunes desert", "Judaean Desert", "Negev desert"]),
 ("rio", "Rio e fonte", False, ["river valley", "waterfall", "mountain stream"]),
 ("arvore", "Árvore plantada", False, ["lone tree field", "olive tree", "olive grove"]),
 ("caminho", "Caminho", False, ["forest path", "country road landscape", "mountain trail"]),
 ("colheita", "Campo de trigo", False, ["wheat field", "golden wheat field", "harvest field"]),
 ("flores", "Campo florido", False, ["wildflower meadow", "flower meadow mountains", "poppy field"]),
 ("jerusalem", "Jerusalém", False, ["Jerusalem Old City panorama", "Jerusalem Old City walls", "Jerusalem view"]),
 ("galileia", "Mar da Galileia", False, ["Sea of Galilee", "Sea of Galilee shore", "Mount of Beatitudes"]),
 ("neve", "Neve", False, ["snowy mountains", "snow covered landscape", "snowy forest"]),
 ("floresta", "Luz na floresta", False, ["sunbeams forest", "forest light rays", "fog forest sunlight"]),
 ("estrelas", "Céu estrelado", True, ["starry night sky", "Milky Way landscape", "night sky stars mountains"]),
 ("lua", "Lua", True, ["moon over sea", "full moon landscape", "moonrise"]),
 ("pordosol", "Pôr do sol", True, ["sunset over sea", "sunset clouds", "sunset field"]),
 ("lago_n", "Lago ao anoitecer", True, ["lake dusk", "lake sunset reflection", "blue hour lake"]),
 ("deserto_n", "Deserto ao entardecer", True, ["desert sunset dunes", "Negev sunset", "Wadi Rum sunset"]),
 ("montanha_n", "Montanhas ao entardecer", True, ["alpenglow mountains", "mountains sunset", "mountains blue hour"]),
 ("mar_n", "Mar ao anoitecer", True, ["sea blue hour", "ocean sunset waves", "lighthouse dusk"]),
 ("aurora", "Aurora boreal", True, ["aurora borealis", "northern lights landscape"]),
 ("pastor_n", "Campo ao entardecer", True, ["sheep sunset", "pasture sunset", "meadow sunset"]),
 ("jerusalem_n", "Jerusalém à noite", True, ["Jerusalem night", "Jerusalem Old City night", "Jerusalem sunset"]),
 ("galileia_n", "Galileia ao entardecer", True, ["Sea of Galilee sunset", "Sea of Galilee evening"]),
 ("arvore_n", "Árvore ao entardecer", True, ["tree silhouette sunset", "olive tree sunset", "lone tree sunset"]),
]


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


def candidatos(q, usados):
    out = []
    for extra in (" incategory:Quality_images", " incategory:Featured_pictures", ""):
        try:
            j = api({"action": "query", "generator": "search", "gsrnamespace": "6", "gsrlimit": "15",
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
            if pg["title"] in usados or pg["title"] in [c[0] for c in out]: continue
            out.append((pg["title"], ii))
        if len(out) >= 3: break
    return out


def tema(tid, nome, buscas, usados):
    listas = [candidatos(q, usados) for q in buscas]
    fotos, i = [], 0
    while len(fotos) < POR_TEMA and any(listas):   # alterna entre as buscas para variar as fotos
        L = listas[i % len(listas)]; i += 1
        if not L: continue
        titulo, ii = L.pop(0)
        if titulo in usados: continue
        dados = baixa(ii["thumburl"])
        if not dados: continue
        try:
            im = Image.open(io.BytesIO(dados)).convert("RGB")
        except Exception:
            continue
        if im.width > LARG: im = im.resize((LARG, round(im.height * LARG / im.width)), Image.LANCZOS)
        arq = f"{tid}-{len(fotos)}.jpg"
        im.save(os.path.join(PASTA, arq), "JPEG", quality=76, optimize=True, progressive=True)
        md = ii.get("extmetadata") or {}
        autor = limpa((md.get("Artist") or {}).get("value"))[:40] or "Wikimedia Commons"
        lic = limpa((md.get("LicenseShortName") or {}).get("value"))
        fotos.append({"arq": arq, "cred": f"{nome} · Foto: {autor}{' · ' + lic if lic else ''} · Wikimedia Commons",
                      "fonte": "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(titulo.replace(' ', '_'))})
        usados.add(titulo); time.sleep(0.7)
    return fotos


def main():
    os.makedirs(PASTA, exist_ok=True)
    for f in os.listdir(PASTA):
        if f.endswith(".jpg"): os.remove(os.path.join(PASTA, f))
    temas, usados = {}, set()
    for tid, nome, noite, buscas in TEMAS:
        print(f"{tid}: {nome}…")
        fotos = tema(tid, nome, buscas, usados)
        print(f"  {len(fotos)} foto(s)")
        if fotos: temas[tid] = {"nome": nome, "noite": noite, "fotos": fotos}
    if len(temas) < len(TEMAS) * 0.7:
        sys.exit(f"Poucos temas com foto ({len(temas)}) — não publica.")
    with open(os.path.join(PASTA, "lista.json"), "w", encoding="utf-8") as f:
        json.dump({"gerado": time.strftime("%Y-%m-%d"), "temas": temas}, f, ensure_ascii=False, indent=1)
    print(f"OK: {len(temas)} temas, {sum(len(t['fotos']) for t in temas.values())} fotos.")


if __name__ == "__main__":
    main()
