#!/usr/bin/env node
// Gera <pasta>/canvas.html a partir dos .md de um design doc. Sem dependências.
// Uso: node gerar.mjs <pasta-do-doc>   Formato: ../referencias/formato.md
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const USO = 'uso: node gerar.mjs <pasta-do-doc>  (a pasta precisa ter um doc.md)';
const AQUI = dirname(fileURLToPath(import.meta.url));

const argumento = process.argv[2];
const pasta = argumento && resolve(argumento);
if (!pasta || !existsSync(pasta) || !statSync(pasta).isDirectory() || !existsSync(join(pasta, 'doc.md'))) {
  process.stderr.write(USO + '\n');
  process.exit(1);
}

// ---------- erros ----------
const errosFormato = [];
const errosReferencia = [];
const formato = (arq, linha, msg) => errosFormato.push(`${arq}:${linha} ${msg}`);
const referencia = (arq, linha, msg) => errosReferencia.push(`${arq}:${linha} ${msg}`);
function pararSeHouver(erros, codigo) {
  if (!erros.length) return;
  process.stderr.write([...new Set(erros)].join('\n') + '\n');
  process.exit(codigo);
}

// ---------- grafo ----------
const nos = new Map();
const pendentes = []; // ligações declaradas em campo: { de, ref, tipo, arq, linha, aceita }
const COMPONENTE = ['tabela', 'pagina'];
const ALVO = ['tabela', 'coluna', 'pagina', 'fluxo', 'mensagem'];

function criar(no) {
  const outro = nos.get(no.id);
  if (outro) {
    const msg = `ID duplicado: ${no.id}`;
    referencia(outro.arq, outro.linha, msg);
    referencia(no.arq, no.linha, msg);
    return no;
  }
  nos.set(no.id, no);
  return no;
}

