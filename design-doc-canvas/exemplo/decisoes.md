# Decisões

## Matricula

### D-01 · Matrícula existe antes do pagamento
origem: doc

O rascunho segura a vaga enquanto a pessoa paga. Sem ele, duas pessoas compram a última vaga de `Turma.vagas`.

### D-02 · Preço é copiado para a matrícula
origem: revisao

Mudar `Turma.preco_centavos` não muda o que já foi combinado com o aluno.

## Cobranca

### D-03 · Cada tentativa é uma cobrança nova
origem: conversa

Cobrança recusada nunca volta a ficar pendente. Cobre a dúvida de [[CA-03]].

### D-04 · Número da AuroraPay é único
origem: doc

Índice único em `Cobranca.id_externo`. É o que torna o aviso repetido inofensivo.

## Reembolso

### D-05 · Sem reembolso parcial
origem: conversa

A escola devolve tudo ou nada.

## pagina:aurorapay

### D-06 · Só avisos assinados são aceitos
origem: doc

Aviso sem assinatura válida recebe 401 e não é gravado.
