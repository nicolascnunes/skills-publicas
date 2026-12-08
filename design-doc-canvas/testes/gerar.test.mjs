// Provas do gerador pelo comando real. node --test design-doc-canvas/testes/gerar.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..');
const GERAR = join(SKILL, 'scripts', 'gerar.mjs');
const EXEMPLO = join(SKILL, 'exemplo');
const base = mkdtempSync(join(tmpdir(), 'design-doc-canvas-'));
after(() => rmSync(base, { recursive: true, force: true }));

let serie = 0;
function doc(arquivos) {
  const pasta = join(base, String(++serie));
  mkdirSync(join(pasta, 'paginas'), { recursive: true });
  for (const [nome, texto] of Object.entries(arquivos)) writeFileSync(join(pasta, nome), texto);
  return pasta;
}
const gerar = (...args) => {
  const r = spawnSync(process.execPath, [GERAR, ...args], { encoding: 'utf8' });
  return { codigo: r.status, out: r.stdout, err: r.stderr };
};
const html = (pasta) => readFileSync(join(pasta, 'canvas.html'), 'utf8');
const dados = (pasta) => JSON.parse(html(pasta).match(/id="dados">(.*?)<\/script>/s)[1]);
const no = (d, id) => d.nos.find((n) => n.id === id);

const TABELA = '| coluna | tipo | chave | nota |\n| --- | --- | --- | --- |\n';
const MIN = {
  'doc.md': '# Doc\n\nDescrição.\n',
  'personas.md': '## @ana · Ana\npapel: Cliente\n\nTexto.\n',
  'modelo.md': `## Pedido · pedidos\nestado: nova\n\n${TABELA}| id | uuid | PK | |\n| total | int | | |\n`,
  'criterios.md': '## Cenário 1 · Compra\n\n### CA-01 · Paga\npersona: @ana\nstatus: proposto\ncobre: Pedido.total\n\nDado: a\nQuando: b\nEntão: c\n',
  'decisoes.md': '## Pedido\n\n### D-01 · Decide\norigem: doc\n\nTexto.\n',
  'em-aberto.md': '## Pedido\n\n### A-01 · Dúvida\nstatus: aberto\n\nTexto.\n',
  'historico.md': '### M-01 · Mudou\ndata: 2026-01-31\naltera: Pedido\n\nTexto.\n',
  'paginas/prov.md': '# Provedor\ntipo: integracao\nenvolve: Pedido\n\nTexto.\n\n```mermaid\nsequenceDiagram\n  %% fluxo: ida · Ida\n  A->>B: oi\n  %% id: oi\n```\n',
};

test('C1: doc válido grava o canvas, imprime só o caminho e sai 0', () => {
  const pasta = doc(MIN);
  const r = gerar(pasta);
  assert.equal(r.codigo, 0, r.err);
  assert.equal(r.out, join(pasta, 'canvas.html') + '\n');
  assert.equal(r.err, '');
  assert.ok(existsSync(join(pasta, 'canvas.html')));
});

test('C2: sem pasta, pasta inexistente ou sem doc.md sai 1 com o uso', () => {
  const semDoc = doc({ 'personas.md': MIN['personas.md'] });
  for (const args of [[], [join(base, 'nao-existe')], [semDoc]]) {
    const r = gerar(...args);
    assert.equal(r.codigo, 1);
    assert.match(r.err, /^uso: node gerar\.mjs <pasta-do-doc>/);
    assert.equal(r.out, '');
  }
});

