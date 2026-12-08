# Formato dos arquivos

Vale para todos:

- O título do item leva o ID, um ponto médio com espaços e o nome: `### D-13 · Nome`.
- Logo abaixo vêm as linhas `chave: valor`, depois uma linha em branco e o texto em Markdown.
- Um campo com várias referências separa por vírgula: `cobre: Customer.tax_id, pagina:kiwify`.
- O título é texto simples: `[[...]]` e crases nele não viram ligação.
- Dentro de um bloco de código, recue títulos que pareçam item (`## ...` seguido de `status:`). Sem
  recuo, o script entende que o bloco ficou aberto e acusa a linha.
- Não há texto solto fora de um item, só o título `# ...` do arquivo.

## IDs e referências

| Item | ID | Onde nasce |
| --- | --- | --- |
| critério | `CA-07` | `criterios.md` |
| decisão | `D-13` | `decisoes.md` |
| ponto em aberto | `A-02` | `em-aberto.md` |
| mudança | `M-04` | `historico.md` |
| persona | `@rafael` | `personas.md` |
| tabela e coluna | `Customer` e `Customer.tax_id` | `modelo.md` |
| página | `pagina:kiwify` | nome do arquivo `paginas/kiwify.md` |
| fluxo | `fluxo:ingestao` | `%% fluxo:` no diagrama |
| mensagem | `fluxo:ingestao#upsert` | `%% id:` no diagrama |

No texto, `[[D-13]]` é uma ligação obrigatória: se o item não existe, o script falha. Um ID entre
crases também vira ligação; qualquer outro texto entre crases é só código.

## doc.md

```
# Billing (nome do projeto)
modulo: Billing

Uma ou duas frases sobre o doc. Aparecem no topo do canvas.
```

`modulo` é opcional e começa a trilha de navegação.

## criterios.md

```
## Cenário 1 · Rafael paga duas vezes

### CA-07 · Aviso repetido não cria outro pedido
persona: @rafael
status: proposto
cobre: Order.provider_id, fluxo:ingestao#upsert

Dado: um pedido já pago
Quando: o mesmo aviso chega de novo
Então: nada muda e a resposta é 200
```

`status`: `proposto` ou `aprovado`. `persona` e `cobre` são opcionais. Cada passo ocupa uma linha.

## personas.md

```
## @rafael · Rafael
papel: Comprador que pagou duas vezes
envolve: Order, fluxo:reembolso

Quem é e o que quer. Pode ter títulos ### e listas.
```

## decisoes.md e em-aberto.md

O grupo `## ...` é o componente: uma tabela ou uma página.

```
## Customer

### D-13 · Documento é guardado cifrado
origem: revisao

Texto da decisão, com o motivo.
```

```
## pagina:kiwify

### A-02 · Quem recebe o aviso de falha
status: aberto

O que falta decidir e o que depende disso.
```

`origem`: `doc`, `conversa` ou `revisao`. `status` do ponto em aberto: `aberto` (conta no selo
amarelo), `depois` (pode esperar) ou `fechado`.

## modelo.md

```
## Customer · billing_customers
estado: nova

O que a tabela representa.

| coluna | tipo | chave | nota |
| --- | --- | --- | --- |
| id | ulid | PK | |
| account_id | ulid | FK Account.id | |
| tax_id | string | | Só dígitos. |

### Quem usa

- **Admin**: consulta.
```

`estado`: `nova`, `alterada` ou `existente`. A chave fica vazia ou é `PK`, `FK Tabela.coluna` ou
`PK, FK Tabela.coluna`. Tabela de outro módulo que recebe FK também entra, com `estado: existente`.
O nome físico depois do `·` é opcional. Nomes aceitam `Order::Item` e `schema.tabela`.

## historico.md

```
### M-04 · Endereço virou coluna
data: 2026-11-26
altera: Customer, pagina:kiwify

O que mudou no doc e por quê.
```

## paginas/<slug>.md

```
# Kiwify
tipo: integracao
envolve: Order, @rafael

Texto livre: títulos, listas, tabelas, blocos de código e links.
```

| `tipo` | Para quê |
| --- | --- |
| `integracao` | um provedor ou módulo de fora: eventos, payloads, campo a campo |
| `interface` | o que o módulo expõe: endpoints, métodos, eventos, contratos |
| `processo` | um fluxo de negócio do começo ao fim |
| `dominio` | visão das entidades e ADRs |

Imagem não é embutida: vira link.

### Diagrama de sequência

Bloco `mermaid` com um subconjunto da sintaxe, que continua aparecendo no GitHub:

````
```mermaid
sequenceDiagram
  %% fluxo: ingestao · Ingestão de avisos
  participant K as Kiwify
  %% nota: Nota do ator. Aceita `código` e [[D-13]].
  participant C as Controller
  K->>C: POST payload
  %% nota: Nota da mensagem acima.
  alt já existe
    C-->>K: 200
  else novo
    C->>C: grava
    %% id: upsert
  end
```
````

- Aceita `participant`, `actor`, `->>`, `-->>`, `alt`, `else`, `opt`, `loop`, `end` e `autonumber`.
- O apelido do ator usa letras, números e hífen. Nome com espaço ou `::` vai depois de `as`:
  `participant O as Billing::Order`.
- O bloco começa numa linha só dele, fora de citação e sem marcador de lista na frente.
- `%% fluxo: id · Título` é obrigatório.
- `%% id:` e `%% nota:` valem para a linha de cima. Só mensagem com `%% id:` pode ser citada.

### Visão do domínio

````
```mermaid
erDiagram
  Customer ||--o{ Order : faz
  Order ||--|{ "Order::Item" : contem
```
````

Só relações, sem colunas. Nome com `::` vai entre aspas. Entidade com o nome de uma tabela do
`modelo.md` fica clicável.

## layout.json

Copie do canvas com o comando "Copiar layout". Não escreva à mão.