// ---------- leitura ----------
const ler = (nome) => readFileSync(join(pasta, nome), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
// Como no Markdown: depois das crases de abertura não pode vir outra crase (```x``` é código na linha).
const cercaDe = (l) => l.match(/^\s*(`{3,}(?!.*`)|~{3,})/)?.[1];
// Único lugar que decide se uma linha está dentro de bloco de código. Recebe a cerca aberta (ou null)
// e devolve a que vale depois da linha. O bloco também pode abrir na linha de um item de lista.
const fecha = (l, cerca) => !!cercaDe(l)?.startsWith(cerca) && /^\s*[`~]+\s*$/.test(l);
const andarCerca = (cerca, l) => (cerca ? (fecha(l, cerca) ? null : cerca) : cercaDe(l.replace(/^\s*(?:(?:[-*+]|\d+[.)])\s+)+/, '')) ?? null);

// Divide as linhas em seções nos títulos dos níveis pedidos, ignorando blocos de código.
// Um título de item dentro de bloco de código é quase sempre bloco mal fechado: acusa, para o item não sumir.
const CHAVES = /^(origem|status|persona|cobre|papel|envolve|estado|data|altera):/;
function secoes(arq, niveis) {
  const linhas = ler(arq);
  const lista = [{ nivel: 0, titulo: '', linha: 1, corpo: [] }];
  let cerca = null;
  linhas.forEach((texto, i) => {
    const antes = cerca;
    if (antes && niveis.includes(texto.match(/^(#{2,3})\s/)?.[1].length) && CHAVES.test(linhas.slice(i + 1).find((l) => l.trim()) ?? '')) {
      formato(arq, i + 1, `título de item dentro de bloco de código: feche o bloco antes dele ou recue o título ("${texto.trim()}")`);
    }
    cerca = andarCerca(cerca, texto);
    const t = !antes && !cerca && texto.match(/^(#{1,6})\s+(.*?)\s*$/);
    if (t && niveis.includes(t[1].length)) lista.push({ nivel: t[1].length, titulo: t[2], linha: i + 1, corpo: [] });
    else lista.at(-1).corpo.push({ texto, n: i + 1 });
  });
  return lista;
}

const vazia = (s) => s.corpo.every((l) => !l.texto.trim());
const CAMPO = /^([a-z]+):\s*(.*?)\s*$/;

// Lê as linhas `chave: valor` logo abaixo do título. Devolve { campos, resto }.
function lerCampos(secao, arq, regras) {
  const campos = {};
  const corpo = [...secao.corpo];
  const primeira = corpo.findIndex((l) => l.texto.trim());
  const obrigatorios = Object.keys(regras).filter((k) => regras[k].obrigatorio);
  if (primeira >= 0 && regras[corpo[primeira].texto.match(CAMPO)?.[1]]) corpo.splice(0, primeira);
  else if (primeira > 0 && !obrigatorios.length) return { campos, resto: corpo };
  while (corpo.length && corpo[0].texto.trim()) {
    const { texto, n } = corpo[0];
    const m = texto.match(CAMPO);
    if (!m) {
      if (!Object.keys(regras).length || (!obrigatorios.length && !Object.keys(campos).length)) break;
      formato(arq, n, `esperado "chave: valor" ou linha em branco antes do texto`);
      break;
    }
    const regra = regras[m[1]];
    if (!regra) formato(arq, n, `campo desconhecido "${m[1]}", esperado: ${Object.keys(regras).join(', ') || 'nenhum'}`);
    else if (m[1] in campos) formato(arq, n, `campo repetido "${m[1]}"`);
    else if (!m[2] && regra.obrigatorio) formato(arq, n, `campo "${m[1]}" vazio`);
    else if (regra.valores && !regra.valores.includes(m[2])) formato(arq, n, `${m[1]} "${m[2]}" inválido, esperado: ${regra.valores.join(', ')}`);
    else if (regra.padrao && !regra.padrao.test(m[2])) formato(arq, n, `${m[1]} "${m[2]}" inválido, esperado: ${regra.exemplo}`);
    campos[m[1]] ??= { valor: m[2], n };
    corpo.shift();
  }
  for (const k of obrigatorios) if (!campos[k]) formato(arq, secao.linha, `falta o campo "${k}"`);
  return { campos, resto: corpo };
}

const valor = (campos, k) => campos[k]?.valor ?? '';
const semCrase = (s) => s.trim().replace(/^`(.*)`$/, '$1').replace(/^\[\[(.*)\]\]$/, '$1');
function ligarCampo(no, campos, chave, tipo, aceita) {
  for (const ref of valor(campos, chave).split(',').map(semCrase).filter(Boolean)) {
    pendentes.push({ de: no.id, ref, tipo, arq: no.arq, linha: campos[chave].n, aceita });
  }
}

function idTitulo(secao, arq, padrao, exemplo) {
  const m = secao.titulo.match(/^(\S+)\s+·\s+(.+)$/);
  if (m && padrao.test(m[1])) return { id: m[1], titulo: m[2] };
  formato(arq, secao.linha, `título inválido "${secao.titulo}", esperado: ${exemplo}`);
  return null;
}

// ---------- doc.md ----------
const doc = { titulo: '', modulo: '', descricao: [] };
{
  const s = secoes('doc.md', [1]);
  if (!vazia(s[0]) || s.length !== 2) formato('doc.md', 1, 'esperado um único título "# Nome do doc" no começo');
  else {
    doc.titulo = s[1].titulo;
    const { campos, resto } = lerCampos(s[1], 'doc.md', { modulo: {} });
    doc.modulo = valor(campos, 'modulo') || doc.titulo;
    doc.descricao = resto;
  }
}

// ---------- itens agrupados ----------
function lerItens(arq, { prefixo, tipo, grupo, regras, aoLer }) {
  if (!existsSync(join(pasta, arq))) return;
  const exemplo = `### ${prefixo}-01 · Título`;
  let atual = null;
  for (const s of secoes(arq, grupo ? [1, 2, 3] : [1, 3])) {
    if (s.nivel < 3) {
      if (!vazia(s)) formato(arq, s.corpo.find((l) => l.texto.trim()).n, `texto fora de um item, esperado: ${exemplo}`);
      if (s.nivel === 2) atual = grupo(s, arq);
      continue;
    }
    const t = idTitulo(s, arq, new RegExp(`^${prefixo}-\\d+$`), exemplo);
    if (!t) continue;
    if (grupo && !atual) formato(arq, s.linha, `${t.id} está fora de um grupo "## ..."`);
    const { campos, resto } = lerCampos(s, arq, regras);
    const no = criar({ ...t, tipo, arq, linha: s.linha, grupo: atual?.titulo ?? '', corpo: resto });
    if (atual?.ref) pendentes.push({ de: no.id, ref: atual.ref, tipo: 'registrado', arq, linha: atual.linha, aceita: COMPONENTE });
    aoLer(no, campos);
  }
}

