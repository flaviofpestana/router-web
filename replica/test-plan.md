# Plano de testes por fluxo

Fixtures testam contrato e regressão sem gastar chamadas Web. Certificação de site requer caso separado e data própria.

| Caso | Critério | Automação / estado |
|---|---|---|
| F01-H1 | Catálogo estável e pin mantém provedor | app.test.ts / engine.test.ts |
| F01-N1 | ID desconhecido devolve 400 sem inferência | Novo teste app.test.ts |
| F02-H1 | Capturar resposta nova do assistente sem menus | browser-turn e adapters; fixture / histórico |
| F02-E1 | Editor hidratado, idade Qwen, tour Z.ai | configurable-web tests; nova prova live pendente |
| F03-H1 | Web antes de API antes de local | router.test.ts / engine.test.ts |
| F03-N1 | Envio incerto bloqueia segunda rota | Nova regressão multirrota |
| F04-H1 | Chamada estruturada e resultado real no cliente | app / tool bridge; host vivo pendente |
| F04-N1 | Texto sem exec não prova execução | Nova regressão OpenClawAgentExecutor |
| F04-E1 | Efeito antes da exceção permanece desconhecido | execution-service.test.ts |
| F04-E2 | Duplicate requestId após falha não executa novamente | execution-service.test.ts |
| F04-E3 | Crash entre efeito e recibo | Pendente; sem promessa de exactly-once |
| F05-H1 | Saudação atual não recupera comando antigo | app/tool-bridge tests |
| F05-N1 | previous_response_id de outra sessão é rejeitado | Revisar cobertura e concorrência nativa; pendente |
| F06-H1 | Cooldown persiste; fila espaça envios | governor tests |
| F06-N1 | CAPTCHA/login interrompem caso | Prova live humana pendente; não resolver CAPTCHA automaticamente |
| F07-H1 | Typecheck + testes + build em diretório limpo | Fluxo CI; verificar clone limpo antes da release |
| F07-N1 | Listener de rede sem token falha | listen-security.test.ts |
| F07-N2 | Corpo excessivo/malformado é rejeitado | app.test.ts |
| F08-N1 | Diagnóstico sem bearer recebe 401 | app.test.ts |

Próxima certificação live: um provedor por vez, usar a aba existente no Chrome dedicado; pedir hostname somente leitura; verificar tool call, saída do host e saudação nova. Aplicar em Téo e Lumi separadamente. Não mandar testes ao Telegram nem disparar publicação. Registros devem incluir adaptador/variante, instante, resultado e limitação.

Não há UI própria para validar teclado, leitor de tela ou viewport nesta rodada. Quando S02 for implementada, acrescentar Playwright local, verificação de console/5xx e acessibilidade; não testar carga nos provedores.
