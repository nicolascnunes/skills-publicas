// Visualizador do design doc canvas. O gerar.mjs embute este arquivo no canvas.html.
(() => {
  'use strict';
  const D = JSON.parse(document.getElementById('dados').textContent);
  const TIPOS = {
    registrado: { nome: 'registrado em', curto: 'registrado', cor: '#5b8cff', traco: [] },
    menciona: { nome: 'menciona', curto: 'menciona', cor: '#c9d1de', traco: [6, 4], css: 'dashed' },
    cobre: { nome: 'critério cobre', curto: 'cobre', cor: '#86f58f', traco: [] },
    envolve: { nome: 'fluxo ou persona envolve', curto: 'envolve', cor: '#b54cff', traco: [] },
    persona: { nome: 'persona do critério', curto: 'persona', cor: '#b54cff', traco: [2, 4], css: 'dotted' },
    alterou: { nome: 'mudança alterou', curto: 'alterou', cor: '#f4d95b', traco: [] },
    fk: { nome: 'chave estrangeira', curto: 'chave', cor: '#66728a', traco: [] },
  };
  const ORDEM = Object.keys(TIPOS);
  const NOME = { criterio: 'Critério de aceite', decisao: 'Decisão', aberto: 'Em aberto', mudanca: 'Mudança', persona: 'Persona', tabela: 'Tabela', coluna: 'Coluna', pagina: 'Página', fluxo: 'Fluxo', mensagem: 'Mensagem do fluxo', ator: 'Ator do fluxo' };
  const COR = { criterio: '#86f58f', decisao: '#5b8cff', aberto: '#f4d95b', mudanca: '#f4d95b', persona: '#b54cff', tabela: '#fff', coluna: '#fff', pagina: '#b54cff', fluxo: '#b54cff', mensagem: '#b54cff', ator: '#b54cff' };
  const PAGINA = { integracao: 'Integração', interface: 'Interface', processo: 'Processo', dominio: 'Domínio' };
  const ORIGEM = { doc: 'doc', conversa: 'conversa', revisao: 'revisão' };
  const LONGE = 0.25, PERTO = 0.7, MIN = 0.02, MAX = 3, MUITAS = 30;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const normal = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const $ = (id) => document.getElementById(id);

  // ---------- estado ----------
  let vx = 0, vy = 0, vz = 1, nivelAtual = ''; // câmera
  let sel = null, sobre = null, todas = false, previa = -1; // foco
  let linhas = []; // ligações desenhadas agora
  let arraste = null, arrastou = false, animado = false;
  const historia = [];
  const frames = new Map(); // id -> { el, x, y, w, h, titulo, ... }
  const caixas = new Map(); // id -> posição do item dentro do frame

  // ---------- grafo ----------
  const nos = new Map(D.nos.map((n) => [n.id, n]));
  const filhos = new Map();
  for (const n of D.nos) if (n.pai) filhos.set(n.pai, [...(filhos.get(n.pai) ?? []), n.id]);
  const deTipo = (t) => D.nos.filter((n) => n.tipo === t);
  const FIXO = { criterio: 'frame:criterios', persona: 'frame:personas', decisao: 'frame:decisoes', aberto: 'frame:abertos', tabela: 'frame:modelo', coluna: 'frame:modelo', mudanca: 'frame:historico' };
  function frameDe(id) {
    let n = nos.get(id);
    if (!n) return id;
    while (!FIXO[n.tipo] && n.pai) n = nos.get(n.pai);
    return FIXO[n.tipo] ?? n.id;
  }
  const memo = (f) => { const m = new Map(); return (id) => { if (!m.has(id)) m.set(id, f(id)); return m.get(id); }; };
  // o item e tudo o que está dentro dele
  const conjunto = memo((id) => {
    const s = new Set([id]);
    if (id.startsWith('frame:')) for (const n of D.nos) { if (FIXO[n.tipo] === id) s.add(n.id); }
    for (const x of s) for (const f of filhos.get(x) ?? []) s.add(f);
    return s;
  });
  const porNo = new Map();
  for (const l of D.ligacoes) for (const p of [l.de, l.para]) porNo.set(p, [...(porNo.get(p) ?? []), l]);
  const ligacoesDe = memo((id) => {
    const s = conjunto(id), r = [];
    for (const m of s) for (const l of porNo.get(m) ?? []) {
      const sai = l.de === m, outro = sai ? l.para : l.de;
      if (!s.has(outro)) r.push({ l, sai, outro });
    }
    return r;
  });
  const total = (id) => ligacoesDe(id).length;
  const tocam = (id, tipo) => [...new Set(ligacoesDe(id).map((x) => x.outro))].filter((o) => nos.get(o).tipo === tipo);
  // só os que estão registrados aqui ou que citam este componente, não os que ele cita
  const abertosDe = (id) => new Set(ligacoesDe(id).filter((x) => !x.sai && nos.get(x.outro).tipo === 'aberto' && nos.get(x.outro).status === 'aberto').map((x) => x.outro)).size;
  function rotulo(id) {
    const n = nos.get(id);
    if (!n) return frames.get(id).titulo;
    if (n.tipo === 'coluna' || n.tipo === 'tabela') return n.id;
    if (n.tipo === 'pagina') return `${PAGINA[n.tipoPagina]}: ${n.titulo}`;
    if (n.tipo === 'fluxo') return `Fluxo: ${n.titulo}`;
    return n.titulo;
  }
  const nomeGrupo = (g) => (nos.get(g)?.tipo === 'pagina' ? nos.get(g).titulo : g);

  // ---------- esqueleto ----------
  document.body.insertAdjacentHTML('afterbegin', `
    <header id="topo"><div id="cabeca"><h1 id="titulo">${esc(D.doc.titulo)}</h1><nav id="trilha" aria-label="Trilha"></nav></div><div id="descricao">${D.doc.html}</div></header>
    <main id="area"><div id="grade"></div><div id="mundo"></div><canvas id="linhas"></canvas></main>
    <div id="atalhos"></div>
    <div id="legenda">${ORDEM.map((t) => `<div><i style="border-color:${TIPOS[t].cor};border-top-style:${TIPOS[t].css ?? 'solid'}"></i>${TIPOS[t].nome}</div>`).join('')}</div>
    <div id="comandos"><button data-cmd="buscar">Comandos<small>Ctrl K</small></button><button data-cmd="ajuda">Atalhos<small>?</small></button><button data-cmd="exportar">Exportar<small>E</small></button><button data-cmd="todas" aria-pressed="false">Todas as ligações</button><button data-cmd="menos" aria-label="Diminuir zoom">−</button><button data-cmd="mais" aria-label="Aumentar zoom">+</button><button data-cmd="tudo">Ver tudo</button><button data-cmd="painel" aria-pressed="false">Painel</button></div>
    <aside id="painel"><header><span id="especie"></span><button data-cmd="painel" aria-label="Fechar painel">×</button></header><div id="conteudo"></div></aside>
    <div id="veu"><div id="dialogo" role="dialog" aria-modal="true"></div></div><div id="aviso" role="status"></div>`);
  const area = $('area'), grade = $('grade'), mundo = $('mundo'), tela = $('linhas'), ctx = tela.getContext('2d');

  // ---------- diagrama de sequência ----------
  function quebrar(texto, largura) {
    const max = Math.max(8, Math.floor(largura / 5.9)), saida = [''];
    for (let p of texto.split(/\s+/)) {
      while (p.length > max) { saida.push(p.slice(0, max)); p = p.slice(max); }
      const ultima = saida.at(-1);
      if (ultima && ultima.length + p.length + 1 > max) saida.push(p);
      else saida[saida.length - 1] = ultima ? `${ultima} ${p}` : p;
    }
    return saida.filter(Boolean);
  }
  const textoSvg = (ls, x, y, extra = '') => ls.map((l, i) => `<text x="${x}" y="${y + i * 13}" ${extra}>${esc(l)}</text>`).join('');
  const balao = (id, x, y) => `<g class="balao" data-id="${esc(id)}"><title>Ver nota</title><path d="M${x} ${y}h14v10h-8l-4 4v-4h-2z"/></g>`;

  function montarFluxo(el, n) {
    el.dataset.id = n.id;
    n.escondidos = new Set();
    n.notas = true;
    const qtd = n.sequencia.passos.filter((p) => p.nota).length + n.sequencia.atores.filter((a) => a.no).length;
    el.innerHTML = `<div class="cab" data-dim="${esc(n.id)}"><b>${esc(n.titulo)}</b><small>${qtd ? `${plural(qtd, 'nota', 'notas')} · clique no balão` : ''}</small><button class="botao" data-fl="atores" aria-expanded="false">Atores</button>${qtd ? '<button class="botao" data-fl="notas" aria-pressed="true">Notas</button>' : ''}<button class="botao" data-fl="copiar">Copiar Mermaid</button><div class="atores" hidden></div></div><div class="desenho"></div>`;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fl]');
      if (!b || arrastou) return;
      e.stopPropagation();
      const acao = b.dataset.fl;
      if (acao === 'copiar') { copiar(n.fonte, 'Mermaid'); return; }
      if (acao === 'atores') {
        const c = el.querySelector('.atores');
        c.hidden = !c.hidden;
        b.setAttribute('aria-expanded', !c.hidden);
        return;
      }
      if (acao === 'notas') { n.notas = !n.notas; b.setAttribute('aria-pressed', n.notas); }
      if (acao === 'todos') n.escondidos.clear();
      if (acao === 'ator' && !n.escondidos.delete(b.dataset.ator)) n.escondidos.add(b.dataset.ator);
      desenharFluxo(el, n);
      medir(frames.get(n.pai));
      atualizarFoco();
    });
    desenharFluxo(el, n);
  }

  function desenharFluxo(el, n) {
    el.querySelector('.atores').innerHTML = `${n.sequencia.atores.map((a) => `<button class="botao" data-fl="ator" data-ator="${esc(a.id)}" aria-pressed="${!n.escondidos.has(a.id)}">${esc(a.rotulo)}</button>`).join('')}<button class="botao" data-fl="todos">Mostrar todos</button>`;
    const atores = n.sequencia.atores.filter((a) => !n.escondidos.has(a.id));
    const PASSO = 178, X = new Map(atores.map((a, i) => [a.id, 90 + i * PASSO]));
    const nomes = atores.map((a) => quebrar(a.rotulo, 130));
    const alto = Math.max(1, ...nomes.map((l) => l.length)) * 13 + 14;
    const blocos = [], pilha = [], msgs = [];
    let y = 24 + alto, larg = 180 + Math.max(0, atores.length - 1) * PASSO;
    for (const p of n.sequencia.passos) {
      if (p.abre) { pilha.push({ tipo: p.abre, rotulo: p.rotulo, y: y + 4, min: Infinity, max: 0, n: 0, senao: [] }); y += 28; continue; }
      if (p.senao) { pilha.at(-1).senao.push({ y: y + 6, rotulo: p.rotulo }); y += 28; continue; }
      if (p.fecha) {
        const c = pilha.pop();
        if (c.n) { y += 10; blocos.push({ ...c, fim: y, nivel: pilha.length }); } else y = c.y - 4;
        continue;
      }
      if (!X.has(p.de) || !X.has(p.para)) continue;
      const a = X.get(p.de), b = X.get(p.para), proprio = a === b, s = b > a ? 1 : -1;
      const esq = Math.min(a, b), dir = proprio ? a + 160 : Math.max(a, b);
      const texto = quebrar(p.texto, proprio ? 130 : dir - esq - 44);
      const topo = y;
      y += texto.length * 13 + 8;
      larg = Math.max(larg, dir + 20);
      for (const c of pilha) { c.min = Math.min(c.min, esq); c.max = Math.max(c.max, dir); c.n++; }
      const seta = proprio
        ? `<path class="volta" d="M${a} ${y}h26v12h-20"/><polygon points="${a + 3},${y + 12} ${a + 11},${y + 8} ${a + 11},${y + 16}"/>`
        : `<line x1="${a}" y1="${y}" x2="${b - s * 5}" y2="${y}"/><polygon points="${b},${y} ${b - s * 8},${y - 4} ${b - s * 8},${y + 4}"/>`;
      const meio = proprio ? a + 14 : (a + b) / 2;
      const larguraTexto = Math.max(...texto.map((l) => l.length)) * 5.8;
      const nota = p.nota && n.notas ? balao(p.id, proprio ? meio + larguraTexto + 6 : Math.min(meio + larguraTexto / 2 + 5, dir - 18), topo + 2) : '';
      msgs.push(`<g class="msg${p.retorno ? ' retorno' : ''}${proprio ? ' propria' : ''}" data-id="${esc(p.id)}" data-dim="${esc(p.id)}"><rect class="alvo" x="${esq - 10}" y="${topo}" width="${dir - esq + 20}" height="${y - topo + (proprio ? 18 : 8)}" rx="4"/>${textoSvg(texto, meio, topo + 12, proprio ? '' : 'text-anchor="middle"')}${seta}<g class="num"><circle cx="${a}" cy="${y}" r="7.5"/><text x="${a}" y="${y + 3}">${p.n}</text></g>${nota}</g>`);
      y += proprio ? 24 : 14;
    }
    y += 12;
    const fila = (yy) => atores.map((a, i) => {
      const x = X.get(a.id);
      return `<g class="ator" data-dim="${esc(n.id)}"${a.no ? ` data-id="${esc(a.no)}"` : ''}><rect x="${x - 72}" y="${yy}" width="144" height="${alto}" rx="4"/>${textoSvg(nomes[i], x, yy + 17)}</g>${a.no && n.notas ? balao(a.no, x + 60, yy - 6) : ''}`;
    }).join('');
    const svgBlocos = blocos.map((c) => {
      const x = c.min - 50 + c.nivel * 10, w = c.max - c.min + 100 - c.nivel * 20;
      larg = Math.max(larg, x + w + 10);
      const senao = c.senao.map((z) => `<line class="senao" x1="${x}" x2="${x + w}" y1="${z.y}" y2="${z.y}"/><text class="cond" x="${x + 6}" y="${z.y + 14}">[${esc(z.rotulo || 'senão')}]</text>`).join('');
      return `<g class="bloco-seq" data-tipo="${c.tipo}" data-dim="${esc(n.id)}"><rect class="caixa" x="${x}" y="${c.y}" width="${w}" height="${c.fim - c.y}"/><text class="rotulo" x="${x + 6}" y="${c.y + 14}">${c.tipo.toUpperCase()}</text><text class="cond" x="${x + 40}" y="${c.y + 14}">${c.rotulo ? `[${esc(c.rotulo)}]` : ''}</text>${senao}</g>`;
    }).join('');
    const vidas = atores.map((a) => `<line class="vida" x1="${X.get(a.id)}" x2="${X.get(a.id)}" y1="${14 + alto}" y2="${y}"/>`).join('');
    el.querySelector('.desenho').innerHTML = `<svg width="${larg}" height="${y + alto + 12}">${vidas}${svgBlocos}${msgs.join('')}${fila(14)}${fila(y)}</svg>`;
  }

  // ---------- visão do domínio (erDiagram) ----------
  function desenharEr(rel) {
    const nomes = [...new Set(rel.flatMap((r) => [r.de, r.para]))];
    if (!nomes.length) return '';
    const nivel = new Map(nomes.map((x) => [x, 0]));
    // cada entidade fica abaixo de quem aponta para ela; o limite evita laço em ciclos
    for (let i = 0; i < nomes.length; i++) for (const r of rel) if (r.de !== r.para && nivel.get(r.para) <= nivel.get(r.de) && nivel.get(r.de) + 1 < nomes.length) nivel.set(r.para, nivel.get(r.de) + 1);
    const filas = [...new Set(nivel.values())].sort((a, b) => a - b).map((v) => nomes.filter((x) => nivel.get(x) === v));
    const pos = new Map(), L = 200, A = 130;
    const largura = Math.max(...filas.map((f) => f.length), 2) * L + 40;
    filas.forEach((fila, j) => {
      const peso = (x) => { const p = rel.filter((r) => r.para === x && pos.has(r.de)).map((r) => pos.get(r.de).x); return p.length ? p.reduce((a, b) => a + b) / p.length : 0; };
      fila.map((x) => [peso(x), x]).sort((a, b) => a[0] - b[0]).forEach(([, x], i) => pos.set(x, { x: largura / 2 + (i - (fila.length - 1) / 2) * L, y: 34 + j * A }));
    });
    const vistos = new Map();
    const relacoes = rel.map((r) => {
      const a = pos.get(r.de), b = pos.get(r.para), k = [r.de, r.para].sort().join('|'), i = vistos.get(k) ?? 0;
      vistos.set(k, i + 1);
      let d, m, p1, p2;
      if (r.de === r.para) {
        d = `M${a.x + 65} ${a.y - 8}h26v18h-26`;
        m = { x: a.x + 78, y: a.y + 26 }; p1 = { x: a.x + 80, y: a.y - 12 }; p2 = { x: a.x + 104, y: a.y + 12 };
      } else {
        const s = b.y >= a.y ? 1 : -1, dx = i * 44, x1 = a.x + dx, y1 = a.y + s * 18, x2 = b.x + dx, y2 = b.y - s * 18;
        const em = (t, extra = 0) => ({ x: x1 + (x2 - x1) * t + extra, y: y1 + (y2 - y1) * t + 4 });
        d = `M${x1} ${y1}L${x2} ${y2}`; m = em(0.5); p1 = em(0.16); p2 = em(0.84);
      }
      return `<g class="relacao"><path d="${d}"/><text class="verbo" x="${m.x}" y="${m.y}">${esc(r.verbo)}</text><text class="ponta" x="${p1.x}" y="${p1.y}">${r.a}</text><text class="ponta" x="${p2.x}" y="${p2.y}">${r.b}</text></g>`;
    }).join('');
    const entidades = nomes.map((x) => { const p = pos.get(x); return `<g class="entidade"${nos.get(x)?.tipo === 'tabela' ? ` data-ref="${esc(x)}"` : ''}><rect x="${p.x - 65}" y="${p.y - 18}" width="130" height="36" rx="4"/><text x="${p.x}" y="${p.y + 4}">${esc(x)}</text></g>`; }).join('');
    return `<svg width="${largura}" height="${filas.length * A - 60}">${relacoes}${entidades}</svg>`;
  }

  // ---------- cards ----------
  const selo = (id) => { const n = abertosDe(id); return n ? `<span class="selo" title="${n} em aberto">${n}</span>` : ''; };
  function card(n) {
    const persona = n.tipo === 'criterio' && D.ligacoes.find((l) => l.de === n.id && l.tipo === 'persona');
    const meta = {
      criterio: () => `${persona ? `<span class="etiqueta">${esc(nos.get(persona.para).titulo)}</span>` : ''}<span>${n.status}</span>`,
      decisao: () => `<span class="etiqueta ${n.origem}">${ORIGEM[n.origem]}</span><span>${n.id}</span>`,
      aberto: () => `<span class="etiqueta">${n.status}</span><span>${n.id}</span>`,
      mudanca: () => `<span>${n.data}</span><span>${n.id}</span>`,
      persona: () => `<span>${esc(n.papel)} · ${plural(total(n.id), 'ligação', 'ligações')}</span>`,
    }[n.tipo]();
    const texto = n.passos ? `<p>${n.passos.map((p) => `${p.passo} ${p.html}`).join('; ')}</p>${n.html}` : n.html;
    return `<article class="card ${n.tipo} ${n.status ?? ''}" data-id="${esc(n.id)}" data-dim="${esc(n.id)}"><b>${esc(n.titulo)}</b>${n.tipo === 'persona' ? '' : `<span class="n">${total(n.id)}</span>`}<div class="meta">${meta}</div><div class="texto">${texto}</div></article>`;
  }
  function tabela(t) {
    const colunas = (filhos.get(t.id) ?? []).map((id) => nos.get(id));
    return `<section class="tabela" data-id="${esc(t.id)}"><div class="cab" data-dim="${esc(t.id)}"><b>${esc(t.titulo)}</b><code>${esc(t.fisico)}</code>${selo(t.id)}${t.estado === 'existente' ? '' : `<span class="estado">${t.estado}</span>`}</div>${colunas.map((c) => `<div class="linha" data-id="${esc(c.id)}" data-dim="${esc(c.id)}"><i class="${c.pk ? 'pk' : ''}">${c.pk ? 'PK' : c.fk ? 'FK' : ''}</i><span>${esc(c.titulo)}</span><em>${esc(c.tipoCol)}</em><small>${total(c.id) || ''}</small></div>`).join('')}</section>`;
  }
  // Distribui os blocos em colunas de altura parecida, sem mudar a ordem dentro de cada uma.
  function emColunas(blocos, n, classe = '') {
    const cols = Array.from({ length: Math.max(1, Math.min(n, blocos.length)) }, () => ({ peso: 0, html: '' }));
    for (const b of blocos) {
      const c = cols.reduce((a, x) => (x.peso < a.peso ? x : a));
      c.peso += b.peso;
      c.html += b.html;
    }
    return `<div class="colunas">${cols.map((c) => `<div class="coluna ${classe}">${c.html}</div>`).join('')}</div>`;
  }
  function agrupar(lista) {
    const g = new Map();
    for (const n of lista) g.set(n.grupo, [...(g.get(n.grupo) ?? []), n]);
    return [...g];
  }
  const peso = (lista) => lista.reduce((s, n) => s + 90 + n.md.length / 2, 30);
  const grupoHtml = (titulo, extra, lista) => `<div class="grupo"><h3>${esc(titulo)}<small>${extra}</small></h3>${lista.map(card).join('')}</div>`;
  const porComponente = (lista, extra) => emColunas(agrupar(lista).map(([g, l]) => ({ peso: peso(l), html: grupoHtml(nomeGrupo(g), extra(l), l) })), quantas(lista.length));
  const quantas = (n) => Math.max(1, Math.min(8, Math.ceil(Math.sqrt(n / 2))));

  // ---------- frames ----------
  function novoFrame(id, coluna, titulo, contagem, corpo, curto = titulo) {
    const pagina = nos.has(id), abertos = pagina ? abertosDe(id) : 0;
    const sub = pagina || id === 'frame:modelo'
      ? `${plural(tocam(id, 'decisao').length, 'decisão', 'decisões')} e ${tocam(id, 'aberto').length} em aberto tocam aqui`
      : `${plural(total(id), 'ligação', 'ligações')} com outros frames`;
    const el = document.createElement('section');
    el.className = 'frame';
    el.dataset.id = id;
    el.innerHTML = `<header data-alca>${esc(titulo)} <small>${contagem}</small>${pagina ? selo(id) : ''}</header><div class="corpo">${corpo}</div><div class="capa" data-alca><b>${esc(curto)}</b><span>${contagem}</span><span>${sub}</span>${abertos ? `<span>${abertos} em aberto</span>` : ''}</div>`;
    mundo.appendChild(el);
    frames.set(id, { id, coluna, titulo, contagem, sub, el, x: 0, y: 0, w: 0, h: 0 });
    return el;
  }
  function frameDePagina(p, coluna) {
    const el = novoFrame(p.id, coluna, rotulo(p.id), plural((filhos.get(p.id) ?? []).length, 'fluxo', 'fluxos'), `<div class="md">${p.html}</div>`, p.titulo);
    for (const b of el.querySelector('.md').children) if (!b.classList.contains('fluxo')) b.dataset.dim = p.id;
    el.querySelectorAll('.fluxo').forEach((f) => montarFluxo(f, nos.get(f.dataset.fluxo)));
    el.querySelectorAll('.er').forEach((e) => { e.innerHTML = desenharEr(p.ers[e.dataset.er]); });
  }
  const criterios = deTipo('criterio'), decisoes = deTipo('decisao'), abertos = deTipo('aberto'), personas = deTipo('persona'), tabelas = deTipo('tabela'), mudancas = deTipo('mudanca'), paginas = deTipo('pagina');
  const integracoes = paginas.filter((p) => p.tipoPagina === 'integracao');
  const emAberto = (l) => l.filter((a) => a.status === 'aberto').length;

  // colunas do mapa: a, b, c, uma d<n> por integração (com os processos abaixo) e e
  if (personas.length) novoFrame('frame:personas', 'a', 'Personas', plural(personas.length, 'persona', 'personas'), `<div class="grade3" style="grid-template-columns:repeat(${Math.min(3, personas.length)},300px)">${personas.map(card).join('')}</div>`);
  if (criterios.length) {
    const g = agrupar(criterios);
    novoFrame('frame:criterios', 'a', 'Critérios de aceite', `${plural(criterios.length, 'critério', 'critérios')} · ${plural(g.length, 'cenário', 'cenários')}`, `<div class="colunas">${g.map(([t, l]) => `<div class="coluna">${grupoHtml(t, l.length, l)}</div>`).join('')}</div>`);
  }
  if (decisoes.length) novoFrame('frame:decisoes', 'b', 'Decisões', plural(decisoes.length, 'decisão', 'decisões'), porComponente(decisoes, (l) => l.length));
  if (abertos.length) novoFrame('frame:abertos', 'b', 'Em aberto', `${plural(emAberto(abertos), 'aberto', 'abertos')} de ${abertos.length}`, porComponente(abertos, (l) => `${emAberto(l)}/${l.length}`));
  if (tabelas.length) novoFrame('frame:modelo', 'c', 'Modelo de dados', `${plural(tabelas.length, 'tabela', 'tabelas')} · ${plural(deTipo('coluna').length, 'coluna', 'colunas')}`, emColunas(tabelas.map((t) => ({ peso: 60 + 22 * (filhos.get(t.id) ?? []).length, html: tabela(t) })), Math.max(2, Math.ceil(Math.sqrt(tabelas.length))), 'larga'));
  for (const p of paginas) if (p.tipoPagina === 'dominio') frameDePagina(p, 'c');
  if (mudancas.length) novoFrame('frame:historico', 'c', 'Histórico', plural(mudancas.length, 'mudança', 'mudanças'), emColunas(mudancas.map((m) => ({ peso: peso([m]), html: card(m) })), quantas(mudancas.length)));
  integracoes.forEach((p, i) => frameDePagina(p, `d${i}`));
  for (const p of paginas) if (p.tipoPagina === 'processo') frameDePagina(p, 'processo');
  for (const p of paginas) if (p.tipoPagina === 'interface') frameDePagina(p, 'e');

  // ---------- posições ----------
  function medir(f) {
    const r0 = f.el.getBoundingClientRect(), medidos = new Set();
    for (const e of f.el.querySelectorAll('[data-id]')) {
      const id = e.dataset.id;
      if (medidos.has(id) || e.classList.contains('balao')) continue;
      medidos.add(id);
      const r = e.getBoundingClientRect();
      caixas.set(id, { f, x: (r.left - r0.left) / vz, y: (r.top - r0.top) / vz, w: r.width / vz, h: r.height / vz });
    }
    f.w = r0.width / vz;
    f.h = r0.height / vz;
    // mensagem de ator escondido: a ligação aponta para o diagrama
    for (const id of conjunto(f.id)) if (['mensagem', 'ator'].includes(nos.get(id)?.tipo) && !medidos.has(id)) caixas.set(id, caixas.get(nos.get(id).pai));
  }
  const padrao = new Map();
  function arranjar() {
    for (const f of frames.values()) if (nos.has(f.id)) f.el.style.width = `${Math.max(900, ...[...f.el.querySelectorAll('svg')].map((s) => +s.getAttribute('width') + 60))}px`;
    const alturas = [...mundo.querySelectorAll('.card')].map((c) => [c, c.offsetHeight]);
    for (const [c, h] of alturas) c.style.height = `${h}px`; // o corte do zoom médio não muda o arranjo
    for (const f of frames.values()) { f.w = f.el.offsetWidth; f.h = f.el.offsetHeight; }
    const altura = new Map();
    const empilhar = (f) => { f.y = altura.get(f.coluna) ?? 0; altura.set(f.coluna, f.y + f.h + 120); };
    for (const f of frames.values()) if (f.coluna !== 'processo') empilhar(f);
    const ds = Array.from({ length: Math.max(1, integracoes.length) }, (_, i) => `d${i}`);
    for (const f of frames.values()) if (f.coluna === 'processo') { f.coluna = ds.reduce((a, c) => ((altura.get(c) ?? 0) < (altura.get(a) ?? 0) ? c : a)); empilhar(f); }
    let x = 0;
    for (const c of ['a', 'b', 'c', ...ds, 'e']) {
      const lista = [...frames.values()].filter((f) => f.coluna === c);
      for (const f of lista) padrao.set(f.id, [x, f.y]);
      if (lista.length) x += Math.max(...lista.map((f) => f.w)) + 160;
    }
    for (const f of frames.values()) medir(f);
  }
  const CHAVE = `design-doc-canvas:${location.pathname}`;
  const chaveLayout = (id) => id.replace(/^frame:/, '');
  function lerLocal() { try { return JSON.parse(localStorage.getItem(CHAVE)); } catch { return null; } }
  function colocar(f, x, y) { f.x = x; f.y = y; f.el.style.left = `${x}px`; f.el.style.top = `${y}px`; }
  function aplicarLayout() {
    const local = lerLocal();
    for (const f of frames.values()) colocar(f, ...(local?.[chaveLayout(f.id)] ?? D.layout?.frames[chaveLayout(f.id)] ?? padrao.get(f.id)));
  }
  const posicoes = () => Object.fromEntries([...frames.values()].map((f) => [chaveLayout(f.id), [Math.round(f.x), Math.round(f.y)]]));
  function abs(id) {
    const f = frames.get(id);
    if (f) return { x: f.x, y: f.y, w: f.w, h: f.h, frame: true };
    const c = caixas.get(id);
    return { x: c.f.x + c.x, y: c.f.y + c.y, w: c.w, h: c.h };
  }

  // ---------- câmera ----------
  let parado = 0, quadro = 0, anima = 0, destino = null;
  const limitar = (z) => Math.min(MAX, Math.max(MIN, z));
  const pedirPintura = () => { if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; pintar(); }); };
  // Título do frame de longe: tamanho na tela proporcional à largura dele. Durante o movimento só
  // refaz quando a diferença passa da folga, porque cada troca de fonte custa um novo arranjo.
  function capas(folga) {
    for (const f of frames.values()) {
      const alvo = Math.max(4.5, Math.min(16, (f.w * vz) / 11)) / vz, razao = alvo / (f.capa ?? 1e-9);
      if (razao > folga || razao < 1 / folga) { f.capa = alvo; f.el.lastElementChild.style.fontSize = `${alvo}px`; }
    }
  }
  function ver() {
    const n = vz < LONGE ? 'longe' : vz < PERTO ? 'medio' : 'perto';
    if (n !== nivelAtual) {
      mundo.classList.remove('longe', 'medio', 'perto');
      mundo.classList.add(n);
      const cruzou = n === 'longe' || nivelAtual === 'longe';
      nivelAtual = n;
      if (cruzou) definirLinhas();
    }
    mundo.classList.add('movendo'); // só durante o movimento, para o texto ficar nítido parado
    clearTimeout(parado);
    parado = setTimeout(() => { mundo.classList.remove('movendo'); capas(1); }, 150);
    mundo.style.transform = `translate(${vx}px, ${vy}px) scale(${vz})`;
    grade.style.transform = `translate(${vx % 24}px, ${vy % 24}px)`;
    const W = area.clientWidth, H = area.clientHeight;
    for (const f of frames.values()) {
      const x = f.x * vz + vx, y = f.y * vz + vy;
      const fora = x > W || y > H || x + f.w * vz < 0 || y + f.h * vz < 0;
      if (fora !== f.fora) { f.fora = fora; f.el.classList.toggle('fora', fora); }
    }
    if (n === 'longe') capas(1.3);
    if (!sel) trilha();
    pedirPintura();
  }
  function pararAnimacao() { cancelAnimationFrame(anima); destino = null; }
  function mover(x, y, z) {
    pararAnimacao();
    if (!animado || matchMedia('(prefers-reduced-motion: reduce)').matches) { [vx, vy, vz] = [x, y, z]; ver(); return; }
    // interpola o centro e o logaritmo do zoom, para o caminho não dar saltos
    const W = area.clientWidth / 2, H = area.clientHeight / 2, z0 = vz, c0 = [(W - vx) / vz, (H - vy) / vz], c1 = [(W - x) / z, (H - y) / z], t0 = performance.now();
    destino = { vx: x, vy: y, vz: z };
    const passo = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 220)), e = 1 - (1 - k) ** 3;
      vz = z0 * (z / z0) ** e;
      vx = W - (c0[0] + (c1[0] - c0[0]) * e) * vz;
      vy = H - (c0[1] + (c1[1] - c0[1]) * e) * vz;
      if (k === 1) { [vx, vy, vz] = [x, y, z]; destino = null; }
      ver();
      if (k < 1) anima = requestAnimationFrame(passo);
    };
    anima = requestAnimationFrame(passo);
  }
  const livre = () => ({ x: 24, y: 64, w: area.clientWidth - 48 - (document.body.classList.contains('com-painel') ? 364 : 0), h: area.clientHeight - 130 });
  function enquadrar(c, min, max) {
    const a = livre(), z = limitar(Math.min(max, Math.max(min, Math.min(a.w / c.w, a.h / c.h))));
    const x = a.x + Math.max(0, a.w - c.w * z) / 2, y = a.y + Math.max(0, a.h - c.h * z) / 2;
    mover(x - c.x * z, y - c.y * z, z);
  }
  function verTudo() {
    const l = [...frames.values()];
    if (!l.length) { mover(0, 0, 1); return; }
    const x = Math.min(...l.map((f) => f.x)), y = Math.min(...l.map((f) => f.y));
    enquadrar({ x, y, w: Math.max(...l.map((f) => f.x + f.w)) - x, h: Math.max(...l.map((f) => f.y + f.h)) - y }, MIN, 1);
  }
  const enquadrarItem = (id) => enquadrar(abs(id), frames.has(id) ? MIN : PERTO, frames.has(id) ? 1 : 1.2);
  function revelar(id) { // só move a câmera se o item não estiver legível e à vista
    const c = abs(id), a = livre(), z = frames.has(id) ? vz : Math.max(vz, PERTO);
    const x = c.x * vz + vx, y = c.y * vz + vy;
    const visivel = x >= a.x && y >= a.y && x + Math.min(c.w * vz, a.w) <= a.x + a.w && y + Math.min(c.h * vz, a.h / 2) <= a.y + a.h;
    if (z !== vz || !visivel) enquadrar(c, z, z);
  }
  function zoomEm(px, py, z) {
    pararAnimacao();
    z = limitar(z);
    vx = px - ((px - vx) * z) / vz;
    vy = py - ((py - vy) * z) / vz;
    vz = z;
    ver();
  }

  // ---------- linhas ----------
  function agregar(lista, chave) {
    const g = new Map();
    for (const x of lista) {
      const [de, para, tipo] = chave(x), k = `${de}\n${para}\n${tipo}`;
      if (g.has(k)) g.get(k).n++;
      else g.set(k, { de, para, tipo, n: 1, agregada: true });
    }
    return [...g.values()];
  }
  function definirLinhas() {
    const longe = nivelAtual === 'longe', foco = sel ?? sobre;
    const simples = (l) => ({ de: l.de, para: l.para, tipo: l.tipo, n: 1 });
    linhas = [];
    if (todas) linhas = longe ? agregar(D.ligacoes.filter((l) => frameDe(l.de) !== frameDe(l.para)), (l) => [frameDe(l.de), frameDe(l.para), l.tipo]) : D.ligacoes.map(simples);
    else if (foco) {
      const l = ligacoesDe(foco);
      const muitas = l.length > MUITAS || (longe && frames.has(foco));
      linhas = muitas ? agregar(l, (x) => (x.sai ? [foco, frameDe(x.outro), x.l.tipo] : [frameDe(x.outro), foco, x.l.tipo])) : l.map((x) => simples(x.l));
    }
    pedirPintura();
  }
  function ponta(id, tipo, outro) {
    const c = abs(id), o = abs(outro);
    if (c.frame) return { x: c.x + (c.w * (ORDEM.indexOf(tipo) + 1)) / 8, y: c.y, dx: 0, dy: -1 };
    const dir = o.x + o.w / 2 > c.x + c.w / 2;
    return { x: dir ? c.x + c.w : c.x, y: c.y + Math.min(c.h / 2, 200), dx: dir ? 1 : -1, dy: 0 };
  }
  function pintar() {
    const r = window.devicePixelRatio || 1, W = area.clientWidth, H = area.clientHeight;
    if (tela.width !== Math.round(W * r) || tela.height !== Math.round(H * r)) {
      tela.width = Math.round(W * r);
      tela.height = Math.round(H * r);
      tela.style.width = `${W}px`;
      tela.style.height = `${H}px`;
    }
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.font = '600 11px "Segoe UI", sans-serif';
    const marcada = previa >= 0 && nos.has(sel) ? ordenadas(sel)[previa].l : {};
    // um traço por tipo de ligação: com mil linhas, um traço por linha derruba o quadro
    const lotes = new Map(), rotulos = [];
    for (const l of linhas) {
      const a = ponta(l.de, l.tipo, l.para), b = ponta(l.para, l.tipo, l.de);
      const ax = a.x * vz + vx, ay = a.y * vz + vy, bx = b.x * vz + vx, by = b.y * vz + vy;
      if (Math.max(ax, bx) < -200 || Math.min(ax, bx) > W + 200 || Math.max(ay, by) < -200 || Math.min(ay, by) > H + 200) continue;
      const k = Math.min(160, 30 + Math.hypot(bx - ax, by - ay) / 3);
      const c1x = ax + a.dx * k, c1y = ay + a.dy * k, c2x = bx + b.dx * k, c2y = by + b.dy * k;
      const grossa = marcada.de === l.de && marcada.para === l.para && marcada.tipo === l.tipo, chave = l.tipo + grossa;
      if (!lotes.has(chave)) lotes.set(chave, { t: TIPOS[l.tipo], grossa, curvas: new Path2D(), setas: new Path2D() });
      const { curvas, setas } = lotes.get(chave);
      curvas.moveTo(ax, ay);
      curvas.bezierCurveTo(c1x, c1y, c2x, c2y, bx, by);
      setas.moveTo(bx, by);
      setas.lineTo(bx + b.dx * 8 + b.dy * 4, by + b.dy * 8 + b.dx * 4);
      setas.lineTo(bx + b.dx * 8 - b.dy * 4, by + b.dy * 8 - b.dx * 4);
      if (l.agregada) rotulos.push([`${l.n} ${TIPOS[l.tipo].curto}`, (ax + 3 * c1x + 3 * c2x + bx) / 8, (ay + 3 * c1y + 3 * c2y + by) / 8]);
    }
    ctx.globalAlpha = todas && nivelAtual !== 'longe' ? 0.45 : 0.9;
    for (const { t, grossa, curvas, setas } of lotes.values()) {
      ctx.strokeStyle = t.cor;
      ctx.fillStyle = t.cor;
      ctx.lineWidth = grossa ? 4 : 1.5;
      ctx.setLineDash(linhas.length > 300 ? [] : t.traco); // tracejar centenas de curvas é o passo mais caro
      ctx.stroke(curvas);
      ctx.fill(setas);
    }
    for (const [texto, x, y] of rotulos) {
      const w = ctx.measureText(texto).width;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#0a0f1c';
      ctx.fillRect(x - w / 2 - 4, y - 8, w + 8, 16);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#e8edf7';
      ctx.fillText(texto, x - w / 2, y + 4);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- seleção ----------
  function selecionar(id, { camera = 'nada', guardar = true, painel = true } = {}) {
    if (guardar && (id !== sel || camera !== 'nada')) historia.push({ sel, vx, vy, vz, ...destino });
    sel = id;
    previa = -1;
    if (id && painel) abrirPainel(true);
    else desenharPainel();
    atualizarFoco();
    if (id && camera === 'enquadrar') enquadrarItem(id);
    if (id && camera === 'revelar') revelar(id);
  }
  const seguir = (id) => selecionar(id, { camera: 'enquadrar' });
  function irPara(id) {
    if (id) { seguir(id); return; }
    selecionar(null);
    verTudo();
  }
  function voltar() {
    const h = historia.pop();
    if (!h) return;
    selecionar(h.sel, { guardar: false, painel: false });
    mover(h.vx, h.vy, h.vz);
  }
  function atualizarFoco() {
    for (const e of mundo.querySelectorAll('.acesa, .sel')) e.classList.remove('acesa', 'sel');
    mundo.classList.toggle('foco', !!sel);
    if (sel) {
      const acesas = new Set(conjunto(sel));
      for (const x of ligacoesDe(sel)) acesas.add(x.outro);
      for (const id of [...acesas]) if (['coluna', 'mensagem', 'ator'].includes(nos.get(id)?.tipo)) acesas.add(nos.get(id).pai);
      for (const e of mundo.querySelectorAll('[data-dim]')) if (acesas.has(e.dataset.dim)) e.classList.add('acesa');
      for (const e of mundo.querySelectorAll(`[data-id="${CSS.escape(sel)}"]`)) e.classList.add('sel');
    }
    definirLinhas();
    trilha();
    atalhos();
  }
  function caminho(id) {
    const r = [];
    for (let n = nos.get(id); n; n = nos.get(n.pai)) r.unshift([n.id, n.tipo === 'mensagem' ? `mensagem ${parseInt(n.titulo, 10)}` : n.tipo === 'pagina' ? rotulo(n.id) : n.titulo]);
    const f = frames.get(frameDe(id));
    if (r[0]?.[0] !== f.id) r.unshift([f.id, f.titulo]);
    return r;
  }
  function frameNoCentro() {
    const x = (area.clientWidth / 2 - vx) / vz, y = (area.clientHeight / 2 - vy) / vz;
    return [...frames.values()].find((f) => x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h)?.id;
  }
  let trilhaAtual = '';
  function trilha() {
    const onde = sel ?? (nivelAtual === 'longe' ? null : frameNoCentro());
    const html = [['', D.doc.modulo], ...(onde ? caminho(onde) : [])].map(([id, t]) => `<button data-ir="${esc(id)}">${esc(t)}</button>`).join('<span>›</span>');
    if (html !== trilhaAtual) { trilhaAtual = html; $('trilha').innerHTML = html; }
  }

  // ---------- painel ----------
  const GRUPOS = {
    registrado: (sai, t) => (sai ? 'Registrado em' : t === 'decisao' ? 'Decisões' : 'Em aberto'),
    cobre: (sai) => (sai ? 'Cobre' : 'Critérios que cobrem'),
    envolve: (sai) => (sai ? 'Envolve' : 'Envolvido por'),
    persona: (sai) => (sai ? 'Persona' : 'Critérios desta persona'),
    alterou: (sai) => (sai ? 'Alterou' : 'Mudanças'),
    menciona: (sai, t) => (sai ? 'Menciona' : t === 'decisao' ? 'Decisões que citam' : t === 'aberto' ? 'Em aberto que citam' : 'Citado por'),
    fk: (sai) => (sai ? 'Chave estrangeira' : 'Referenciada por'),
  };
  const nomeDoGrupo = (x) => GRUPOS[x.l.tipo](x.sai, nos.get(x.outro).tipo);
  // ligações na ordem do painel: é a numeração que as teclas 1 a 9 seguem
  const ordenadas = memo((id) => {
    const g = new Map();
    for (const t of Object.keys(GRUPOS)) for (const x of ligacoesDe(id)) if (x.l.tipo === t) g.set(nomeDoGrupo(x), [...(g.get(nomeDoGrupo(x)) ?? []), x]);
    return [...g.values()].flat();
  });
  const nomeItem = (id) => `${['decisao', 'aberto', 'criterio', 'mudanca'].includes(nos.get(id)?.tipo) ? `<b>${id}</b> ` : ''}${esc(rotulo(id))}`;
  const itemHtml = (id, extra, n = '') => `<button class="item" data-ir="${esc(id)}">${n && `<em>${n}</em>`}<i style="background:${COR[nos.get(id)?.tipo] ?? '#3b5bfd'}"></i><span>${nomeItem(id)}</span><small>${extra}</small></button>`;
  function abrirPainel(sim) {
    document.body.classList.toggle('com-painel', sim);
    document.querySelector('#comandos [data-cmd=painel]').setAttribute('aria-pressed', sim);
    desenharPainel();
  }
  function textoDe(n) {
    const d = document.createElement('div');
    d.innerHTML = n.html ?? '';
    d.querySelectorAll('.fluxo').forEach((f) => { f.outerHTML = `<p><a class="ref" href="#" data-ref="${esc(f.dataset.fluxo)}">${esc(rotulo(f.dataset.fluxo))}</a></p>`; });
    d.querySelectorAll('.er').forEach((e) => { e.outerHTML = '<p><em>Diagrama de entidades no mapa.</em></p>'; });
    return `${(n.passos ?? []).map((p) => `<div class="passo"><span>${p.passo}</span><span>${p.html}</span></div>`).join('')}<div class="md">${d.innerHTML}</div>`;
  }
  function subtitulo(n) {
    const pai = nos.get(n.pai), juntar = (...l) => l.filter(Boolean).join(' · ');
    return {
      criterio: () => juntar(n.id, n.grupo, n.status),
      decisao: () => juntar(n.id, nomeGrupo(n.grupo), ORIGEM[n.origem]),
      aberto: () => juntar(n.id, nomeGrupo(n.grupo), n.status),
      mudanca: () => juntar(n.id, n.data),
      persona: () => n.papel,
      tabela: () => juntar(n.fisico, n.estado, plural((filhos.get(n.id) ?? []).length, 'coluna', 'colunas')),
      coluna: () => juntar(n.tipoCol, n.pk && 'PK', n.fk && `FK ${n.fk}`, pai.fisico),
      pagina: () => PAGINA[n.tipoPagina],
      fluxo: () => rotulo(n.pai),
      mensagem: () => juntar(`${n.deAtor} → ${n.paraAtor}`, pai.titulo),
      ator: () => pai.titulo,
    }[n.tipo]();
  }
  function painelDoItem(n) {
    const lista = ordenadas(n.id), partes = [];
    lista.forEach((x, i) => {
      const g = nomeDoGrupo(x);
      if (partes.at(-1)?.g !== g) partes.push({ g, itens: [] });
      partes.at(-1).itens.push(itemHtml(x.outro, esc(frames.get(frameDe(x.outro)).titulo), i + 1) + (i === previa ? `<div class="caixa-previa">${textoDe(nos.get(x.outro))}</div>` : ''));
    });
    const teclas = lista.length ? `<p class="sub"><kbd>1</kbd>${lista.length > 1 ? `–<kbd>${Math.min(9, lista.length)}</kbd>` : ''} segue a ligação · <kbd>[</kbd> <kbd>]</kbd> prévia · <kbd>Alt ←</kbd> volta</p>` : '<p class="sub">Nada ligado a isto ainda</p>';
    return `<h2>${esc(n.tipo === 'coluna' ? n.id : n.titulo)}</h2><p class="sub">${n.tipo === 'mensagem' ? `${esc(n.deAtor)} → ${esc(n.paraAtor)} · <a class="ref" href="#" data-ref="${esc(n.pai)}">${esc(nos.get(n.pai).titulo)}</a>` : esc(subtitulo(n))}</p>${textoDe(n)}${teclas}${partes.map((p) => `<h4 class="secao">${p.g} · ${p.itens.length}</h4>${p.itens.join('')}`).join('')}`;
  }
  function painelDoFrame(f) {
    const fora = [...tocam(f.id, 'decisao'), ...tocam(f.id, 'aberto')];
    return `<h2>${esc(f.titulo)}</h2><p class="sub">${f.contagem}. ${f.sub}.</p><p class="sub"><kbd>Enter</kbd> entra no frame · setas escolhem outro frame</p>${fora.length ? `<h4 class="secao">Decisões e em aberto de fora que tocam aqui · ${fora.length}</h4>${fora.map((id) => itemHtml(id, NOME[nos.get(id).tipo])).join('')}` : ''}`;
  }
  function painelGeral() {
    const q = (lista, um, varios) => plural(lista.length, um, varios);
    const comp = [...tabelas, ...paginas].map((c) => [c.id, abertosDe(c.id)]).filter((c) => c[1]).sort((a, b) => b[1] - a[1]);
    return `<h2>${esc(D.doc.titulo)}</h2><p id="totais">${q(tabelas, 'tabela', 'tabelas')}, ${q(decisoes, 'decisão', 'decisões')}, ${q(abertos, 'ponto em aberto', 'pontos em aberto')}, ${q(criterios, 'critério de aceite', 'critérios de aceite')}, ${q(personas, 'persona', 'personas')}, ${q(paginas, 'página', 'páginas')} com ${q(deTipo('fluxo'), 'fluxo', 'fluxos')} e ${q(mudancas, 'mudança', 'mudanças')}, ligados por ${q(D.ligacoes, 'relação', 'relações')}.</p><div class="sub md">${D.doc.html}</div><p class="sub"><kbd>Ctrl K</kbd> busca qualquer coisa, <kbd>?</kbd> mostra os atalhos e <kbd>E</kbd> exporta em texto para uma LLM.</p><h4 class="secao">Frames</h4><div id="lista-frames">${[...frames.values()].map((x) => `<button class="item" data-ir="${esc(x.id)}"><i style="background:#3b5bfd"></i><span>${esc(x.titulo)}</span><small>${x.contagem}</small></button>`).join('')}</div>${comp.length ? `<h4 class="secao">Em aberto por componente</h4><div id="lista-abertos">${comp.map(([id, n]) => itemHtml(id, n)).join('')}</div>` : ''}`;
  }
  function desenharPainel() {
    if (!document.body.classList.contains('com-painel')) return;
    const n = nos.get(sel), f = frames.get(sel), alvo = $('conteudo');
    $('especie').textContent = n ? NOME[n.tipo] : f ? 'Frame' : 'Visão geral';
    alvo.innerHTML = n ? painelDoItem(n) : f ? painelDoFrame(f) : painelGeral();
    if (previa < 0) { alvo.scrollTop = 0; return; }
    const marcado = alvo.querySelectorAll('.item')[previa];
    marcado.classList.add('previa');
    marcado.scrollIntoView({ block: 'nearest' });
  }

  // ---------- diálogos ----------
  let fecharDialogo = null, avisoT = 0;
  function dialogo(nome, html) {
    $('dialogo').innerHTML = html;
    $('dialogo').setAttribute('aria-label', nome);
    $('veu').classList.add('aberto');
    fecharDialogo = () => { $('veu').classList.remove('aberto'); $('dialogo').innerHTML = ''; fecharDialogo = null; };
  }
  function avisar(t) {
    $('aviso').textContent = t;
    clearTimeout(avisoT);
    avisoT = setTimeout(() => { $('aviso').textContent = ''; }, 1800);
  }
  async function copiar(texto, nome) {
    try {
      await navigator.clipboard.writeText(texto);
      avisar(`${nome}: copiado`);
    } catch { dialogoTexto(nome, texto, 'Ctrl+C para copiar'); }
  }
  function dialogoTexto(nome, texto, alerta = '') {
    dialogo(nome, `<h2>${esc(nome)}</h2><textarea readonly spellcheck="false"></textarea><div class="acoes"><button class="botao" data-d="copiar">Copiar</button><button class="botao" data-d="baixar">Baixar .md</button><span role="alert">${alerta}</span></div>`);
    const t = $('dialogo').querySelector('textarea');
    t.value = texto;
    t.focus();
    t.select();
    $('dialogo').querySelector('[data-d=copiar]').onclick = () => copiar(texto, nome);
    $('dialogo').querySelector('[data-d=baixar]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([texto], { type: 'text/markdown' }));
      a.download = `${normal(sel ? rotulo(sel) : D.doc.titulo).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'canvas'}.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  }
  function paleta(nome, dica, opcoes) {
    dialogo(nome, `<input type="text" placeholder="${dica}" aria-label="${nome}" autocomplete="off" spellcheck="false"><div id="resultados" role="listbox"></div>`);
    const campo = $('dialogo').querySelector('input'), lista = $('resultados');
    let achados = [], i = 0;
    const marcar = () => [...lista.children].forEach((e, j) => { e.classList.toggle('previa', j === i); if (j === i) e.scrollIntoView({ block: 'nearest' }); });
    const listar = () => {
      const t = normal(campo.value.trim().replace(/\s+/g, ' '));
      const nota = (o) => (o.id === t ? 3 : o.id.startsWith(t) ? 2 : o.chave.includes(t) ? 1 : 0);
      achados = opcoes.filter((o) => o.texto.includes(t)).sort((a, b) => nota(b) - nota(a)).slice(0, 60);
      i = 0;
      lista.innerHTML = achados.map((o) => `<button class="item" role="option" tabindex="-1"><i style="background:${o.cor}"></i><span>${o.nome}</span><small>${o.extra}</small></button>`).join('');
      if (achados.length) marcar();
      else lista.textContent = `Nada encontrado para "${campo.value.trim()}"`;
    };
    const escolher = (j) => { if (achados[j]) { fecharDialogo(); achados[j].ir(); } };
    campo.oninput = listar;
    campo.onkeydown = (e) => {
      if (['ArrowDown', 'ArrowUp'].includes(e.key) && achados.length) { e.preventDefault(); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + achados.length) % achados.length; marcar(); }
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); escolher(i); }
    };
    lista.onclick = (e) => { const b = e.target.closest('.item'); if (b) escolher([...lista.children].indexOf(b)); };
    listar();
    campo.focus();
  }
  // texto como aparece na tela, sem marcação e numa linha só
  function textoPuro(html) {
    const d = document.createElement('div');
    d.innerHTML = html.replace(/<\/?(p|li|ul|ol|h\d|tr|td|th|pre|div|blockquote)\b/g, ' $&');
    return d.textContent.replace(/\s+/g, ' ');
  }
  function textoDiagramas(n) {
    const seq = n.sequencia ? [...n.sequencia.atores, ...n.sequencia.passos].map((p) => p.rotulo ?? p.texto ?? '') : [];
    const er = (n.ers ?? []).flat().map((r) => `${r.de} ${r.verbo} ${r.para}`);
    return [...seq, ...er, ...(filhos.get(n.id) ?? []).map((f) => textoDiagramas(nos.get(f)))].join(' ');
  }
  const visivel = memo((id) => { const n = nos.get(id); return normal(`${n.id} ${n.titulo} ${n.papel ?? ''} ${n.fisico ?? ''} ${(n.passos ?? []).map((p) => `${p.passo} ${textoPuro(p.html)}`).join(' ')} ${textoPuro(n.html ?? '')} ${textoDiagramas(n)}`); });
  const opcaoItem = (n) => ({ id: normal(n.id), nome: nomeItem(n.id), extra: n.tipo === 'pagina' ? PAGINA[n.tipoPagina] : NOME[n.tipo], cor: COR[n.tipo], chave: normal(`${n.id} ${n.titulo}`), texto: visivel(n.id), ir: () => seguir(n.id) });
  const opcaoFrame = (f) => ({ id: normal(f.titulo), nome: esc(f.titulo), extra: f.contagem, cor: '#3b5bfd', chave: normal(f.titulo), texto: normal(f.titulo), ir: () => seguir(f.id) });
  const opcaoComando = ([nome, c]) => ({ id: normal(nome), nome, extra: 'Comando', cor: '#93a0b8', chave: normal(nome), texto: normal(nome), ir: () => ACOES[c]() });
  const COMANDOS = [['Ver tudo', 'tudo'], ['Todas as ligações', 'todas'], ['Exportar em texto', 'exportar'], ['Atalhos', 'ajuda'], ['Painel', 'painel'], ['Ir para frame', 'frame'], ['Copiar layout', 'copiar-layout'], ['Restaurar layout', 'restaurar-layout']];
  const ATALHOS = [['Ctrl K', 'busca itens e comandos'], ['?', 'mostra esta lista'], ['E', 'exporta em texto para uma LLM'], ['↑ ↓ ← →', 'move para o vizinho mais próximo'], ['Enter', 'entra no frame, no item ou na coluna'], ['Esc', 'fecha o diálogo ou sobe um nível'], ['G', 'vai para um frame'], ['1 – 9', 'segue a ligação com esse número'], ['[ ]', 'prévia da ligação anterior ou seguinte'], ['Alt ←', 'volta'], ['Z', 'enquadra o item selecionado'], ['S', 'limpa a seleção e mostra o mapa inteiro']];

  // ---------- exportação ----------
  function itemMd(n, comLigacoes = true) {
    const proprias = comLigacoes ? ordenadas(n.id).filter((x) => [x.l.de, x.l.para].includes(n.id)) : [];
    const ligacoes = proprias.map((x) => `- ${nomeDoGrupo(x)}: \`${x.outro}\`${rotulo(x.outro) === x.outro ? '' : ` ${rotulo(x.outro)}`}`);
    return [`## ${n.id} · ${n.titulo}`, `Tipo: ${NOME[n.tipo]}. ${subtitulo(n)}`, n.md, sel === n.id && n.fonte ? `\`\`\`mermaid\n${n.fonte}\n\`\`\`` : '', ligacoes.length ? `Ligações:\n\n${ligacoes.join('\n')}` : ''].filter(Boolean).join('\n\n');
  }
  function exportar() {
    const intro = [`# ${D.doc.titulo}`, D.doc.descricao].filter(Boolean);
    if (!sel) { dialogoTexto('Exportar o doc inteiro', [...intro, ...D.nos.map((n) => itemMd(n))].join('\n\n')); return; }
    const dentro = [...conjunto(sel)].filter((id) => id !== sel).map((id) => itemMd(nos.get(id)));
    const vizinhos = [...new Set(ligacoesDe(sel).map((x) => x.outro))].map((id) => itemMd(nos.get(id), false));
    // a ligação de um item de dentro já sai com ele; a do próprio item sai no bloco dele
    dialogoTexto('Exportar a seleção', [...intro, nos.has(sel) ? itemMd(nos.get(sel)) : `## ${rotulo(sel)}`, ...dentro, ...(vizinhos.length ? ['# Vizinhos diretos', ...vizinhos] : [])].join('\n\n'));
  }

  // ---------- comandos ----------
  const ACOES = {
    buscar: () => paleta('Comandos', 'Busque um item ou comando', [...D.nos.map(opcaoItem), ...[...frames.values()].filter((f) => !nos.has(f.id)).map(opcaoFrame), ...COMANDOS.map(opcaoComando)]),
    frame: () => paleta('Ir para frame', 'Nome do frame', [...frames.values()].map(opcaoFrame)),
    ajuda: () => dialogo('Atalhos', `<h2>Atalhos</h2><dl>${ATALHOS.map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join('')}</dl>`),
    exportar,
    todas: () => { todas = !todas; document.querySelector('[data-cmd=todas]').setAttribute('aria-pressed', todas); definirLinhas(); },
    menos: () => zoomEm(area.clientWidth / 2, area.clientHeight / 2, vz / 1.3),
    mais: () => zoomEm(area.clientWidth / 2, area.clientHeight / 2, vz * 1.3),
    tudo: verTudo,
    painel: () => abrirPainel(!document.body.classList.contains('com-painel')),
    'copiar-layout': () => copiar(JSON.stringify({ versao: 1, frames: posicoes() }, null, 2), 'Layout'),
    'restaurar-layout': () => { try { localStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ } aplicarLayout(); verTudo(); },
  };
  document.addEventListener('click', (e) => {
    if (arrastou) { e.preventDefault(); return; }
    const c = e.target.closest('[data-cmd]'), i = e.target.closest('[data-ir]'), r = e.target.closest('[data-ref]');
    if (c) { c.blur(); ACOES[c.dataset.cmd](); }
    else if (i) irPara(i.dataset.ir);
    else if (r) { e.preventDefault(); seguir(r.dataset.ref); }
    else if (e.target.id === 'veu') fecharDialogo();
    else if (area.contains(e.target) && !e.target.closest('a')) selecionar(e.target.closest('[data-id]')?.dataset.id ?? null);
  });

  // ---------- mouse ----------
  area.addEventListener('pointerdown', (e) => {
    arrastou = false;
    if (e.button !== 0) return;
    pararAnimacao();
    const f = frames.get(e.target.closest('[data-alca]')?.parentElement.dataset.id);
    arraste = { px: e.clientX, py: e.clientY, f, x: f ? f.x : vx, y: f ? f.y : vy };
  });
  addEventListener('pointermove', (e) => {
    if (!arraste) return;
    const dx = e.clientX - arraste.px, dy = e.clientY - arraste.py;
    if (!arrastou && Math.hypot(dx, dy) < 4) return;
    arrastou = true;
    area.classList.add('arrastando');
    if (arraste.f) colocar(arraste.f, arraste.x + dx / vz, arraste.y + dy / vz);
    else { vx = arraste.x + dx; vy = arraste.y + dy; }
    ver();
  });
  function soltar() {
    if (arraste?.f && arrastou) {
      const { id, x, y } = arraste.f;
      try { localStorage.setItem(CHAVE, JSON.stringify({ ...lerLocal(), [chaveLayout(id)]: [Math.round(x), Math.round(y)] })); } catch { /* sem armazenamento: vale até recarregar */ }
    }
    arraste = null;
    area.classList.remove('arrastando');
    setTimeout(() => { arrastou = false; }); // depois do click que segue o arraste
  }
  addEventListener('pointerup', soltar);
  addEventListener('pointercancel', soltar);
  area.addEventListener('dragstart', (e) => e.preventDefault());
  area.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = area.getBoundingClientRect(), d = e.deltaY * (e.deltaMode ? 30 : 1);
    zoomEm(e.clientX - r.left, e.clientY - r.top, vz * Math.exp(-Math.max(-120, Math.min(120, d)) * 0.0018));
  }, { passive: false });
  function pairar(id) {
    if (id === sobre) return;
    sobre = id;
    if (!sel && !todas) definirLinhas();
  }
  area.addEventListener('pointerover', (e) => {
    if (nivelAtual === 'longe') { pairar(e.target.closest('.frame')?.dataset.id ?? null); return; }
    const id = e.target.closest('[data-id]')?.dataset.id;
    pairar(nos.has(id) ? id : null);
  });
  area.addEventListener('pointerleave', () => pairar(null));

  // ---------- teclado ----------
  const dentroDe = (id) => (nos.has(id) ? filhos.get(id) ?? [] : D.nos.filter((n) => FIXO[n.tipo] === id && !n.pai).map((n) => n.id));
  const acima = (id) => (frames.has(id) ? null : nos.get(id).pai ?? frameDe(id));
  function vizinho([dx, dy]) {
    if (!sel) return [...frames.keys()][0];
    const centro = (id) => { const c = abs(id); return [c.x + c.w / 2, c.y + Math.min(c.h / 2, 200)]; };
    const [x, y] = centro(sel);
    let melhor = null, menor = Infinity;
    for (const id of frames.has(sel) ? frames.keys() : dentroDe(acima(sel))) {
      const [a, b] = centro(id), frente = (a - x) * dx + (b - y) * dy, lado = Math.abs((a - x) * dy) + Math.abs((b - y) * dx);
      if (id !== sel && frente > 1 && frente + lado * 2 < menor) { menor = frente + lado * 2; melhor = id; }
    }
    return melhor;
  }
  function atalhos() { // só o que funciona agora
    const l = nos.has(sel) ? total(sel) : 0;
    const lista = [['Ctrl+K', 'comandos'], ['?', 'atalhos'], ['e', 'exportar'], ['↑ ↓ ← →', 'mover']];
    if (sel ? dentroDe(sel).length : frames.size) lista.push(['Enter', 'entrar']);
    if (sel) lista.push(['Esc', 'sair']);
    lista.push(['g', 'ir para frame']);
    if (l) lista.push([l > 1 ? `1–${Math.min(9, l)}` : '1', 'seguir'], ['[ ]', 'prévia']);
    if (historia.length) lista.push(['Alt+←', 'voltar']);
    if (sel) lista.push(['z', 'enquadrar']);
    $('atalhos').innerHTML = lista.map(([k, t]) => `<span>${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join(' ')} ${t}</span>`).join('');
  }
  const SETAS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  const TECLAS = { '?': ACOES.ajuda, e: exportar, g: ACOES.frame, s: () => irPara(null), z: () => { if (sel) enquadrarItem(sel); } };
  function teclar(id) { if (id) selecionar(id, { camera: 'revelar', painel: false }); }
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'k') { e.preventDefault(); ACOES.buscar(); return; }
    if (k === 'escape') {
      if (fecharDialogo) fecharDialogo();
      else if (sel && acima(sel)) teclar(acima(sel));
      else if (sel) selecionar(null);
      return;
    }
    if (fecharDialogo || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); voltar(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const lista = nos.has(sel) ? ordenadas(sel) : [];
    if (SETAS[e.key]) { e.preventDefault(); teclar(vizinho(SETAS[e.key])); }
    else if (k === 'enter') { if (!e.target.closest?.('button, a')) teclar(sel ? dentroDe(sel)[0] : frameNoCentro() ?? [...frames.keys()][0]); }
    else if (/^[1-9]$/.test(k)) { if (lista[k - 1]) seguir(lista[k - 1].outro); }
    else if ((k === '[' || k === ']') && lista.length) {
      previa = previa < 0 ? (k === ']' ? 0 : lista.length - 1) : (previa + (k === ']' ? 1 : -1) + lista.length) % lista.length;
      abrirPainel(true);
      pedirPintura();
    } else if (TECLAS[k]) { e.preventDefault(); TECLAS[k](); }
  });

  // ---------- início ----------
  addEventListener('resize', ver);
  arranjar();
  aplicarLayout();
  atualizarFoco();
  verTudo();
  animado = true;
  // gancho de leitura para os testes
  window.canvasDecisoes = {
    estado: () => ({ sel, x: vx, y: vy, z: vz, nivel: nivelAtual, previa, historia: historia.length }),
    linhas: () => linhas.map((l) => ({ ...l, cor: TIPOS[l.tipo].cor, traco: TIPOS[l.tipo].traco })),
    posicoes, focar: enquadrarItem,
    ir: (x, y, z) => { [vx, vy, vz] = [x, y, z]; ver(); },
  };
})();