const grupoComponente = (s) => ({ titulo: semCrase(s.titulo), ref: semCrase(s.titulo), linha: s.linha });

lerItens('criterios.md', {
  prefixo: 'CA', tipo: 'criterio',
  grupo: (s, arq) => {
    if (!/^Cenário \d+ · .+/.test(s.titulo)) formato(arq, s.linha, `grupo inválido "${s.titulo}", esperado: ## Cenário 1 · Título`);
    return { titulo: s.titulo };
  },
  regras: { persona: {}, status: { obrigatorio: true, valores: ['proposto', 'aprovado'] }, cobre: {} },
  aoLer(no, campos) {
    no.status = valor(campos, 'status');
    no.passos = [];
    let i = 0;
    for (const passo of ['Dado', 'Quando', 'Então']) {
      while (no.corpo[i] && !no.corpo[i].texto.trim()) i++;
      const l = no.corpo[i]?.texto.match(new RegExp(`^${passo}:\\s*(.+)$`));
      if (!l) { formato(no.arq, no.corpo[i]?.n ?? no.linha, `${no.id}: esperado "${passo}: ..."`); break; }
      no.passos.push({ passo, texto: l[1].trim(), n: no.corpo[i].n });
      i++;
    }
    no.corpoTodo = no.corpo;
    no.corpo = no.corpo.slice(i);
    ligarCampo(no, campos, 'persona', 'persona', ['persona']);
    ligarCampo(no, campos, 'cobre', 'cobre', ALVO);
  },
});
lerItens('decisoes.md', {
  prefixo: 'D', tipo: 'decisao', grupo: grupoComponente,
  regras: { origem: { obrigatorio: true, valores: ['doc', 'conversa', 'revisao'] } },
  aoLer(no, campos) { no.origem = valor(campos, 'origem'); },
});
lerItens('em-aberto.md', {
  prefixo: 'A', tipo: 'aberto', grupo: grupoComponente,
  regras: { status: { obrigatorio: true, valores: ['aberto', 'depois', 'fechado'] } },
  aoLer(no, campos) { no.status = valor(campos, 'status'); },
});
lerItens('historico.md', {
  prefixo: 'M', tipo: 'mudanca', grupo: null,
  regras: { data: { obrigatorio: true, padrao: /^\d{4}-\d{2}-\d{2}$/, exemplo: '2026-01-31' }, altera: { obrigatorio: true } },
  aoLer(no, campos) { no.data = valor(campos, 'data'); ligarCampo(no, campos, 'altera', 'alterou', ['tabela', 'coluna', 'pagina']); },
});

// ---------- personas e modelo ----------
function lerBlocos(arq, aoLer) {
  if (!existsSync(join(pasta, arq))) return;
  for (const s of secoes(arq, [1, 2])) {
    if (s.nivel === 2) aoLer(s);
    else if (!vazia(s)) formato(arq, s.corpo.find((l) => l.texto.trim()).n, 'texto fora de um item "## ..."');
  }
}

lerBlocos('personas.md', (s) => {
  const arq = 'personas.md';
  const t = idTitulo(s, arq, /^@[a-z0-9-]+$/, '## @rafael · Rafael');
  if (!t) return;
  const { campos, resto } = lerCampos(s, arq, { papel: { obrigatorio: true }, envolve: {} });
  const no = criar({ ...t, tipo: 'persona', arq, linha: s.linha, papel: valor(campos, 'papel'), corpo: resto });
  ligarCampo(no, campos, 'envolve', 'envolve', ALVO);
});

const celulas = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const ehSeparador = (l) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l ?? '') && l.includes('|');