test('C3: cada forma de referência quebrada sai 2 com arquivo:linha', () => {
  const casos = {
    persona: ['criterios.md', '@ana', '@nada', 'criterios.md:4', '@nada'],
    cobre: ['criterios.md', 'Pedido.total', 'Pedido.nada', 'criterios.md:6', 'Pedido.nada'],
    envolve: ['paginas/prov.md', 'envolve: Pedido', 'envolve: Nada', 'paginas/prov.md:3', 'Nada'],
    altera: ['historico.md', 'altera: Pedido', 'altera: Nada', 'historico.md:3', 'Nada'],
    grupo: ['decisoes.md', '## Pedido', '## Nada', 'decisoes.md:1', 'Nada'],
    fk: ['modelo.md', '| total | int | |', '| total | int | FK Nada.id |', 'modelo.md:7', 'Nada.id'],
    colchetes: ['decisoes.md', 'Texto.', 'linha um\nver [[D-99]] aqui', 'decisoes.md:7', 'D-99'],
  };
  assert.equal(Object.keys(casos).length, 7);
  for (const [nome, [arq, de, para, onde, ref]] of Object.entries(casos)) {
    const r = gerar(doc({ ...MIN, [arq]: MIN[arq].replace(de, para) }));
    assert.equal(r.codigo, 2, `${nome}: ${r.err}`);
    assert.equal(r.err, `${onde} referência inexistente: ${ref}\n`, nome);
  }
  for (const antes of ['Ver', '- Ver']) { // referência partida em duas linhas, em parágrafo e em lista
    const r = gerar(doc({ ...MIN, 'decisoes.md': MIN['decisoes.md'].replace('Texto.', `um\n\n${antes} isto e\n  [[Fronteira com\n  o resto]] antes.`) }));
    assert.equal(r.codigo, 2);
    assert.equal(r.err, 'decisoes.md:9 referência inexistente: Fronteira com o resto\n');
  }
  const tipoErrado = gerar(doc({ ...MIN, 'criterios.md': MIN['criterios.md'].replace('@ana', 'Pedido') }));
  assert.equal(tipoErrado.codigo, 2);
  assert.equal(tipoErrado.err, 'criterios.md:4 referência a tabela onde se espera persona: Pedido\n');
  const varias = gerar(doc({ ...MIN, 'historico.md': MIN['historico.md'].replace('altera: Pedido', 'altera: X, Y').replace('Texto.', '[[Z]]') }));
  assert.deepEqual(varias.err.trim().split('\n').sort(), ['X', 'Y'].map((x) => `historico.md:3 referência inexistente: ${x}`).concat('historico.md:5 referência inexistente: Z'));
});

test('C4: ID repetido sai 2 e aponta as duas linhas', () => {
  const r = gerar(doc({ ...MIN, 'decisoes.md': MIN['decisoes.md'] + '\n### D-01 · Outra\norigem: doc\n\nTexto.\n' }));
  assert.equal(r.codigo, 2);
  assert.deepEqual(r.err.trim().split('\n'), ['decisoes.md:3 ID duplicado: D-01', 'decisoes.md:8 ID duplicado: D-01']);
});

