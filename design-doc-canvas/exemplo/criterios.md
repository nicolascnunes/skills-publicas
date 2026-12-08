# Critérios de aceite

## Cenário 1 · Bia paga e começa a aula

### CA-01 · Pagamento aprovado ativa a matrícula
persona: @bia
status: aprovado
cobre: Matricula.status, Cobranca.status, fluxo:pagamento-aprovado#ativa

Dado: uma matrícula em rascunho com cobrança pendente
Quando: a AuroraPay avisa que a cobrança foi paga
Então: a matrícula fica `ativa` e `Matricula.ativada_em` recebe a hora do aviso

### CA-02 · Aviso repetido não ativa duas vezes
persona: @bia
status: aprovado
cobre: Cobranca.id_externo, fluxo:pagamento-aprovado#grava

Dado: uma cobrança já paga
Quando: o mesmo aviso chega de novo
Então: nada muda e a resposta é 200

### CA-03 · Cartão recusado mantém a vaga por 30 minutos
persona: @bia
status: proposto
cobre: Turma.vagas, pagina:aurorapay

Dado: uma cobrança recusada
Quando: passam 30 minutos sem nova tentativa
Então: a matrícula é cancelada e a vaga volta para a turma

## Cenário 2 · Caio devolve o dinheiro

### CA-04 · Reembolso exige motivo
persona: @caio
status: aprovado
cobre: Reembolso.motivo

Dado: uma cobrança paga
Quando: Caio pede o reembolso sem preencher o motivo
Então: o pedido é recusado com a mensagem "Informe o motivo"

### CA-05 · Reembolso aceito cancela a matrícula
persona: @caio
status: proposto
cobre: Matricula.status, fluxo:pedido-reembolso#cancela, pagina:reembolso

Dado: um reembolso pedido
Quando: a AuroraPay confirma a devolução
Então: a matrícula fica `cancelada` e a vaga volta para a turma

## Cenário 3 · Dora abre o diário

### CA-06 · Só matrícula ativa aparece no diário
persona: @dora
status: aprovado
cobre: pagina:contrato-diario, Matricula

Dado: uma turma com matrículas ativas, em rascunho e canceladas
Quando: Dora abre o diário
Então: só as ativas aparecem, em ordem alfabética