lerBlocos('modelo.md', (s) => {
  const arq = 'modelo.md';
  const m = s.titulo.match(/^([A-Za-z_]\w*(?:(?:::|\.)\w+)*)(?:\s+·\s+(\S+))?$/);
  if (!m) return formato(arq, s.linha, `título inválido "${s.titulo}", esperado: ## Customer · billing_customers`);
  const { campos, resto } = lerCampos(s, arq, { estado: { obrigatorio: true, valores: ['nova', 'alterada', 'existente'] } });
  const no = criar({ id: m[1], titulo: m[1], fisico: m[2] ?? '', tipo: 'tabela', arq, linha: s.linha, estado: valor(campos, 'estado') });
  const i = resto.findIndex((l) => celulas(l.texto).join('|') === 'coluna|tipo|chave|nota');
  if (i < 0 || !ehSeparador(resto[i + 1]?.texto)) {
    formato(arq, s.linha, `${no.id}: falta a tabela "| coluna | tipo | chave | nota |"`);
    return;
  }
  let f = i + 2;
  for (; resto[f]?.texto.trim().startsWith('|'); f++) {
    const { texto, n } = resto[f];
    const c = celulas(texto);
    const [coluna, tipoCol, chave, nota] = [semCrase(c[0]), semCrase(c[1] ?? ''), semCrase(c[2] ?? '').replace(/^-$/, ''), c[3] ?? ''];
    const k = chave.match(/^(PK)?(?:,\s*)?(?:FK\s+(\S+))?$/);
    if (c.length !== 4 || !/^\w+$/.test(coluna) || !k) {
      formato(arq, n, `coluna inválida, esperado: | account_id | ulid | FK Account.id | nota |  (chave: vazia, PK ou FK Tabela.coluna)`);
      continue;
    }
    const col = criar({ id: `${no.id}.${coluna}`, titulo: coluna, tipo: 'coluna', pai: no.id, arq, linha: n, tipoCol, pk: !!k[1], fk: k[2] ?? '', corpo: [{ texto: nota, n }] });
    if (k[2]) pendentes.push({ de: col.id, ref: semCrase(k[2]), tipo: 'fk', arq, linha: n, aceita: ['coluna'] });
  }
  no.corpo = [...resto.slice(0, i), ...resto.slice(f)];
});

// ---------- diagramas ----------
function lerSequencia(bloco, pagina) {
  const arq = pagina.arq;
  const inicio = bloco[0].n - 1;
  const atores = [];
  const passos = [];
  const pilha = [];
  let fluxo = null, alvo = null, n = 0;
  const ator = (id, rotulo) => {
    let a = atores.find((x) => x.id === id);
    if (!a) atores.push((a = { id, rotulo: rotulo ?? id }));
    else if (rotulo) a.rotulo = rotulo;
    return a;
  };
  for (const { texto, n: linha } of bloco.slice(1)) {
    const l = texto.trim();
    let m;
    if (!l || l === 'autonumber') continue;
    if ((m = l.match(/^%%\s*fluxo:\s*([a-z0-9-]+)\s+·\s+(.+)$/))) fluxo = { id: `fluxo:${m[1]}`, titulo: m[2], linha };
    else if ((m = l.match(/^%%\s*id:\s*(.*)$/))) {
      if (!alvo?.msg || !/^[a-z][a-z0-9-]*$/.test(m[1])) formato(arq, linha, '"%% id: nome" precisa vir logo depois de uma mensagem, com nome em minúsculas');
      else alvo.ref = m[1];
    } else if ((m = l.match(/^%%\s*nota:\s*(.+)$/))) {
      if (!alvo) formato(arq, linha, '"%% nota:" precisa vir logo depois de uma mensagem ou de um ator');
      else (alvo.notas ??= []).push({ texto: m[1], n: linha });
    } else if (l.startsWith('%%')) continue;
    else if ((m = l.match(/^(?:participant|actor)\s+([\p{L}\w]+(?:-[\p{L}\w]+)*)(?:\s+as\s+(.+))?$/u))) alvo = ator(m[1], m[2] ?? m[1]);
    else if ((m = l.match(/^([\p{L}\w]+(?:-[\p{L}\w]+)*)\s*(-->>|->>)\s*([\p{L}\w]+(?:-[\p{L}\w]+)*)\s*:\s*(.+)$/u))) {
      ator(m[1]); ator(m[3]);
      alvo = { msg: true, n: ++n, de: m[1], para: m[3], retorno: m[2] === '-->>', texto: m[4], linha };
      passos.push(alvo);
    } else if ((m = l.match(/^(alt|opt|loop)\b\s*(.*)$/))) { pilha.push(m[1]); passos.push({ abre: m[1], rotulo: m[2] }); alvo = null; }
    else if ((m = l.match(/^else\b\s*(.*)$/)) && pilha.at(-1) === 'alt') { passos.push({ senao: true, rotulo: m[1] }); alvo = null; }
    else if (l === 'end' && pilha.length) { pilha.pop(); passos.push({ fecha: true }); alvo = null; }
    else formato(arq, linha, `linha fora do subconjunto do diagrama: "${l}" (use participant, actor, ->>, -->>, alt, else, opt, loop, end)`);
  }
  if (pilha.length) formato(arq, inicio, `bloco "${pilha.at(-1)}" sem "end"`);
  if (!fluxo) { formato(arq, inicio, 'falta "%% fluxo: nome · Título" no diagrama'); return ''; }
  criar({ id: fluxo.id, titulo: fluxo.titulo, tipo: 'fluxo', pai: pagina.id, arq, linha: fluxo.linha, corpo: [], fonte: bloco.map((l) => l.texto).join('\n') });
  for (const p of passos.filter((x) => x.msg)) {
    p.id = `${fluxo.id}#${p.ref ?? p.n}`;
    criar({ id: p.id, titulo: `${p.n}. ${p.texto}`, tipo: 'mensagem', pai: fluxo.id, arq, linha: p.linha, deAtor: ator(p.de).rotulo, paraAtor: ator(p.para).rotulo, corpo: p.notas ?? [], interno: !p.ref });
    p.nota = !!p.notas; delete p.notas; delete p.linha; delete p.ref;
  }
  for (const a of atores.filter((x) => x.notas)) {
    a.no = `${fluxo.id}~${a.id}`;
    criar({ id: a.no, titulo: a.rotulo, tipo: 'ator', pai: fluxo.id, arq, linha: a.notas[0].n, corpo: a.notas, interno: true });
    delete a.notas;
  }
  nos.get(fluxo.id).sequencia = { atores, passos };
  return `<div class="fluxo" data-fluxo="${esc(fluxo.id)}"></div>`;
}

