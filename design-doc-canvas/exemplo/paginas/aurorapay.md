# AuroraPay
tipo: integracao
envolve: Cobranca, Matricula.status

Provedor de pagamento fictício. Manda um aviso por evento e repete até receber 200.

**Fontes desta página**

- [Documentação dos avisos](https://example.com/aurorapay/avisos), com os eventos:
  - `cobranca_paga`
  - `cobranca_recusada`

## Eventos e o que viram

| Evento | O que muda aqui |
| --- | --- |
| `cobranca_paga` | `Cobranca.status` vira `paga` e a `Matricula` é ativada |
| `cobranca_recusada` | `Cobranca.status` vira `recusada` |

## Exemplo de aviso

Valores fictícios, formato real:

```json
{
  "evento": "cobranca_paga",
  "cobranca": { "id": "aur_0001", "valor": 18000 }
}
```

## Pagamento aprovado

O controlador confere a assinatura antes de ler qualquer campo.

```mermaid
sequenceDiagram
  %% fluxo: pagamento-aprovado · Pagamento aprovado
  participant P as AuroraPay
  %% nota: Repete o aviso por até 3 dias se não receber 200.
  participant C as AvisosController
  participant B as Cobranca
  participant M as Matricula
  P->>C: POST /avisos
  %% nota: O corpo inteiro é guardado. Exemplos na [documentação](https://example.com/aurorapay/avisos).
  C->>C: confere a assinatura
  alt assinatura inválida
    C-->>P: 401
  else assinatura válida
    C->>B: grava pelo número externo
    %% id: grava
    %% nota: O índice único de `Cobranca.id_externo` descarta a repetição. Ver [[D-04]].
    opt primeira vez
      B->>M: ativa
      %% id: ativa
    end
    C-->>P: 200
  end
```
