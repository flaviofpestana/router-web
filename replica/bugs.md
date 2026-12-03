# Achados e bloqueadores

Severidade: S1 bloqueia core/segurança; S2 função quebrada; S3 contornável; S4 cosmético. Hipóteses não reproduzidas ficam fora da lista de bugs confirmados.

## Confirmados e corrigidos em 26/10

| ID | Severidade | Reprodução / antes | Depois / prova |
|---|---|---|---|
| B01 | S1 | Auto recebe envio ambíguo na primeira rota e invoca segunda rota | Exceção terminal; testes/core/engine.test.ts; zero chamadas ao segundo Web/API |
| B02 | S1 | Executor aplica efeito e lança; recibo gravava side_effects_performed=0 | Grava -1; duplicate falhado retorna EXECUTOR_OUTCOME_UNKNOWN; tests/tools/execution-service.test.ts |
| B03 | S1 | OpenClaw retorna ok=true com calls=0; executor declarava sucesso | Exige exec e zero falhas; tests/tools/openclaw-agent-executor.test.ts |
| B04 | S2 | model=gemni-web caía no Auto e retornava HTTP 200 | Rejeita AGENT_UNKNOWN_MODEL/400 sem chamar provedor; app.test.ts |
| B06 | S2 | GET /v1/models listava todas as rotas até com registry vazio | Filtra registry sem inferência ou health check; app.test.ts |
| B08 | S2 | Nova mensagem após ferramenta descartava todo o histórico anterior, inclusive requisitos e resultados | Preserva contexto; arquiva protocolo antigo como dados históricos e mantém chamadas atuais; web-tool-bridge.test.ts |
| B09 | S2 | Qwen mantinha o prompt no editor após Enter, sem submissão | Botão Enviar específico observado no DOM; aceitação Web com marcador passou |
| B10 | S2 | Z.ai retornava GLM-5.2 ou Thinking... antes da resposta | Remove rótulos de interface; aceitação Web com marcador passou |
| B11 | S2 | MiMo extraía somente o último parágrafo de markdown | Seleciona contêiner .markdown-blocks completo; fixture e aceitação passaram |
| B12 | S2 | Kimi devolvia aviso de lotação como resposta bem-sucedida | Classifica o aviso observado como indisponibilidade; reteste devolveu falha explícita |
| B13 | S2 | Grok não encontrava editor com rótulo em português | Seletores observados para Pergunte ao Grok qualquer coisa; aceitação Web passou |

As regressões acima foram observadas como testes falhos antes das correções correspondentes. Mudanças permanecem no workspace, sem commit. O serviço principal foi reiniciado em 26/10 após as correções B08–B13; evidências locais e limites estão em live-validation-2026-10-26.md.

## Confirmados e abertos

| ID | Severidade | Evidência | Trabalho restante |
|---|---|---|---|
| B05 | S1 para release independente | scripts/standalone-web.ts importa worktree externa; lançadores contêm caminhos desta instalação | Contrato e empacotamento independente da ponte; nenhum atalho deve afirmar independência já concluída |
| B07 | S2 para cliente Chat Completions | app só implementa Responses | Implementar protocolo adicional ou limitar compatibilidade publicamente |

## Pendências de validação e distribuição

Licença/proveniência, secret scan dos candidatos e histórico, boot por diretório limpo, CI remoto, retenção/redação de logs e validação atual de cada provedor são gates abertos. Não inventar ocorrência ou taxa de falha para esses itens.

Resultados atuais e impedimentos por provedor constam em live-validation-2026-10-26.md. Cancelamento, crash recovery, concorrência Téo/Lumi na mesma aba e isolamento entre processos requerem casos específicos antes de certificação.