const PONTA = { '||': '1', '|o': '0..1', 'o|': '0..1', '}|': '1..n', '|{': '1..n', '}o': '0..n', 'o{': '0..n' };
function lerEr(bloco, pagina) {
  const relacoes = [];
  for (const { texto, n } of bloco.slice(1)) {
    const l = texto.trim();
    if (!l || l.startsWith('%%')) continue;
    const m = l.match(/^("[^"]+"|[\w-]+)\s+(\|\||\|o|\}\||\}o)(?:--|\.\.)(\|\||o\||\|\{|o\{)\s+("[^"]+"|[\w-]+)\s*:\s*(.+)$/);
    if (!m) { formato(pagina.arq, n, `linha fora do subconjunto do erDiagram: "${l}" (use A ||--o{ B : verbo, sem colunas)`); continue; }
    const limpo = (s) => s.replace(/^"|"$/g, '');
    relacoes.push({ de: limpo(m[1]), a: PONTA[m[2]], para: limpo(m[4]), b: PONTA[m[3]], verbo: limpo(m[5].trim()) });
  }
  (pagina.ers ??= []).push(relacoes);
  return `<div class="er" data-er="${pagina.ers.length - 1}"></div>`;
}

// ---------- páginas ----------
const dirPaginas = join(pasta, 'paginas');
if (existsSync(dirPaginas)) {
  for (const f of readdirSync(dirPaginas).filter((x) => x.endsWith('.md')).sort()) {
    const arq = `paginas/${f}`;
    if (!/^[a-z0-9-]+\.md$/.test(f)) { formato(arq, 1, 'nome de página inválido, esperado minúsculas com hífen: kiwify.md'); continue; }
    const s = secoes(arq, [1]);
    if (!vazia(s[0]) || s.length !== 2) { formato(arq, 1, 'esperado um único título "# Nome da página" no começo'); continue; }
    const { campos, resto } = lerCampos(s[1], arq, { tipo: { obrigatorio: true, valores: ['integracao', 'interface', 'processo', 'dominio'] }, envolve: {} });
    const no = criar({ id: `pagina:${f.slice(0, -3)}`, titulo: s[1].titulo, tipo: 'pagina', tipoPagina: valor(campos, 'tipo'), arq, linha: s[1].linha, corpo: resto });
    ligarCampo(no, campos, 'envolve', 'envolve', [...ALVO, 'persona']);
  }
}

// ---------- layout ----------
let layout = null;
if (existsSync(join(pasta, 'layout.json'))) {
  try {
    layout = JSON.parse(ler('layout.json').join('\n'));
    const ok = layout?.versao === 1 && layout.frames && typeof layout.frames === 'object' &&
      Object.values(layout.frames).every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
    if (!ok) throw new Error();
  } catch {
    formato('layout.json', 1, 'inválido, esperado o JSON copiado por "Copiar layout": {"versao":1,"frames":{"criterios":[0,0]}}');
  }
}

