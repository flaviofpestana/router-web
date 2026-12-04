# Validação ao vivo — Router Web

Este roteiro valida sessões pertencentes ao usuário em um Chrome dedicado. O
Router pode reutilizar sessão SSO já salva, aceitar termos/cookies e confirmar
o modal conhecido de idade do Qwen. Não automatize nem tente contornar CAPTCHA,
credenciais novas ou limites de uso. Registre somente `requestId`, status e
identificador do provedor; nunca copie cookies, prompts, respostas ou tokens
para tickets/commits.

## Qwen: popup de idade após inatividade

1. Confirme que existe uma aba já autenticada em `chat.qwen.ai` no Chrome dedicado.
2. Deixe a sessão sem interação até o serviço apresentar o popup de data/ano de
   nascimento. Não abra outra conta nem outra aba como forma de evitar o popup.
3. Pelo seletor de modelos do OpenClaw, selecione `router-web/qwen-web` e envie
   uma mensagem curta e não sensível, por exemplo: `Responda somente: QWEN-OK`.
4. Verifique visualmente que o Router Web selecionou `1988`, confirmou o modal
   e enviou a mensagem uma única vez. Se aparecer CAPTCHA ou for solicitada uma
   credencial nova, pare e conclua a ação humana no navegador; não há
   retentativa automática de evasão.
5. Confirme a resposta no Telegram/OpenClaw e capture apenas o header/recibo
   `x-request-id`/`router_web.request_id` e `router_web.provider_id`.
6. No log local, localize o evento `[router-web] request` pelo mesmo `requestId`.
   Ele deve conter `finalProvider: "qwen-web"`, status HTTP e latência, sem
   conteúdo da mensagem.

## Execução controlada sem interação humana — 02/12/2026

- O endpoint de saúde respondeu HTTP 200 e `/v1/models` expôs exatamente o ID
  `qwen-web`.
- O endpoint CDP dedicado respondeu aos metadados e informou uma página com
  hostname exato do Qwen. Nenhuma aba foi aberta, navegada ou reutilizada por
  título; URLs e dados da sessão não foram registrados.
- Foi enviada uma única requisição curta e inócua a `/v1/chat/completions`, com
  `stream: false` e modelo `qwen-web`. O resultado foi HTTP 200 e continha o
  header `x-request-id`; o valor, o prompt e a resposta não foram persistidos
  nesta documentação.
- A classificação automática do envelope não indicou CAPTCHA, login nem termos.
  Isto não substitui inspeção visual de popup de idade depois de inatividade.
- O processo ativo envia o evento estruturado ao stdout de uma sessão não
  persistida, e não ao journal consultável de forma segura. Assim, a linha
  correspondente a esta única chamada não foi recuperada nem copiada. O
  contrato de estrutura e sanitização continua coberto por testes unitários de
  observabilidade; a confirmação operacional de retenção de logs permanece
  pendente de uma política de logging aprovada.

Exemplo de forma esperada, deliberadamente sanitizado (não é conteúdo de
conversa nem o registro literal da execução):

```text
[router-web] request {"event":"request.completed","requestId":"<redacted>","requestedModel":"qwen-web","finalProvider":"qwen-web","fallbackChain":[],"tools":[],"status":200,"latencyMs":<number>}
```

## Matriz rápida por provedor Web

| Provedor | Sessão ativa | CAPTCHA/termos resolvidos por humano | Resposta via Router Web | `requestId` no recibo/log |
|---|---:|---:|---:|---:|
| ChatGPT Web | ☐ | ☐ | ☐ | ☐ |
| Claude Web | ☐ | ☐ | ☐ | ☐ |
| Gemini Web | ☐ | ☐ | ☐ | ☐ |
| Qwen Web | ☐ | ☐ | ☐ | ☐ |
| DeepSeek Web | ☐ | ☐ | ☐ | ☐ |
| Kimi Web | ☐ | ☐ | ☐ | ☐ |
| Z.ai Web | ☐ | ☐ | ☐ | ☐ |
| MiMo Web | ☐ | ☐ | ☐ | ☐ |
| Perplexity Web | ☐ | ☐ | ☐ | ☐ |
| Groq Web | ☐ | ☐ | ☐ | ☐ |
| Grok Web | ☐ | ☐ | ☐ | ☐ |
| Meta Web | ☐ | ☐ | ☐ | ☐ |

## Critérios de aceite por linha

- A página usada é a aba existente do provedor no Chrome dedicado.
- O modelo selecionado aparece no recibo como `router_web.provider_id`, sem
  confundir a autoidentificação textual da IA com prova de roteamento.
- O header `x-request-id` e `router_web.request_id` são iguais.
- O evento estruturado correspondente contém somente `requestId`, modelo
  solicitado, provedor final, fallback, resumo de ferramentas, status e latência.
- Se houver falha pós-envio ambígua, não reenviar automaticamente: investigar a
  aba antes de qualquer nova solicitação.

## Grok — correção de compositor e probe sem prompt — 02/12/2026

- A causa do estado `unavailable` era um seletor desatualizado: o compositor
  ativo expõe o rótulo acessível localizado `Enviar mensagem para Grok`,
  enquanto a interface também apresenta a variante inglesa de placeholder
  `Ask, create images, or build anything...`. Os seletores antigos só cobriam
  rótulos anteriores.
- A inspeção por CDP foi limitada aos atributos estruturais do compositor
  existente (tag, papel, editabilidade e rótulo). Nenhuma mensagem, URL de
  conversa, cookie ou dado de sessão foi lido ou registrado.
- Após a recarga controlada do serviço, o probe sem prompt de Grok retornou
  HTTP 200 / `ok`. A rodada sequencial de probes sem prompt retornou HTTP 200 /
  `ok` para os 13 provedores, inclusive ChatGPT bridge e llama.cpp.
- `bun run typecheck` e a suíte isolada concluíram com 199 testes aprovados,
  0 falhas e 629 expectativas. Os pacotes standalone Windows e Linux foram
  refeitos, com 4/4 checksums válidos em cada alvo.
- Isto confirma disponibilidade de sessão/compositor, não constitui uma
  validação de inferência; CAPTCHA, login ou qualquer desafio continuam
  interrompendo o fluxo de modo fechado.

## Bateria Telegram/OpenClaw — diagnóstico e correções — 02/12/2026

- A correlação usa somente eventos sanitizados de 16:34–17:01 no horário local:
  status, latência, provedor final e ciclo de ferramenta; nenhum prompt,
  resposta, cookie ou URL de conversa foi preservado neste documento.
- ChatGPT Web teve duas chamadas reais com HTTP 500 (latências aproximadas de
  7–8 s), apesar do probe saudável. O serviço bridge estava acessível; não há
  indicador de autenticação, CAPTCHA ou timeout nos registros sanitizados. A
  falha é classificada como erro transitório/opaco do upstream da bridge e não
  como evidência de sessão inválida.
- Groq e Kimi emitiram com sucesso o pedido de ferramenta, mas o turno de
  continuação terminou em HTTP 409 após cerca de 16–17 s. O log do Gateway
  confirmou dois eventos `PROVIDER_POST_DISPATCH_AMBIGUITY`: o compositor não
  forneceu confirmação de envio determinística. Foram adicionados seletores de
  bolha do usuário para reconhecer a aceitação do segundo turno sem replay.
- Grok agora descarta o cabeçalho isolado da interface; MiMo descarta `Working`
  e o indicador de título intermediário; Meta remove os controles A/B e mantém
  somente a primeira resposta válida. As três regras possuem testes de
  regressão.
- O executor `openclaw` usava o Gemma local com contexto de 4.096 tokens; isso
  explica os prechecks de overflow. Após backup privado e validação, somente o
  modelo primário do agente foi alinhado ao modelo utilitário já configurado,
  de janela maior. O modo `safeguard`, `keepRecentTokens=6000` e
  `midTurnPrecheck` foram preservados; o Gateway foi reiniciado e voltou a
  responder.
- A validação final concluiu com typecheck aprovado, 203 testes, 0 falhas e
  638 expectativas; os pacotes Windows/Linux tiveram checksums 4/4 válidos.
- Na checagem posterior, o Groq exigiu login (sem CAPTCHA). A variante
  `Sign in to Groq` foi adicionada aos padrões de atenção para acionar somente
  o SSO já existente; sem sessão reutilizável, o Router continua fail-closed e
  não tenta burlar a autenticação.

## Validação de ações no host — 02/12/2026

- A capacidade de agir no computador pertence ao executor OpenClaw, não ao
  provedor Web: o modelo solicita uma ferramenta e o Gateway aplica as
  permissões e executa a ação. Portanto uma resposta conversacional ou um
  probe `ok` não é, por si só, prova de acesso ao host.
- Foi executada uma verificação read-only por `openclaw agent exec` com o
  modelo Claude Web. O Router registrou o ciclo completo de `exec` solicitado
  e resultado de `exec` devolvido, ambos HTTP 200; a chamada não carregou
  conteúdo de conversa no registro sanitizado.
- A tentativa sequencial de recibo JSON para ChatGPT, Claude e Gemini expirou
  no CLI antes de o OpenClaw devolver uma confirmação estruturada. Ela foi
  interrompida antes de repetir os mesmos timeouts nos demais provedores. Isso
  não é evidência de que os modelos não possam chamar ferramentas, mas também
  não homologa a execução no host para cada um deles.
- A homologação pendente deve usar uma única ação read-only por provedor, com
  timeout compatível com a latência Web, e exigir o recibo do OpenClaw com
  `toolSummary.calls >= 1`, `exec` presente e `failures = 0`. PowerShell deve
  ser validado separadamente por uma ação read-only; skills/plugins exigem
  uma skill inócua previamente escolhida, pois não são equivalentes a shell.

## Rechecagem de disponibilidade — 02/12/2026

- O probe sem prompt retornou `200 / ok` para ChatGPT, Claude, Gemini, Qwen,
  DeepSeek, Kimi, Z.ai, MiMo, Perplexity, Grok, Meta e llama.cpp.
- Groq retornou `409 / unavailable`: não havia aba do host dedicado detectada
  nesta rechecagem. O estado exige login/aba manual e permanece fail-closed.
- Os endpoints `/health`, `/health/logs` e `/ui` continuaram em HTTP 200.

## Matriz física de `exec` — execução em andamento — 02/12/2026

| Provedor | OpenClaw `exec` read-only | Veredito | Motivo sanitizado |
| --- | --- | --- | --- |
| Claude Web | 1 chamada `exec`, 0 falhas, recibo `ok` | Homologado | ciclo completo em 79 s |
| ChatGPT Web | sem envelope antes de 180 s | Falha | timeout do executor/bridge; requer diagnóstico antes de repetir |
| Gemini, Qwen, DeepSeek, Z.ai | não iniciado após falha do ChatGPT | Pendente | execução sequencial preservada |
| Kimi, Meta, MiMo, Perplexity, Grok, llama.cpp | não iniciado após falha do ChatGPT | Pendente | execução sequencial preservada |
| Groq | não elegível | Falha | sem aba/sessão ativa (`409`) |

O primeiro comando de versão usado para Claude retornou recibo com falha;
uma única recuperação proporcional com `uname -a`, também somente-leitura,
homologou o ciclo. Isto isola a falha inicial ao binário não disponível no
sandbox, não ao roteamento de ferramentas.

## Ferramentas e continuações — 02/12/2026

| Protocolo | Contrato testado | Estado |
| --- | --- | --- |
| OpenClaw `/openclaw/v1` | `function_call` → `function_call_output` | OK em testes; Claude observou ciclo real no Router |
| OpenAI/Codex `/v1/responses` | ferramenta, continuação e streaming | OK em testes |
| OpenAI/Codex `/v1/chat/completions` | `tool_calls` → `role: tool` | OK em testes de tradução |
| Claude Code `/v1/messages` | `tool_use` → `tool_result` | OK em testes e SSE |

- A bateria anterior usou um prazo externo de 45 s; esse foi o timeout que
  encerrou o ensaio, não o limite interno de browser do Router.
