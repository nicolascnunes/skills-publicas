# Visão do domínio
tipo: dominio

Entidades e cardinalidades, sem colunas.

```mermaid
erDiagram
  Aluno ||--o{ Matricula : faz
  Turma ||--o{ Matricula : recebe
  Matricula ||--|{ Cobranca : gera
  Cobranca ||--o| Reembolso : "pode ter"
```