test('C5: cada violação de formato sai 3 com arquivo:linha e o esperado', () => {
  const casos = [
    ['título do doc', 'doc.md', '# Doc', 'Doc', 'doc.md:1', '# Nome do doc'],
    ['título de item', 'decisoes.md', 'D-01 · Decide', 'D1 Decide', 'decisoes.md:3', '### D-01 · Título'],
    ['campo desconhecido', 'decisoes.md', 'origem: doc', 'origem: doc\ndono: eu', 'decisoes.md:5', 'esperado: origem'],
    ['campo faltando', 'em-aberto.md', 'status: aberto\n', '', 'em-aberto.md:3', 'falta o campo "status"'],
    ['enum inválido', 'em-aberto.md', 'status: aberto', 'status: talvez', 'em-aberto.md:4', 'esperado: aberto, depois, fechado'],
    ['data inválida', 'historico.md', '2026-01-31', '31/01/2026', 'historico.md:2', 'esperado: 2026-01-31'],
    ['texto colado no campo', 'decisoes.md', 'origem: doc\n', 'origem: doc\nTexto colado\n', 'decisoes.md:5', 'linha em branco'],
    ['passo faltando', 'criterios.md', 'Quando: b\n', '', 'criterios.md:9', 'esperado "Quando: ..."'],
    ['cenário inválido', 'criterios.md', '## Cenário 1 · Compra', '## Compra', 'criterios.md:1', '## Cenário 1 · Título'],
    ['texto fora de item', 'decisoes.md', '## Pedido\n', '## Pedido\nsolto\n', 'decisoes.md:2', '### D-01 · Título'],
    ['modelo sem tabela', 'modelo.md', '| coluna |', '| campo |', 'modelo.md:1', '| coluna | tipo | chave | nota |'],
    ['chave inválida', 'modelo.md', '| uuid | PK |', '| uuid | UK |', 'modelo.md:6', 'PK ou FK'],
    ['diagrama fora do subconjunto', 'paginas/prov.md', 'A->>B: oi', 'A-xB: oi', 'paginas/prov.md:10', 'use participant'],
    ['diagrama sem fluxo', 'paginas/prov.md', '  %% fluxo: ida · Ida\n', '', 'paginas/prov.md:7', '%% fluxo: nome · Título'],
    ['bloco sem end', 'paginas/prov.md', 'A->>B: oi', 'alt x\n  A->>B: oi', 'paginas/prov.md:7', 'sem "end"'],
    ['campo repetido', 'decisoes.md', 'origem: doc', 'origem: doc\norigem: doc', 'decisoes.md:5', 'campo repetido "origem"'],
    ['campo vazio', 'decisoes.md', 'origem: doc', 'origem:', 'decisoes.md:4', 'campo "origem" vazio'],
    ['item fora de grupo', 'decisoes.md', '## Pedido\n', '', 'decisoes.md:2', 'fora de um grupo'],
    ['título de persona', 'personas.md', '@ana · Ana', 'Ana', 'personas.md:1', '## @rafael · Rafael'],
    ['texto fora de bloco', 'personas.md', '## @ana', 'solto\n\n## @ana', 'personas.md:1', 'texto fora de um item'],
    ['título de tabela', 'modelo.md', '## Pedido · pedidos', '## Meu Pedido', 'modelo.md:1', '## Customer · billing_customers'],
    ['%% id fora do lugar', 'paginas/prov.md', '  A->>B: oi\n  %% id: oi', '  %% id: oi\n  A->>B: oi', 'paginas/prov.md:10', 'logo depois de uma mensagem'],
    ['%% nota fora do lugar', 'paginas/prov.md', '  A->>B: oi\n', '  %% nota: x\n  A->>B: oi\n', 'paginas/prov.md:10', 'de uma mensagem ou de um ator'],
    ['erDiagram inválido', 'paginas/prov.md', 'Texto.\n', '```mermaid\nerDiagram\n  A {\n```\n', 'paginas/prov.md:7', 'A ||--o{ B : verbo'],
    ['diagrama não suportado', 'paginas/prov.md', 'sequenceDiagram', 'flowchart TD', 'paginas/prov.md:7', 'esperado sequenceDiagram ou erDiagram'],
    ['diagrama fora de paginas', 'decisoes.md', 'Texto.', '```mermaid\nerDiagram\n```', 'decisoes.md:6', 'só é aceito dentro de paginas/'],
    ['bloco de código aberto', 'decisoes.md', 'Texto.', '```\nx', 'decisoes.md:6', 'sem fechamento'],
    ['título de página', 'paginas/prov.md', '# Provedor\n', '', 'paginas/prov.md:1', '# Nome da página'],
    ['nome de página', 'paginas/Minha_Pagina.md', null, '# X\ntipo: dominio\n', 'paginas/Minha_Pagina.md:1', 'minúsculas com hífen'],
    ['diagrama em citação', 'paginas/prov.md', 'Texto.', '> ```mermaid\n> erDiagram\n> ```', 'paginas/prov.md:5', 'numa linha só dele'],
    ['título engolido por bloco', 'em-aberto.md', 'Texto.', '- ```\n  aberto\n\n### A-02 · Dois\nstatus: aberto\n\n```json\n{}\n```', 'em-aberto.md:9', 'título de item dentro de bloco de código'],
    ['layout inválido', 'layout.json', null, '{"versao":1}', 'layout.json:1', 'Copiar layout'],
  ];
  assert.equal(casos.length, 32);
  for (const [nome, arq, de, para, onde, esperado] of casos) {
    const texto = de === null ? para : MIN[arq].replace(de, para);
    assert.notEqual(texto, MIN[arq], nome);
    const r = gerar(doc({ ...MIN, [arq]: texto }));
    assert.equal(r.codigo, 3, `${nome}: ${r.codigo} ${r.err}`);
    const linha = r.err.split('\n').find((l) => l.startsWith(onde + ' '));
    assert.ok(linha?.includes(esperado), `${nome}: ${r.err}`);
  }
});