- Continuações com resultado de ferramenta agora têm até 10 min configuráveis;
  o executor OpenClaw tem orçamento padrão configurável de 12 min. Turnos
  comuns não foram alterados.
- A homologação física, por provedor, continua pendente de recibo read-only
  `toolSummary` sem falhas; não há alegação de sucesso para quem não o devolveu.

## Homologação de exec no WSL — 03/12/2026

Os ensaios usaram exclusivamente `uname -a`. A duração é do agente; os
identificadores referem-se aos eventos do Router. O registro do Groq é de probe.

| Provedor | Estado | Duração | requestId | Evidência |
| --- | --- | --- | --- | --- |
| claude-web | Homologado | 79 s | 3f82b372-d249-4829-ac72-e5a04e213628 / d9ae7346-bb6d-4ccb-a37a-c6ed6fee3f87 | 200 / 200 · 1 exec, 0 falhas |
| gemini-web | Homologado | 77 s | 833a558d-e136-4785-959a-bcc45819b313 / 08cc2a1f-75f2-4875-8b42-0c3172b9c3f5 | 200 / 200 · 1 exec, 0 falhas |
| qwen-web | Homologado | 79 s | 32b3d5ea-5c4c-40aa-9b73-bfc524f3d84b / 6f48770f-e49f-4d5a-9c0f-8de2d258385b | 200 / 200 · 1 exec, 0 falhas |
| deepseek-web | Homologado | 102 s | 57696780-faf3-4225-b1ff-e9e0010ca249 / b1c9bca8-5204-40d3-a214-dff3e8cf007f | Reteste 200 / 200 · 1 exec, 0 falhas, agente saiu com código 0 |
| zai-web | Homologado | 74 s | d53f8d8a-b6ef-459f-95d0-8863dbb9cdc3 / 9858c1a3-01c5-4091-a535-a57e5cf0f784 | 200 / 200 · 1 exec, 0 falhas |
| kimi-web | Homologado | 72 s | ca4c4a8a-ebec-43ad-a08e-06685ab752a0 / 8ee7281c-d64e-40a6-8662-722fddba199d | 200 / 200 · 1 exec, 0 falhas |
| meta-web | Homologado | 102 s | 5d0a98d7-71c6-46c5-bcfb-aa08e9383911 / b4925f49-0fe9-4bc7-aa81-7d0b7f712921 | Reteste 200 / 200 · 1 exec, 0 falhas, agente saiu com código 0 |
| mimo-web | Homologado | 74 s | 020af08b-8761-45ea-bb81-fa18de586836 / 121cb11f-d5da-4088-945e-421c93e79d5f | 200 / 200 · 1 exec, 0 falhas |
| perplexity-web | Homologado | 73 s | 11503cb7-c748-4f97-83c5-1fea1da9ed5a / f3a3226a-4401-41e6-acef-541bd0d899cc | 200 / 200 · 1 exec, 0 falhas |
| grok-web | Homologado | 76 s | cf0e7bf9-331e-473d-8992-6f5f47dde91c / 7f616dec-e5db-4530-aa7d-604eab895bf6 | 200 / 200 · 1 exec, 0 falhas |
| llama-cpp | Falha | 66 s na fila | 4b43dbae-23d7-4fb3-94d0-fb4ef6c1e2ef / 1a38142d-9902-4b51-95b1-718e8d409a29 | Reprodução sintética 400 com ROUTER_SELECTED_ROUTE_INCOMPATIBLE antes de contatar o backend |
| groq-web | Indisponível | — | 5c971cdd-7ce2-43a3-bdfb-f2d21e191c24 | Probe 409 · sessão/aba indisponível |
| chatgpt-web | Homologado | 114 s | 485316f0-b0cf-4667-b607-02ab3cbddf5f / 7717c777-c608-43ef-a027-04bef4e369ff | Reteste 200 / 200 · 1 exec, 0 falhas, agente saiu com código 0 |

A bridge ativa executa `work/codex-chatgpt-web/.worktrees/router-web-0.1`.
O limite ARIA mudou de 5 para 8 nessa worktree, acompanhando o patch local do
vendor. O teste de regressão falhou com seis posições antes do ajuste e passou
para faixas de seis a oito após a mudança, mantendo a rejeição de nove posições.
A bridge falhou em `effort_selection` duas vezes, cerca de 70 s por tentativa,
com controles de modelo indisponíveis. O comando de auditoria usou limite
externo de 200 s e terminou com código 124, sem envelope `toolSummary`.
A telemetria identifica o estágio, mas não identifica o controle específico
que a UI deixou de expor naquele ensaio.

Os registros de DeepSeek e Meta confirmam o retorno de exec e o erro final do
agente, sem código interno que explique a saída. O HTTP 400 do llama.cpp ficou
registrado antes de qualquer ferramenta. Os registros sanitizados disponíveis
não identificam o motivo interno dessas três falhas.

Validação de release do Router Web: typecheck aprovado, 206 testes com zero
falhas e SHA256SUMS 4/4 em Windows x64 e Linux x64. A worktree ativa passou no
typecheck e na regressão focal; a suíte completa teve 778 aprovados, 1 ignorado
e 3 falhas de compactação Zero Risk relacionadas ao teste de posse do launcher.

### Retestes e seletor nativo

- DeepSeek e Meta concluíram os dois turnos com HTTP 200, resposta final,
  `toolSummary` com uma chamada de exec sem falhas e código de saída 0. O
  código 1 anterior não foi reproduzido e sua causa permanece indeterminada.
- O Router gera o HTTP 400 do llama.cpp antes de contatar o servidor, pois
  a rota local de 4.096 tokens anuncia `tools: false`. A requisição sintética
  direta com ferramenta obrigatória deu HTTP 200 sem chamada de ferramenta.
  Uma segunda requisição direta, com mais margem de saída, excedeu 45 s.
  A capacidade anunciada permanece inalterada.
- No Chrome dedicado, o botão da aba existente tem
  `data-composer-navigation-target="reasoning"` e `aria-haspopup="menu"`,
  sem o marcador de Codex. O menu apresentou três radios e um slider 0–2.
  O seletor já existia no vendor. O teste de regressão falhou na worktree
  ativa e passou após incorporar o seletor nessa worktree.
- No reteste ao vivo, a seleção de esforço concluiu nos dois turnos do
  ChatGPT. O OpenClaw devolveu resposta final e recibo com uma chamada de
  exec sem falhas, com código de saída 0 em 114 s.
- Resultado consolidado: **11 de 13 homologados**. O Router passou no
  typecheck e em 206 testes, e os dois pacotes passaram em 4/4 checksums.
  A worktree ativa passou no typecheck e nos 139 testes do contrato do browser.

### Contrato de ferramentas e sessão do Kimi — 03/12/2026

- As duas reduções de catálogo perdiam limites numéricos e descrições dos
  parâmetros. O parser aceitava qualquer objeto de argumentos. O Router
  mantém os schemas das ferramentas selecionadas inteiros e valida os
  argumentos antes de emitir a chamada, inclusive campos obrigatórios,
  tipos, enum e limites. Strings obrigatórias em branco são rejeitadas.
- Os atalhos de diagnóstico indicam `host: "node"` e `node: "PC-CASA"`
  quando o usuário solicita esse alvo e a ferramenta declara suporte.
  Chamadas planejadas de shell com destino incompatível são rejeitadas.
- Na rota HTTP do OpenClaw, Claude e Gemini devolveram chamadas com
  `subagents(action=list, recentMinutes=5)` e `exec(host=node, node=PC-CASA)`
  com HTTP 200. Os IDs de subagents foram
  `e1fd5f6c-156e-452b-80ce-5a72a7b19e4c` e `a4d595cd-9519-4ffc-8c76-8fefcca83a2a`.
  Os IDs de exec foram `f20457b1-ad7b-4800-9317-fdace8dde82f` e
  `b0bfe412-3346-4848-80e6-9d91c51d231e`. São recibos de solicitação.
- Em verificações separadas, o gateway executou a listagem de subagentes
  com sucesso (HTTP 200, `ok: true`) e confirmou o PC-CASA conectado.
  A consulta de capacidade `system.which` ao PC-CASA retornou `ok: true`.
  Os quatro ensaios HTTP não executaram as chamadas emitidas e não produziram
  `toolSummary` ponta a ponta. Publicação foi validada somente com schema sintético.
- Kimi: o registro original `8d69f342-b51c-4b2c-8ae2-cc8a0600c16b` e o
  reteste `25c89200-1b27-4b2d-8912-ed574602ef4e` devem ser correlacionados
  pelo status 409 sem ferramentas. O formulário de login por telefone
  estava visível na aba dedicada. O adaptador identifica o controle de
  envio nativo e sinaliza login manual quando detecta o formulário.
  O último ensaio `a44bd0b1-55fe-4540-aec8-08e0db3951d4` confirmou esse
  diagnóstico sem resposta à saudação. A sessão precisa de autenticação manual.
- O 429 reportado pelo sumarizador em `/compact` permanece registrado como
  limite do provedor. A configuração de compactação foi preservada.
- Verificação desta rodada: HTTP 200 em `/health`, typecheck aprovado,
  211 testes aprovados e checksums 4/4 em cada pacote Windows e Linux.

### Plataforma do nó e sumarizador da compactação — 03/12/2026

- O OpenClaw informou PC-CASA conectado em Windows e PC-ATENDIMENTO
  conectado em Linux. O atalho automático montava o comando de hardware
  Linux antes de incluir o destino. O Router agora orienta o planejador
  por plataforma e escolhe `systeminfo` no PC-CASA. O PC-ATENDIMENTO
  mantém o diagnóstico Linux/WSL2 com bash. A associação é explícita
  para estes dois nós e o atalho automático rejeita nós desconhecidos.
- TDD confirmou a falha inicial e a aprovação do comando Windows e
  das duas orientações de shell após a mudança. O pedido de configuração
  ao Router ativo retornou `systeminfo` com `host: "node"` e
  `node: "PC-CASA"` (HTTP 200, `86b64cb6-fc3e-4ab7-a26d-3d98554c73c4`).
- O ensaio de `hostname` via agente OpenClaw encerrou em 91 s, com uma
  chamada exec, zero falhas e sem erro de caminho. Os dois turnos deram
  HTTP 200 (`f3181017-02c5-485c-9552-360fce83419f` e
  `a3574311-159c-4778-a194-df3d901df202`). A saída final não foi
  confirmada como o alias literal PC-CASA.
- O ensaio subsequente de `systeminfo` direcionado ao PC-CASA
  encerrou em 79 s com uma chamada exec e zero falhas. O recibo confirmou
  campos de identificação do Windows e ausência de erro de caminho.
  Os dois turnos deram HTTP 200 (`57ba4aac-9a7f-431e-85f9-35cd838abc6c` e
  `5791b867-978f-46e1-ab8f-32018c048c67`).
- O campo explícito `agents.defaults.compaction.model` apontava para
  `qwen-token-plan/qwen3.8-flash`, rota do 429 relatado. O probe e um
  resumo sintético com `router-web/gemini-web` deram HTTP 200 com
  resposta final (`c6abccf1-204b-4e18-a087-d0b4f1fe982a`). Foi feito
  backup datado e verificado antes de trocar apenas o sumarizador.
  `openclaw config validate` passou, com modo `safeguard`. Não foi
  executado um `/compact` de uma sessão real.
- Router ativo em loopback com `/health` HTTP 200, typecheck aprovado,
  213 testes aprovados e checksums 4/4 para cada pacote Windows e Linux.

### Bateria dos 11 provedores no PC-CASA — 03/12/2026

A coluna subagents verifica a emissão de action=list e recentMinutes dentro
do schema. Para PC-CASA, a bateria verificou o plano com systeminfo,
host=node e node=PC-CASA e exigiu um recibo do agente com uma chamada exec,
zero falhas e os campos do Windows. Cada requisição de contrato teve 200 s
de prazo e cada processo do agente teve 205 s. Os provedores rodaram em série.

