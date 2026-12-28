#!/usr/bin/env python3
"""Teste automático do SOLA (roda no GitHub antes de publicar).
Abre o app num navegador de celular, passa pelas telas principais e falha se alguma der erro.
Uso local: python3 tests/smoke.py   (precisa de: pip install playwright; Google Chrome instalado)"""
import asyncio, subprocess, sys, time, os, socket
from playwright.async_api import async_playwright

PORTA = 8799
CHROME = next((c for c in ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"] if os.path.exists(c)), None)
falhas = []

def ok(cond, msg):
    print(("  ✓ " if cond else "  ✗ ") + msg)
    if not cond: falhas.append(msg)

async def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORTA)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        try: socket.create_connection(("localhost", PORTA), 0.2).close(); break
        except OSError: time.sleep(0.1)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"]) if CHROME else await p.chromium.launch()
            pg = await b.new_page(viewport={"width": 390, "height": 844}, locale="pt-BR", is_mobile=True, has_touch=True)
            erros = []
            pg.on("pageerror", lambda e: erros.append(str(e)))
            base = f"http://localhost:{PORTA}/"

            print("Início")
            await pg.goto(base + "#inicio"); await pg.wait_for_timeout(4000)
            ok(await pg.evaluate("typeof APP_VERSION==='string'"), "app carregou (APP_VERSION)")
            ok(len(await pg.inner_text("#homeTexto")) > 40, "Texto do dia aparece")
            ok(len(await pg.inner_text("#homeDevo")) > 40, "Devocional aparece")

            print("Bíblia")
            await pg.evaluate("showView('biblia')"); await pg.wait_for_timeout(2500)
            ok(await pg.evaluate("document.querySelectorAll('#readerBody .vt, #readerBody p, .rd-v').length>5 || document.getElementById('ctxDialog').innerText.length>500"), "capítulo da Bíblia abre")
            await pg.evaluate("closeReader()")

            print("Link do versículo")
            await pg.goto(base + "?v=JHN.3.16&t=BLIVRE"); await pg.wait_for_timeout(3500)
            ok(await pg.evaluate("el.dlg.open"), "?v=JHN.3.16 abre o leitor")
            await pg.evaluate("closeReader()")

            print("Busca")
            await pg.evaluate("showView('busca')"); await pg.wait_for_timeout(800)
            ok(await pg.evaluate("!document.getElementById('view-busca').hidden"), "tela de busca abre")

            print("Planos e Bíblia em 1 ano")
            await pg.evaluate("showView('planos')"); await pg.wait_for_timeout(2000)
            ok(await pg.locator("[data-baopen]").count() > 0, "cartão Bíblia em 1 ano aparece")
            ok(await pg.locator("[data-plopen]").count() > 0, "planos de devocionais aparecem")
            await pg.click("[data-baopen]"); await pg.wait_for_timeout(300)
            await pg.click("[data-bastart=cronologica]"); await pg.wait_for_timeout(300)
            ok("Dia 1" in await pg.inner_text("#plBox"), "Bíblia em 1 ano começa no dia 1")
            await pg.click("[data-badone]"); await pg.wait_for_timeout(300)
            ok(await pg.evaluate("BA.feitos(BA.st()).size===1"), "marcar o dia como lido")
            await pg.evaluate("store.set('bibliaAno',null)")

            print("Ouvir")
            await pg.evaluate("showView('ouvir')"); await pg.wait_for_timeout(2000)
            ok(await pg.locator(".sp-h").count() == 10, "10 hinos na lista")
            ok(await pg.locator("#spArrSel option").count() == 4, "4 arranjos na seta")
            pos = await pg.evaluate("getComputedStyle(document.querySelector('.sp-hinos .da-bar')).position")
            ok(pos != "sticky" and pos != "fixed", "tocador dos hinos fica parado no lugar")

            print("Configurações")
            await pg.evaluate("showView('config')"); await pg.wait_for_timeout(800)
            ok("sincroniza" in (await pg.inner_text("#syncBox")).lower(), "sincronização aparece em Configurações")
            for t in ["light", "dark", "oliveira", "ceu", "branco"]:
                await pg.evaluate(f"applyTheme('{t}')")
            ok(True, "5 temas aplicam sem erro")

            print("Outras telas")
            for v in ["texto", "devocional", "estudos", "artigos", "notas", "catecismos", "noticias", "mapas", "hinario"]:
                await pg.evaluate(f"showView('{v}')"); await pg.wait_for_timeout(500)
            ok(True, "telas abrem")

            print("Conta SOLA (tela de entrada do site)")
            import json as _json
            async def conta(route):
                u = route.request.url
                if u.endswith("/conta/codigo"): r = {"ok": True}
                elif u.endswith("/conta/entrar"): r = {"ok": True, "token": "a" * 32 + "." + "b" * 48, "email": "teste@exemplo.com", "sync": "ABCD-EFGH-JKLM-NPQR"}
                elif u.endswith("/conta/eu"): r = {"ok": True, "email": "teste@exemplo.com", "sync": "ABCD-EFGH-JKLM-NPQR"}
                else: r = {"ok": True}
                await route.fulfill(status=200, content_type="application/json", body=_json.dumps(r))
            await pg.route("**/conta/*", conta)
            await pg.route("**/sync", lambda route: route.fulfill(status=200, content_type="application/json", body='{"ok":true,"data":{},"ts":{}}'))
            await pg.goto(base + "?entrar=1#inicio"); await pg.wait_for_timeout(3500)
            ok(await pg.is_visible("#contaGate"), "?entrar=1: tela de entrada aparece")
            await pg.fill("#cgEmail", "teste@exemplo.com"); await pg.click("#cgEnviar"); await pg.wait_for_timeout(600)
            ok(await pg.is_visible("#cgCodigo"), "pedir código mostra o campo do código")
            await pg.fill("#cgCodigo", "123456"); await pg.wait_for_timeout(1200)
            ok(not await pg.is_visible("#contaGate"), "código aceito: entra no app")
            ok(await pg.evaluate("Conta.logado() && Sync.code()==='ABCD-EFGH-JKLM-NPQR'"), "conta ligou a sincronização")
            await pg.evaluate("showView('config')"); await pg.wait_for_timeout(500)
            ok("teste@exemplo.com" in await pg.inner_text("#contaBox"), "Configurações mostram a conta")
            await pg.evaluate("store.set('contaTok',''); store.set('contaEmail',''); store.set('syncCode',''); sessionStorage.removeItem('cb:entrarTeste')")
            await pg.unroute("**/conta/*"); await pg.unroute("**/sync")

            print("Erros de programa")
            for e in erros: print("    ", e[:200])
            ok(not erros, f"nenhum erro de JavaScript ({len(erros)})")
            await b.close()
    finally:
        srv.terminate()
    print()
    if falhas:
        print(f"FALHOU: {len(falhas)} verificação(ões). O app NÃO foi publicado."); sys.exit(1)
    print("Tudo certo: pode publicar.")

asyncio.run(main())
