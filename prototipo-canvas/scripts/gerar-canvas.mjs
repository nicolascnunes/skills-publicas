#!/usr/bin/env node
// Gera <pasta>/canvas.html a partir de <pasta>/v<N>/<tela>.html. Sem dependências.
// Uso: node gerar-canvas.mjs <pasta-da-feature>
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const USO = 'uso: node gerar-canvas.mjs <pasta-da-feature>';
const LARGURA = 1440;
const ALTURA = 900;

function sair(codigo, mensagem) {
  process.stderr.write(mensagem + '\n');
  process.exit(codigo);
}

const argumento = process.argv[2];
if (!argumento || !existsSync(argumento) || !statSync(argumento).isDirectory()) sair(1, USO);
const pasta = resolve(argumento);

const iteracoes = [];
for (const entrada of readdirSync(pasta, { withFileTypes: true })) {
  if (!entrada.isDirectory() || entrada.name.startsWith('.')) continue;
  const m = entrada.name.match(/^v([1-9]\d*)$/);
  if (!m) sair(3, `subpasta inválida: ${entrada.name} (esperado v<N>, ex.: v1)`);
  const telas = readdirSync(join(pasta, entrada.name))
    .filter((f) => f.endsWith('.html'))
    .sort();
  if (telas.length) iteracoes.push({ n: Number(m[1]), v: entrada.name, telas });
}
if (!iteracoes.length) sair(3, `nenhuma iteração encontrada em ${argumento}`);
iteracoes.sort((a, b) => a.n - b.n);
const ultima = iteracoes[iteracoes.length - 1];

let notas = {};
const caminhoNotas = join(pasta, 'notas.json');
if (existsSync(caminhoNotas)) {
  try {
    notas = JSON.parse(readFileSync(caminhoNotas, 'utf8'));
  } catch {
    sair(3, 'notas.json inválido');
  }
}

const hash = (buf) => createHash('sha256').update(buf).digest('hex');
const arquivos = {};
const conteudo = {};
for (const it of iteracoes) {
  for (const t of it.telas) {
    const rel = `${it.v}/${t}`;
    const buf = readFileSync(join(pasta, it.v, t));
    arquivos[rel] = hash(buf);
    conteudo[rel] = buf.toString('utf8');
  }
}

// Imutabilidade: toda iteração anterior à última precisa bater com o lock.
const caminhoLock = join(pasta, 'canvas.lock.json');
if (existsSync(caminhoLock)) {
  let lock;
  try {
    lock = JSON.parse(readFileSync(caminhoLock, 'utf8'));
  } catch {
    sair(3, 'canvas.lock.json inválido');
  }
  const registrados = lock.arquivos ?? {};
  const numero = (rel) => Number(rel.slice(1, rel.indexOf('/')));
  const antiga = (rel) => numero(rel) < ultima.n;
  const comRegistro = new Set(Object.keys(registrados).map((rel) => rel.split('/')[0]));
  const problemas = [];
  for (const rel of Object.keys(registrados).filter(antiga)) {
    if (!(rel in arquivos)) problemas.push(`arquivo ausente: ${rel}`);
    else if (arquivos[rel] !== registrados[rel]) problemas.push(`arquivo alterado: ${rel}`);
  }
  for (const rel of Object.keys(arquivos).filter(antiga)) {
    if (comRegistro.has(rel.split('/')[0]) && !(rel in registrados)) problemas.push(`arquivo novo: ${rel}`);
  }
  const proxima = `v${ultima.n + 1}`;
  if (problemas.length) {
    sair(2, `${problemas.join('\n')}\niteração antiga é imutável: crie ${proxima}`);
  }
}

const telas = [...new Set(iteracoes.flatMap((it) => it.telas.map((t) => t.replace(/\.html$/, ''))))].sort();
const dados = {
  titulo: basename(pasta),
  largura: LARGURA,
  altura: ALTURA,
  telas,
  iteracoes: iteracoes.map((it) => {
    const porTela = {};
    for (const t of it.telas) porTela[t.replace(/\.html$/, '')] = conteudo[`${it.v}/${t}`];
    return { v: it.v, nota: typeof notas[it.v] === 'string' ? notas[it.v] : '', telas: porTela };
  }),
};

const json = JSON.stringify(dados).replace(/</g, '\\u003c');
const lockOrdenado = { versao: 1, arquivos: Object.fromEntries(Object.keys(arquivos).sort().map((k) => [k, arquivos[k]])) };

writeFileSync(join(pasta, 'canvas.html'), pagina(json));
writeFileSync(caminhoLock, JSON.stringify(lockOrdenado, null, 2) + '\n');
process.stdout.write(join(pasta, 'canvas.html') + '\n');