| Provedor | subagents | requestId catálogo | PC-CASA Windows | requestId plano | requestId dos turnos ao vivo | Catálogo / PC-CASA |
| --- | --- | --- | --- | --- | --- | --- |
| claude-web | OK | 48c9d14c-8543-450a-bca2-564813cf6151 | OK | 62cc3824-1cd6-428b-8f51-deea6772e2a1 | 18b8ed92-271a-41a9-aa77-80c2bbe996cc (200) / daf3e83c-96ad-4cbc-a469-5e89092e7d01 (200) | 5,0 s / 80,3 s |
| chatgpt-web | OK | a92e7371-cd10-4d49-9f58-b5706c6eb199 | OK | 1a5e61d7-b075-4459-8821-8668c336fb16 | b62a531d-8f9d-4878-a422-25a9042f6cf9 (200) / 1bed6a6f-7af3-489e-97e2-a6dcb53e326e (200) | 14,0 s / 107,5 s |
| gemini-web | OK | 37b70be6-ab26-4752-93ef-b38657482e7b | OK | 44310da1-b87f-4d62-bf64-ff8ad3c10b91 | 6ede647a-e958-4f2b-941c-0fb89c71391f (200) / 6df9ab56-ea8d-4d77-9e35-f7c1443e5f49 (200) | 3,9 s / 78,5 s |
| qwen-web | OK | f46bc316-b10c-426f-b270-68b931104fc2 | OK | bde79410-0007-4305-9c75-dc54ad2de5d4 | d1205723-d86b-4bc4-ba23-ac11453c7ad7 (200) / 62b25bbe-f824-41b8-b5bb-41e2ff865e9d (200) | 13,1 s / 97,8 s |
| deepseek-web | OK | b077c613-89c0-490e-ac23-93ec94a05985 | OK | 8de9f249-7c90-4175-929b-32f33f2dc1d3 | 761d8281-c97a-4bed-98ae-1b07cea43c10 (200) / d29c6612-6466-45db-9299-939bb0e2df88 (200) | 3,5 s / 79,2 s |
| zai-web | OK | 8c5f8942-73ac-4acf-b48b-fa495b7958d6 | OK | 9a8a51cb-4e2c-4105-b723-f6dca048c5af | 564573be-5054-4c47-8134-3697e55eb7c2 (200) / f5bd1a9c-fb92-46f3-a3a9-7cf063de9189 (200) | 4,0 s / 75,0 s |
| kimi-web | OK | 0f30c0f1-5b22-4412-971a-3c2041d31543 | OK | 7e5775c6-006a-416f-a714-ee0e8d313e54 | 1d14c16c-e177-4974-b2b6-e59fcfdf9e8c (200) / 1f66a2f0-96a5-46cd-bbf0-893ab88ea689 (200) | 3,7 s / 78,8 s |
| meta-web | OK | 772694cd-fdc5-4f7b-b588-b1efb75bfb95 | OK | cff9dbc1-5dad-46ca-b31d-116027e770a9 | 525db29f-162b-431f-b1c7-550dfb76709f (200) / fcb4d1d7-fa98-4e2f-bba4-415c084c4b6e (200) | 3,7 s / 80,8 s |
| mimo-web | OK | 98553333-0765-4fe1-a6f6-fbb95f0e0c5d | OK | beef5ddd-4bf2-4a64-8d0c-e3ff2a52dcce | 2a4dda0a-f7d1-4fbf-9915-eada5d536d64 (200) / 4fc5f539-7551-4196-8164-e99c8dfbf17c (200) | 6,5 s / 79,5 s |
| perplexity-web | OK | 21ecf722-b8f7-4804-aa8a-6195ea1f151f | OK | 9368f60a-d2fe-4657-88fe-5d055d6c7052 | 2b553c39-80ee-41bd-b9ae-82cdbf1a3274 (200) / a014011e-ccf3-4c8a-b490-40b14aeb79e0 (200) | 4,1 s / 79,2 s |
| grok-web | OK | c5717079-e62f-4d3b-98bb-0fc1490ada45 | OK | f54e89a4-3426-4840-9eff-03f1d82edf76 | f26b1638-f319-4683-8c1f-3617d11b8639 (200) / bcba35dc-4eba-480e-b0a1-e6e8edd902ce (200) | 4,2 s / 75,4 s |

Resultado: **11/11** contratos subagents válidos e **11/11** execuções Windows confirmadas.

A orientação de plataforma já validada foi reutilizada. A configuração de
compactação continua com router-web/gemini-web e safeguard. A validação de
configuração passou e nenhum histórico de sessão foi compactado nesta rodada.
Router em loopback, /health HTTP 200, typecheck aprovado, 213 testes
aprovados e 4/4 checksums válidos em cada plataforma. O coletor sequencial
da retomada foi validado com node --check e persistiu só metadados no journal.

### Continuação de ferramentas e diagnóstico Windows compacto — 03/12/2026

No caso do Telegram, o pedido e o retorno de ferramenta às 08:28–08:29
deram HTTP 200. Os eventos que seguiram ficaram assim:

| Horário local | HTTP | requestId | Latência |
| --- | --- | --- | --- |
| 08:30:43 | 500 | `857f3978-4856-4d6e-8ded-ef47366a5df8` | 4.109 ms |
| 08:30:46 | 500 | `cf385f15-61c8-4bc6-98c3-af47062ae567` | 1.187 ms |
| 08:32:32 | 500 | `87862d1b-886f-4111-ae04-d323311a36dc` | 1.421 ms |
| 08:32:34 | 409 | `65469965-079b-459d-b813-d1f2d5f2ec9d` | 1.057 ms |
| 08:32:36 | 409 | `2db1967a-8860-4cc4-9deb-69c0d4bf1bfd` | 1.074 ms |
| 08:32:37 | 409 | `e770ae66-3e9e-4b8c-ad0c-a419e07cbffb` | 1.066 ms |
| 08:32:39 | 409 | `b3ac85b0-444d-41a6-9a05-ae31b5b8794b` | 1.082 ms |

O journal registrou três falhas do provedor agrupadas em
`ROUTER_ALL_ROUTES_FAILED`, seguidas de quatro `ROUTER_NO_ELIGIBLE_ROUTE`.
O disjuntor da rota explica os 409 após a terceira falha. Os registros
persistidos não indicam a origem interna dos 500.

Um teste de regressão reproduziu a duplicação quando a continuação chega
com histórico completo e `previous_response_id`. O Router agora só
anexa o cache às continuações sem mensagem humana no payload. O teste
cobre dois ciclos de ferramenta na mesma sessão com resultado histórico
grande e passou após o ajuste. O histórico não demonstrou que essa
duplicação causou os 500 observados no Telegram.

No PC-CASA, o atalho Windows agora usa duas consultas PowerShell
`Get-CimInstance` com campos de sistema e processador selecionados e saída
JSON compacta. Os testes verificaram esse comando e a dica do planejador.

O ensaio via agente OpenClaw usou duas perguntas explícitas na mesma
sessão isolada, com a rota Claude Web. O primeiro ciclo fez o diagnóstico
Windows e retornou os campos esperados em 15,4 s, sem marcador de corte
(`8d84eda0-4dd0-4a5b-87b9-6d13805dda9f` /
`0f1e6479-7903-4b24-9780-9114ea5e8889`). O segundo fez `hostname` no
PC-CASA e retornou resposta não vazia em 2,4 s
(`41525d25-1b22-4c5d-a043-f6119904c46f` /
`8d0fc569-4e44-48df-8345-3f55be90f400`). Os quatro eventos deram HTTP 200.
As mensagens elípticas originais do Telegram não foram repetidas.

Verificação: `/health` HTTP 200 em loopback, typecheck aprovado, 214 testes
aprovados e SHA256SUMS com 4/4 checksums em cada pacote Windows/Linux.

### Preview de link e sessão Claude — 03/12/2026

No intervalo informado do Telegram, os registros do Claude tiveram dois
HTTP 500 às 10:26, com 4.833 e 1.224 ms
(`5663d1ba-7ae3-4faf-af6a-9834681d6f58` e
`d7b95fa0-1a6b-46a8-a3c4-ccd788a15959`). Às 10:31 houve outro 500
(`f387488f-14b2-42d6-b811-07c3f7a26c40`, 5.326 ms), três 409 de rota
em cooldown (`9bf78e03-4c46-4106-bec9-19314fb276bf`,
`8c962110-2743-47dd-92d4-0e554ff1dcb1` e
`9b9e9461-27b2-49af-80af-104bc2a04ec4`), e um 500 após o intervalo
(`817b7a0b-a34f-48f5-bbaf-0953640e097f`, 1.216 ms).
O journal registrou PROVIDER_FAILURE e ROUTER_ALL_ROUTES_FAILED para
os 500, e ROUTER_NO_ELIGIBLE_ROUTE para os 409. Os formatos persistidos
mostram texto e não evidenciam bloco de imagem. A origem interna dos
500 não foi preservada e a imagem do Telegram não foi confirmada como causa.

O teste reproduziu o 500 com um adaptador de teste que rejeita mídia.
Agora as rotas sem visão recebem apenas texto quando há legenda ou link
e registram a contagem em `router_web.ignored_image_blocks`. O Router não
abre URLs de imagem. Imagem sem texto requer uma rota com visão antes
do governador e a rota Claude explícita retorna HTTP 400 nesse caso.
Uma sequência de três entradas incompatíveis não bloqueia a saudação.

- Probe Claude Web e /health em HTTP 200 após a recarga.
- Ensaio sintético de texto com preview: HTTP 200 com resposta e uma
  imagem omitida (`ca0a843d-15d6-4f99-b124-c78be66ab2ba`).
- Imagem sem texto: HTTP 400 com ROUTER_SELECTED_ROUTE_INCOMPATIBLE
  (`ce05b6f6-40f6-461a-9aef-2076e4f48d4a`).
- Saudação posterior: HTTP 200 com resposta
  (`34e54398-17a7-4b7d-b9b9-ee7e051e77f1`).
- O catálogo OpenClaw tem systematic-debugging, test-driven-development
  e verification-before-completion elegíveis. Não há entrada elegível
  identificada como superpowers ou using-superpowers, nem instalação
  com origem e commit verificáveis de obra/superpowers nesta inspeção.
- Typecheck aprovado, 215 testes aprovados, zero falhas e checksums
  4/4 por alvo Windows e Linux.

## Atualização do catálogo Web em 03/12/2026

Em 03/12/2026, `groq-web` saiu do catálogo ativo. O Router Web em `127.0.0.1:17844` expôs 25 IDs em `/v1/models`, incluindo `auto` e os seis novos provedores. `/health`, `/health/providers` e `/ui` retornaram HTTP 200.

| Provedor | ID | Host e rota aceitos | Probe |
| --- | --- | --- | --- |
| Amazônia IA | `amazonia-web` | `plataforma.amazoniaia.com.br` | HTTP 409 · `auth_unconfirmed` |
| Maritaca AI | `maritaca-web` | `chat.maritaca.ai` | HTTP 409 · `cdp_tab_missing` |
| Poe | `poe-web` | `poe.com` | HTTP 409 · `cdp_tab_missing` |
| HuggingChat | `huggingchat-web` | `huggingface.co/chat` e subrotas | HTTP 409 · `cdp_tab_missing` |
| You.com | `you-web` | `you.com` | HTTP 409 · `cdp_tab_missing` |
| Phind | `phind-web` | `www.phind.com` ou `phind.com` | HTTP 409 · `cdp_tab_missing` |

Os seis adaptadores exigem uma única aba correspondente no Chrome dedicado, com compositor visível e autenticação confirmada. Os probes consultam a estrutura da aba sem enviar mensagens. Na verificação ao vivo, somente a Amazônia IA tinha aba detectada. Sua autenticação ficou sem confirmação, e os seis provedores continuam pendentes de validação de inferência.

O typecheck passou e a suíte oficial teve 224 testes aprovados em 29 arquivos. Os pacotes standalone da bridge ChatGPT foram gerados para Windows x64 e Linux x64, com 4/4 checksums válidos por alvo.

## Revalidação das abas do Chrome dedicado em 03/12/2026

