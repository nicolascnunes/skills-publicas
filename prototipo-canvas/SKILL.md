---
name: prototipo-canvas
description: Gera o canvas.html (grade de telas × iterações, estilo Figma) de uma pasta de protótipo rodando o script determinístico gerar-canvas.mjs. Use quando o usuário disser "gerar canvas", "atualizar canvas", "prototipo-canvas" ou depois que a skill prototipo-tela criar uma iteração. Não use para escrever ou editar telas.
---

# prototipo-canvas

Esta skill não escreve HTML de tela e não decide nada. Ela só roda o script e relata o resultado.

## Passo único

```bash
node <pasta-da-skill-prototipo-canvas>/scripts/gerar-canvas.mjs prototipos/<feature>
```

Os scripts ficam em `prototipo-canvas/scripts/` (`gerar-canvas.mjs` e `capturar.js`). Só precisa de
Node 18 ou mais novo, sem `npm install`.

## Resultado

| Código | Significa | O que fazer |
| --- | --- | --- |
| 0 | `canvas.html` gerado; a saída é o caminho dele | devolva o caminho ao usuário |
| 1 | pasta não informada ou inexistente | corrija o caminho e rode de novo |
| 2 | uma iteração antiga foi alterada ou teve arquivo apagado | não "conserte" o lock: desfaça a alteração na iteração antiga e coloque a mudança numa iteração nova, depois rode de novo |
| 3 | convenção inválida (sem `v<N>`, subpasta fora do padrão, `notas.json` inválido) | relate a mensagem ao usuário e corrija o que ela aponta |

Nunca edite `canvas.html` nem `canvas.lock.json` à mão.
