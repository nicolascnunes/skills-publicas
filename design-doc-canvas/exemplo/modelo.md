# Modelo de dados

## Aluno · alunos
estado: existente

Pessoa cadastrada na escola. Existe mesmo sem matrícula.

| coluna | tipo | chave | nota |
| --- | --- | --- | --- |
| id | uuid | PK | |
| nome | texto | | |
| email | texto | | Recebe a confirmação e o recibo. |

## Turma · turmas
estado: alterada

| coluna | tipo | chave | nota |
| --- | --- | --- | --- |
| id | uuid | PK | |
| vagas | inteiro | | Nunca fica negativa. |
| preco_centavos | inteiro | | Preço vigente da turma. |

## Matricula · matriculas
estado: nova

Vínculo entre um `Aluno` e uma `Turma`. É o que libera o acesso às aulas.

| coluna | tipo | chave | nota |
| --- | --- | --- | --- |
| id | uuid | PK | |
| aluno_id | uuid | FK Aluno.id | |
| turma_id | uuid | FK Turma.id | |
| status | texto | | `rascunho`, `ativa` ou `cancelada`. |
| preco_centavos | inteiro | | Cópia do preço no momento da matrícula. Ver `D-02`. |
| ativada_em | data e hora | | |

### Quem usa

- **Site**: cria o rascunho.
- **Secretaria**: cancela.
- **Diário de classe**: lê só as matrículas ativas.

### Eventos

- `matricula.ativada`
- `matricula.cancelada`

## Cobranca · cobrancas
estado: nova

Uma tentativa de receber. Uma `Matricula` pode ter várias.

| coluna | tipo | chave | nota |
| --- | --- | --- | --- |
| id | uuid | PK | |
| matricula_id | uuid | FK Matricula.id | |
| id_externo | texto | | Número da cobrança na AuroraPay. Único. |
| status | texto | | `pendente`, `paga`, `recusada` ou `devolvida`. |
| valor_centavos | inteiro | | |
| taxa_centavos | inteiro | | Nulo até a AuroraPay informar. |

## Reembolso · reembolsos
estado: nova

| coluna | tipo | chave | nota |
| --- | --- | --- | --- |
| id | uuid | PK | |
| cobranca_id | uuid | FK Cobranca.id | |
| motivo | texto | | Obrigatório. |
| pedido_por | texto | | Quem da secretaria pediu. |
