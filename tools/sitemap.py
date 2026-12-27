#!/usr/bin/env python3
"""Gera sitemap.xml para o Google: página inicial, site, privacidade/termos e devocionais publicados (d/AAAA-MM-DD.html)."""
import os, datetime
BASE = "https://solabiblia.net.br/"
hoje = datetime.date.today().isoformat()
urls = [("", "daily", "1.0"), ("site/", "weekly", "0.9"), ("site/privacidade.html", "yearly", "0.3"), ("site/termos.html", "yearly", "0.3"), ("site/licencas.html", "yearly", "0.3"), ("site/privacy.html", "yearly", "0.2"), ("site/terms.html", "yearly", "0.2"), ("site/privacidad.html", "yearly", "0.2"), ("site/terminos.html", "yearly", "0.2")]
for f in sorted(os.listdir("d")) if os.path.isdir("d") else []:
    if f.endswith(".html") and f[:10] <= hoje:          # só devocionais já publicados
        urls.append(("d/" + f, "yearly", "0.6"))
xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for u, freq, pr in urls:
    lm = u[2:12] if u.startswith("d/") else hoje
    xml.append(f"  <url><loc>{BASE}{u}</loc><lastmod>{lm}</lastmod><changefreq>{freq}</changefreq><priority>{pr}</priority></url>")
xml.append("</urlset>")
open("sitemap.xml", "w", encoding="utf-8").write("\n".join(xml) + "\n")
print(len(urls), "endereços")