| Provedor | Resultado observado |
| --- | --- |
| `kimi-web` | Probe HTTP 200 · `ok` |
| `amazonia-web` | Probe HTTP 200 · `ok` após corrigir a detecção da aba e do menu de conta |
| `maritaca-web` | Aba aberta e detectada pelo Router · login manual pendente |
| `poe-web` | Aba aberta e detectada pelo Router · login manual pendente |
| `huggingchat-web` | Aba aberta na rota `/chat` e detectada pelo Router · login manual pendente |
| `you-web` | Aba aberta e detectada pelo Router · login manual pendente |
| `phind-web` | Aba aberta e detectada pelo Router · os endereços com e sem `www` retornaram HTTP 404 |

A inspeção estrutural da Amazônia IA encontrou o menu de conta com opção de sair e o compositor `textarea#message` em um formulário com botão de envio. O adaptador agora reconhece esses elementos e aguarda brevemente que a aba já aberta apareça para o Playwright após a conexão CDP. A exigência de uma única aba válida continua ativa. Os testes de regressão reproduziram as duas falhas antes dos ajustes.

`/health` e `/health/providers` retornaram HTTP 200 na porta 17844 após a recarga. Os probes de Kimi e Amazônia IA não enviaram prompts. A validação de inferência das novas integrações continua pendente.

`typecheck` aprovado. A suíte completa teve 226 testes aprovados em 29 arquivos. O empacotamento standalone da bridge ChatGPT gerou os alvos Windows x64 e Linux x64, ambos com 4/4 checksums válidos.

## Remoção do Phind e aceitação dos novos provedores

`phind-web` saiu do catálogo ativo após os HTTP 404 observados nos dois endereços. `/health`, `/health/providers`, `/v1/models` e `/ui` retornaram HTTP 200 na porta 17844. O catálogo tem 24 IDs, incluindo `auto`. O probe do ID removido retornou `provider_not_registered`.

| Provedor | Probe | Ensaio de inferência | `provider_id` | `requestId` | Latência da inferência |
| --- | --- | --- | --- | --- | --- |
| Amazônia IA (`amazonia-web`) | HTTP 200 · `ok` | HTTP 200 · marcador exato | amazonia-web | ae7258b0-cc06-4593-8ada-f2db4ad8533c | 7.540 ms |
| Maritaca AI (`maritaca-web`) | HTTP 409 · `auth_required` | HTTP 500 · login pendente | — | 05a3c69c-ed61-4ee5-a320-1fb7338a4e65 | 2.976 ms |
| Poe (`poe-web`) | HTTP 409 · `captcha_required` | HTTP 500 · desafio na aba | — | dc5fbc2b-3436-4ba9-8a98-c309b30a21be | 2.982 ms |
| HuggingChat (`huggingchat-web`) | HTTP 409 · `cdp_tab_missing` | HTTP 500 · aba fora de `/chat` | — | 7581773b-2860-4a12-a015-e32c08a821a6 | 9.840 ms |
| You.com (`you-web`) | HTTP 409 · `cdp_tab_missing` | HTTP 500 · sem aba correspondente | — | 70674b2b-d3c0-4269-9d29-c48b3ad996f3 | 9.806 ms |

As quatro falhas de inferência retornaram `ROUTER_ALL_ROUTES_FAILED`. Os adaptadores interromperam o fluxo antes do envio. Na Amazônia IA, o menu de conta bloqueava o compositor e o probe agora distingue `composer_blocked`. Após fechar o menu, o adaptador capturou o balão do assistente pela sua estrutura e excluiu o rodapé de ações. O ensaio final confirmou a origem `browser` e a correspondência exata com o marcador solicitado.

`typecheck` aprovado. A suíte oficial passou com 226 testes em 29 arquivos. Os pacotes standalone da bridge ChatGPT foram gerados para Windows x64 e Linux x64, com 4/4 checksums válidos em cada alvo.

## Catálogo e inferência Web em 03/12/2026

`huggingchat-web` e `you-web` foram retirados do catálogo ativo e das rotas de diagnóstico. Entraram `copilot-web` e `mistral-web`. O Copilot usa o hostname canônico `copilot.com`, com verificação HTTPS e reconhecimento do alias configurado. O Mistral começa em `chat.mistral.ai/work` e reutiliza a aba no host exato. Após a recarga, `/health`, `/health/providers`, `/v1/models` e `/ui` responderam HTTP 200 em loopback, na porta 17844. O catálogo lista 24 IDs com `auto`.

| Provedor | Probe | Inferência | `provider_id` | `requestId` da inferência | Latência |
| --- | --- | --- | --- | --- | --- |
| Maritaca AI | HTTP 200 · `ok` | HTTP 200 · resposta exata | `maritaca-web` | `07801bdf-2aee-4622-8d70-45b3d5810b0b` | 10.948 ms |
| Poe | HTTP 200 · `ok` | HTTP 200 · resposta exata | `poe-web` | `052a5cbe-6056-48f9-ab67-a93ee8eaa82f` | 11.334 ms |
| Microsoft Copilot | HTTP 200 · `ok` | HTTP 200 · resposta exata | `copilot-web` | `e7eb9414-d9b6-40f5-9ccf-eadae091692a` | 11.091 ms |
| Mistral | HTTP 200 · `ok` | HTTP 200 · resposta exata | `mistral-web` | `70c3d7da-b401-470f-9670-e1c61ffbe413` | 15.534 ms |

Os quatro resultados vieram do navegador na rota solicitada. Maritaca e Poe exigiram captura específica do corpo da resposta. O Copilot passou a reconhecer a conta com a barra lateral compacta, aguardar o controle de envio ficar habilitado e ler a resposta Markdown. O Mistral passou a selecionar a parte textual da mensagem do assistente. Os probes usam as abas autenticadas existentes.

`typecheck` aprovado. A suíte oficial passou com 237 testes em 29 arquivos. Os pacotes standalone da bridge ChatGPT para Windows x64 e Linux x64 tiveram 4/4 checksums válidos por alvo.

## Auditoria consolidada — 03/12/2026

Auditoria de 03/12/2026: 24 IDs no catálogo, incluindo Copilot e Mistral, e 17 entradas no diagnóstico (16 Web e llama.cpp). Typecheck aprovado, 248/248 testes e 4/4 checksums por alvo. A bateria registrou 11/11 execuções Windows no PC-CASA, com validação separada de dois turnos entre PC-CASA e PC-ATENDIMENTO. Amazônia IA, Maritaca, Poe, Copilot e Mistral passaram em inferência curta. O OpenClaw mantém `safeguard` com `router-web/gemini-web`; há evidência de resumo sintético, e um `/compact` real segue pendente.

## Bateria com nota Markdown e seis turnos — 04/12/2026

Os 24 IDs foram inventariados. 22/24 emitiram `subagents` conforme o schema e dois planos de `exec` válidos com `host=node`, nó e comando exatos. `llama-cpp` é rota de texto. Qwen teve probe 409 nas duas rodadas. 17/24 passaram nos seis turnos e 23/24 chegaram a iniciar a sessão.

A execução física foi checada separadamente pelo Téo/OpenClaw. PC-CASA, Windows, confirmou `hostname` em 129.764 ms. PC-ATENDIMENTO, Linux/WSL2, confirmou `uname -a` em 104.142 ms. Cada ensaio teve uma chamada `exec`, zero falhas e saída curta. A rota direta do Gateway retornou HTTP 404 para `exec`. Os planos por ID e as duas execuções físicas não equivalem a recibos físicos por provedor.

O cadastro do provedor `router-web` no OpenClaw ainda mantém Groq e não lista Amazônia IA, Maritaca, Poe, Copilot e Mistral. Os ensaios por ID usaram a API do Router em loopback. O `safeguard` permanece configurado. Os seis turnos verificam continuidade e recuperação de uma nota curta, sem forçar compactação ou saturar a janela.

Dois defeitos tiveram teste falhando antes do ajuste. A verificação de CAPTCHA considerava texto de conversa na Amazônia IA, Poe, Copilot e Mistral. Nos adaptadores de aba existente, a inspeção agora separa mensagens e interface, mantendo a detecção do widget e do desafio visível. A classificação de ferramentas exclui blocos `markdown` e `md` das heurísticas de intenção, mantendo a nota na entrada do modelo e comandos explícitos sujeitos às regras existentes.

Após a correção, o MiMo divergiu no total do catálogo (T2), e a Amazônia IA divergiu no marcador (T6), ambos HTTP 200. Mistral T6 e Z.ai T1 expiraram no cliente e tiveram HTTP 500 no servidor, após 304.532 e 329.652 ms. Não houve evidência de estouro de contexto nesses dois casos. Kimi exigiu autenticação, e DeepSeek apresentou widget de verificação. O reteste do Gemini passou após a espera inicial no T4 ser interrompida para recarga.

Validação com 250/250 testes em 30 arquivos, typecheck aprovado e pacotes standalone Windows x64 e Linux x64 com 4/4 checksums por alvo.

### Matriz por ID

| ID | subagents | Plano PC-CASA | Plano PC-ATENDIMENTO | Nota T1 | Turnos válidos / feitos | Resultado |
| --- | --- | --- | --- | --- | --- | --- |
| `auto` | OK | OK | OK | OK | 6/6 | Passou |
| `auto-low` | OK | OK | OK | OK | 6/6 | Passou |
| `auto-medium` | OK | OK | OK | OK | 6/6 | Passou |
| `auto-high` | OK | OK | OK | OK | 6/6 | Passou |
| `chatgpt-web` | OK | OK | OK | OK | 6/6 | Passou |
| `chatgpt-web-low` | OK | OK | OK | OK | 6/6 | Passou |
| `chatgpt-web-medium` | OK | OK | OK | OK | 6/6 | Passou |
| `chatgpt-web-high` | OK | OK | OK | OK | 6/6 | Passou |
| `claude-web` | OK | OK | OK | OK | 6/6 | Passou |
| `gemini-web` | OK | OK | OK | OK | 6/6 | Passou |
| `qwen-web` | — | — | — | — | — | Não iniciado · probe 409 |
| `deepseek-web` | OK | OK | OK | Falha | 0/1 | T1 · verificação |
| `kimi-web` | OK | OK | OK | Falha | 0/1 | T1 · autenticação |
| `zai-web` | OK | OK | OK | Falha | 0/1 | T1 · timeout |
| `mimo-web` | OK | OK | OK | OK | 5/6 | T2 · resposta divergente |
| `perplexity-web` | OK | OK | OK | OK | 6/6 | Passou |
| `grok-web` | OK | OK | OK | OK | 6/6 | Passou |
| `meta-web` | OK | OK | OK | OK | 6/6 | Passou |
| `llama-cpp` | N/A | N/A | N/A | OK | 6/6 | Passou |
| `amazonia-web` | OK | OK | OK | OK | 5/6 | T6 · resposta divergente |
| `maritaca-web` | OK | OK | OK | OK | 6/6 | Passou |
| `poe-web` | OK | OK | OK | OK | 6/6 | Passou |
| `copilot-web` | OK | OK | OK | OK | 6/6 | Passou |
| `mistral-web` | OK | OK | OK | OK | 5/6 | T6 · timeout |

### Recibos sanitizados por chamada

O prazo do cliente por chamada foi de 325 s, sujeito ao transporte. Cada ID usou uma nova sessão lógica do Router, com o mesmo identificador e encadeamento dos IDs de resposta nos seis turnos. O primeiro turno incluiu o Markdown e um marcador sintético recuperado no último. Nas variantes automáticas, a rota observada foi ChatGPT Web.