function pagina(json) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Canvas de protótipos</title>
<style>
:root { --fundo: #e9e9ec; --barra: #1f1f24; --texto: #f4f4f5; --rotulo: #3f3f46; --destaque: #e5484d; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; overflow: hidden; font: 14px/1.4 system-ui, sans-serif; background: var(--fundo); }
#barra { position: fixed; inset: 0 0 auto 0; height: 44px; display: flex; gap: 12px; align-items: center; padding: 0 12px; background: var(--barra); color: var(--texto); z-index: 2; }
#barra strong { white-space: nowrap; }
#ref { flex: 1; min-width: 0; font: 13px ui-monospace, monospace; padding: 6px 8px; border: 0; border-radius: 4px; background: #2e2e35; color: var(--texto); }
#status { white-space: nowrap; opacity: .8; }
#dica { white-space: nowrap; opacity: .5; font-size: 12px; }
#fundo { position: fixed; inset: 44px 0 0 0; overflow: hidden; cursor: grab; }
#fundo.arrastando { cursor: grabbing; }
#mundo { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.frame, .vazio { position: absolute; }
.rotulo { height: 40px; font-size: 22px; color: var(--rotulo); font-weight: 600; }
.frame iframe { display: block; border: 0; background: #fff; box-shadow: 0 2px 12px rgba(0,0,0,.15); }
.vazio .caixa { display: flex; align-items: center; justify-content: center; border: 3px dashed #b4b4bb; color: #71717a; font-size: 28px; }
.legenda { position: absolute; color: var(--rotulo); }
.legenda b { display: block; font-size: 56px; line-height: 1; }
.legenda span { display: block; font-size: 24px; margin-top: 12px; white-space: pre-wrap; }
</style>
</head>
<body>
<div id="barra"><strong id="titulo"></strong><input id="ref" readonly placeholder="clique num elemento de uma tela para copiar a referência"><span id="status"></span><span id="dica">arrastar: mover · Ctrl+roda: zoom · 0: enquadrar</span></div>
<div id="fundo"><div id="mundo"></div></div>
<script type="application/json" id="dados">${json}</script>
<script>
(() => {
  const D = JSON.parse(document.getElementById('dados').textContent);
  const LEGENDA = 420, GAP = 120, ROTULO = 40, MIN = 0.1, MAX = 2;
  const W = D.largura, H = D.altura, PASSO_X = W + GAP, PASSO_Y = H + ROTULO + GAP;
  const fundo = document.getElementById('fundo'), mundo = document.getElementById('mundo');
  const ref = document.getElementById('ref'), status = document.getElementById('status');
  document.getElementById('titulo').textContent = D.titulo;
  document.title = D.titulo + ' · canvas';

  const SELETOR = '<script>(' + (() => {
    let atual = null;
    const esc = (s) => (window.CSS && CSS.escape) ? CSS.escape(s) : s;
    function seletor(el) {
      if (el.id) return '#' + esc(el.id);
      const partes = [];
      while (el && el.nodeType === 1) {
        if (el.id) { partes.unshift('#' + esc(el.id)); break; }
        const tag = el.tagName.toLowerCase();
        if (tag === 'body' || tag === 'html') { partes.unshift(tag); break; }
        let k = 1;
        for (let s = el.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === el.tagName) k++;
        const classe = el.classList.length ? '.' + esc(el.classList[0]) : '';
        partes.unshift(tag + classe + ':nth-of-type(' + k + ')');
        el = el.parentElement;
      }
      return partes.join(' > ');
    }
    document.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (atual) atual.style.outline = atual.dataset.prototipoOutline || '';
      atual = e.target;
      atual.dataset.prototipoOutline = atual.style.outline;
      atual.style.outline = '3px solid #e5484d';
      atual.style.outlineOffset = '2px';
      parent.postMessage({ prototipo: 'selecao', seletor: seletor(e.target) }, '*');
    }, true);
    document.addEventListener('submit', (e) => e.preventDefault(), true);
  }).toString() + ')()<\\/script>';

  const porJanela = new Map();
  const iframes = [];
  D.iteracoes.forEach((it, r) => {
    const y = r * PASSO_Y;
    const leg = document.createElement('div');
    leg.className = 'legenda'; leg.dataset.v = it.v;
    leg.style.cssText = 'left:0;top:' + (y + ROTULO) + 'px;width:' + (LEGENDA - 40) + 'px';
    leg.innerHTML = '<b></b><span></span>';
    leg.firstChild.textContent = it.v; leg.lastChild.textContent = it.nota;
    mundo.appendChild(leg);
    D.telas.forEach((t, c) => {
      const x = LEGENDA + c * PASSO_X;
      const refTela = it.v + '/' + t + '.html';
      const html = it.telas[t];
      const cel = document.createElement('div');
      cel.dataset.ref = refTela;
      cel.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + W + 'px';
      const rot = document.createElement('div');
      rot.className = 'rotulo'; rot.textContent = it.v + ' · ' + t;
      cel.appendChild(rot);
      if (html === undefined) {
        cel.className = 'vazio';
        const caixa = document.createElement('div');
        caixa.className = 'caixa'; caixa.style.cssText = 'width:' + W + 'px;height:' + H + 'px';
        const existeAntes = D.iteracoes.slice(0, r).some((ant) => ant.telas[t] !== undefined);
        caixa.textContent = existeAntes ? 'sem mudança nesta iteração' : 'não existe nesta iteração';
        cel.appendChild(caixa);
      } else {
        cel.className = 'frame';
        const f = document.createElement('iframe');
        f.setAttribute('sandbox', 'allow-scripts');
        f.width = W; f.height = H;
        f.dataset.ref = refTela;
        f._html = html;
        cel.appendChild(f);
        iframes.push(f);
      }
      mundo.appendChild(cel);
    });
  });
  const larguraTotal = LEGENDA + D.telas.length * PASSO_X - GAP;
  const alturaTotal = D.iteracoes.length * PASSO_Y - GAP;
  mundo.style.width = larguraTotal + 'px'; mundo.style.height = alturaTotal + 'px';

  let x = 0, y = 0, s = 1;
  const aplicar = () => {
    mundo.style.transform = 'translate(' + x + 'px, ' + y + 'px) scale(' + s + ')';
    carregarVisiveis();
  };
  const limitar = (v) => Math.min(MAX, Math.max(MIN, v));
  function ajustar() {
    const vw = fundo.clientWidth, vh = fundo.clientHeight, m = 24;
    s = limitar(Math.min((vw - 2 * m) / larguraTotal, (vh - 2 * m) / alturaTotal));
    s = Math.round(s * 10000) / 10000;
    const lw = larguraTotal * s, lh = alturaTotal * s;
    x = lw <= vw - 2 * m ? Math.round((vw - lw) / 2) : m;
    y = lh <= vh - 2 * m ? Math.round((vh - lh) / 2) : m;
    aplicar();
  }

  function carregarVisiveis() {
    const vr = fundo.getBoundingClientRect();
    for (const f of iframes) {
      if (f.hasAttribute('srcdoc')) continue;
      const r = f.getBoundingClientRect();
      if (r.right > vr.left && r.left < vr.right && r.bottom > vr.top && r.top < vr.bottom) {
        f.srcdoc = f._html + SELETOR;
        porJanela.set(f, f.dataset.ref);
      }
    }
  }

  let arraste = null;
  fundo.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    arraste = { px: e.clientX, py: e.clientY, x, y };
    fundo.classList.add('arrastando');
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!arraste) return;
    x = arraste.x + (e.clientX - arraste.px);
    y = arraste.y + (e.clientY - arraste.py);
    aplicar();
  });
  window.addEventListener('mouseup', () => { arraste = null; fundo.classList.remove('arrastando'); });

  fundo.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey) {
      const vr = fundo.getBoundingClientRect();
      const px = e.clientX - vr.left, py = e.clientY - vr.top;
      const novo = limitar(s * Math.exp(-e.deltaY * 0.002));
      x = px - (px - x) * (novo / s);
      y = py - (py - y) * (novo / s);
      s = novo;
    } else {
      x -= e.deltaX; y -= e.deltaY;
    }
    aplicar();
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.key === '0' && document.activeElement !== ref) ajustar();
  });

  window.addEventListener('message', (e) => {
    const f = iframes.find((el) => el.contentWindow === e.source);
    if (!f || !e.data || e.data.prototipo !== 'selecao') return;
    const texto = f.dataset.ref + ' > ' + e.data.seletor;
    ref.value = texto;
    ref.focus(); ref.select();
    status.textContent = '';
    const falhou = () => { status.textContent = 'Ctrl+C para copiar'; ref.focus(); ref.select(); };
    try {
      navigator.clipboard.writeText(texto).then(() => { status.textContent = 'copiado'; }, falhou);
    } catch (err) { falhou(); }
  });

  window.addEventListener('resize', carregarVisiveis);
  ajustar();
})();
</script>
</body>
</html>
`;
}
