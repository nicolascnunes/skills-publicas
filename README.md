# skills-publicas

Skills de agente portáveis: cada pasta tem um `SKILL.md` e, quando precisa, os próprios scripts.
Sem dependências de npm: só Node 18 ou mais novo.

## Skills

| Skill | O que faz |
| --- | --- |
| `prototipo-tela` | Cria a próxima iteração de um protótipo de UI (`prototipos/<feature>/v<N>/<tela>.html`), um arquivo por estado de cada interação, sem nunca editar iterações antigas. Começa decidindo se vale prototipar ou implementar direto. |
| `prototipo-canvas` | Roda `scripts/gerar-canvas.mjs`, que monta um `canvas.html` estilo Figma (linhas = iterações, colunas = telas e estados) que abre com duplo clique, sem servidor nem rede. Traz também `scripts/capturar.js`, para salvar a tela de produção como HTML autocontido. |

## Fluxo

1. Na tela real do produto (produção ou localhost), abra o console do navegador (F12), cole o
   conteúdo de `prototipo-canvas/scripts/capturar.js` e salve o `.html` baixado em
   `prototipos/<feature>/v1/<tela>.html`. O arquivo sai com CSS, fontes e imagens embutidos.
2. Peça a melhoria ao agente com a skill `prototipo-tela`: ele cria `v2/` com as telas e os
   estados da interação (`<tela>--1-modal-aberto.html`, `<tela>--2-erro-validacao.html`…).
3. Rode a skill `prototipo-canvas` (ou o comando abaixo) e abra o `canvas.html`.
4. Clique num elemento de qualquer tela do canvas: a referência (`v2/dashboard.html > #salvar`)
   vai para a área de transferência, para colar no próximo pedido ao agente.

```bash
node prototipo-canvas/scripts/gerar-canvas.mjs prototipos/<feature>
```

Saídas: `0` canvas gerado · `1` pasta inválida · `2` iteração antiga alterada (crie a próxima
`v<N>`) · `3` convenção de pastas inválida.

## Copiar para um ambiente sem `git clone`

Os arquivos são texto. Leia cada URL abaixo e grave o conteúdo exatamente igual, no mesmo caminho
relativo, dentro da pasta de skills do seu agente:

```
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/prototipo-tela/SKILL.md
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/prototipo-canvas/SKILL.md
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/prototipo-canvas/scripts/gerar-canvas.mjs
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/prototipo-canvas/scripts/capturar.js
```

Pedido pronto para o agente:

> Leia as 4 URLs listadas na seção "Copiar para um ambiente sem `git clone`" do README de
> https://github.com/nicolascnunes/skills-publicas e grave cada arquivo, byte a byte, na nossa pasta
> de skills mantendo os caminhos `prototipo-tela/SKILL.md`, `prototipo-canvas/SKILL.md`,
> `prototipo-canvas/scripts/gerar-canvas.mjs` e `prototipo-canvas/scripts/capturar.js`. Depois rode
> `node prototipo-canvas/scripts/gerar-canvas.mjs` sem argumentos e confirme que ele sai com código 1
> mostrando o uso.

## Origem

Desenvolvido e testado (37 checks, verificação independente) num repositório privado; aqui fica só
a parte portável. Licença MIT.