// ---------- markdown ----------
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
const mencoes = []; // { de, para }
let contexto = null; // nó dono do texto sendo renderizado
let renderizando = false; // os diagramas são lidos antes, ver abaixo
const publico = (id) => (nos.get(id)?.interno ? undefined : nos.get(id));
const ancora = (no, html, classe = '') => `<a class="ref${classe}" data-ref="${esc(no.id)}" href="#">${html}</a>`;

function trecho(texto, linha) {
  const re = /(`+)(.+?)\1|\[\[([^\]]+)\]\]|!?\[([^\]]*)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)|\*\*([^]+?)\*\*|(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])|(https?:\/\/[^\s<>)]+[^\s<>).,;:])/g;
  let saida = '', fim = 0;
  for (const m of texto.matchAll(re)) {
    saida += esc(texto.slice(fim, m.index));
    fim = m.index + m[0].length;
    if (m[2] !== undefined) {
      const no = publico(m[2].trim());
      if (no) mencoes.push({ de: contexto.id, para: no.id });
      saida += no ? ancora(no, esc(m[2].trim()), ' cod') : `<code>${esc(m[2].trim())}</code>`;
    } else if (m[3] !== undefined) {
      const no = publico(m[3].trim());
      if (no) mencoes.push({ de: contexto.id, para: no.id });
      else referencia(contexto.arq, linha, `referência inexistente: ${m[3].trim()}`);
      saida += no ? ancora(no, esc(['pagina', 'fluxo', 'persona'].includes(no.tipo) ? no.titulo : no.id)) : '';
    } else if (m[5] !== undefined) {
      saida += /^(https?:|mailto:)/i.test(m[5]) ? externo(m[5], m[4] ? trecho(m[4], linha) : esc(m[5])) : esc(m[0]);
    } else if (m[6] !== undefined) saida += `<strong>${trecho(m[6], linha)}</strong>`;
    else if (m[7] !== undefined) saida += `<em>${trecho(m[7], linha)}</em>`;
    else saida += externo(m[8], esc(m[8]));
  }
  return saida + esc(texto.slice(fim));
}
const externo = (url, html) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${html}</a>`;

const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
function blocos(linhas) {
  let html = '';
  for (let i = 0; i < linhas.length; ) {
    const { texto, n } = linhas[i];
    let m;
    if (!texto.trim()) { i++; continue; }
    const cerca = cercaDe(texto);
    if (cerca) {
      let f = i + 1;
      while (f < linhas.length && !fecha(linhas[f].texto, cerca)) f++;
      if (f === linhas.length) formato(contexto.arq, n, 'bloco de código sem fechamento');
      const dentro = linhas.slice(i + 1, f);
      const tipo = texto.trim().slice(cerca.length).trim() === 'mermaid' ? dentro.find((l) => l.texto.trim())?.texto.trim() : null;
      if (tipo === null) html += `<pre><code>${esc(dentro.map((l) => l.texto).join('\n'))}</code></pre>`;
      else if (renderizando && contexto.tipo === 'pagina') formato(contexto.arq, n, 'o diagrama precisa começar numa linha só dele, fora de citação');
      else if (contexto.tipo !== 'pagina') formato(contexto.arq, n, 'diagrama só é aceito dentro de paginas/');
      else if (tipo === 'sequenceDiagram') html += lerSequencia(dentro.slice(dentro.findIndex((l) => l.texto.trim())), contexto);
      else if (tipo === 'erDiagram') html += lerEr(dentro.slice(dentro.findIndex((l) => l.texto.trim())), contexto);
      else formato(contexto.arq, n, `diagrama "${tipo ?? ''}" não suportado, esperado sequenceDiagram ou erDiagram`);
      i = f + 1;
    } else if ((m = texto.match(/^(#{1,6})\s+(.*)$/))) {
      html += `<h${m[1].length}>${trecho(m[2], n)}</h${m[1].length}>`;
      i++;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(texto)) { html += '<hr>'; i++; }
    else if (texto.includes('|') && ehSeparador(linhas[i + 1]?.texto)) {
      const linha = (l, tag) => `<tr>${celulas(l.texto).map((c) => `<${tag}>${trecho(c, l.n)}</${tag}>`).join('')}</tr>`;
      let f = i + 2;
      while (linhas[f]?.texto.includes('|') && linhas[f].texto.trim()) f++;
      html += `<table><thead>${linha(linhas[i], 'th')}</thead><tbody>${linhas.slice(i + 2, f).map((l) => linha(l, 'td')).join('')}</tbody></table>`;
      i = f;
    } else if (ITEM.test(texto)) {
      const f = fimDaLista(linhas, i);
      html += lista(linhas.slice(i, f));
      i = f;
    } else if (/^\s*>/.test(texto)) {
      let f = i;
      while (f < linhas.length && /^\s*>/.test(linhas[f].texto)) f++;
      html += `<blockquote>${blocos(linhas.slice(i, f).map((l) => ({ ...l, texto: l.texto.replace(/^\s*>\s?/, '') })))}</blockquote>`;
      i = f;
    } else {
      let f = i + 1;
      while (linhas[f]?.texto.trim() && !cercaDe(linhas[f].texto) && !/^#{1,6}\s|^\s*>/.test(linhas[f].texto) && !ITEM.test(linhas[f].texto) && !ehSeparador(linhas[f + 1]?.texto)) f++;
      html += `<p>${paragrafo(linhas.slice(i, f))}</p>`;
      i = f;
    }
  }
  return html;
}
// Junta as linhas para o negrito poder atravessar a quebra, mas aponta o erro na linha da referência.
function paragrafo(linhas) {
  const texto = linhas.map((l) => l.texto.trim()).join('\n');
  const semCodigo = texto.replace(/(`+).+?\1/g, (c) => ' '.repeat(c.length));
  for (const r of semCodigo.matchAll(/\[\[([^\]]+)\]\]/g)) {
    const ref = r[1].trim().replace(/\s+/g, ' ');
    if (!publico(ref)) referencia(contexto.arq, linhas[semCodigo.slice(0, r.index).split('\n').length - 1].n, `referência inexistente: ${ref}`);
  }
  const antes = errosReferencia.length;
  const html = trecho(texto, linhas[0].n);
  errosReferencia.length = antes;
  return html;
}
const recuoDe = (l) => l.match(/^\s*/)[0].length;
// A lista segue por itens do mesmo nível e por linhas recuadas, mesmo com linha em branco no meio.
function fimDaLista(linhas, i) {
  const recuo = recuoDe(linhas[i].texto), numerada = /\d/.test(linhas[i].texto.match(ITEM)[2]);
  let f = i + 1, cerca = andarCerca(null, linhas[i].texto), branco = false;
  for (let j = i + 1; j < linhas.length; j++) {
    const { texto } = linhas[j];
    if (cerca) { cerca = andarCerca(cerca, texto); f = j + 1; continue; }
    if (!texto.trim()) { branco = true; continue; }
    const m = texto.match(ITEM), irmao = m && m[1].length <= recuo && /\d/.test(m[2]) === numerada;
    if (!irmao && recuoDe(texto) <= recuo && (branco || m || cercaDe(texto) || /^#{1,6}\s|^\s*>/.test(texto))) break;
    cerca = andarCerca(null, texto);
    branco = false;
    f = j + 1;
  }
  return f;
}
function lista(linhas) {
  const recuo = recuoDe(linhas[0].texto), itens = [];
  let cerca = null;
  for (const l of linhas) {
    const m = !cerca && l.texto.match(ITEM);
    if (m && m[1].length <= recuo) itens.push([{ ...l, texto: m[3] }]);
    else itens.at(-1).push(l);
    cerca = andarCerca(cerca, l.texto);
  }
  const numero = linhas[0].texto.match(ITEM)[2].match(/\d+/)?.[0];
  const corpo = itens.map(([primeira, ...resto]) => {
    const menor = Math.min(...resto.filter((l) => l.texto.trim()).map((l) => recuoDe(l.texto)));
    const html = blocos([primeira, ...resto.map((l) => ({ ...l, texto: l.texto.slice(menor) }))]);
    return `<li>${html.replace(/^<p>([^]*?)<\/p>/, '$1')}</li>`;
  }).join('');
  return numero ? `<ol${numero === '1' ? '' : ` start="${Number(numero)}"`}>${corpo}</ol>` : `<ul>${corpo}</ul>`;
}

// Os diagramas criam nós (fluxo, mensagem) que outros textos citam. Por isso as páginas passam
// primeiro só pelos diagramas; a renderização de verdade vem depois, com o grafo completo.
for (const pagina of [...nos.values()].filter((n) => n.tipo === 'pagina')) {
  const saida = [];
  for (let i = 0; i < pagina.corpo.length; i++) {
    const l = pagina.corpo[i];
    const cerca = andarCerca(null, l.texto);
    if (!cerca) { saida.push(l); continue; }
    let f = i + 1;
    while (f < pagina.corpo.length && !fecha(pagina.corpo[f].texto, cerca)) f++;
    const bloco = pagina.corpo.slice(i, f + 1);
    if (l.texto.trim().slice(cerca.length).trim() === 'mermaid') {
      contexto = pagina;
      saida.push({ texto: '', n: l.n }, { html: blocos(bloco), texto: '', n: l.n });
    } else saida.push(...bloco);
    i = f;
  }
  pagina.corpoTodo = pagina.corpo;
  pagina.corpo = saida;
}

const md = (linhas) => (linhas ?? []).map((l) => l.texto).join('\n').trim();
function renderizar(no) {
  contexto = no;
  no.md = md(no.corpoTodo ?? no.corpo);
  if (no.tipo === 'mensagem' || no.tipo === 'ator') no.html = no.corpo.map((l) => `<p>${trecho(l.texto, l.n)}</p>`).join('');
  else if (no.tipo === 'coluna') no.html = no.md && `<p>${trecho(no.corpo[0].texto, no.linha)}</p>`;
  else {
    let html = '', parte = [];
    for (const l of no.corpo ?? []) {
      if (l.html === undefined) { parte.push(l); continue; }
      html += blocos(parte) + l.html;
      parte = [];
    }
    no.html = html + blocos(parte);
  }
  for (const p of no.passos ?? []) { p.html = trecho(p.texto, p.n); delete p.texto; delete p.n; }
}
renderizando = true;
for (const no of nos.values()) renderizar(no);
contexto = { id: '', arq: 'doc.md', tipo: 'doc' };
doc.html = blocos(doc.descricao);
doc.descricao = md(doc.descricao);

// ---------- ligações ----------
const ligacoes = [];
const vistas = new Set();
const pares = new Set();
const par = (a, b) => [a, b].sort().join('\n');
for (const p of pendentes) {
  const alvo = publico(p.ref);
  if (!alvo) { referencia(p.arq, p.linha, `referência inexistente: ${p.ref}`); continue; }
  if (!p.aceita.includes(alvo.tipo)) { referencia(p.arq, p.linha, `referência a ${alvo.tipo} onde se espera ${p.aceita.join(', ')}: ${p.ref}`); continue; }
  const chave = `${p.de}\n${alvo.id}\n${p.tipo}`;
  if (vistas.has(chave)) continue;
  vistas.add(chave);
  pares.add(par(p.de, alvo.id));
  ligacoes.push({ de: p.de, para: alvo.id, tipo: p.tipo });
}
pararSeHouver(errosFormato, 3);
pararSeHouver(errosReferencia, 2);

const contem = (a, b) => { for (let n = nos.get(b); n; n = nos.get(n.pai)) if (n.id === a) return true; return false; };
for (const { de, para } of mencoes) {
  const chave = `${de}\n${para}\nmenciona`;
  if (!de || contem(de, para) || contem(para, de) || pares.has(par(de, para)) || vistas.has(chave)) continue;
  vistas.add(chave);
  ligacoes.push({ de, para, tipo: 'menciona' });
}

// ---------- saída ----------
const dados = {
  doc,
  layout,
  ligacoes,
  nos: [...nos.values()].map(({ corpo, corpoTodo, arq, linha, interno, ...resto }) => resto),
};
const embutir = (nome) => readFileSync(join(AQUI, nome), 'utf8').replace(/\r\n?/g, '\n');
const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.titulo)} · canvas de decisões</title>
<style>
${embutir('visualizador.css')}</style>
</head>
<body>
<script type="application/json" id="dados">${JSON.stringify(dados).replace(/</g, '\\u003c')}</script>
<script>
${embutir('visualizador.js')}</script>
</body>
</html>
`;
const destino = join(pasta, 'canvas.html');
const temporario = `${destino}.tmp`;
try {
  writeFileSync(temporario, html);
  renameSync(temporario, destino);
} catch (e) {
  rmSync(temporario, { force: true });
  process.stderr.write(`não foi possível gravar ${destino}: ${e.message}\n`);
  process.exit(1);
}
process.stdout.write(destino + '\n');