test('C6: geração que falha mantém o canvas anterior byte a byte', () => {
  const pasta = doc(MIN);
  gerar(pasta);
  const antes = readFileSync(join(pasta, 'canvas.html'));
  for (const [texto, codigo] of [[MIN['decisoes.md'].replace('Texto.', '[[D-99]]'), 2], [MIN['decisoes.md'].replace('origem: doc', 'origem: x'), 3]]) {
    writeFileSync(join(pasta, 'decisoes.md'), texto);
    assert.equal(gerar(pasta).codigo, codigo);
    assert.ok(antes.equals(readFileSync(join(pasta, 'canvas.html'))));
    assert.ok(!existsSync(join(pasta, 'canvas.html.tmp')));
  }
});

test('C7: cada arquivo opcional pode faltar', () => {
  const tipos = { 'criterios.md': 'criterio', 'personas.md': 'persona', 'decisoes.md': 'decisao', 'em-aberto.md': 'aberto', 'modelo.md': 'tabela', 'historico.md': 'mudanca', 'paginas/prov.md': 'pagina', 'layout.json': null };
  assert.equal(Object.keys(tipos).length, 8);
  const solto = {
    'doc.md': MIN['doc.md'], 'personas.md': MIN['personas.md'], 'modelo.md': MIN['modelo.md'],
    'criterios.md': MIN['criterios.md'].replace('persona: @ana\n', '').replace('cobre: Pedido.total\n', ''),
    'decisoes.md': MIN['decisoes.md'], 'em-aberto.md': MIN['em-aberto.md'], 'historico.md': MIN['historico.md'],
    'paginas/prov.md': MIN['paginas/prov.md'].replace('envolve: Pedido\n', ''), 'layout.json': '{"versao":1,"frames":{"modelo":[10,20]}}',
  };
  for (const [arq, tipo] of Object.entries(tipos)) {
    const arquivos = { ...solto };
    delete arquivos[arq];
    if (arq === 'modelo.md') for (const a of ['decisoes.md', 'em-aberto.md']) arquivos[a] = arquivos[a].replace('## Pedido', '## pagina:prov');
    if (arq === 'modelo.md') arquivos['historico.md'] = arquivos['historico.md'].replace('altera: Pedido', 'altera: pagina:prov');
    const pasta = doc(arquivos);
    const r = gerar(pasta);
    assert.equal(r.codigo, 0, `${arq}: ${r.err}`);
    const d = dados(pasta);
    if (tipo) assert.equal(d.nos.filter((n) => n.tipo === tipo).length, 0, arq);
    else assert.equal(d.layout, null);
  }
  const so = doc({ 'doc.md': MIN['doc.md'] });
  assert.equal(gerar(so).codigo, 0);
  assert.deepEqual(dados(so).nos, []);
});

test('C8: crase igual a um ID cria a ligação menciona', () => {
  const pasta = doc({ ...MIN, 'decisoes.md': MIN['decisoes.md'].replace('Texto.', 'Usa `Pedido.total`.') });
  gerar(pasta);
  assert.deepEqual(dados(pasta).ligacoes.filter((l) => l.tipo === 'menciona'), [{ de: 'D-01', para: 'Pedido.total', tipo: 'menciona' }]);
});

test('C8: bloco de código aberto na linha do item não esconde o que vem depois', () => {
  const lista = '- ```\n  cod\n  ```\n';
  const pasta = doc({ ...MIN,
    'decisoes.md': `## Pedido\n\n### D-01 · Um\norigem: doc\n\n${lista}\n### D-02 · Dois\norigem: doc\n\nUsa \`fluxo:ida\`.\n`,
    'paginas/prov.md': MIN['paginas/prov.md'].replace('Texto.', lista) });
  const r = gerar(pasta);
  assert.equal(r.codigo, 0, r.err);
  const d = dados(pasta);
  assert.deepEqual(d.nos.filter((n) => n.tipo === 'decisao').map((n) => n.id), ['D-01', 'D-02']);
  assert.equal(no(d, 'D-01').html, '<ul><li><pre><code>cod</code></pre></li></ul>');
  assert.ok(d.ligacoes.some((l) => l.de === 'D-02' && l.para === 'fluxo:ida' && l.tipo === 'menciona'));
});

