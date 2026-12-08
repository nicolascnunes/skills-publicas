// Gera um doc com a carga de referência (19 tabelas, 144 decisões, 63 abertos, 144 critérios...).
// Uso: node carga.mjs <pasta> && node ../scripts/gerar.mjs <pasta>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const pasta = process.argv[2];
mkdirSync(join(pasta, 'paginas'), { recursive: true });
const gravar = (nome, texto) => writeFileSync(join(pasta, nome), texto);
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const dd = (i) => String(i + 1).padStart(3, '0');
const FRASE = 'Pedido pago com nota pendente; o financeiro registra o pagamento e o suporte é avisado. ';
const col = (i) => `T${i % 19}.c${(i * 7) % 10}`;
gravar('doc.md', '# Carga de teste\n\nDoc sintético para medir desempenho.\n');
gravar('personas.md', rep(9, (i) => `## @p${i} · Persona ${i}\npapel: Papel\nenvolve: ${rep(4, (j) => (j ? ', ' : '') + col(i * 5 + j))}\n\n${FRASE}\n\n`));
gravar('modelo.md', rep(19, (t) => `## T${t} · tabela_${t}\nestado: nova\n\n| coluna | tipo | chave | nota |\n| --- | --- | --- | --- |\n${rep(10, (c) => `| c${c} | string | ${c === 0 ? 'PK' : c === 1 && t ? `FK T${t - 1}.c0` : ''} | |\n`)}\n`));
gravar('criterios.md', rep(8, (g) => `## Cenário ${g + 1} · Cenário de carga\n\n${rep(18, (k) => { const i = g * 18 + k; return `### CA-${dd(i)} · Critério ${i}\npersona: @p${i % 9}\nstatus: proposto\ncobre: ${col(i)}, ${col(i + 3)}, fluxo:f${i % 13}#m${i % 10}\n\nDado: ${FRASE}\nQuando: algo acontece\nEntão: o estado muda\n\n`; })}`));
gravar('decisoes.md', rep(19, (g) => `## T${g}\n\n${rep(g < 11 ? 8 : 7, (k) => { const i = g * 8 + k; return `### D-${dd(i)} · Decisão ${i}\norigem: doc\n\n${FRASE}Ver \`${col(i + 5)}\`.\n\n`; })}`));
gravar('em-aberto.md', rep(9, (g) => `## T${g * 2}\n\n${rep(7, (k) => { const i = g * 7 + k; return `### A-${dd(i)} · Aberto ${i}\nstatus: aberto\n\n${FRASE}Ver \`${col(i + 2)}\`.\n\n`; })}`));
gravar('historico.md', rep(52, (i) => `### M-${dd(i)} · Mudança ${i}\ndata: 2026-01-01\naltera: T${i % 19}\n\n${FRASE}\n\n`));
for (let p = 0; p < 15; p++) {
  const fluxo = p < 13 ? `\n\`\`\`mermaid\nsequenceDiagram\n  %% fluxo: f${p} · Fluxo ${p}\n${rep(10, (m) => `  A${m % 4}->>A${(m + 1) % 4}: mensagem ${m}\n  %% id: m${m}\n`)}\`\`\`\n` : '';
  gravar(`paginas/p${p}.md`, `# Página ${p}\ntipo: ${['integracao', 'interface', 'processo', 'dominio'][p % 4]}\nenvolve: T${p}\n\n${rep(10, (s) => `## Seção ${s}\n\n${FRASE.repeat(3)}\n\n| campo | vira | regra |\n| --- | --- | --- |\n${rep(10, (k) => `| campo_${k} | ${FRASE} | copia |\n`)}\n`)}${fluxo}`);
}
