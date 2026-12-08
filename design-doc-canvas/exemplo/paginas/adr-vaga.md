# ADR: vaga reservada no rascunho
tipo: dominio

Status: proposto

### Contexto

A última vaga de uma turma pode ser disputada por duas pessoas ao mesmo tempo.

### Decisão

`Turma.vagas` diminui quando o rascunho nasce, dentro da mesma transação. Ver [[D-01]].

### Consequência

Um job devolve a vaga de rascunho com mais de 30 minutos.
