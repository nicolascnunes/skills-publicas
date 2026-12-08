"""Provas de tela no Chrome real, por file://. python -m pytest design-doc-canvas/testes/test_tela.py"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

SKILL = Path(__file__).resolve().parent.parent
EXEMPLO = SKILL / "exemplo"
TABELA = "| coluna | tipo | chave | nota |\n| --- | --- | --- | --- |\n"


def gerar(pasta):
    r = subprocess.run(["node", str(SKILL / "scripts" / "gerar.mjs"), str(pasta)], capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0, r.stderr
    return (pasta / "canvas.html").as_uri()


def escrever(pasta, arquivos):
    for nome, texto in arquivos.items():
        (pasta / nome).parent.mkdir(parents=True, exist_ok=True)
        (pasta / nome).write_text(texto, encoding="utf-8")
    return gerar(pasta)


@pytest.fixture(scope="session")
def chrome():
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        yield b
        b.close()


@pytest.fixture(scope="session")
def url(tmp_path_factory):
    pasta = tmp_path_factory.mktemp("doc") / "exemplo"
    shutil.copytree(EXEMPLO, pasta)
    return gerar(pasta)


class Tela:
    """Página aberta no canvas, com atalhos de leitura."""

    def __init__(self, ctx, url):
        self.p = ctx.new_page()
        self.erros, self.pedidos = [], []
        self.p.on("pageerror", lambda e: self.erros.append(str(e)))
        self.p.on("request", lambda r: self.pedidos.append(r.url))
        self.p.goto(url)

    def js(self, codigo, *a):
        return self.p.evaluate(codigo, *a)

    @property
    def estado(self):
        return self.js("canvasDecisoes.estado()")

    @property
    def linhas(self):
        return self.js("canvasDecisoes.linhas()")

    def esperar(self, condicao):
        # wait_for_function usa eval a partir da segunda tentativa, e a CSP da página bloqueia
        for _ in range(100):
            if condicao():
                return
            self.p.wait_for_timeout(20)
        raise AssertionError("condição não atingida em 2 s")

    def buscar(self, texto):
        self.p.keyboard.press("Control+k")
        self.p.keyboard.type(texto)
        self.p.keyboard.press("Enter")
        assert self.estado["sel"] == texto

    def zoom(self, z):
        self.js("z => { const e = canvasDecisoes.estado(); canvasDecisoes.ir(e.x, e.y, z); }", z)

    def el(self, id_):
        return self.p.locator(f'#mundo [data-id="{id_}"]:not(.balao)').first

    def focar(self, id_):
        """Leva a câmera ao item sem selecionar."""
        self.js("id => canvasDecisoes.focar(id)", id_)

    def painel(self):
        return self.p.locator("#conteudo").inner_text()

    def secoes(self):
        return [t.lower() for t in self.p.locator("#conteudo h4.secao").all_inner_texts()]

    def trilha(self):
        return self.p.locator("#trilha button").all_inner_texts()

    def tecla(self, *ks):
        for k in ks:
            self.p.keyboard.press(k)

    def caixa(self, seletor):
        return self.p.locator(seletor).first.bounding_box()


@pytest.fixture
def abrir(chrome):
    abertos = []

    def _abrir(endereco, ctx=None, **kw):
        ctx = ctx or chrome.new_context(viewport={"width": 1440, "height": 810}, reduced_motion="reduce", accept_downloads=True, **kw)
        t = Tela(ctx, endereco)
        abertos.append((ctx, t))
        return t

    yield _abrir
    for ctx, t in abertos:
        assert t.erros == []
    for ctx, _ in abertos:
        ctx.close()


@pytest.fixture
def t(abrir, url):
    return abrir(url)


# ---------- S1 ----------
def test_c14_abre_por_file_sem_rede(t, url):
    t.buscar("Matricula")
    assert url.startswith("file://")
    assert [u for u in t.pedidos if not u.startswith("file://")] == []
    assert len(t.pedidos) == 1


def test_c15_html_do_md_nao_executa(abrir, tmp_path):
    ataque = "<img src=x onerror=\"window.furou=1\"> </script><script>window.furou=1</script> [x](javascript:window.furou=1)"
    tela = abrir(escrever(tmp_path, {
        "doc.md": f"# T {ataque}\n\n{ataque}\n",
        "modelo.md": f"## Pedido · p\nestado: nova\n\n{ataque}\n\n{TABELA}| id | <b>x</b> | PK | {ataque.replace('|', '')} |\n",
        "decisoes.md": f"## Pedido\n\n### D-01 · {ataque}\norigem: doc\n\n{ataque}\n",
        "paginas/p.md": f"# P {ataque}\ntipo: dominio\n\n```mermaid\nsequenceDiagram\n  %% fluxo: f · {ataque}\n  participant A as {ataque}\n  A->>A: {ataque}\n  %% nota: {ataque}\n```\n",
    }))
    tela.buscar("D-01")
    tela.buscar("fluxo:f")
    assert tela.js("window.furou") is None
    assert tela.p.locator("#mundo img, #conteudo img, #topo img, a[href^=javascript]").count() == 0
    assert "<img src=x" in tela.p.locator("#titulo").inner_text()


# ---------- S2 ----------
def test_c16_abre_enquadrando_todos_os_frames(t):
    a = t.caixa("#area")
    caixas = t.js("[...document.querySelectorAll('.frame')].map(f => { const r = f.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })")
    assert len(caixas) == 11
    for x, y, d, b in caixas:
        assert x >= a["x"] and y >= a["y"] and d <= a["x"] + a["width"] and b <= a["y"] + a["height"]


def test_c17_de_longe_so_titulo_e_contagens(t):
    t.zoom(0.24)
    f = t.p.locator('.frame[data-id="frame:criterios"]')
    assert f.locator(".corpo").evaluate("e => getComputedStyle(e).visibility") == "hidden"
    assert f.locator(".capa").inner_text().split("\n") == ["Critérios de aceite", "6 critérios · 3 cenários", "22 ligações com outros frames"]
    assert t.p.locator('.frame[data-id="frame:modelo"] .capa').inner_text().split("\n")[:2] == ["Modelo de dados", "5 tabelas · 22 colunas"]
    assert t.p.locator('.frame[data-id="pagina:reembolso"] .capa').inner_text().split("\n")[-1] == "1 em aberto"


def linhas_de_texto(t, z):
    t.zoom(z)
    return t.js("""() => { const e = document.querySelector('[data-id="D-01"] .texto'), c = getComputedStyle(e);
      return { altura: e.clientHeight / parseFloat(c.lineHeight), total: e.scrollHeight / parseFloat(c.lineHeight), visivel: c.visibility }; }""")


@pytest.mark.parametrize("z", [0.25, 0.69])
def test_c18_no_meio_o_texto_e_cortado_em_3_linhas(t, z):
    r = linhas_de_texto(t, z)
    assert r["visivel"] == "visible" and round(r["altura"]) == 3 and round(r["total"]) > 3


def test_c19_de_perto_o_texto_e_completo(t):
    r = linhas_de_texto(t, 0.7)
    assert round(r["altura"]) > 3 and r["altura"] == r["total"]


def test_c20_roda_mantem_o_ponto_sob_o_cursor(t):
    def mundo():
        e = t.estado
        return (700 - e["x"]) / e["z"], (400 - 56 - e["y"]) / e["z"]
    antes, z = mundo(), t.estado["z"]
    t.p.mouse.move(700, 400)
    t.p.mouse.wheel(0, -100)
    t.esperar(lambda: t.estado["z"] > z)
    assert mundo() == pytest.approx(antes, abs=0.5)
    z = t.estado["z"]
    t.p.mouse.wheel(0, 100)
    t.esperar(lambda: t.estado["z"] < z)


def test_c21_arrastar_o_fundo_move_o_mapa(t):
    a = t.estado
    t.p.mouse.move(900, 700)
    t.p.mouse.down()
    t.p.mouse.move(960, 660, steps=4)
    t.p.mouse.up()
    b = t.estado
    assert (b["x"] - a["x"], b["y"] - a["y"], b["z"]) == (60, -40, a["z"])
    assert b["sel"] is None


def test_c22_criterios_em_colunas_por_cenario(t):
    t.focar("frame:criterios")
    f = t.p.locator('.frame[data-id="frame:criterios"]')
    assert [x.split("\n")[0] for x in f.locator(".grupo > h3").all_inner_texts()] == ["Cenário 1 · Bia paga e começa a aula", "Cenário 2 · Caio devolve o dinheiro", "Cenário 3 · Dora abre o diário"]
    xs = [f.locator(".coluna").nth(i).bounding_box() for i in range(3)]
    assert xs[0]["x"] < xs[1]["x"] < xs[2]["x"] and xs[0]["y"] == xs[1]["y"] == xs[2]["y"]
    c = t.el("CA-01")
    assert c.locator("b").first.inner_text() == "Pagamento aprovado ativa a matrícula"
    assert c.locator(".meta span").all_inner_texts() == ["Bia", "aprovado"]
    assert c.locator(".n").inner_text() == "5"


def test_c23_decisoes_e_abertos_por_componente(t):
    grupos = lambda f: [x.split("\n") for x in t.p.locator(f'.frame[data-id="{f}"] .grupo > h3').all_inner_texts()]
    assert sorted(grupos("frame:decisoes")) == [["AuroraPay", "1"], ["Cobranca", "2"], ["Matricula", "2"], ["Reembolso", "1"]]
    assert sorted(grupos("frame:abertos")) == [["Cobranca", "1/2"], ["Matricula", "1/2"], ["Reembolso", "1/1"]]
    assert {i: t.el(i).locator(".etiqueta").inner_text() for i in ("D-01", "D-02", "D-03")} == {"D-01": "doc", "D-02": "revisão", "D-03": "conversa"}


def test_c24_tabela_mostra_nome_selo_e_colunas(t):
    m = t.el("Matricula")
    assert m.locator(".cab b").inner_text() == "Matricula" and m.locator(".cab code").inner_text() == "matriculas"
    assert m.locator(".estado").inner_text() == "nova"
    assert t.el("Turma").locator(".estado").inner_text() == "alterada"
    assert t.el("Aluno").locator(".estado").count() == 0
    linha = lambda i: t.el(i).locator("i, span, em, small").all_inner_texts()
    assert linha("Matricula.id") == ["PK", "id", "uuid", "1"]
    assert linha("Matricula.aluno_id") == ["FK", "aluno_id", "uuid", "1"]
    assert linha("Matricula.status") == ["", "status", "texto", "4"]


def test_c25_pagina_mostra_o_tipo(t):
    titulo = lambda p: t.p.locator(f'.frame[data-id="pagina:{p}"] > header').inner_text().split("\n")[0].strip()
    esperado = {"aurorapay": "Integração: AuroraPay", "contrato-diario": "Interface: Contrato com o diário", "reembolso": "Processo: Reembolso", "visao-dominio": "Domínio: Visão do domínio"}
    assert {p: re.sub(r"\s+\d+ fluxos?$", "", titulo(p)) for p in esperado} == esperado


def test_c26_markdown_das_paginas(abrir, t, tmp_path):
    p = t.p.locator('.frame[data-id="pagina:aurorapay"] .md')
    assert p.locator("h2").first.inner_text() == "Eventos e o que viram"
    assert p.locator("> p").first.inner_text().startswith("Provedor de pagamento fictício")
    assert p.locator("ul ul li").all_inner_texts() == ["cobranca_paga", "cobranca_recusada"]
    assert p.locator("th").all_inner_texts() == ["Evento", "O que muda aqui"] and p.locator("tbody tr").count() == 2
    assert p.locator("pre code").inner_text().startswith('{\n  "evento": "cobranca_paga"')
    assert p.locator("strong").first.inner_text() == "Fontes desta página"
    assert p.locator("td code").first.inner_text() == "cobranca_paga"
    assert p.locator('a[target="_blank"]').first.get_attribute("href") == "https://example.com/aurorapay/avisos"
    assert t.p.locator('.frame[data-id="pagina:reembolso"] ol li').count() == 3
    md = "1. um\n\n2. dois\n\n   - sub\n\n     - neto\n\n3. tres\n   ```\n   a\n\n     b\n   ```\n\n**negrito que\ncruza** a linha\n\n4. quatro\n\n- a **b\n  c** d\n* e\n- ```\n  - cod\n\n  fim\n  ```\n\nDepois.\n\n- ```\n  x\n\n  y\n  ```\n\nFim.\n"
    x = abrir(escrever(tmp_path, {"doc.md": "# M\n", "paginas/m.md": f"# M\ntipo: dominio\n\n{md}"})).p.locator(".md")
    assert x.locator("> ol").count() == 2 and x.locator("> ol").first.locator("> li").count() == 3
    assert x.locator("> ol > li > ul > li > ul > li").all_inner_texts() == ["neto"]
    assert x.locator("> ol > li > pre code").text_content() == "a\n\n  b"
    assert x.locator("> ol").nth(1).get_attribute("start") == "4"
    assert x.locator("strong").all_text_contents() == ["negrito que\ncruza", "b\nc"]
    assert [u.locator("> li").count() for u in x.locator("> ul").all()] == [3, 1] and "*" not in x.inner_text()
    assert x.locator("> ul > li > pre code").all_text_contents() == ["- cod\n\nfim", "x\n\ny"]
    assert x.locator("> p").all_inner_texts()[-2:] == ["Depois.", "Fim."]


def arrastar_frame(t, id_, dx, dy):
    b = t.caixa(f'.frame[data-id="{id_}"] > header')
    x, y = b["x"] + 8, b["y"] + b["height"] / 2
    t.p.mouse.move(x, y)
    t.p.mouse.down()
    t.p.mouse.move(x + dx, y + dy, steps=4)
    t.p.mouse.up()


def test_c27_arrastar_o_titulo_move_o_frame_e_as_ligacoes(t):
    t.js("document.querySelector('[data-cmd=todas]').click()")
    antes, card = t.js("canvasDecisoes.posicoes()"), t.caixa('[data-id="D-01"]')
    tela = t.js("document.getElementById('linhas').toDataURL()")
    arrastar_frame(t, "frame:decisoes", 40, 30)
    t.p.wait_for_timeout(60)
    depois, z = t.js("canvasDecisoes.posicoes()"), t.estado["z"]
    assert depois["decisoes"] == pytest.approx([antes["decisoes"][0] + 40 / z, antes["decisoes"][1] + 30 / z], abs=1)
    assert {k: v for k, v in depois.items() if k != "decisoes"} == {k: v for k, v in antes.items() if k != "decisoes"}
    assert t.caixa('[data-id="D-01"]')["x"] == pytest.approx(card["x"] + 40, abs=1)
    assert t.js("document.getElementById('linhas').toDataURL()") != tela
    assert t.estado["sel"] is None
    # a ponta da ligação acompanha o card: há pixel pintado na borda dele
    t.js("document.querySelector('[data-cmd=todas]').click()")
    t.buscar("D-01")
    t.p.wait_for_timeout(60)
    assert pixel_na_borda(t, "D-01")


def pixel_na_borda(t, id_):
    return t.js("""id => { const r = document.querySelector(`[data-id="${id}"]`).getBoundingClientRect(), c = document.getElementById('linhas'), k = devicePixelRatio, a = document.getElementById('area').getBoundingClientRect();
      const y = (r.top - a.top + Math.min(r.height / 2, 200 * canvasDecisoes.estado().z) - 6) * k;
      return [r.left - 8, r.right].some(x => c.getContext('2d').getImageData((x - a.left) * k, y, 8 * k, 12 * k).data.some(v => v)); }""", id_)


def test_c28_posicao_volta_ao_recarregar(t):
    arrastar_frame(t, "frame:abertos", 50, 20)
    p = t.js("canvasDecisoes.posicoes()")
    t.p.reload()
    assert t.js("canvasDecisoes.posicoes()") == p


def comando(t, nome):
    t.tecla("Control+k")
    t.p.keyboard.type(nome)
    t.tecla("Enter")


def test_c29_copiar_layout_reproduz_em_outro_navegador(abrir, tmp_path):
    pasta = tmp_path / "doc"
    shutil.copytree(EXEMPLO, pasta)
    a = abrir(gerar(pasta), permissions=["clipboard-read", "clipboard-write"])
    arrastar_frame(a, "frame:personas", 30, -20)
    comando(a, "Copiar layout")
    a.p.get_by_text("Layout: copiado").wait_for()
    texto = a.js("navigator.clipboard.readText()")
    assert json.loads(texto)["versao"] == 1
    (pasta / "layout.json").write_text(texto, encoding="utf-8")
    b = abrir(gerar(pasta))
    assert b.js("localStorage.length") == 0
    assert b.js("canvasDecisoes.posicoes()") == a.js("canvasDecisoes.posicoes()")


def test_c30_restaurar_layout_descarta_as_posicoes(t):
    original = t.js("canvasDecisoes.posicoes()")
    arrastar_frame(t, "frame:abertos", 50, 20)
    assert t.js("canvasDecisoes.posicoes()") != original
    comando(t, "Restaurar layout")
    assert t.js("canvasDecisoes.posicoes()") == original
    t.p.reload()
    assert t.js("canvasDecisoes.posicoes()") == original


def test_c31_layout_com_frame_inexistente_e_ignorado(abrir, tmp_path):
    pasta = tmp_path / "doc"
    shutil.copytree(EXEMPLO, pasta)
    (pasta / "layout.json").write_text('{"versao":1,"frames":{"pagina:sumiu":[9,9],"modelo":[5000,40]}}', encoding="utf-8")
    p = abrir(gerar(pasta)).js("canvasDecisoes.posicoes()")
    assert p["modelo"] == [5000, 40] and "pagina:sumiu" not in p and p["personas"] == [0, 0]


def test_c32_frame_fora_da_tela_nao_e_pintado(t):
    vis = lambda f: t.p.locator(f'.frame[data-id="{f}"] > .corpo').evaluate("e => getComputedStyle(e).visibility")
    assert vis("pagina:contrato-diario") == "visible"
    t.buscar("CA-01")
    assert vis("frame:criterios") == "visible" and vis("pagina:contrato-diario") == "hidden"


# ---------- S3 ----------
@pytest.mark.parametrize("alvo,clique,vizinho", [
    ("D-02", '[data-id="D-02"] > b', "Turma.preco_centavos"),
    ("Cobranca", '.tabela[data-id="Cobranca"] .cab b', "D-03"),
    ("Cobranca.id_externo", '.linha[data-id="Cobranca.id_externo"]', "D-04"),
    ("pagina:contrato-diario", '.frame[data-id="pagina:contrato-diario"] .md > p', "CA-06"),
    ("fluxo:pagamento-aprovado#ativa", '.msg[data-id="fluxo:pagamento-aprovado#ativa"]', "CA-01"),
])
def test_c33_clicar_destaca_o_item_e_os_vizinhos(t, alvo, clique, vizinho):
    t.focar(alvo)
    t.p.locator(clique).first.click()
    assert t.estado["sel"] == alvo
    opacidade = lambda i: t.p.locator(f'#mundo [data-dim="{i}"]').first.evaluate("e => getComputedStyle(e).opacity")
    assert opacidade(alvo) == "1" and opacidade(vizinho) == "1"
    assert opacidade("M-03") == "0.16" and opacidade("D-05") == "0.16"


def doc_com_ligacoes(pasta, n):
    cols = "".join(f"| c{i} | int | | |\n" for i in range(n))
    return escrever(pasta, {
        "doc.md": "# Limite\n", "modelo.md": f"## Grande · g\nestado: nova\n\n{TABELA}{cols}",
        "personas.md": "## @muita · Muita\npapel: Teste\nenvolve: " + ", ".join(f"Grande.c{i}" for i in range(n)) + "\n\nTexto.\n",
    })


def test_c34_ate_30_ligacoes_uma_linha_por_ligacao(abrir, t, tmp_path):
    tela = abrir(doc_com_ligacoes(tmp_path, 30))
    tela.buscar("@muita")
    assert len(tela.linhas) == 30 and not any(l.get("agregada") for l in tela.linhas)
    t.buscar("CA-01")
    estilo = {(l["tipo"], l["cor"], tuple(l["traco"])) for l in t.linhas}
    assert estilo == {("cobre", "#86f58f", ()), ("persona", "#b54cff", (2, 4)), ("menciona", "#c9d1de", (6, 4))}
    # o que foi pintado, não a tabela de estilos
    t.js("() => { window.tracos = {}; const C = CanvasRenderingContext2D.prototype, f = C.stroke; C.stroke = function (...a) { tracos[this.strokeStyle] = [...(tracos[this.strokeStyle] ?? []), this.getLineDash().join()]; return f.apply(this, a); }; dispatchEvent(new Event('resize')); }")
    t.esperar(lambda: len(t.js("tracos")) == 3)
    pintados = t.js("tracos")
    assert pintados["#86f58f"][0] == "" and pintados["#b54cff"][0] == "2,4" and pintados["#c9d1de"][0] == "6,4"
    legenda = t.js("[...document.querySelectorAll('#legenda div')].map(d => [d.textContent, getComputedStyle(d.firstChild).borderTopColor, getComputedStyle(d.firstChild).borderTopStyle])")
    assert ["critério cobre", "rgb(134, 245, 143)", "solid"] in legenda
    assert ["persona do critério", "rgb(181, 76, 255)", "dotted"] in legenda
    assert ["menciona", "rgb(201, 209, 222)", "dashed"] in legenda


def test_c35_acima_de_30_agrega_por_frame_e_tipo(abrir, tmp_path):
    tela = abrir(doc_com_ligacoes(tmp_path, 31))
    tela.buscar("@muita")
    assert [(l["de"], l["para"], l["tipo"], l["n"]) for l in tela.linhas] == [("@muita", "frame:modelo", "envolve", 31)]


def test_c36_passar_o_mouse_desenha_as_ligacoes(t):
    t.focar("D-04")
    assert t.linhas == []
    t.p.locator('[data-id="D-04"] > b').hover()
    assert {(l["de"], l["para"]) for l in t.linhas} == {("D-04", "Cobranca"), ("D-04", "Cobranca.id_externo"), ("fluxo:pagamento-aprovado#grava", "D-04")}
    assert t.estado["sel"] is None
    t.p.mouse.move(700, 20)
    assert t.linhas == []


def test_c37_de_longe_o_frame_mostra_contagem_por_tipo(t):
    t.zoom(0.24)
    t.js("() => { window.textos = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, ...a) { textos.push(s); return f.call(this, s, ...a); }; }")
    b = t.caixa('.frame[data-id="frame:criterios"]')
    t.p.mouse.move(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)
    t.p.wait_for_timeout(60)
    r = {(l["para"], l["tipo"]): l["n"] for l in t.linhas if l["de"] == "frame:criterios"}
    assert r[("frame:personas", "persona")] == 6 and r[("frame:modelo", "cobre")] == 7
    textos = t.js("textos")
    assert "6 persona" in textos and "7 cobre" in textos


def test_c38_todas_as_ligacoes(t):
    total = int(re.search(r"ligados por (\d+)", abrir_geral(t)).group(1))
    t.p.get_by_role("button", name="Todas as ligações").click()
    assert len(t.linhas) == total == 67
    t.zoom(0.24)
    assert all(l.get("agregada") and l["de"] != l["para"] for l in t.linhas) and len(t.linhas) < total
    t.p.get_by_role("button", name="Todas as ligações").click()
    t.p.mouse.move(700, 20)
    assert t.linhas == []


def abrir_geral(t):
    t.p.locator("#comandos [data-cmd=painel]").click()
    return t.p.locator("#totais").inner_text()


def test_c39_painel_com_texto_e_ligacoes_numeradas(t):
    t.buscar("CA-01")
    assert t.p.locator("#especie").inner_text().lower() == "critério de aceite"
    assert t.p.locator("#conteudo h2").first.inner_text() == "Pagamento aprovado ativa a matrícula"
    assert t.p.locator(".passo > span:first-child").all_inner_texts() == ["Dado", "Quando", "Então"]
    assert "recebe a hora do aviso" in t.painel()
    assert t.secoes() == ["cobre · 3", "persona · 1", "menciona · 1"]
    t.buscar("@bia")
    assert t.secoes() == ["envolve · 2", "critérios desta persona · 3"]
    t.buscar("CA-01")
    assert t.p.locator("#conteudo .item > em").all_inner_texts() == ["1", "2", "3", "4", "5"]
    especies = {"D-01": "decisão", "A-01": "em aberto", "M-01": "mudança", "@bia": "persona", "Matricula": "tabela", "Matricula.status": "coluna", "pagina:reembolso": "página", "fluxo:pedido-reembolso": "fluxo", "fluxo:pedido-reembolso#cancela": "mensagem do fluxo"}
    for id_, nome in especies.items():
        t.buscar(id_)
        assert t.p.locator("#especie").inner_text().lower() == nome


def test_c40_item_sem_ligacao(t):
    t.buscar("Cobranca.valor_centavos")
    assert "Nada ligado a isto ainda" in t.painel() and t.secoes() == []


def test_c41_visao_geral(t):
    assert abrir_geral(t) == "5 tabelas, 6 decisões, 5 pontos em aberto, 6 critérios de aceite, 3 personas, 5 páginas com 2 fluxos e 3 mudanças, ligados por 67 relações."
    assert t.p.locator("#especie").inner_text().lower() == "visão geral"
    assert t.p.locator("#lista-frames .item").count() == 11
    n = [int(x) for x in t.p.locator("#lista-abertos .item > small").all_inner_texts()]
    assert n == sorted(n, reverse=True) and len(n) == 3
    assert sorted(t.p.locator("#lista-abertos .item > span").all_inner_texts()) == ["Cobranca", "Matricula", "Processo: Reembolso"]


def doc_abertos(pasta, *status):
    itens = "".join(f"### A-0{i} · Item\nstatus: {s}\n\nTexto.\n\n" for i, s in enumerate(status, 1))
    return escrever(pasta, {"doc.md": "# S\n", "modelo.md": f"## Alvo · a\nestado: nova\n\n{TABELA}| id | int | PK | |\n\n## Outra · o\nestado: nova\n\n{TABELA}| id | int | PK | |\n",
                            "em-aberto.md": f"## Alvo\n\n{itens}## Outra\n\n### A-09 · Cita\nstatus: {status[0]}\n\nVer `Alvo`.\n"})


def test_c42_selo_conta_abertos_registrados_e_que_citam(abrir, t, tmp_path):
    tela = abrir(doc_abertos(tmp_path, "aberto", "aberto", "depois", "fechado"))
    assert tela.el("Alvo").locator(".selo").inner_text() == "3"
    assert tela.el("Outra").locator(".selo").inner_text() == "1"
    assert tela.el("Alvo").locator(".selo").evaluate("e => getComputedStyle(e).backgroundColor") == "rgb(244, 217, 91)"
    assert t.p.locator('.frame[data-id="pagina:reembolso"] > header .selo').inner_text() == "1"


def test_c42_aberto_apenas_citado_pelo_componente_nao_conta(abrir, tmp_path):
    base = {"doc.md": "# S\n", "modelo.md": f"## Alvo · a\nestado: nova\n\n{TABELA}| id | int | PK | |\n"}
    so_cita = abrir(escrever(tmp_path / "a", {**base, "em-aberto.md": "## Alvo\n\n### A-01 · X\nstatus: aberto\n\nT.\n", "paginas/p.md": "# P\ntipo: dominio\n\nVer [[A-01]].\n"}))
    assert so_cita.p.locator('.frame[data-id="pagina:p"] .selo').count() == 0
    os_dois = abrir(escrever(tmp_path / "b", {**base, "em-aberto.md": "## Alvo\n\n### A-01 · X\nstatus: aberto\n\nVer [[pagina:p]].\n", "paginas/p.md": "# P\ntipo: dominio\n\nVer [[A-01]].\n"}))
    assert os_dois.p.locator('.frame[data-id="pagina:p"] .selo').inner_text() == "1"


def test_c43_depois_e_fechado_nao_geram_selo(abrir, tmp_path):
    tela = abrir(doc_abertos(tmp_path, "depois", "fechado"))
    assert tela.p.locator(".selo").count() == 0


def test_c44_ligacao_do_painel_e_link_do_texto_levam_ao_item(t):
    t.buscar("CA-01")
    t.p.locator("#conteudo .item").nth(0).click()
    assert t.estado["sel"] == "Matricula.status"
    na_tela(t, "Matricula.status")
    t.buscar("A-03")
    t.p.locator("#conteudo a.ref", has_text="CA-03").click()
    assert t.estado["sel"] == "CA-03"
    na_tela(t, "CA-03")
    t.focar("D-02")
    t.p.locator('[data-id="D-02"] a.ref').click()
    assert t.estado["sel"] == "Turma.preco_centavos"


def na_tela(t, id_):
    b, p = t.el(id_).bounding_box(), t.caixa("#painel")
    assert b["x"] >= 0 and b["y"] >= 56 and b["x"] + b["width"] <= (p["x"] if p else 1440) and b["y"] < 760
    assert t.estado["z"] >= 0.7


def test_c45_link_externo_abre_em_outra_aba_sem_referencia(t):
    t.p.context.route("https://example.com/**", lambda r: r.fulfill(body="ok", content_type="text/html"))
    t.focar("pagina:aurorapay")
    link = t.p.locator('.frame[data-id="pagina:aurorapay"] .md a[target="_blank"]').first
    with t.p.context.expect_page() as nova:
        link.click()
    nova.value.wait_for_load_state()
    assert nova.value.url == "https://example.com/aurorapay/avisos"
    assert nova.value.evaluate("[document.referrer, window.opener]") == ["", None]
    assert t.estado["sel"] is None


def test_c46_trilha_clicavel(t):
    t.buscar("Matricula.status")
    assert t.trilha() == ["Matrícula", "Modelo de dados", "Matricula", "status"]
    t.p.locator("#trilha button").nth(2).click()
    assert t.estado["sel"] == "Matricula"
    t.p.locator("#trilha button").nth(1).click()
    assert t.estado["sel"] == "frame:modelo"
    t.p.locator("#trilha button").nth(0).click()
    assert t.estado["sel"] is None
    t.buscar("fluxo:pagamento-aprovado#grava")
    assert t.trilha() == ["Matrícula", "Integração: AuroraPay", "Pagamento aprovado", "mensagem 4"]


# ---------- S4 ----------
FLUXO = '.fluxo[data-id="fluxo:pagamento-aprovado"]'


def test_c47_sequencia_com_atores_mensagens_e_retornos(t):
    f = t.p.locator(FLUXO)
    nomes = ["AuroraPay", "AvisosController", "Cobranca", "Matricula"]
    assert [x.strip() for x in f.locator("svg .ator").all_text_contents()] == nomes * 2
    ys = [f.locator("svg .ator").nth(i).bounding_box()["y"] for i in (0, 4)]
    msgs = [f.locator("svg .msg").nth(i).bounding_box()["y"] for i in range(6)]
    assert ys[0] < min(msgs) and max(msgs) < ys[1] and msgs == sorted(msgs)
    assert f.locator("svg .num text").all_text_contents() == ["1", "2", "3", "4", "5", "6"]
    assert f.locator("svg .msg.propria .volta").count() == 1 and f.locator("svg .msg.propria .num text").text_content() == "2"
    traco = lambda i: f.locator("svg .msg").nth(i).locator("line").first.evaluate("e => getComputedStyle(e).strokeDasharray")
    assert traco(0) == "none" and traco(2) == "4px, 3px" and traco(5) == "4px, 3px"


def test_c48_blocos_rotulados_e_aninhados(t):
    dentro = lambda sel: t.js("s => [...document.querySelectorAll(s)].map(g => { const r = g.querySelector('.caixa').getBoundingClientRect(); return { tipo: g.dataset.tipo, t: [...g.querySelectorAll('text')].map(x => x.textContent), r: [r.left, r.top, r.right, r.bottom], senao: g.querySelectorAll('.senao').length }; })", sel)
    b = {x["tipo"]: x for x in dentro(f"{FLUXO} .bloco-seq")}
    assert b["alt"]["t"] == ["ALT", "[assinatura inválida]", "[assinatura válida]"] and b["alt"]["senao"] == 1
    assert b["opt"]["t"] == ["OPT", "[primeira vez]"]
    a, o = b["alt"]["r"], b["opt"]["r"]
    assert a[0] < o[0] and a[1] < o[1] and a[2] > o[2] and a[3] > o[3]
    assert [x["t"] for x in dentro('.fluxo[data-id="fluxo:pedido-reembolso"] .bloco-seq')] == [["LOOP", "[até 3 tentativas]"]]


def test_c49_balao_de_nota_e_total(t):
    f = t.p.locator(FLUXO)
    assert f.locator(".cab small").inner_text() == "3 notas · clique no balão"
    assert f.locator(".msg .balao").count() == 2
    assert f.locator('.balao[data-id="fluxo:pagamento-aprovado~P"]').count() == 2
    assert f.locator(".balao path").first.evaluate("e => getComputedStyle(e).fill") == "rgb(244, 217, 91)"


def test_c50_mensagem_e_balao_abrem_o_painel(t):
    id_ = "fluxo:pagamento-aprovado#grava"
    t.focar(id_)
    t.p.locator(f'.msg[data-id="{id_}"] text').first.click()
    assert t.estado["sel"] == id_
    assert t.p.locator("#conteudo h2").first.inner_text() == "4. grava pelo número externo"
    assert t.p.locator("#conteudo .sub").first.inner_text() == "AvisosController → Cobranca · Pagamento aprovado"
    assert "descarta a repetição" in t.painel()
    assert t.secoes()[0] == "critérios que cobrem · 1" and "CA-02" in t.p.locator("#conteudo .item").first.inner_text()
    t.p.locator("#conteudo .sub a.ref").click()
    assert t.estado["sel"] == "fluxo:pagamento-aprovado"
    t.tecla("s")
    t.focar(id_)
    t.p.locator(f'.msg[data-id="{id_}"] .balao').click()
    assert t.estado["sel"] == id_
    t.p.locator('.balao[data-id="fluxo:pagamento-aprovado~P"]').first.click()
    assert "Repete o aviso por até 3 dias" in t.painel()


def esconder(t, *atores):
    t.focar("fluxo:pagamento-aprovado")
    f = t.p.locator(FLUXO)
    f.get_by_role("button", name="Atores").click()
    for a in atores:
        f.locator(".atores").get_by_role("button", name=a, exact=True).click()
    return f


def test_c51_esconder_ator_remove_as_mensagens_sem_renumerar(t):
    f = esconder(t, "Cobranca")
    assert [x.strip() for x in f.locator("svg .ator").all_text_contents()] == ["AuroraPay", "AvisosController", "Matricula"] * 2
    assert f.locator("svg .num text").all_text_contents() == ["1", "2", "3", "6"]
    assert f.locator('.bloco-seq[data-tipo="opt"]').count() == 0
    t.buscar("CA-02")
    assert any(l["para"] == "fluxo:pagamento-aprovado#grava" for l in t.linhas)


def test_c52_mostrar_todos_restaura(t):
    f = esconder(t, "Cobranca", "Matricula")
    assert f.locator("svg .ator").count() == 4
    f.get_by_role("button", name="Mostrar todos").click()
    assert f.locator("svg .ator").count() == 8 and f.locator("svg .msg").count() == 6


def test_c53_desligar_notas_so_neste_diagrama(t):
    t.focar("fluxo:pagamento-aprovado")
    f, outro = t.p.locator(FLUXO), t.p.locator('.fluxo[data-id="fluxo:pedido-reembolso"]')
    f.get_by_role("button", name="Notas").click()
    assert f.locator(".balao").count() == 0 and outro.locator(".balao").count() == 1
    f.get_by_role("button", name="Notas").click()
    assert f.locator(".balao").count() == 4


def test_c54_copiar_mermaid(abrir, url):
    t = abrir(url, permissions=["clipboard-read", "clipboard-write"])
    t.focar("fluxo:pagamento-aprovado")
    t.p.locator(FLUXO).get_by_role("button", name="Copiar Mermaid").click()
    t.p.get_by_text("Mermaid: copiado").wait_for()
    original = re.search(r"```mermaid\n(.*?)\n```", (EXEMPLO / "paginas" / "aurorapay.md").read_text(encoding="utf-8"), re.S).group(1)
    assert t.js("navigator.clipboard.readText()").replace("\r\n", "\n") == original


# ---------- S5 ----------
def test_c55_setas_movem_para_o_vizinho(t):
    t.tecla("ArrowRight")
    assert t.estado["sel"] == "frame:personas"
    t.tecla("ArrowRight")
    assert t.estado["sel"] == "frame:decisoes"
    t.tecla("ArrowDown")
    assert t.estado["sel"] == "frame:abertos"
    t.tecla("ArrowLeft")
    assert t.estado["sel"] == "frame:criterios"
    t.tecla("ArrowUp")
    assert t.estado["sel"] == "frame:personas"
    t.buscar("CA-01")
    t.tecla("ArrowDown")
    assert t.estado["sel"] == "CA-02"
    t.tecla("ArrowUp", "ArrowRight")
    assert t.estado["sel"] == "CA-04"


def test_c56_enter_sem_selecao_entra_no_frame_do_centro(t):
    t.focar("frame:decisoes")
    assert t.trilha() == ["Matrícula", "Decisões"]
    t.tecla("Enter")
    assert t.estado["sel"] == "frame:decisoes"
    t.tecla("Enter")
    assert t.estado["sel"] == "D-01"


def test_c56_enter_entra_um_nivel(t):
    t.buscar("Matricula")
    t.tecla("Escape")
    assert t.estado["sel"] == "frame:modelo"
    t.tecla("Enter")
    assert t.estado["sel"] == "Aluno"
    t.tecla("Enter")
    assert t.estado["sel"] == "Aluno.id"
    t.tecla("Enter")
    assert t.estado["sel"] == "Aluno.id"


def test_c57_esc_fecha_dialogo_ou_sobe_um_nivel(t):
    t.buscar("Matricula.status")
    t.tecla("?")
    assert t.p.locator("#dialogo").is_visible()
    t.tecla("Escape")
    assert not t.p.locator("#dialogo").is_visible() and t.estado["sel"] == "Matricula.status"
    niveis = []
    for _ in range(3):
        t.tecla("Escape")
        niveis.append(t.estado["sel"])
    assert niveis == ["Matricula", "frame:modelo", None]


def test_c58_numero_segue_a_ligacao_do_painel(t):
    for n in (1, 2, 9):
        t.buscar("Matricula")
        item = t.p.locator("#conteudo .item").nth(n - 1)
        assert item.locator("em").inner_text() == str(n)
        destino = item.get_attribute("data-ir")
        t.tecla(str(n))
        assert t.estado["sel"] == destino
    t.buscar("D-05")
    t.tecla("9")
    assert t.estado["sel"] == "D-05"


def test_c59_previa_sem_trocar_a_selecao(t):
    t.buscar("CA-01")
    antes = t.estado
    previa = lambda: (t.p.locator("#conteudo .item.previa em").inner_text(), t.p.locator(".caixa-previa").count())
    t.tecla("]")
    assert previa() == ("1", 1)
    t.tecla("]")
    assert previa() == ("2", 1) and "pendente" in t.p.locator(".caixa-previa").inner_text()
    t.tecla("[", "[")
    assert previa() == ("5", 1)
    depois = t.estado
    assert [depois[k] for k in "sel x y z".split()] == [antes[k] for k in "sel x y z".split()]


def test_c60_alt_esquerda_volta_sem_sair_da_pagina(t, url):
    t.buscar("CA-01")
    a = t.estado
    t.tecla("1")
    assert t.estado["sel"] == "Matricula.status"
    t.tecla("Alt+ArrowLeft")
    b = t.estado
    assert [b[k] for k in "sel x y z".split()] == [a[k] for k in "sel x y z".split()]
    t.tecla("Alt+ArrowLeft")
    assert t.estado["sel"] is None
    t.tecla("Alt+ArrowLeft")
    assert t.p.url == url


def test_c60_volta_ao_destino_mesmo_no_meio_da_animacao(chrome, abrir, url):
    t = abrir(url, ctx=chrome.new_context(viewport={"width": 1440, "height": 810}, reduced_motion="no-preference"))
    t.buscar("CA-01")
    t.p.wait_for_timeout(500)
    a = t.estado
    t.tecla("s")
    t.p.wait_for_timeout(500)
    t.buscar("CA-01")
    t.js("() => dispatchEvent(new KeyboardEvent('keydown', { key: '1' }))")
    t.tecla("Alt+ArrowLeft")
    t.p.wait_for_timeout(500)
    b = t.estado
    assert b["sel"] == "CA-01" and b["z"] == pytest.approx(a["z"]) and (b["x"], b["y"]) == pytest.approx((a["x"], a["y"]), abs=1)


def test_c61_g_vai_para_o_frame(t):
    t.tecla("g")
    assert t.p.locator("#resultados .item").count() == 11
    t.p.keyboard.type("histor")
    t.tecla("Enter")
    assert t.estado["sel"] == "frame:historico"


def test_c62_z_enquadra_o_selecionado(t):
    t.buscar("D-03")
    t.js("canvasDecisoes.ir(-9000, -9000, 0.3)")
    t.tecla("z")
    na_tela(t, "D-03")


def test_c63_s_limpa_e_mostra_o_mapa(t):
    t.buscar("D-03")
    t.tecla("s")
    assert t.estado["sel"] is None
    a, painel = t.caixa("#area"), t.caixa("#painel")
    for f in t.p.locator(".frame").all():
        b = f.bounding_box()
        assert b["x"] >= 0 and b["y"] >= a["y"] and b["x"] + b["width"] <= painel["x"] and b["y"] + b["height"] <= a["y"] + a["height"]


def test_c64_interrogacao_lista_os_atalhos(t):
    t.tecla("?")
    assert t.p.locator("#dialogo dt").all_inner_texts() == ["Ctrl K", "?", "E", "↑ ↓ ← →", "Enter", "Esc", "G", "1 – 9", "[ ]", "Alt ←", "Z", "S"]


def test_c65_atalhos_de_uma_tecla_nao_disparam_em_campo(t):
    t.buscar("CA-01")
    t.tecla("Control+k")
    t.p.keyboard.type("segz1?[")
    assert t.p.locator("#dialogo input").input_value() == "segz1?["
    t.tecla("Escape")
    assert t.estado["sel"] == "CA-01" and t.estado["previa"] == -1


def test_c66_barra_mostra_so_o_que_funciona(t):
    barra = lambda: [re.sub(r"\s+", " ", x).strip() for x in t.p.locator("#atalhos > span").all_inner_texts()]
    base = ["Ctrl+K comandos", "? atalhos", "e exportar", "↑ ↓ ← → mover"]
    assert barra() == [*base, "Enter entrar", "g ir para frame"]
    t.buscar("CA-01")
    assert barra() == [*base, "Esc sair", "g ir para frame", "1–5 seguir", "[ ] prévia", "Alt+← voltar", "z enquadrar"]
    t.buscar("Matricula")
    assert barra() == [*base, "Enter entrar", "Esc sair", "g ir para frame", "1–9 seguir", "[ ] prévia", "Alt+← voltar", "z enquadrar"]
    t.buscar("Cobranca.valor_centavos")
    assert barra() == [*base, "Esc sair", "g ir para frame", "Alt+← voltar", "z enquadrar"]


def test_c67_busca_por_id_titulo_texto_e_comando(abrir, t, tmp_path):
    def achar(texto, t=t):
        t.tecla("Control+k")
        t.p.locator("#dialogo input").fill(texto)
        r = t.p.locator("#resultados .item > span").all_inner_texts()
        t.tecla("Escape")
        return r
    assert achar("d-03")[0].startswith("D-03")
    assert achar("MATRICULA EXISTE") == ["D-01 Matrícula existe antes do pagamento"]
    assert achar("matrícula existe") == ["D-01 Matrícula existe antes do pagamento"]
    assert achar("nao muda o que ja foi combinado") == ["D-02 Preço é copiado para a matrícula"]
    assert "Ver tudo" in achar("ver tudo")
    assert achar("a matrícula fica ativa") == ["CA-01 Pagamento aprovado ativa a matrícula"]
    assert achar("diminui quando o rascunho") == ["Domínio: ADR: vaga reservada no rascunho"]
    assert "Integração: AuroraPay" in achar("AvisosController") and "Fluxo: Pagamento aprovado" in achar("assinatura inválida")
    assert "Domínio: Visão do domínio" in achar("pode ter")
    quebrado = abrir(escrever(tmp_path, {"doc.md": "# Q\n", "paginas/q.md": "# Q\ntipo: dominio\n\nfrase que cruza\na quebra\n\n- item que\n  continua\n"}))
    assert achar("cruza a quebra", quebrado) == achar("item que continua", quebrado) == ["Domínio: Q"]


def test_c68_busca_vazia(t):
    t.tecla("Control+k")
    t.p.keyboard.type("xyzzy")
    assert t.p.locator("#resultados").inner_text() == 'Nada encontrado para "xyzzy"'


def test_c69_exportar_a_selecao(t):
    t.buscar("CA-02")
    t.tecla("e")
    md = t.p.locator("#dialogo textarea").input_value()
    assert "## CA-02 · Aviso repetido não ativa duas vezes" in md and "Dado: uma cobrança já paga" in md
    assert "- Cobre: `Cobranca.id_externo`" in md and "- Persona: `@bia` Bia" in md
    assert "- Cobre: `fluxo:pagamento-aprovado#grava` 4. grava pelo número externo" in md
    vizinhos = md.split("# Vizinhos diretos")[1]
    assert re.findall(r"^## (\S+)", vizinhos, re.M) == ["@bia", "Cobranca.id_externo", "fluxo:pagamento-aprovado#grava"]
    assert "## CA-01" not in md


def test_c70_exportar_o_doc_inteiro(t):
    t.tecla("e")
    md = t.p.locator("#dialogo textarea").input_value()
    ids = set(re.findall(r"^## (\S+) · ", md, re.M))
    dados = t.js("JSON.parse(document.getElementById('dados').textContent)")
    assert ids == {n["id"] for n in dados["nos"]}
    secoes = {re.match(r"\S+", s).group(): s for s in re.split(r"^## (?=\S+ · )", md, flags=re.M)[1:]}
    for l in dados["ligacoes"]:
        assert f"`{l['para']}`" in secoes[l["de"]].split("Ligações:")[1]


def test_c71_exportacao_copia_e_baixa(abrir, url):
    t = abrir(url, permissions=["clipboard-read", "clipboard-write"])
    t.buscar("D-04")
    t.tecla("e")
    md = t.p.locator("#dialogo textarea").input_value()
    t.p.get_by_role("button", name="Copiar", exact=True).click()
    t.p.get_by_text("Exportar a seleção: copiado", exact=True).wait_for()
    assert t.js("navigator.clipboard.readText()").replace("\r\n", "\n") == md
    with t.p.expect_download() as d:
        t.p.get_by_role("button", name="Baixar .md").click()
    assert d.value.suggested_filename == "numero-da-aurorapay-e-unico.md"
    assert Path(d.value.path()).read_text(encoding="utf-8") == md


def test_c72_copia_recusada_deixa_o_texto_selecionado(t):
    t.js("() => { navigator.clipboard.writeText = () => Promise.reject(new Error('bloqueado')); }")
    t.buscar("D-04")
    t.tecla("e")
    t.p.get_by_role("button", name="Copiar", exact=True).click()
    t.p.get_by_text("Ctrl+C para copiar").wait_for()
    area = t.p.locator("#dialogo textarea")
    assert area.evaluate("e => document.activeElement === e && e.selectionStart === 0 && e.selectionEnd === e.value.length && e.value.length > 0")


# ---------- S7 ----------
def test_c77_fundo_grade_e_fontes(t):
    css = lambda s, p: t.p.locator(s).first.evaluate("(e, p) => getComputedStyle(e)[p]", p)
    assert css("body", "backgroundColor") == "rgb(10, 15, 28)"
    assert css("#grade", "backgroundImage").count("linear-gradient") == 2
    for s in (".frame > header", ".capa b", "#titulo"):
        assert "Condensed" in css(s, "fontFamily")
    for s in (".linha", ".md code", ".cab code"):
        assert "monospace" in css(s, "fontFamily")


def test_c78_cor_por_tipo_de_card(t):
    cor = lambda c: [int(x) for x in re.findall(r"\d+", t.p.locator(f".card.{c}").first.evaluate("e => getComputedStyle(e).backgroundColor"))]
    (r, g, b) = cor("criterio")
    assert g > r and g > b
    (r, g, b) = cor("decisao")
    assert b > r * 2 and b > g * 2
    (r, g, b) = cor("aberto")
    assert r > b * 1.5 and g > b * 1.5
    assert len({tuple(cor(c)) for c in ("criterio", "decisao", "aberto", "persona")}) == 4


def test_c79_regioes_da_tela(t):
    t.buscar("CA-01")
    r = {s: t.caixa(s) for s in ("#trilha", "#descricao", "#atalhos", "#legenda", "#comandos", "#painel")}
    assert len(r) == 6 and all(r.values())
    meio = lambda s: (r[s]["x"] + r[s]["width"] / 2, r[s]["y"] + r[s]["height"] / 2)
    assert meio("#trilha")[0] < 720 and meio("#trilha")[1] < 56
    assert meio("#descricao")[0] > 720 and meio("#descricao")[1] < 56
    assert r["#atalhos"]["x"] == 16 and 56 < r["#atalhos"]["y"] < 100
    assert r["#legenda"]["x"] == 16 and r["#legenda"]["y"] + r["#legenda"]["height"] == 810 - 16
    assert meio("#comandos")[1] > 740
    assert r["#painel"]["x"] + r["#painel"]["width"] == 1440 - 12


def test_c80_sem_sobreposicao_em_1280x720(t):
    t.p.set_viewport_size({"width": 1280, "height": 720})
    t.buscar("Matricula")
    c = [t.caixa(s) for s in ("#legenda", "#comandos", "#painel")]
    for i, a in enumerate(c):
        for b in c[i + 1:]:
            assert a["x"] + a["width"] <= b["x"] or b["x"] + b["width"] <= a["x"] or a["y"] + a["height"] <= b["y"] or b["y"] + b["height"] <= a["y"]


def test_c81_visao_do_dominio(abrir, t, tmp_path):
    er = t.p.locator('.frame[data-id="pagina:visao-dominio"] .er')
    assert er.locator(".entidade").all_text_contents() == ["Aluno", "Matricula", "Turma", "Cobranca", "Reembolso"]
    assert [[x.text_content() for x in r.locator("text").all()] for r in er.locator(".relacao").all()] == [["faz", "1", "0..n"], ["recebe", "1", "0..n"], ["gera", "1", "1..n"], ["pode ter", "1", "0..1"]]
    tela = abrir(escrever(tmp_path, {"doc.md": "# E\n", "paginas/e.md": '# E\ntipo: dominio\n\n```mermaid\nerDiagram\n  A |o--o{ B : x\n  B }|--|| "C::D" : y\n  "C::D" }o--o| A : z\n```\n'}))
    assert tela.p.locator(".entidade").all_text_contents() == ["A", "B", "C::D"]
    assert [[x.text_content() for x in r.locator(".ponta").all()] for r in tela.p.locator(".relacao").all()] == [["0..1", "0..n"], ["1..n", "1"], ["0..n", "0..1"]]


def test_c82_entidade_leva_a_tabela(t):
    t.focar("pagina:visao-dominio")
    t.p.locator('.entidade[data-ref="Cobranca"]').click()
    assert t.estado["sel"] == "Cobranca"
    na_tela(t, "Cobranca")


def test_c83_arranjo_dos_frames(t):
    p = t.js("canvasDecisoes.posicoes()")
    colunas = {}
    for id_, (x, y) in p.items():
        colunas.setdefault(x, []).append((y, id_))
    ordem = [[i for _, i in sorted(colunas[x])] for x in sorted(colunas)]
    assert ordem == [["personas", "criterios"], ["decisoes", "abertos"], ["modelo", "pagina:adr-vaga", "pagina:visao-dominio", "historico"], ["pagina:aurorapay", "pagina:reembolso"], ["pagina:contrato-diario"]]


def test_c84_ordem_dos_comandos_e_da_legenda(t):
    assert [x.split("\n")[0] for x in t.js("[...document.querySelectorAll('#comandos button')].map(b => b.firstChild.textContent)")] == ["Comandos", "Atalhos", "Exportar", "Todas as ligações", "−", "+", "Ver tudo", "Painel"]
    xs = [b.bounding_box()["x"] for b in t.p.locator("#comandos button").all()]
    assert xs == sorted(xs)
    assert t.p.locator("#legenda div").all_inner_texts() == ["registrado em", "menciona", "critério cobre", "fluxo ou persona envolve", "persona do critério", "mudança alterou", "chave estrangeira"]


def test_c84_cada_comando_faz_o_que_diz(t):
    b = lambda n: t.p.locator("#comandos button").nth(n)
    for n, nome in ((0, "Comandos"), (1, "Atalhos"), (2, "Exportar o doc inteiro")):
        b(n).click()
        assert t.p.locator("#dialogo").get_attribute("aria-label") == nome
        t.tecla("Escape")
    b(3).click()
    assert b(3).get_attribute("aria-pressed") == "true" and len(t.linhas) == 67
    inicio = t.estado
    b(5).click()
    assert t.estado["z"] == pytest.approx(inicio["z"] * 1.3)
    b(4).click()
    b(4).click()
    assert t.estado["z"] == pytest.approx(inicio["z"] / 1.3)
    b(6).click()
    assert [t.estado[k] for k in "xyz"] == pytest.approx([inicio[k] for k in "xyz"])
    b(7).click()
    assert t.p.locator("#painel").is_visible()
    b(7).click()
    assert not t.p.locator("#painel").is_visible()


def test_c85_titulo_e_modulo_no_topo(abrir, t, tmp_path):
    assert t.p.locator("#titulo").inner_text() == "Matrícula paga (exemplo)"
    assert t.p.locator("#titulo").evaluate("e => getComputedStyle(e).fontWeight") == "700"
    assert t.trilha()[0] == "Matrícula"
    assert t.caixa("#titulo")["x"] < t.caixa("#trilha")["x"]
    assert abrir(escrever(tmp_path, {"doc.md": "# Só título\n"})).trilha() == ["Só título"]