test('C8: três crases que abrem e fecham na mesma linha não abrem bloco', () => {
  for (const linha of ['- ```x``` roda', '```x``` roda']) {
    const pasta = doc({ ...MIN,
      'decisoes.md': `## Pedido\n\n### D-01 · Um\norigem: doc\n\n${linha}\n\n### D-02 · Dois\norigem: doc\n\nUsa \`fluxo:ida\`.\n\n\`\`\`json\n{}\n\`\`\`\n`,
      'paginas/prov.md': MIN['paginas/prov.md'].replace('Texto.', linha) });
    const r = gerar(pasta);
    assert.equal(r.codigo, 0, r.err);
    const d = dados(pasta);
    assert.ok(no(d, 'D-01').html.includes('<code>x</code> roda'));
    assert.ok(no(d, 'D-02').html.endsWith('<pre><code>{}</code></pre>'));
    assert.ok(d.ligacoes.some((l) => l.de === 'D-02' && l.para === 'fluxo:ida'));
  }
});

test('C23: cada tipo de item sobrevive a blocos de código no item anterior', () => {
  // cerca de quatro crases só fecha com quatro ou mais; til não fecha crase
  const codigos = ['- ```\n  a\n  ```', '```x``` b', '````\n```\n## a\n````', '~~~\n```\n~~~', '1. a\n   ```js\n   b\n\n   c\n   ```'];
  const passos = 'Dado: a\nQuando: b\nEntão: c\n\n';
  const pares = {
    'criterios.md': (c) => `## Cenário 1 · X\n\n### CA-01 · A\nstatus: proposto\n\n${passos}${c}\n\n### CA-02 · B\nstatus: proposto\n\n${passos}`,
    'decisoes.md': (c) => `## Pedido\n\n### D-01 · A\norigem: doc\n\n${c}\n\n### D-02 · B\norigem: doc\n`,
    'em-aberto.md': (c) => `## Pedido\n\n### A-01 · A\nstatus: aberto\n\n${c}\n\n### A-02 · B\nstatus: aberto\n`,
    'historico.md': (c) => `### M-01 · A\ndata: 2026-01-31\naltera: Pedido\n\n${c}\n\n### M-02 · B\ndata: 2026-01-31\naltera: Pedido\n`,
    'personas.md': (c) => `## @ana · A\npapel: x\n\n${c}\n\n## @bia · B\npapel: x\n`,
    'modelo.md': (c) => `${MIN['modelo.md']}\n${c}\n\n## Outra\nestado: nova\n\n${TABELA}| id | int | PK | |\n`,
  };
  for (const c of codigos) {
    const pasta = doc({ ...MIN, ...Object.fromEntries(Object.entries(pares).map(([k, f]) => [k, f(c)])) });
    const r = gerar(pasta);
    assert.equal(r.codigo, 0, `${c}: ${r.err}`);
    const ids = dados(pasta).nos.map((n) => n.id);
    for (const id of ['CA-01', 'CA-02', 'D-01', 'D-02', 'A-01', 'A-02', 'M-01', 'M-02', '@ana', '@bia', 'Pedido', 'Outra']) assert.ok(ids.includes(id), `${id} sumiu com ${c}`);
  }
});

test('C9: crase sem ID correspondente é código, sem erro', () => {
  const pasta = doc({ ...MIN, 'decisoes.md': MIN['decisoes.md'].replace('Texto.', 'Roda em `with_lock` e `Pedido.sync`.') });
  const r = gerar(pasta);
  assert.equal(r.codigo, 0, r.err);
  assert.equal(no(dados(pasta), 'D-01').html, '<p>Roda em <code>with_lock</code> e <code>Pedido.sync</code>.</p>');
  assert.equal(dados(pasta).ligacoes.filter((l) => l.tipo === 'menciona').length, 0);
});

