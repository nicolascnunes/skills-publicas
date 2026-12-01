---
name: prototipo-tela
description: Cria a próxima iteração de um protótipo de UI como arquivos HTML numa pasta vN, a partir das telas da iteração anterior, para comparar no canvas. Use quando o usuário pedir uma melhoria de tela (mudar botão, criar ação, ajustar layout) em modo protótipo, ou disser "prototipo-tela", "nova iteração", "v2 da tela". Não use para editar o código real do produto nem para gerar o canvas (isso é a skill prototipo-canvas).
---

# prototipo-tela

Você escreve telas de protótipo. Quem monta o canvas é o script `gerar-canvas.mjs`, nunca você.

## Antes: protótipo ou implementação direta?

Um protótipo fiel custa quase o mesmo que implementar o front-end: para ficar igual ao produto,
você precisa ler o código-fonte dos componentes, que é o mesmo conhecimento de que a implementação
precisa. Por isso o protótipo não é etapa obrigatória. Faça protótipo **só** quando pelo menos um
destes valer:

1. **A solução ainda está em aberto**: há alternativas de layout ou de fluxo para comparar (v2, v3,
   v4 custam três cópias de HTML; três implementações custam três branches).
2. **O backend ou o modelo de dados ainda não existem**: fluxo novo que exigiria endpoint, tabela ou
   integração; o protótipo valida a experiência antes de pagar o backend.
3. **Alguém precisa aprovar antes** (PO, designer, negócio) e mudar depois de implementado sai caro.
4. **Subir o produto localmente é caro** (login corporativo, dados, integrações); a captura da
   produção dá dados reais sem ambiente.

Fora desses casos, em especial numa mudança pequena que reaproveita componentes existentes e cuja
forma já está decidida, **não prototipe**: diga isso ao usuário, siga para o plano e a
implementação, e valide em localhost. O canvas continua útil depois, como revisão: `capturar.js`
na produção vira a `v1`, `capturar.js` no localhost já implementado (com os estados da interação)
vira a `v2`, e o `gerar-canvas.mjs` mostra o antes e depois para quem aprova.

## Estrutura

```
prototipos/<feature>/
  v1/<tela>.html     ← tela atual (capturada da produção com prototipo-canvas/scripts/capturar.js)
  v2/<tela>.html     ← primeira proposta
  notas.json         ← {"v2": "o que mudou e por quê"}
  canvas.html        ← gerado pelo script, não edite
  canvas.lock.json   ← gerado pelo script, não edite
```

## Regras

1. **Nunca edite uma iteração que não seja a última.** Para qualquer pedido de mudança, crie
   `v<N+1>/`. A única exceção: corrigir a iteração que você acabou de criar, antes de o usuário
   pedir outra rodada. O script recusa (exit 2) quando uma iteração antiga muda.
2. **Copie e edite.** Comece de `v<N>/<tela>.html` (o mais recente que existe para aquela tela,
   procurando de trás para frente) e altere só o que o pedido exige. Não reescreva a tela do zero:
   o valor está em comparar a mesma tela com uma diferença.
3. **Só as telas que mudam.** Uma tela sem alteração nesta rodada não entra em `v<N+1>/`; o
   canvas mostra "sem mudança nesta iteração".
4. **Tela autocontida.** Nada de arquivo externo, CDN, fonte remota ou caminho relativo: o
   canvas abre por `file://` sem rede. CSS vai em `<style>`, imagem em `data:` URI.
5. **Nome da tela = nome do arquivo**, em minúsculas com hífen (`dashboard.html`,
   `detalhe-pedido.html`). Tela nova numa iteração ganha um nome novo e vira coluna nova.
6. **Um arquivo por estado da interação.** Toda interação nova ou alterada (botão que abre modal,
   formulário, menu, confirmação) vira um frame por estado, como no Figma, nomeado
   `<tela>--<n>-<estado>.html`, com `n` na ordem do fluxo: `dashboard--1-modal-aberto.html`,
   `dashboard--2-erro-validacao.html`, `dashboard--3-salvando.html`. Cubra no mínimo: o estado
   aberto, o erro de validação, o carregando/salvando e o resultado, quando existirem. Cada estado
   é a tela inteira (copiada da tela base desta iteração) com aquele estado aplicado, para ficar
   lado a lado no canvas. Reaproveite o markup e o CSS do componente que já existe no código-fonte
   (o modal, o formulário, a mensagem de erro reais), em vez de inventar um novo; se o componente
   não existe, deixe isso explícito em `notas.json`.
7. **Registre o porquê** em `notas.json`, chave `v<N+1>`, uma ou duas frases: o que mudou e o
   pedido que originou. Mantenha o JSON válido.
8. Referência colada pelo usuário no formato `v2/dashboard.html > #reserve-modal-save` aponta o
   elemento exato: localize por esse seletor no arquivo da iteração citada.

## Ao terminar

Rode a skill `prototipo-canvas` (ou `node <pasta-da-skill-prototipo-canvas>/scripts/gerar-canvas.mjs prototipos/<feature>`) e
devolva ao usuário o caminho do `canvas.html` e uma linha com o que mudou nesta iteração.
