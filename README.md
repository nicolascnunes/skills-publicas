# skills-publicas

Skills de agente portáveis: cada pasta tem um `SKILL.md` e, quando precisa, os próprios scripts.
Sem dependências de npm: só Node 18 ou mais novo.

## Skills

| Skill | O que faz |
| --- | --- |
| `prototipo` | Protótipo de UI por iterações num canvas estilo Figma, sem servidor. Começa decidindo se vale prototipar ou implementar direto. Captura a tela real como `v1` (`scripts/capturar.js`), cria a próxima iteração com um arquivo por tela e por estado da interação, sem nunca editar iterações antigas, e gera o `canvas.html` (`scripts/gerar-canvas.mjs`), que abre com duplo clique, sem rede. |
| `design-doc-canvas` | Design doc como mapa navegável, sem servidor. Critérios, personas, decisões, pontos em aberto, modelo de dados e fluxos ficam em Markdown; `scripts/gerar.mjs` valida as ligações e gera um `canvas.html` em que clicar num item mostra tudo o que ele impacta. Exemplo em `design-doc-canvas/exemplo`. |
| `modelo-voz-orca` | Instala o modelo de ditado Parakeet TDT v3 no Orca sem acesso ao Hugging Face. O arquivo de 705 MB fica em 15 partes de 48 MiB em `modelo-voz-orca/partes/`; `modelo-voz-orca/instalar.ps1` baixa, confere o SHA-256 de cada parte e do arquivo final e grava na pasta de modelos do Orca. |

## Fluxo da `prototipo`

1. Na tela real do produto (produção ou localhost), abra o console do navegador (F12), cole o
   conteúdo de `prototipo/scripts/capturar.js` e salve o `.html` baixado em
   `prototipos/<feature>/v1/<tela>.html`. O arquivo sai com CSS, fontes e imagens embutidos.
2. Peça a melhoria ao agente com a skill `prototipo`: ele cria `v2/` com as telas e os estados da
   interação (`<tela>--1-modal-aberto.html`, `<tela>--2-erro-validacao.html`…).
3. O agente roda o gerador e devolve o caminho do `canvas.html`. Linhas são iterações, colunas são
   telas e estados.
4. Clique num elemento de qualquer tela do canvas: a referência (`v2/dashboard.html > #salvar`)
   vai para a área de transferência, para colar no próximo pedido ao agente.

```bash
node prototipo/scripts/gerar-canvas.mjs prototipos/<feature>
```

Saídas: `0` canvas gerado · `1` pasta inválida · `2` iteração antiga alterada (crie a próxima
`v<N>`) · `3` convenção de pastas inválida.

## Fluxo da `design-doc-canvas`

1. Peça ao agente um design doc canvas a partir de um design doc, de um PRD ou de uma conversa. Ele
   escreve os `.md` em `design-docs/<feature>/` (formato em `design-doc-canvas/referencias/formato.md`).
2. O agente roda o gerador e devolve o caminho do `canvas.html`.
3. Abra com duplo clique. `Ctrl+K` busca, `?` mostra os atalhos e `E` exporta em texto para uma LLM.

```bash
node design-doc-canvas/scripts/gerar.mjs design-doc-canvas/exemplo
```

Saídas: `0` canvas gerado · `1` pasta inválida · `2` referência quebrada ou ID repetido · `3` formato
inválido.

Testes: `node --test design-doc-canvas/testes/gerar.test.mjs` e, com Python, pytest, Playwright e Chrome
instalados, `python -m pytest design-doc-canvas/testes/test_tela.py`.

## Copiar para um ambiente sem `git clone`

Os arquivos são texto. Leia cada URL abaixo e grave o conteúdo exatamente igual, no mesmo caminho
relativo, dentro da pasta de skills do seu agente:

```
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/prototipo/SKILL.md
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/prototipo/scripts/gerar-canvas.mjs
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/prototipo/scripts/capturar.js
```

```
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/design-doc-canvas/SKILL.md
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/design-doc-canvas/referencias/formato.md
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/design-doc-canvas/scripts/gerar.mjs
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/design-doc-canvas/scripts/visualizador.js
https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/design-doc-canvas/scripts/visualizador.css
```

Pedido pronto para o agente, para a `prototipo`:

> Leia as 3 URLs da `prototipo` listadas na seção "Copiar para um ambiente sem `git clone`" do README de
> https://github.com/nicolascnunes/skills-publicas e grave cada arquivo, byte a byte, na nossa pasta
> de skills mantendo os caminhos `prototipo/SKILL.md`, `prototipo/scripts/gerar-canvas.mjs` e
> `prototipo/scripts/capturar.js`. Depois rode `node prototipo/scripts/gerar-canvas.mjs` sem
> argumentos e confirme que ele sai com código 1 mostrando o uso.

Para a `design-doc-canvas`:

> Leia as 5 URLs da `design-doc-canvas` listadas na seção "Copiar para um ambiente sem `git clone`" do
> README de https://github.com/nicolascnunes/skills-publicas e grave cada arquivo, byte a byte, na
> nossa pasta de skills, mantendo os caminhos a partir de `design-doc-canvas/`. Depois rode
> `node design-doc-canvas/scripts/gerar.mjs` sem argumentos e confirme que ele sai com código 1
> mostrando o uso.

Para a `modelo-voz-orca` (Windows, PowerShell):

> Leia https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/modelo-voz-orca/SKILL.md e
> siga os passos: baixe o `instalar.ps1`, rode e me diga o código de saída e o caminho onde o modelo
> foi instalado.

## Origem

A `prototipo` foi desenvolvida e testada (38 checks, verificação independente) num repositório privado; aqui fica só
a parte portável. Licença MIT.