test('C10: são exatamente sete tipos de ligação, cada um com sua origem', () => {
  const pasta = doc({ ...MIN,
    'modelo.md': MIN['modelo.md'] + `\n## Item · itens\nestado: nova\n\n${TABELA}| pedido_id | uuid | FK Pedido.id | |\n`,
    'decisoes.md': MIN['decisoes.md'].replace('Texto.', '[[CA-01]]') });
  assert.equal(gerar(pasta).codigo, 0);
  const l = dados(pasta).ligacoes;
  const esperado = { registrado: ['D-01', 'Pedido'], menciona: ['D-01', 'CA-01'], cobre: ['CA-01', 'Pedido.total'], envolve: ['pagina:prov', 'Pedido'], persona: ['CA-01', '@ana'], alterou: ['M-01', 'Pedido'], fk: ['Item.pedido_id', 'Pedido.id'] };
  assert.deepEqual([...new Set(l.map((x) => x.tipo))].sort(), Object.keys(esperado).sort());
  for (const [tipo, [de, para]] of Object.entries(esperado)) assert.ok(l.some((x) => x.tipo === tipo && x.de === de && x.para === para), tipo);
});

test('C11: ligação declarada duas vezes conta uma', () => {
  const pasta = doc({ ...MIN, 'criterios.md': MIN['criterios.md'].replace('cobre: Pedido.total', 'cobre: Pedido.total, `Pedido.total`'), 'decisoes.md': MIN['decisoes.md'].replace('Texto.', '[[A-01]] e `A-01`') });
  assert.equal(gerar(pasta).codigo, 0);
  const l = dados(pasta).ligacoes;
  assert.equal(l.filter((x) => x.tipo === 'cobre').length, 1);
  assert.equal(l.filter((x) => x.tipo === 'menciona').length, 1);
});

test('C12: menciona some quando já há ligação de campo entre os dois', () => {
  const pasta = doc({ ...MIN, 'decisoes.md': MIN['decisoes.md'].replace('Texto.', 'Sobre `Pedido`.'), 'personas.md': MIN['personas.md'].replace('Texto.', 'Ver [[CA-01]].') });
  assert.equal(gerar(pasta).codigo, 0);
  assert.equal(dados(pasta).ligacoes.filter((x) => x.tipo === 'menciona').length, 0);
});

test('C13: LF, CRLF e BOM geram canvas idêntico', () => {
  const variantes = [(t) => t, (t) => t.replace(/\n/g, '\r\n'), (t) => '﻿' + t].map((f) => {
    const pasta = doc(Object.fromEntries(Object.entries(MIN).map(([k, v]) => [k, f(v)])));
    assert.equal(gerar(pasta).codigo, 0);
    return html(pasta);
  });
  assert.equal(variantes[1], variantes[0]);
  assert.equal(variantes[2], variantes[0]);
});

