# Arquitetura e plano de implementação

Decisão: manter Bun/TypeScript, SQLite e Playwright CDP. Evitar migrar para framework SaaS por conveniência da skill. Um processo local, um banco por instalação, browser dedicado e executor externo com permissões próprias.

```mermaid
flowchart LR
  C[Cliente OpenClaw] --> A[Responses HTTP: autenticação e limite]
  A --> N[Normalização do turno e catálogo]
  N --> R[Router: Web > API > local]
  R --> W[Adaptador Web + governor + CDP dedicado]
  R --> P[API configurada]
  R --> L[Ollama]
  W --> T[Texto ou chamada estruturada]
  P --> T
  L --> T
  T --> C
  C --> E[Executor autorizado no host]
  E --> C
  R --> D[(SQLite: decisões e cooldown)]
```

O caminho dos recibos `ToolExecutionService` é um subsistema separado. A chamada nativa do cliente pode não atravessá-lo; não inferir cobertura global de idempotência a partir de seus testes.

## Contrato HTTP

| Rota | Quem chama | Entrada / saída | Fluxo |
|---|---|---|---|
| GET /health | Supervisor local | Estado básico do serviço | F07 |
| GET /health/providers | Operador autenticado se token ativo | Provedores, capacidade e health | F08 |
| GET /v1/models | Cliente autenticado se token ativo | IDs de modelo | F01 |
| POST /v1/responses | Cliente autenticado se token ativo | Turno Responses; JSON ou SSE | F02–F06 |

Não há webhooks de cobrança, contas de usuários ou endpoint remoto de shell sem autorização. Não adicionar execução automática a um endpoint de conversa.

## Persistência e consistência

`src/storage/migrations.ts` contém 14 tabelas, incluindo schema_migrations. Esquema atual foi preservado. O campo INTEGER dos recibos aceita `1/0/-1`; consumidores devem fazer comparação explícita, pois -1 é truthy em JavaScript. Erros antigos registrados como 0 não são reinterpretados automaticamente e não provam ausência de efeitos.

Pendências de esquema: constraints de estados, índices por tarefa/data, retenção e recuperação após crash. Planejar migrações versionadas e backup antes de alterar o banco real. Não criar uma segunda implementação de esquema apenas para satisfazer o template.

## Marcos

1. Confiabilidade do núcleo (F03/F04): parar fallback após ambiguidade; preservar efeitos desconhecidos; exigir evidência de exec. Implementado nesta rodada.
2. Segurança da API e distribuição (F01/F07): validar IDs; testar exposição fora de loopback; README, env.example, build e CI. Implementado no código; publicação segue bloqueada.
3. Portabilidade (F07): eliminar dependência dos lançadores em worktrees irmãs, definir contrato versionado da ponte, testar instalação em diretório limpo. Pendente.
4. Certificação (F02/F04/F05): um provedor por vez, comando de leitura, resultado real e saudação posterior em Téo/Lumi; login/CAPTCHA interrompem o caso. Pendente nesta rodada.
5. Operação (F08): painel, diagnóstico sanitizado, cancelamento, retenção e matriz de capacidades por versão. Especificado; pendente.

Riscos que permanecem: seleção de variante interna do site, contexto compartilhado em aba, travas apenas no processo, cancelamento após envio, cooldown entre processos e segredo em texto livre de erros. Revisão de privacidade e segurança continua necessária antes de rede externa.
