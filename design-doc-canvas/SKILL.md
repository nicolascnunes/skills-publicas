---
name: design-doc-canvas
description: Design doc como mapa navegável (design doc canvas), sem servidor. Guarda critérios de aceite, personas, decisões, pontos em aberto, modelo de dados, integrações e fluxos em Markdown, e gera um canvas.html em que clicar num item mostra tudo o que ele impacta. Use quando o usuário pedir "design doc canvas", "canvas de decisões", "canvas do design doc", "mapa de decisões", "ver o impacto desta decisão", ou quiser transformar um design doc grande em mapa. Não use para protótipo de telas (isso é a skill prototipo) nem para design doc pequeno.
---

# design-doc-canvas

Você escreve os `.md`; quem monta o `canvas.html` é `scripts/gerar.mjs`, nunca você. O script só
precisa de Node 18 ou mais novo, sem `npm install`. O canvas abre com duplo clique e não acessa a rede.

## Quando não usar

O canvas compensa quando há muitas decisões que se cruzam. Se a feature tem até umas dez decisões e
uma ou duas tabelas, diga isso ao usuário e escreva um design doc comum. Para comparar telas, use a
skill `prototipo`.

## Estrutura

```
design-docs/<feature>/
  doc.md              ← obrigatório: título, módulo e descrição
  criterios.md        ← critérios de aceite por cenário (CA-01)
  personas.md         ← quem é afetado (@rafael)
  decisoes.md         ← decisões por componente (D-01)
  em-aberto.md        ← o que falta decidir, por componente (A-01)
  modelo.md           ← tabelas e colunas (Customer, Customer.tax_id)
  historico.md        ← mudanças no próprio doc (M-01)
  paginas/<slug>.md   ← integração, interface, processo ou domínio, com diagramas
  layout.json         ← opcional: posição dos frames, copiada do canvas
  canvas.html         ← gerado, não edite; ponha no .gitignore
```

**Leia `referencias/formato.md` antes de escrever o primeiro arquivo.** O formato é estrito: o
script recusa o que foge dele e aponta a linha.

## Passo 1: escrever os arquivos

1. Parta do que existe: um design doc, um PRD, uma conversa, o código. Não invente decisão. O que a
   fonte não responde vira item em `em-aberto.md`.
2. Crie só os arquivos que têm conteúdo.
3. **Nunca renumere nem reutilize um ID.** Item novo recebe o próximo número. Item que deixou de
   valer fica no lugar, com a explicação no texto.
4. Toda decisão e todo ponto em aberto pertencem a um componente: uma tabela (`## Customer`) ou uma
   página (`## pagina:kiwify`). Assunto sem tabela vira uma página.
5. Ligue os itens. Em campo (`cobre:`, `persona:`, `envolve:`, `altera:`) quando a relação é forte;
   no texto, com `[[D-13]]` ou com o ID entre crases, quando é só menção.
6. **Anonimize qualquer payload real antes de gravar**: nome, documento, e-mail, telefone, endereço,
   token e valor. O `canvas.html` circula como arquivo, e quem tem o arquivo lê tudo.

## Passo 2: gerar

```bash
node <pasta-desta-skill>/scripts/gerar.mjs design-docs/<feature>
```

| Código | Significa | O que fazer |
| --- | --- | --- |
| 0 | `canvas.html` gerado; a saída é o caminho dele | devolva o caminho ao usuário com uma linha do que mudou |
| 1 | pasta inválida ou sem `doc.md` | corrija o caminho |
| 2 | referência a item que não existe, ou ID repetido | corrija a linha apontada; não apague a ligação só para passar |
| 3 | formato inválido | corrija a linha apontada seguindo `referencias/formato.md` |

Com código diferente de 0, o `canvas.html` anterior continua como estava.

## Passo 3: decidir e atualizar

- Quando o usuário decide um ponto em aberto, mude o item para `status: fechado`, escreva a decisão
  em `decisoes.md`, registre a mudança em `historico.md` e gere de novo.
- O que pode esperar vira `status: depois`: sai do selo amarelo e continua visível.
- O doc está pronto para virar tarefas quando nenhum componente tem selo amarelo. O botão Exportar
  (`E`) entrega o texto do doc inteiro, ou só do item selecionado com os vizinhos.
- Se o usuário arrastou os frames e quer a mesma posição para todos, peça que ele use o comando
  "Copiar layout" (`Ctrl+K`) e salve o conteúdo em `layout.json`.