test('C14: o HTML traz a CSP sem rede e nenhum recurso externo', () => {
  const pasta = doc(MIN);
  gerar(pasta);
  const h = html(pasta);
  assert.ok(h.includes(`content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:"`));
  assert.doesNotMatch(h, /<(script|link|img|iframe)[^>]+(src|href)=/i);
  assert.doesNotMatch(h, /@import|url\(/);
});

test('C15: HTML, </script> e javascript: viram texto', () => {
  const pasta = doc({ ...MIN, 'decisoes.md': MIN['decisoes.md'].replace('Texto.', '<img src=x onerror=alert(1)> </script> [x](javascript:alert(1))') });
  assert.equal(gerar(pasta).codigo, 0);
  assert.equal(no(dados(pasta), 'D-01').html, '<p>&lt;img src=x onerror=alert(1)&gt; &lt;/script&gt; [x](javascript:alert(1))</p>');
  assert.equal(html(pasta).match(/<\/script>/g).length, 2);
});

test('C73: os arquivos listados no README bastam, sem npm', () => {
  const readme = readFileSync(join(SKILL, '..', 'README.md'), 'utf8');
  const lista = [...readme.matchAll(/raw\.githubusercontent\.com\/\S+?\/main\/(design-doc-canvas\/\S+)/g)].map((m) => m[1]);
  assert.deepEqual(lista.sort(), ['design-doc-canvas/SKILL.md', 'design-doc-canvas/referencias/formato.md', 'design-doc-canvas/scripts/gerar.mjs', 'design-doc-canvas/scripts/visualizador.css', 'design-doc-canvas/scripts/visualizador.js']);
  const limpa = join(base, 'limpa');
  for (const f of lista) cpSync(join(SKILL, '..', f), join(limpa, f));
  const pasta = doc(MIN);
  const r = spawnSync(process.execPath, [join(limpa, 'design-doc-canvas/scripts/gerar.mjs'), pasta], { encoding: 'utf8', cwd: limpa });
  assert.equal(r.status, 0, r.stderr);
  for (const m of readFileSync(GERAR, 'utf8').matchAll(/^import .* from '(.*)';$/gm)) assert.match(m[1], /^node:/);
});

test('C74: SKILL.md diz quando não usar, o formato, os códigos e a regra dos IDs', () => {
  const s = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
  assert.match(s, /## Quando não usar/);
  for (const a of ['doc.md', 'criterios.md', 'personas.md', 'decisoes.md', 'em-aberto.md', 'modelo.md', 'historico.md', 'paginas/<slug>.md', 'layout.json']) assert.ok(s.includes(a), a);
  for (const c of [0, 1, 2, 3]) assert.match(s, new RegExp(`^\\| ${c} \\|`, 'm'));
  assert.match(s, /[Nn]unca renumere nem reutilize um ID/);
  assert.ok(s.includes('referencias/formato.md'));
});

test('C75: SKILL.md manda anonimizar payload real', () => {
  assert.match(readFileSync(join(SKILL, 'SKILL.md'), 'utf8'), /[Aa]nonimize[^\n]*payload/);
});

test('C76: o exemplo tem todos os tipos de item, de página e de ligação', () => {
  const pasta = join(base, 'exemplo');
  cpSync(EXEMPLO, pasta, { recursive: true });
  const r = gerar(pasta);
  assert.equal(r.codigo, 0, r.err);
  const d = dados(pasta);
  for (const t of ['criterio', 'decisao', 'aberto', 'mudanca', 'persona', 'tabela', 'coluna', 'pagina', 'fluxo', 'mensagem']) assert.ok(d.nos.some((n) => n.tipo === t), t);
  assert.deepEqual([...new Set(d.nos.filter((n) => n.tipo === 'pagina').map((n) => n.tipoPagina))].sort(), ['dominio', 'integracao', 'interface', 'processo']);
  assert.equal(new Set(d.ligacoes.map((l) => l.tipo)).size, 7);
});

test('extra: ator com acento e apelido com as', () => {
  const pasta = doc({ ...MIN, 'paginas/prov.md': MIN['paginas/prov.md'].replace('A->>B: oi', 'participant O as Billing::Order\n  Ação->>O: oi') });
  const r = gerar(pasta);
  assert.equal(r.codigo, 0, r.err);
  assert.deepEqual(no(dados(pasta), 'fluxo:ida').sequencia.atores.map((a) => a.rotulo), ['Billing::Order', 'Ação']);
});

test('extra: os exemplos literais de formato.md são aceitos', () => {
  const f = readFileSync(join(SKILL, 'referencias', 'formato.md'), 'utf8');
  const bloco = (titulo, n = 0) => [...f.slice(f.indexOf(`\n## ${titulo}`)).matchAll(/^```\n([^]*?)^```$/gm)][n][1];
  const seq = f.match(/````\n(```mermaid\nsequenceDiagram[^]*?```)\n````/)[1], er = f.match(/````\n(```mermaid\nerDiagram[^]*?```)\n````/)[1];
  const tab = (id, cols) => `\n## ${id}\nestado: existente\n\n${TABELA}${cols.map((c) => `| ${c} | x | | |\n`).join('')}`;
  const pasta = doc({
    'doc.md': bloco('doc.md'), 'criterios.md': bloco('criterios.md'), 'personas.md': bloco('personas.md'), 'decisoes.md': bloco('decisoes.md'), 'em-aberto.md': bloco('decisoes.md', 1), 'historico.md': bloco('historico.md'),
    'modelo.md': bloco('modelo.md') + tab('Account', ['id']) + tab('Order', ['provider_id']),
    'paginas/kiwify.md': `${bloco('paginas/<slug>.md')}\n${seq}\n`, 'paginas/dominio.md': `# D\ntipo: dominio\n\n${er}\n`,
    'paginas/reembolso.md': '# R\ntipo: processo\n\n```mermaid\nsequenceDiagram\n  %% fluxo: reembolso · R\n  A->>B: x\n```\n',
  });
  const r = gerar(pasta);
  assert.equal(r.codigo, 0, r.err);
});