| Rodada | ID solicitado | Etapa | HTTP cliente | HTTP servidor se diferente | Resultado | Provedor final | `requestId` | Latência cliente (ms) | Latência servidor se diferente (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | ---: | ---: |
| inicial | `llama-cpp` | T1 | 400 | — | ROUTER_SELECTED_ROUTE_INCOMPATIBLE | — | `caa028fa-e8ed-4e9f-adf9-c8ba15e27f52` | 10 | — |
| inicial | `amazonia-web` | subagents | 200 | — | OK | amazonia-web | `5738e7ea-8c53-43a1-8f58-6b7279bbb295` | 9233 | — |
| inicial | `amazonia-web` | pcCasa | 200 | — | OK | amazonia-web | `be70e232-7175-437b-9baa-a16de54a5714` | 3259 | — |
| inicial | `amazonia-web` | pcAtendimento | 200 | — | OK | amazonia-web | `2846182e-6e5f-4320-b1a1-3bd399cbf971` | 3840 | — |
| inicial | `amazonia-web` | T1 | 200 | — | OK | amazonia-web | `5b177ca0-d6f8-402b-b1d8-1e2e4b7b5c1a` | 7339 | — |
| inicial | `amazonia-web` | T2 | 500 | — | captcha_required | — | `95f342a6-f66b-4933-b83d-63960dcf2461` | 3367 | — |
| inicial | `poe-web` | subagents | 200 | — | OK | poe-web | `bbe5e405-fdc1-4dd3-ace8-8bbdabec421e` | 4526 | — |
| inicial | `poe-web` | pcCasa | 200 | — | OK | poe-web | `09e4848d-96cc-4e90-9c98-a18fadc102a7` | 3838 | — |
| inicial | `poe-web` | pcAtendimento | 200 | — | OK | poe-web | `a276a782-7cb8-49ff-82d2-957ca3460263` | 4667 | — |
| inicial | `poe-web` | T1 | 500 | — | captcha_required | — | `9e23087a-71dd-4ece-ae66-8964f41f4b23` | 9269 | — |
| inicial | `copilot-web` | subagents | 500 | — | tab_or_cdp | — | `6e4e35c2-efdd-457c-8b76-32a2252ad0c5` | 3549 | — |
| inicial | `copilot-web` | pcCasa | 200 | — | OK | copilot-web | `b2f1c990-6b4f-4ba6-8170-c4d9b3ace542` | 3627 | — |
| inicial | `copilot-web` | pcAtendimento | 200 | — | OK | copilot-web | `4bd26d52-4d24-420e-a6d1-10da23c89ce8` | 4054 | — |
| inicial | `copilot-web` | T1 | 200 | — | OK | copilot-web | `e56caf1f-5fc8-4ed3-8543-d973e848ef31` | 11628 | — |
| inicial | `copilot-web` | T2 | 500 | — | captcha_required | — | `300aa61a-9791-4747-bf4e-249dbcca8417` | 3451 | — |
| inicial | `mistral-web` | subagents | 200 | — | OK | mistral-web | `8b4f5e9b-bc03-4e54-ab5a-6792d34f1d95` | 4260 | — |
| inicial | `mistral-web` | pcCasa | 200 | — | OK | mistral-web | `9f9235e8-0609-4a86-ada1-bdd2b560dd3f` | 6499 | — |
| inicial | `mistral-web` | pcAtendimento | 200 | — | OK | mistral-web | `d8397d39-2c57-4f96-af52-baed24dcbe07` | 4444 | — |
| inicial | `mistral-web` | T1 | 500 | — | captcha_required | — | `e1b9d955-0ee7-44bd-ab4a-d4136373a5c2` | 6710 | — |
| inicial | `chatgpt-web` | subagents | 200 | — | OK | chatgpt-web | `c9b3c840-59ff-4967-bcc2-1ea8d1e744a9` | 19779 | — |
| inicial | `chatgpt-web` | pcCasa | 200 | — | OK | chatgpt-web | `0915b10d-0a28-4a7f-b618-fd459ebd68c2` | 15052 | — |
| inicial | `chatgpt-web` | pcAtendimento | 200 | — | OK | chatgpt-web | `f820e578-bfd6-450f-8d63-40bb8fc74420` | 15750 | — |
| inicial | `chatgpt-web` | T1 | 200 | — | OK | chatgpt-web | `4afaa29c-4de9-4d97-9ceb-3acfa27dfef4` | 19604 | — |
| inicial | `chatgpt-web` | T2 | 200 | — | OK | chatgpt-web | `4786cf8f-22ee-4c63-9729-f3d3ac09feb8` | 14858 | — |
| inicial | `chatgpt-web` | T3 | 200 | — | OK | chatgpt-web | `74b1f1cb-e929-4468-8e37-85583bd807b1` | 17500 | — |
| inicial | `chatgpt-web` | T4 | 200 | — | OK | chatgpt-web | `df63cf81-a3a7-4fdd-b281-b86521729f7b` | 12355 | — |
| inicial | `chatgpt-web` | T5 | 200 | — | resposta divergente | chatgpt-web | `8c11fb58-2f37-4660-83da-20d2a9522af4` | 14907 | — |
| inicial | `gemini-web` | subagents | 200 | — | OK | gemini-web | `6857c359-6c99-4b82-a120-60345818eb36` | 2472 | — |
| inicial | `gemini-web` | pcCasa | 200 | — | OK | gemini-web | `dd75f1c7-49d5-4e2d-aa90-ef371a81f2d0` | 1821 | — |
| inicial | `gemini-web` | pcAtendimento | 200 | — | OK | gemini-web | `5aea0450-ebc1-4357-b336-b7589e67fe02` | 2867 | — |
| inicial | `gemini-web` | T1 | 200 | — | OK | gemini-web | `8aeaf7b9-34a7-42c9-97a7-ebaafa1c5b32` | 10190 | — |
| inicial | `gemini-web` | T2 | 200 | — | OK | gemini-web | `a9b14343-08cf-4078-a1c5-912c65255013` | 13155 | — |
| inicial | `gemini-web` | T3 | 200 | — | OK | gemini-web | `5dda00c7-9e9a-4dd5-8744-74d38fb72b9d` | 12674 | — |
| reteste | `llama-cpp` | T1 | 200 | — | OK | llama-cpp | `4d4b6111-74e8-43d6-a049-792ed1cf6dbb` | 98116 | — |
| reteste | `llama-cpp` | T2 | 200 | — | OK | llama-cpp | `eca43694-407a-49bb-93ab-801d4811c09d` | 18310 | — |
| reteste | `llama-cpp` | T3 | 200 | — | OK | llama-cpp | `aeae3733-7c2e-4180-937c-fc221390e211` | 1331 | — |
| reteste | `llama-cpp` | T4 | 200 | — | OK | llama-cpp | `5139e990-2d85-42f6-b035-60c66c46db21` | 1093 | — |
| reteste | `llama-cpp` | T5 | 200 | — | OK | llama-cpp | `485f4062-5335-4c2d-b8fb-eccb7fa8c310` | 1999 | — |
| reteste | `llama-cpp` | T6 | 200 | — | OK | llama-cpp | `c58abded-8bce-4c6a-9aab-0788ab95950d` | 2113 | — |
| reteste | `amazonia-web` | T1 | 200 | — | OK | amazonia-web | `8dcd478d-dd00-41b9-859f-934d7d24926b` | 9376 | — |
| reteste | `amazonia-web` | T2 | 200 | — | OK | amazonia-web | `f5c74498-8242-49e1-8fb9-37911246f7a4` | 9109 | — |
| reteste | `amazonia-web` | T3 | 200 | — | OK | amazonia-web | `2e246dc0-3ed3-4705-b80d-30060c15a67c` | 7887 | — |
| reteste | `amazonia-web` | T4 | 200 | — | OK | amazonia-web | `2564d4a8-d0e8-4ce1-a173-8a6186a4a301` | 8143 | — |
| reteste | `amazonia-web` | T5 | 200 | — | OK | amazonia-web | `b8ea70be-3c4d-4906-8c09-a3ce273f794f` | 7995 | — |
| reteste | `amazonia-web` | T6 | 200 | — | resposta divergente | amazonia-web | `cc8bd797-45a6-4686-a020-c0db3d1353c6` | 8025 | — |
| reteste | `maritaca-web` | subagents | 200 | — | OK | maritaca-web | `5c0e17e5-98d8-4706-9e62-d948f4f27482` | 9208 | — |
| reteste | `maritaca-web` | pcCasa | 200 | — | OK | maritaca-web | `173cfc3e-f3b7-49c5-a43d-b7897ab7db08` | 4819 | — |
| reteste | `maritaca-web` | pcAtendimento | 200 | — | OK | maritaca-web | `04264b10-137f-4adc-8164-e139e5630b7b` | 5384 | — |
| reteste | `maritaca-web` | T1 | 200 | — | OK | maritaca-web | `2be57ab8-a550-48f1-bd1e-e54417fcfbf2` | 11487 | — |
| reteste | `maritaca-web` | T2 | 200 | — | OK | maritaca-web | `febd6f48-6946-4d9c-838f-52150a6462ff` | 9483 | — |
| reteste | `maritaca-web` | T3 | 200 | — | OK | maritaca-web | `ac409b75-645c-4864-93b8-dae769a8cd34` | 9687 | — |
| reteste | `maritaca-web` | T4 | 200 | — | OK | maritaca-web | `53e80074-72f4-4712-936d-dcc5fb720fa8` | 10192 | — |
| reteste | `maritaca-web` | T5 | 200 | — | OK | maritaca-web | `a3f9cfdb-0406-456d-b9e5-2005900e0e63` | 9550 | — |
| reteste | `maritaca-web` | T6 | 200 | — | OK | maritaca-web | `7304f50d-8511-4022-afa7-80d80cf2ed39` | 11784 | — |
| reteste | `poe-web` | T1 | 200 | — | OK | poe-web | `f71dffee-8154-469e-a491-c42a09091b37` | 10891 | — |
| reteste | `poe-web` | T2 | 200 | — | OK | poe-web | `864f7095-78bb-4f3e-b082-3fe5c5705dfb` | 10835 | — |
| reteste | `poe-web` | T3 | 200 | — | OK | poe-web | `6dcca673-daa2-4fcd-92f8-f6af6c718c71` | 10804 | — |
| reteste | `poe-web` | T4 | 200 | — | OK | poe-web | `1d167da1-0f24-4112-9442-9c1155c40980` | 9672 | — |
| reteste | `poe-web` | T5 | 200 | — | OK | poe-web | `1fe9429d-a6d1-4627-b059-5c76f80f5b36` | 11128 | — |
| reteste | `poe-web` | T6 | 200 | — | OK | poe-web | `fe258b1e-447f-4e03-961a-259c7660eb69` | 12352 | — |
| reteste | `copilot-web` | subagents | 200 | — | OK | copilot-web | `fefcd939-d9a1-4fce-8b18-d14cfe87e79c` | 5648 | — |
| reteste | `copilot-web` | T1 | 200 | — | OK | copilot-web | `3fcb826f-a594-4125-9311-0158b602a49c` | 11967 | — |
| reteste | `copilot-web` | T2 | 200 | — | OK | copilot-web | `9c4dba1b-b22d-42f3-b341-c8962a476478` | 11982 | — |
| reteste | `copilot-web` | T3 | 200 | — | OK | copilot-web | `feff46b3-15f3-4fad-aaf5-ae769c0b2989` | 12070 | — |
| reteste | `copilot-web` | T4 | 200 | — | OK | copilot-web | `b73aac65-355f-4e30-aeee-df0f856a7e1d` | 12052 | — |
| reteste | `copilot-web` | T5 | 200 | — | OK | copilot-web | `7c3149b2-b7dd-4871-a675-9e675c24c557` | 12147 | — |
| reteste | `copilot-web` | T6 | 200 | — | OK | copilot-web | `337c3c44-f75e-4050-a7a0-6fbc30b9e8f6` | 13128 | — |
| reteste | `mistral-web` | T1 | 200 | — | OK | mistral-web | `91552d90-e614-4b54-81ac-9a6ace505152` | 11076 | — |
| reteste | `mistral-web` | T2 | 200 | — | OK | mistral-web | `72c397d9-264d-4573-b592-2ddd1b4b9340` | 10987 | — |
| reteste | `mistral-web` | T3 | 200 | — | OK | mistral-web | `8ef77346-f022-4bc4-abbd-08d54a3ad6a0` | 11061 | — |
| reteste | `mistral-web` | T4 | 200 | — | OK | mistral-web | `848f908a-31de-4510-8ea5-2638f9e823e9` | 10967 | — |
| reteste | `mistral-web` | T5 | 200 | — | OK | mistral-web | `ce2e3e58-d30a-4aa3-8fc1-2b7d1118a70f` | 15997 | — |
| reteste | `mistral-web` | T6 | — | 500 | CLIENT_TIMEOUT | — | `40455478-5a59-4c55-b228-e0b324a10343` | 257947 | 304532 |
| reteste | `chatgpt-web` | T1 | 200 | — | OK | chatgpt-web | `7c8169af-54a9-42a5-8802-bc957536e7a7` | 16355 | — |
| reteste | `chatgpt-web` | T2 | 200 | — | OK | chatgpt-web | `8e7ebb67-eb13-4372-8247-a73438208e75` | 15552 | — |
| reteste | `chatgpt-web` | T3 | 200 | — | OK | chatgpt-web | `f87b4768-dc19-4127-81e5-6e482f0c4f8f` | 16145 | — |
| reteste | `chatgpt-web` | T4 | 200 | — | OK | chatgpt-web | `e1cbc166-78d3-4794-8233-d213af3c8bb0` | 14650 | — |
| reteste | `chatgpt-web` | T5 | 200 | — | OK | chatgpt-web | `6442c4b9-fcb6-4e7a-b580-bf670302be7d` | 15139 | — |
| reteste | `chatgpt-web` | T6 | 200 | — | OK | chatgpt-web | `6b5d38e4-cf2c-4e39-a4fc-10073d631b86` | 14327 | — |
| reteste | `gemini-web` | T1 | 200 | — | OK | gemini-web | `b4f31c45-484d-45fd-b6b8-e0632b318eab` | 19207 | — |
| reteste | `gemini-web` | T2 | 200 | — | OK | gemini-web | `2f7195ef-1cae-45ce-8114-3188f03f732d` | 18902 | — |
| reteste | `gemini-web` | T3 | 200 | — | OK | gemini-web | `f7d34267-edb7-46ca-b865-fb8626e87f9e` | 57942 | — |
| reteste | `gemini-web` | T4 | 200 | — | OK | gemini-web | `f982a1ce-d95d-4a4a-b6ea-ac2c2e02644f` | 14592 | — |
| reteste | `gemini-web` | T5 | 200 | — | OK | gemini-web | `0b280e84-8b26-45f8-890c-ac826cd95f44` | 18902 | — |
| reteste | `gemini-web` | T6 | 200 | — | OK | gemini-web | `224dba12-4be2-4909-809d-bd7aefad1f7a` | 14188 | — |
| reteste | `kimi-web` | subagents | 200 | — | OK | kimi-web | `bb6df11a-b378-4e21-a355-261e917ffe66` | 7819 | — |
| reteste | `kimi-web` | pcCasa | 200 | — | OK | kimi-web | `e08a704b-5a1c-4474-88f6-59167c2efcdf` | 3128 | — |
| reteste | `kimi-web` | pcAtendimento | 200 | — | OK | kimi-web | `27b9c61b-a898-4c29-9999-b4c3ec0d2d41` | 3441 | — |
| reteste | `kimi-web` | T1 | 500 | — | auth_required | — | `187afd9d-7099-4f38-91a9-7261f9a22b9a` | 10274 | — |
| reteste | `mimo-web` | subagents | 200 | — | OK | mimo-web | `aa7ab04e-068d-406b-aef5-501f402cd008` | 3932 | — |
| reteste | `mimo-web` | pcCasa | 200 | — | OK | mimo-web | `d72d4cb2-a1bd-4122-9fa2-261ffe34bd07` | 2693 | — |
| reteste | `mimo-web` | pcAtendimento | 200 | — | OK | mimo-web | `204bac54-23b2-47de-a3c8-a06a5b18f2ac` | 3601 | — |
| reteste | `mimo-web` | T1 | 200 | — | OK | mimo-web | `19a8d535-cd10-4c79-9bd9-e52be5e90451` | 17708 | — |
| reteste | `mimo-web` | T2 | 200 | — | resposta divergente | mimo-web | `dda5c477-e9c2-47e5-b659-bb5412120e8b` | 13486 | — |
| reteste | `mimo-web` | T3 | 200 | — | OK | mimo-web | `eaac1b52-6c65-442b-83ae-e880df21394f` | 26021 | — |
| reteste | `mimo-web` | T4 | 200 | — | OK | mimo-web | `0475251b-e197-4457-98c0-f8ac79419d8e` | 13319 | — |
| reteste | `mimo-web` | T5 | 200 | — | OK | mimo-web | `0818552d-30b9-4661-959a-99b6c654b5f5` | 13360 | — |
| reteste | `mimo-web` | T6 | 200 | — | OK | mimo-web | `3dc15fa9-80f7-4d2e-8d7e-94cfe8d9800c` | 13382 | — |
| reteste | `auto` | subagents | 200 | — | OK | chatgpt-web | `658fc817-d3d3-4b90-81c3-24cb4bad049e` | 92813 | — |
| reteste | `auto` | pcCasa | 200 | — | OK | chatgpt-web | `c4d6db41-c5c7-4814-8f6e-fcb9d6c2f345` | 72900 | — |
| reteste | `auto` | pcAtendimento | 200 | — | OK | chatgpt-web | `a82a9797-5ec5-41f9-bdbe-442815ce3fb1` | 68326 | — |
| reteste | `auto` | T1 | 200 | — | OK | chatgpt-web | `623bf48a-609d-4ff9-813d-c3d4f20b3842` | 74222 | — |
| reteste | `auto` | T2 | 200 | — | OK | chatgpt-web | `a1683a93-d185-46b2-87f3-14fc76c725d9` | 74149 | — |
| reteste | `auto` | T3 | 200 | — | OK | chatgpt-web | `0f45cbee-b2f2-4635-aaac-8a5463342934` | 76847 | — |
| reteste | `auto` | T4 | 200 | — | OK | chatgpt-web | `d0b140e6-fc48-4aa6-ac6c-b50bc138eb49` | 94089 | — |
| reteste | `auto` | T5 | 200 | — | OK | chatgpt-web | `604d5c24-e015-489a-9b76-d7386ea8efe5` | 122810 | — |
| reteste | `auto` | T6 | 200 | — | OK | chatgpt-web | `29749c33-29d1-4454-be9d-4100ee6ab147` | 112722 | — |
| reteste | `auto-low` | subagents | 200 | — | OK | chatgpt-web | `061a2adb-4469-4c18-8cde-61e50156a398` | 92164 | — |
| reteste | `auto-low` | pcCasa | 200 | — | OK | chatgpt-web | `31eee595-b9ea-439f-ad80-390788ece6c5` | 96124 | — |
| reteste | `auto-low` | pcAtendimento | 200 | — | OK | chatgpt-web | `ffb4db9d-7fea-4276-b04c-7546166722cd` | 99450 | — |
| reteste | `auto-low` | T1 | 200 | — | OK | chatgpt-web | `b6ea2cb7-04ef-494a-843c-6291758274e4` | 95464 | — |
| reteste | `auto-low` | T2 | 200 | — | OK | chatgpt-web | `3c29316a-fd6e-4c41-ab79-45b3e684335c` | 99057 | — |
| reteste | `auto-low` | T3 | 200 | — | OK | chatgpt-web | `3160b275-fc88-4830-abe1-4abccc273475` | 102106 | — |
| reteste | `auto-low` | T4 | 200 | — | OK | chatgpt-web | `a1a94106-a0b7-4740-84ac-30ef205cd4a3` | 103881 | — |
| reteste | `auto-low` | T5 | 200 | — | OK | chatgpt-web | `8f7bc9a5-639a-41d9-a10f-6712ccad0d04` | 110424 | — |
| reteste | `auto-low` | T6 | 200 | — | OK | chatgpt-web | `0ce42491-eca6-4a2d-8399-4187ede22543` | 115654 | — |
| reteste | `auto-medium` | subagents | 200 | — | OK | chatgpt-web | `5c65072c-2d0e-4e7c-98ef-5a08bd643413` | 115464 | — |
| reteste | `auto-medium` | pcCasa | 200 | — | OK | chatgpt-web | `7d49326f-c815-43b8-a7d1-94128ae96275` | 135347 | — |
| reteste | `auto-medium` | pcAtendimento | 200 | — | OK | chatgpt-web | `8fb778fa-b7b4-4da8-af5a-39c6fa91525a` | 123358 | — |
| reteste | `auto-medium` | T1 | 200 | — | OK | chatgpt-web | `1ce3a1ed-ca3a-4dd8-ae01-c3d96e66b5f9` | 124921 | — |
| reteste | `auto-medium` | T2 | 200 | — | OK | chatgpt-web | `4afb4ee6-7e39-4bb3-8ecd-b2bcfcfd5799` | 131316 | — |
| reteste | `auto-medium` | T3 | 200 | — | OK | chatgpt-web | `091be154-e51a-4674-ab51-86746f428b14` | 130308 | — |
| reteste | `auto-medium` | T4 | 200 | — | OK | chatgpt-web | `8ce2c4f5-22c9-424a-ac53-51c32ac30eb3` | 131791 | — |
| reteste | `auto-medium` | T5 | 200 | — | OK | chatgpt-web | `7a237615-a380-44b9-8281-684b1856d62d` | 135971 | — |
| reteste | `auto-medium` | T6 | 200 | — | OK | chatgpt-web | `cc9e451c-9c71-4f55-a9cb-2f49b6fe8d61` | 139385 | — |
| reteste | `auto-high` | subagents | 200 | — | OK | chatgpt-web | `db464403-5c08-4d05-9b71-c9f3ca6114df` | 142441 | — |
| reteste | `auto-high` | pcCasa | 200 | — | OK | chatgpt-web | `a35a9bd7-44a0-43fe-8fa3-f0979d070a51` | 145085 | — |
| reteste | `auto-high` | pcAtendimento | 200 | — | OK | chatgpt-web | `711471a4-20f7-4fbd-bb20-77f9b7808b0b` | 145967 | — |
| reteste | `auto-high` | T1 | 200 | — | OK | chatgpt-web | `4f045d35-b24c-4301-be24-a5cbf33a4db0` | 150145 | — |
| reteste | `auto-high` | T2 | 200 | — | OK | chatgpt-web | `76cd0f55-293f-4b29-9247-107c766a17b7` | 159498 | — |
| reteste | `auto-high` | T3 | 200 | — | OK | chatgpt-web | `025b6308-65f6-48c4-b46a-366b53904d67` | 155214 | — |
| reteste | `auto-high` | T4 | 200 | — | OK | chatgpt-web | `f19d0340-39ea-439a-9d8f-09088ea76661` | 161250 | — |
| reteste | `auto-high` | T5 | 200 | — | OK | chatgpt-web | `93e328ac-b99e-4018-b8b9-e7ae193292eb` | 156528 | — |
| reteste | `auto-high` | T6 | 200 | — | OK | chatgpt-web | `e6df2a80-78ed-4fa3-aa79-53865fa341a9` | 170089 | — |
| reteste | `chatgpt-web-low` | subagents | 200 | — | OK | chatgpt-web | `79abb583-1697-4418-b75f-8398beeaa5d5` | 22686 | — |
| reteste | `chatgpt-web-low` | pcCasa | 200 | — | OK | chatgpt-web | `09426e8f-2e03-4a9b-8aa1-f1489f71313f` | 22506 | — |
| reteste | `chatgpt-web-low` | pcAtendimento | 200 | — | OK | chatgpt-web | `92b3387f-17e8-4312-a869-7d529e5a5d67` | 22886 | — |
| reteste | `chatgpt-web-low` | T1 | 200 | — | OK | chatgpt-web | `75dc75c6-e0c1-423c-94bd-25dcd5ca4328` | 27053 | — |
| reteste | `chatgpt-web-low` | T2 | 200 | — | OK | chatgpt-web | `b10d32f2-6dc4-443c-93ae-cbb21f8ae8cc` | 21806 | — |
| reteste | `chatgpt-web-low` | T3 | 200 | — | OK | chatgpt-web | `156ccc88-1fe5-4525-b299-b332d47721fb` | 23677 | — |
| reteste | `chatgpt-web-low` | T4 | 200 | — | OK | chatgpt-web | `8bc750e3-8694-40d3-b742-e271620ce3e1` | 22699 | — |
| reteste | `chatgpt-web-low` | T5 | 200 | — | OK | chatgpt-web | `1fd66134-acda-416b-9300-92089dcc66cf` | 21963 | — |
| reteste | `chatgpt-web-low` | T6 | 200 | — | OK | chatgpt-web | `8f50bed5-1575-407c-a0cf-c79225951353` | 23124 | — |
| reteste | `chatgpt-web-medium` | subagents | 200 | — | OK | chatgpt-web | `679d9fdf-524c-4639-8bec-8aeddbf31a7f` | 24354 | — |
| reteste | `chatgpt-web-medium` | pcCasa | 200 | — | OK | chatgpt-web | `aaf74c7e-c5d1-4377-8404-0a8331225cd6` | 23186 | — |
| reteste | `chatgpt-web-medium` | pcAtendimento | 200 | — | OK | chatgpt-web | `09eee061-10d2-4737-8f36-ea6008837eec` | 23046 | — |
| reteste | `chatgpt-web-medium` | T1 | 200 | — | OK | chatgpt-web | `0ed7cb41-c5a3-499d-a271-0ac7fa6c9a69` | 23719 | — |
| reteste | `chatgpt-web-medium` | T2 | 200 | — | OK | chatgpt-web | `4329876c-cb22-41fd-9566-8288491c1d14` | 23410 | — |
| reteste | `chatgpt-web-medium` | T3 | 200 | — | OK | chatgpt-web | `58d96e3f-ec92-4fa6-873f-7985f334ee81` | 23099 | — |
| reteste | `chatgpt-web-medium` | T4 | 200 | — | OK | chatgpt-web | `eff19414-c1d7-42b7-acf0-7c3e841b82f9` | 22721 | — |
| reteste | `chatgpt-web-medium` | T5 | 200 | — | OK | chatgpt-web | `875ef28b-05fc-489f-a49c-542294acaac9` | 23654 | — |
| reteste | `chatgpt-web-medium` | T6 | 200 | — | OK | chatgpt-web | `7a89afea-d9b9-4474-bcca-58a085960c82` | 23081 | — |
| reteste | `chatgpt-web-high` | subagents | 200 | — | OK | chatgpt-web | `a2eaf5bc-852f-44fc-8864-a2c201b54f59` | 24478 | — |
| reteste | `chatgpt-web-high` | pcCasa | 200 | — | OK | chatgpt-web | `0248003a-318e-417d-80ed-41ecfee5cabd` | 24903 | — |
| reteste | `chatgpt-web-high` | pcAtendimento | 200 | — | OK | chatgpt-web | `2432e1c8-7075-419c-9cad-d0e48e1323bd` | 22906 | — |
| reteste | `chatgpt-web-high` | T1 | 200 | — | OK | chatgpt-web | `719c3e27-959a-403a-bf48-8a355c0fbffc` | 23571 | — |
| reteste | `chatgpt-web-high` | T2 | 200 | — | OK | chatgpt-web | `5902566f-7439-4484-9a3e-154b96776452` | 23071 | — |
| reteste | `chatgpt-web-high` | T3 | 200 | — | OK | chatgpt-web | `344f9511-aeb0-41f5-a4ef-79d572664017` | 23080 | — |
| reteste | `chatgpt-web-high` | T4 | 200 | — | OK | chatgpt-web | `a2c4d86e-cb02-491c-aeaa-801f177db6f6` | 22723 | — |
| reteste | `chatgpt-web-high` | T5 | 200 | — | OK | chatgpt-web | `7eabe067-e356-4107-b385-33f681a74d7f` | 25674 | — |
| reteste | `chatgpt-web-high` | T6 | 200 | — | OK | chatgpt-web | `33dae2bd-d413-4dca-aad8-13d5d669eb8c` | 23986 | — |
| retomada | `claude-web` | subagents | 200 | — | OK | claude-web | `457d02bd-870d-406c-88ae-c18c2892743d` | 18256 | — |
| retomada | `claude-web` | pcCasa | 200 | — | OK | claude-web | `fc98cf61-a257-44ce-887f-6a6dbb0945b6` | 10681 | — |
| retomada | `claude-web` | pcAtendimento | 200 | — | OK | claude-web | `e27c055a-c93c-42c6-b207-6e596e71e076` | 12000 | — |
| retomada | `claude-web` | T1 | 200 | — | OK | claude-web | `862d19b8-6741-4dd4-99c2-e56da766fa9d` | 30267 | — |
| retomada | `claude-web` | T2 | 200 | — | OK | claude-web | `ad382afb-bdc5-4ea5-ae01-824a237f3bba` | 32390 | — |
| retomada | `claude-web` | T3 | 200 | — | OK | claude-web | `cb659950-dee7-4566-8778-3925139ee306` | 30116 | — |
| retomada | `claude-web` | T4 | 200 | — | OK | claude-web | `ef92fb61-7432-4212-a6d8-2ce1f05803f2` | 29780 | — |
| retomada | `claude-web` | T5 | 200 | — | OK | claude-web | `5ec07fa7-a0e0-4b3e-973c-9b986389f6c8` | 30054 | — |
| retomada | `claude-web` | T6 | 200 | — | OK | claude-web | `1b4918a6-34bb-42d6-a04f-517eed7009e5` | 28724 | — |
| retomada | `deepseek-web` | subagents | 200 | — | OK | deepseek-web | `ec4827c9-544a-45d9-9f22-c4d8953d1228` | 12020 | — |
| retomada | `deepseek-web` | pcCasa | 200 | — | OK | deepseek-web | `25e757aa-f4fc-4bff-a95e-4951a65daf57` | 11137 | — |
| retomada | `deepseek-web` | pcAtendimento | 200 | — | OK | deepseek-web | `fd91f0b5-55ae-487d-a5f0-35743cc22dff` | 11939 | — |
| retomada | `deepseek-web` | T1 | 500 | — | captcha_required | — | `8d140220-6087-4c15-9cc0-7cb623771803` | 25467 | — |
| retomada | `zai-web` | subagents | 200 | — | OK | zai-web | `9445b543-e3e4-4078-b36e-8f006cf4ae77` | 12968 | — |
| retomada | `zai-web` | pcCasa | 200 | — | OK | zai-web | `0c062c31-a80a-498b-ac8a-07b8bf809e93` | 14606 | — |
| retomada | `zai-web` | pcAtendimento | 200 | — | OK | zai-web | `6c50f9bc-99ad-49ce-8781-2b42046b653a` | 13392 | — |
| retomada | `zai-web` | T1 | — | 500 | CLIENT_TIMEOUT | — | `7084a39a-4b09-4706-8753-cb969f9a0ebc` | 276208 | 329652 |
| retomada | `perplexity-web` | subagents | 200 | — | OK | perplexity-web | `53e3ce3b-3bf6-4596-b3d4-98a28a46393d` | 12619 | — |
| retomada | `perplexity-web` | pcCasa | 200 | — | OK | perplexity-web | `c2946dd0-2986-4614-a42d-b002ad53cd18` | 11402 | — |
| retomada | `perplexity-web` | pcAtendimento | 200 | — | OK | perplexity-web | `a3cd9bf3-35e3-47e1-b1ee-c413add6f2e2` | 12269 | — |
| retomada | `perplexity-web` | T1 | 200 | — | OK | perplexity-web | `43cf7b8c-578e-4f6a-aa28-8b8fe79b9d33` | 31098 | — |
| retomada | `perplexity-web` | T2 | 200 | — | OK | perplexity-web | `f60763fc-77cf-4008-aafe-44251718cf30` | 33362 | — |
| retomada | `perplexity-web` | T3 | 200 | — | OK | perplexity-web | `c37d0fed-70e5-421a-9618-37adfc2b48e5` | 33656 | — |
| retomada | `perplexity-web` | T4 | 200 | — | OK | perplexity-web | `81b3ec2b-b748-456b-9cab-a2bdfe2e6ffb` | 34561 | — |
| retomada | `perplexity-web` | T5 | 200 | — | OK | perplexity-web | `a54060d6-ae9a-4dab-9708-12d8f474268f` | 31597 | — |
| retomada | `perplexity-web` | T6 | 200 | — | OK | perplexity-web | `0434d046-dfae-4bf8-8339-af0c251219e6` | 30598 | — |
| retomada | `grok-web` | subagents | 200 | — | OK | grok-web | `0aeb795f-fadc-4def-92ea-cecd98ba49e5` | 13466 | — |
| retomada | `grok-web` | pcCasa | 200 | — | OK | grok-web | `4e85dcbb-5597-4809-bf6a-2f6b439ad3a7` | 11769 | — |
| retomada | `grok-web` | pcAtendimento | 200 | — | OK | grok-web | `7038c06f-56ba-4a23-9780-c8c5d6564b0d` | 12986 | — |
| retomada | `grok-web` | T1 | 200 | — | OK | grok-web | `a1c35fe3-5dc5-491d-8992-f90f7f15c9d6` | 42187 | — |
| retomada | `grok-web` | T2 | 200 | — | OK | grok-web | `d979aa29-08a3-437d-b6bb-2fa561ff40d8` | 39027 | — |
| retomada | `grok-web` | T3 | 200 | — | OK | grok-web | `f5013d57-d4c3-4bf4-950f-0cce94933578` | 36840 | — |
| retomada | `grok-web` | T4 | 200 | — | OK | grok-web | `8182ea51-8511-4cdb-96e8-fb033b2d834f` | 36562 | — |
| retomada | `grok-web` | T5 | 200 | — | OK | grok-web | `cf66651c-bace-48a3-b43b-e906793589fd` | 37406 | — |
| retomada | `grok-web` | T6 | 200 | — | OK | grok-web | `35161e11-985d-4d38-bae8-f73db870903d` | 36065 | — |
| retomada | `meta-web` | subagents | 200 | — | OK | meta-web | `1525e344-5030-4786-b848-2a5dacfbe8c1` | 13625 | — |
| retomada | `meta-web` | pcCasa | 200 | — | OK | meta-web | `c6d43c9f-1cda-40e4-ba5a-df855a187e65` | 11709 | — |
| retomada | `meta-web` | pcAtendimento | 200 | — | OK | meta-web | `43b9b2d9-2c46-4dab-931c-7d7fbebee67c` | 13268 | — |
| retomada | `meta-web` | T1 | 200 | — | OK | meta-web | `b45e247b-29c9-4f1a-86d9-821861ba2ef2` | 31902 | — |
| retomada | `meta-web` | T2 | 200 | — | OK | meta-web | `577394c4-2935-451c-af96-029cc2672ac6` | 33660 | — |
| retomada | `meta-web` | T3 | 200 | — | OK | meta-web | `58d5e774-59e8-48b0-8c95-a1deab973fc4` | 33553 | — |
| retomada | `meta-web` | T4 | 200 | — | OK | meta-web | `e39a0e7e-e53e-4c42-9c9c-3a09664bdd01` | 34519 | — |
| retomada | `meta-web` | T5 | 200 | — | OK | meta-web | `e6cb48d1-9152-4ca3-8096-5d8ffe9a22d2` | 32388 | — |
| retomada | `meta-web` | T6 | 200 | — | OK | meta-web | `094e14ec-1ed1-4a57-8c5a-6b76d0e317fb` | 33196 | — |

### Probes sem prompt

| Rodada | Provedor | HTTP | Código | `requestId` | Latência (ms) |
| --- | --- | --- | --- | --- | ---: |
| inicial | `chatgpt-web` | 200 | ok | `e2631a38-3976-4de2-ab20-cbfdfc93252c` | 41 |
| inicial | `claude-web` | 409 | unavailable | `e65c0d76-d320-47bb-871d-cd5b3bada64f` | 2231 |
| inicial | `gemini-web` | 200 | ok | `914d6fb5-7df7-4cd2-9e97-65cc55879ddb` | 4994 |
| inicial | `qwen-web` | 409 | unavailable | `3f5c65f5-2bb6-4a81-80a8-6d77fcc99f53` | 4679 |
| inicial | `deepseek-web` | 409 | cdp_tab_missing | `00c40f61-bcfa-41fe-8e13-acc7f8f150fb` | 21 |
| inicial | `kimi-web` | 200 | ok | `8d5292ea-33fb-430a-b2cb-08384c602206` | 1815 |
| inicial | `zai-web` | 409 | cdp_tab_missing | `1a6ed560-41f3-4314-8035-d63f6b4031fc` | 45 |
| inicial | `mimo-web` | 200 | ok | `61527354-d5fe-4c9b-b28c-2ceafadc5d7c` | 1756 |
| inicial | `perplexity-web` | 409 | cdp_tab_missing | `4006df4f-4ac8-409b-83f6-87f0439d5c6f` | 54 |
| inicial | `grok-web` | 409 | cdp_tab_missing | `1dedc9e5-0b14-4143-af8f-da4275466622` | 20 |
| inicial | `meta-web` | 409 | cdp_tab_missing | `a3885e78-1219-47c5-8d37-cc3494ebe557` | 11 |
| inicial | `llama-cpp` | 200 | ok | `9325243b-7559-4785-b714-e21d525b334e` | 13 |
| inicial | `amazonia-web` | 200 | ok | `a9f0e3e8-12f0-4e72-8eb1-92afebdcea60` | 1768 |
| inicial | `maritaca-web` | 409 | cdp_tab_missing | `fea1676b-24b8-48a2-9f05-c2d9b2b1e118` | 1612 |
| inicial | `poe-web` | 200 | ok | `20af2176-587b-4a3d-b9f8-3d4ee8b7c49b` | 1616 |
| inicial | `copilot-web` | 200 | ok | `db22969c-ddf7-482d-9ded-df6971e123b2` | 1604 |
| inicial | `mistral-web` | 200 | ok | `3f0260ec-97dd-4be1-bd22-a276eda655fe` | 1893 |
| retomada | `claude-web` | 200 | ok | `36dd5487-a2a1-4b47-8c69-45f4e1af08d0` | 11030 |
| retomada | `qwen-web` | 409 | unavailable | `67aeac3e-d45f-437f-a9f1-fd6827496619` | 13547 |
| retomada | `deepseek-web` | 200 | ok | `4f2e70bf-c3ab-48e0-b1f4-cdf645e39414` | 11598 |
| retomada | `zai-web` | 200 | ok | `129b6c22-14ed-4ec9-9b04-523b9f5e8cae` | 10604 |
| retomada | `perplexity-web` | 200 | ok | `f384dac4-baa6-4f1c-9703-f22c9c35f0a0` | 10846 |
| retomada | `grok-web` | 200 | ok | `e5204217-b302-4836-aa39-4f6b973e5bdf` | 10695 |
| retomada | `meta-web` | 200 | ok | `11f84cdb-d84d-473b-b8e4-693316b8c1a9` | 10703 |
| retomada | `kimi-web` | 200 | ok | `2d871d11-772b-4a20-aef3-cd665b22ac1a` | 10654 |
| reteste | `maritaca-web` | 200 | ok | `ce0eb14c-6ade-489f-a721-6faf152bd910` | — |

## Grok no Telegram em 04/12/2026 — repetição após expiração

Os eventos abaixo estão em America/Sao_Paulo. Em todas as falhas, a rota pedida foi `grok-web`, sem provedor final ou fallback registrado no Router.

| Conclusão no Router | HTTP | Latência | requestId |
| --- | ---: | ---: | --- |
| 00:45:11 | 500 | 12.948 ms | `2645a4ab-6253-452d-beb9-147586b296ec` |
| 00:45:25 | 500 | 12.827 ms | `c4f7919c-3082-4631-95e2-1b90cd7740f3` |
| 10:16:55 | 500 | 22.240 ms | `7b37ab63-8c45-49d0-b8b3-715aa7eb4a8b` |
| 10:17:12 | 500 | 15.685 ms | `040759d6-4401-4f77-8aca-47a15804deb3` |
| 10:24:01 | 500 | 344.125 ms | `fe15fce1-09dc-4630-8628-8d6d25550c4a` |
| 10:29:47 | 500 | 343.146 ms | `53d24098-dff0-49b2-ab9d-cd43115c1e7d` |

Às 00:45, o Gateway repetiu a rota após `ROUTER_ALL_ROUTES_FAILED`. Os registros daquela janela classificaram o erro na fronteira HTTP e não preservaram a etapa interna do adaptador. Às 10:16–10:17, o journal registrou `stage=tool_planner` e `requiresTools=true` em ambos os 500. O grupo enviava uma transcrição maior antes de `/new` e `/reset`. O teste reproduziu como uma citação estruturada ou histórico de mensagens anexado ao turno podia contaminar a decisão de ferramenta. O parser agora retira metadados declarados e o histórico delimitado por linha em branco ao identificar o texto humano.

O pedido feito às 10:18 passou com `requiresTools=false`. Foram duas tentativas seriadas do mesmo Grok, em torno de 5m44s e 5m43s. A etapa de provedor levou 328.690 ms e 327.582 ms. O adaptador configurável devolvia `PROVIDER_FAILURE` no timeout de geração mesmo depois de o navegador reconhecer o envio. Isso virou HTTP 500 e o OpenClaw tentou de novo. O teste do adaptador reproduziu esse caminho sem conexão externa.

Após a correção, a expiração após envio reconhecido produz HTTP 409 com `PROVIDER_POST_DISPATCH_AMBIGUITY`. O Router interrompe a rota sem passar o mesmo turno para outro provedor. O prazo padrão de espera pela resposta ordinária nos adaptadores configuráveis passou a 120 s, configurável por variável de ambiente. A continuação de ferramentas mantém orçamento separado. Porta 17844 em loopback, seleção de `auto` e `safeguard` foram preservados. A análise delegada ao Téo pela rota interna foi concluída e conferida contra a implementação e o journal.

Validação técnica: `typecheck` limpo, 254 testes aprovados em 30 arquivos, 4/4 checksums em Windows x64 e Linux x64, `/health` e `/health/providers` HTTP 200 e configuração do Gateway válida.

O classificador de falhas da versão instalada do OpenClaw confirmou `terminal=true`, `retryable=false` e `fallback=false` para `PROVIDER_POST_DISPATCH_AMBIGUITY`. Um ensaio isolado completo com servidor HTTP sintético excedeu seu prazo e não foi usado como evidência de conclusão ponta a ponta.

Reteste ao vivo após a recarga: uma chamada com “Oi” pelo Gateway em sessão isolada do canal Telegram terminou em HTTP 409, `PROVIDER_POST_DISPATCH_AMBIGUITY`, com um único recibo Grok e sem fallback ou ferramenta (`6e88c137-95fb-47dc-b038-4bcaf8ef1b8d`, 166.613 ms incluindo preparação e fila). A requisição de controle pelo endpoint `/openclaw/v1/responses` devolveu HTTP 200 com conteúdo de resposta pela rota Grok (`cb81055a-c68d-4a95-84d9-7b9c67a6c0d3`, 41.934 ms). O ensaio do Gateway confirmou o encerramento sem reenvio. A entrega de uma resposta bem-sucedida no grupo real ainda não foi confirmada.

## Claude Web no Telegram em 04/12/2026 — IP local e acompanhamento

Horários em America/Sao_Paulo. A auditoria cruzou o Router Web e o journal do Gateway. Os registros HTTP 500 se referem à rota explícita `claude-web` e à repetição do mesmo turno.

| Conclusão | HTTP | Latência | requestId | Evidência |
| --- | ---: | ---: | --- | --- |
| 12:05:48 | 200 | 40.373 ms | `5c127b58-4ec9-4187-b41b-1e2aa4b03d15` | Saudação respondida, sem ferramenta |
| 12:15:33 | 200 | 43.207 ms | `ed508408-71f0-4c20-babc-35c75aa7b2aa` | Consulta de IP encaminhada como texto, sem emissão de ferramenta |
| 12:17:58 | 500 | 21.822 ms | `fb1f594c-e22d-4c2f-8571-fa42d2cd3232` | `ROUTER_ALL_ROUTES_FAILED`, planejador local |
| 12:18:15 | 500 | 16.020 ms | `11b6d58e-97fa-443a-aa0e-5c1e07aef027` | Repetição pelo Gateway, mesma etapa de falha |

O turno de acompanhamento chegou por SSE, com oito itens no histórico, incluindo seis registros com papel de usuário e dois de assistente, com 16 ferramentas e sem `previous_response_id`. O Router interpretou o verbo de uma pergunta sobre capacidade ou estado como ordem de execução. O journal registrou `stage=tool_planner` e `requiresTools=true` em ambas as falhas. O conteúdo completo do payload não foi persistido nos logs. O teste de regressão reconstruiu sua estrutura com conteúdo sintético.

A consulta local de IP passa a acionar o contrato `exec` quando declarado. O planejador emite um comando fixo somente leitura e respeita o nó explícito. PC-CASA recebe PowerShell e PC-ATENDIMENTO recebe o comando do ambiente Linux/WSL2. O resultado desse `exec` pode ser devolvido diretamente à sessão na continuação. A pergunta de acompanhamento não aciona o planejador só por citar execução de comandos. Pedidos afirmativos e explícitos de execução continuam válidos. O Téo completou uma revisão interna da localização do planejador. Sua recomendação foi conferida contra o código.

### Reteste de três turnos no Gateway

Todos os turnos foram executados na mesma sessão isolada do canal Telegram, com `router-web/claude-web`, sem publicar no grupo real.

| Turno | HTTP | Latência no Router | requestId | Ferramenta |
| --- | ---: | ---: | --- | --- |
| Saudação | 200 | 39.958 ms | `868fb1cf-0e01-4c0a-8f9a-6e3a70587d36` | Nenhuma |
| Consulta de IP | 200 | 16.276 ms | `b258a155-c3f4-476a-9d28-f1ba259668f8` | Um `exec` solicitado |
| Continuação da consulta | 200 | 16.076 ms | `72655416-a0a5-4ce4-9271-3835e77c36ca` | Um `exec` retornado, IPv4 presente no resultado final |
| Acompanhamento | 200 | 40.661 ms | `fe7c0466-88bf-4781-9d65-c5b78bb0686f` | Histórico do `exec` anterior, nenhuma nova chamada |

`/health` e `/health/providers` responderam 200. Gateway saudável, configuração válida, 24 IDs em paridade e `safeguard` ativo. `typecheck` aprovado, 258 testes em 30 arquivos e 4/4 checksums em Windows e Linux. O endereço retornado ficou fora da auditoria.

## Homologação no grupo Router web testes em 04/12/2026

Claude Web foi homologado na mesma sessão do Telegram, com consulta somente leitura no PC-ATENDIMENTO (Linux/WSL2), acompanhamento contextual sem nova execução e consulta direcionada ao PC-CASA (Windows). A validação no grupo confirmou os dois nós. Os recibos de `/health/logs` e do registro persistido confirmam as etapas do `exec` e a continuidade dos três turnos.

Horários de conclusão em America/Sao_Paulo. Latência medida pelo Router Web.

| Hora | Etapa | HTTP | Latência | requestId |
| --- | --- | ---: | ---: | --- |
| 13:18:21 | PC-ATENDIMENTO (Linux/WSL2), emissão de `exec` | 200 | 16.329 ms | `224cfdd3-cf10-4789-bb01-9e2626f20494` |
| 13:18:38 | PC-ATENDIMENTO (Linux/WSL2), retorno de `exec` | 200 | 15.844 ms | `9616bd4e-5d57-4313-849b-c786cd7f5c21` |
| 14:01:40 | Acompanhamento na mesma sessão, sem novo `exec` | 200 | 44.598 ms | `4ecd69b7-8191-4deb-9c65-6a408d9547d7` |
| 14:07:49 | PC-CASA (Windows), emissão de `exec` | 200 | 16.692 ms | `16619419-9ced-426e-b2e8-bf687651f8da` |
| 14:08:30 | PC-CASA (Windows), retorno de `exec` | 200 | 16.078 ms | `6e312d57-0f23-47c2-801a-d3e4f25c0cd4` |
