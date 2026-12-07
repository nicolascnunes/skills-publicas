# Contrato com o diário
tipo: interface
envolve: Matricula

O diário de classe chama uma função e não lê as tabelas.

```
Matricula.ativas(turma_id) -> [{ aluno_id, nome, ativada_em }]
```

### Regras

- Ordem alfabética por nome.
- Turma inexistente devolve lista vazia.
