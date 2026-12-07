# Reembolso
tipo: processo
envolve: Reembolso, @caio

O que acontece quando alguém desiste depois de pagar.

1. Caio abre a matrícula e informa o motivo.
2. O sistema pede a devolução.
3. A matrícula só é cancelada quando a devolução é confirmada.

```mermaid
sequenceDiagram
  %% fluxo: pedido-reembolso · Pedido de reembolso
  actor S as Secretaria
  participant R as Reembolso
  participant P as AuroraPay
  participant M as Matricula
  S->>R: pede com motivo
  loop até 3 tentativas
    R->>P: devolve o valor
  end
  P-->>R: devolução confirmada
  R->>M: cancela
  %% id: cancela
  %% nota: A vaga volta para `Turma.vagas` na mesma transação.
```
