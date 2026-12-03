# Mapa de referências e fluxos

## Escopo confirmado pelo histórico

Produto: router HTTP local para clientes agentes, com uso de sessões Web próprias e fallback para API e local. Público: operadores de agentes OpenClaw e desenvolvedores. Core loop: escolher rota → enviar o turno atual → receber texto ou chamada estruturada → executar no host autorizado → devolver resultado → responder ao usuário correto.

## Fontes consultadas em 26/10/2026

| ID | Referência e fonte primária | Comportamento documentado útil | Decisão para Router Web |
|---|---|---|---|
| R01 | [Codex ChatGPT Web README](https://github.com/miuuyy/codex-chatgpt-web#readme), [v6.1.13](https://github.com/miuuyy/codex-chatgpt-web/releases/tag/v6.1.13), [troubleshooting](https://github.com/miuuyy/codex-chatgpt-web/blob/main/TROUBLESHOOTING.md) | Integração de ferramentas por turno; seleção e diagnóstico de respostas; tratamento de compactação | Identidade e ciclo de vida precisam de evidência. Nunca reutilizar autorização expirada. Não presumir sucesso após desconexão |
| R02 | [web-to-api README](https://github.com/PruhaNLP/web-to-api#readme) | API Chat Completions, painel operacional, modelos por provedor e estado de sessão | Planejar painel e compatibilidade adicional. Não copiar sua extração de tokens ou APIs privadas |
| R03 | [browser-ai README](https://github.com/aryan-kuzuka/browser-ai#readme) | Abas por plataforma e adaptadores de UI distintos | Manter particularidades de cada site. Documentação que anuncia suporte não comprova qualidade em produção |
| R04 | [Browser Use: parâmetros](https://docs.browser-use.com/open-source/customize/browser/all-parameters), [repositório](https://github.com/browser-use/browser-use) | CDP existente, perfil, domínio permitido e ciclo do browser | Browser Use é mecanismo de controle; não substitui protocolo de ferramentas nem garante evitar bloqueios |
| R05 | [OpenClaw: failover](https://docs.openclaw.ai/concepts/model-failover), [projeto](https://github.com/openclaw/openclaw) | Separação entre modelo, sessão e política de fallback | Ferramentas continuam sob o executor; isolamento da sessão e evidência do host são requisitos |

Não foi feita inspeção de bundles, captura de chamadas privadas nem cópia de código de referência nesta rodada. Não foi feita atualização dos programas em uso. A versão pública consultada do R01 é v6.1.13 (21/10); a cópia local de referência ainda identifica v5.0.7 no README. Isso não revela a versão do aplicativo instalado.

## Superfícies (IDs estáveis)

| ID | Superfície | Estado observado / planejado |
|---|---|---|
| S01 | Catálogo HTTP `/v1/models` e seletor do cliente | Existe; filtra registry sem inferir login/disponibilidade |
| S02 | Diagnóstico `/health/providers` | Existe; painel visual correspondente ainda não existe |
| S03 | Aba do provedor no Chrome dedicado | Existe por adaptador; login, modal, geração e expiração variam |
| S04 | Turno Responses / SSE no cliente | Existe; alguns adaptadores só emitem o resultado depois de completo |
| S05 | Recibo local de ferramenta | Existe no subsistema de execução; não representa todos os caminhos nativos |
| S06 | Instalação e preflight | Parcial; dependências de máquina no lançamento histórico |

Estas são superfícies operacionais, não seis telas Web implementadas. Medidas de cliques e comparações visuais não foram coletadas; são N/A nesta avaliação do núcleo HTTP.

## Fluxos

| ID | Objetivo | Caminho | Casos críticos |
|---|---|---|---|
| F01 | Descobrir e selecionar modelo | S01 → S04 | ID errado; provedor ausente; pin incompatível |
| F02 | Conversar no provedor escolhido | S04 → S03 → S04 | Login expirado; hidratação; menu capturado como resposta |
| F03 | Auto com fallback | S04 → S02 → S03/S04 | Web antes de API/local; cooldown; envio incerto deve parar |
| F04 | Executar ferramenta | S04 → S05 → S04 | Sem exec real; resposta de sandbox externa; efeitos antes do erro |
| F05 | Continuar sem misturar sessões | S04 → S04 | Resultado antigo; mensagem humana atual; outro agente; restart |
| F06 | Tratar limites e pausas | S03 → S02 | 429; CAPTCHA; circuito; não repetir envios aceitos |
| F07 | Instalar e operar em outra máquina | S06 → S02 → S04 | Caminhos absolutos; ponte ausente; banco privado; licença |
| F08 | Investigar com segurança | S02 → S05 | Diagnóstico sem mensagem ao provedor; logs sem segredos |

## Entidades observadas no próprio projeto

Confiança alta: provider/model, task/turn, route_decision/observation, cooldown, learning_weight, tool_request, execution_receipt, idempotency_key e context_handoff. Fonte: `src/storage/migrations.ts` e módulos de estado. Continuação em memória é volátil; não é um store persistente de conversas com isolamento multiusuário.

Tamanho: M para núcleo publicável com integrações limitadas e documentação; L para disponibilidade contínua em todos os provedores, painel completo e distribuição entre plataformas. Estimativa relativa, sem promessa de prazo. Maiores dificuldades: mudanças de UI, execução comprovável no host e recuperação sem repetição de ações.

Fora do recorte: copiar marcas, replicar endpoints privados, contornar limites/CAPTCHA, cloud multiusuário, pagamentos e apps móveis. Os provedores exigem avaliação individual dos termos e credenciais do próprio usuário antes de disponibilização pública.
