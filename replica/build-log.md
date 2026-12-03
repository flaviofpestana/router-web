# Registro de implementação — 26/10/2026

| Área | Alteração | Evidência |
|---|---|---|
| F03 | Auto interrompe imediatamente ao receber PROVIDER_POST_DISPATCH_AMBIGUITY | Regressão com duas rotas Web e uma API falhou antes da correção |
| F04 | Recibos de exceção guardam efeitos desconhecidos (-1), sem reexecução do mesmo ID | Executor simulado produz efeito e lança; segunda tentativa bloqueada |
| F04 | OpenClawAgentExecutor exige toolSummary com exec, calls > 0 e failures = 0 | Texto Done com zero calls foi aceito antes; agora rejeitado |
| F01 | ID de modelo desconhecido deixa de cair silenciosamente no Auto | gemni-web devolvia 200; passa a AGENT_UNKNOWN_MODEL/400 |
| F01 | Catálogo lista somente rotas registradas, sem health check ou mensagem Web | Registry vazio deixa de anunciar todos os modelos; regressão reproduzida |
| F07 | Validação de token de rede extraída e testada | Hosts externos sem token são rejeitados antes de abrir socket |
| F07 | .gitignore ampliado, README/env.example, build e CI | Arquivos privados preservados; confirmar inventário na verificação final |
| F07 | Caminho default do executor passa a usar openclaw no PATH | Remove caminho de usuário embutido; caller pode fornecer comando explícito |

Os patches de bearer e limite de corpo já existentes foram verificados nesta retomada: 23 testes de API e TypeScript passaram antes deste lote. Resultados finais pertencem a verification.md.

S01/S04/S05 receberam melhorias de comportamento. S02 visual segue apenas especificado; S06 portabilidade parcial. Não houve commit, instalação em produção, alteração de autenticação do Codex, publicação ou mensagem de teste no Telegram.
