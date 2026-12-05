# Livro Mestre — Router Web (atualização de 02/12/2026)

## Repositório público e release v0.1.0 publicada

Após autorização do proprietário, o repositório passou à visibilidade pública
e o rascunho `v0.1.0` foi publicado. O CI de `main` e o do commit da tag
estavam aprovados. A conferência da árvore rastreada não encontrou `.env` nem
artefatos sensíveis. [Repositório público](https://github.com/flaviofpestana/router-web)

Os quatro ZIPs publicados cobrem Windows x64, Linux x64, macOS Apple Silicon e
macOS Intel. Os cinco anexos, incluindo o índice `SHA256SUMS`, preservaram os
hashes validados. [Release v0.1.0](https://github.com/flaviofpestana/router-web/releases/tag/v0.1.0)

## Migração de licença do Router Web

O titular adotou `AGPL-3.0-only` para o código próprio, copyright (C) 2026
Flávio Ferreira Pestana. A bridge vendorizada preserva a licença MIT e os
avisos das 107 dependências continuam nos pacotes. Os manifestos standalone
leem a licença de `package.json`. A tag `v0.1.0` identifica a fonte
correspondente (`a5c91197b8eef22ce076f3a659053a08c35f2c43`) aos quatro ZIPs AGPL
publicados. O histórico anterior registra a licença MIT usada nos snapshots
daquela época. [CI da migração](https://github.com/flaviofpestana/router-web/actions/runs/47457264821)

O fluxo de PR, testes e privacidade está em [CONTRIBUTING.md](../CONTRIBUTING.md).
O reporte responsável e as fronteiras de execução estão em [SECURITY.md](../SECURITY.md).

## Histórico do primeiro push privado e do rascunho v0.1.0 inicial

O primeiro push enviou `3a78eabddadd7d0b77abef92ee195ce6afa158b3` à branch `main`. A visibilidade foi verificada como privada. [Repositório Router Web](https://github.com/flaviofpestana/router-web)

O commit `d3857623b79a3dfd699cf0c55421e9d7e8207a9a` corrigiu a leitura do histórico no primeiro push pelo Gitleaks e a dependência de um lançador local na suíte de testes. O CI aprovou typecheck, 262 testes, build, auditoria de licenças e 16/16 checksums em cada um dos quatro alvos. As varreduras do histórico e dos pacotes encontraram zero alertas. O runner Linux também executou o instalador e os dois binários. [Execução do CI](https://github.com/flaviofpestana/router-web/actions/runs/47454650349)

O rascunho inicial correspondia ao commit aprovado dessa rodada. Os ZIPs para Windows x64, Linux x64, macOS Apple Silicon e macOS Intel e o índice `SHA256SUMS` conferiram com os cinco hashes retornados pelo GitHub naquela verificação.

Este registro complementa o livro mestre de 01/12/2026. Ele não contém credenciais, cookies, tokens, conteúdo de conversas, URLs de abas nem caminhos de perfis de navegador.

## Alteração: validação segura do Chrome dedicado

### Causa raiz investigada

O bloqueio inicial teve duas camadas independentes:

1. O controle de segurança da automação do Codex não conseguiu determinar com confiança a URL da janela do Chrome no Windows. Esse controle fica fora do Router Web, interrompe antes de qualquer ação sobre a janela e foi preservado sem alteração.
2. Na infraestrutura do Router Web, o endpoint CDP dedicado configurado não respondia inicialmente. As verificações de `/json/version` e `/json/list` falharam e não havia processo Chrome do Windows anunciado na porta de depuração dedicada. O Router estava saudável em `127.0.0.1:17844`; o problema era exclusivamente a disponibilidade da ponte CDP.

### Correção aplicada

- Criado `src/providers/web/cdp-endpoint.ts`.
- Antes de `connectOverCDP`, Claude Web, Gemini Web e os provedores configuráveis agora verificam deterministicamente `/json/version` e `/json/list`.
- A seleção de uma aba existente só aceita URL cujo hostname seja exatamente o do provedor. URLs inválidas, `about:blank` e domínios parecidos não são reutilizados.
- Se CDP não responder ou sua lista de destinos for inválida, o Router falha fechado com uma causa técnica sanitizada: não anexa, não abre uma página e não imprime endpoint, URL, cookies ou detalhes internos.
- O inicializador do Chrome dedicado deixou de gravar o caminho do perfil no log ou na mensagem de recusa. Ele continua recusando substituir uma sessão autenticada sem CDP.

## Evidências de validação

| Verificação | Resultado |
| --- | --- |
| Teste RED de CDP | Falhou como esperado antes da criação do módulo, por módulo ausente |
| Testes de CDP após implementação | 3 aprovados, 0 falhas |
| Teste RED de privacidade do inicializador | Falhou como esperado ao detectar caminho de perfil no log |
| Teste do inicializador após correção | 4 aprovados, 0 falhas |
| Typecheck | aprovado |
| Suíte oficial isolada | 191 aprovados, 0 falhas, 578 expectativas, 25 arquivos |
| Health do Router | HTTP 200 em `127.0.0.1:17844/health` após recarga controlada |
| Catálogo do Router | 20 IDs, incluindo rotas Web e `llama-cpp`, sem Drael |
| Falha segura sem CDP | HTTP 500 com causa sanitizada; sem endpoint nem marcador sensível no corpo |
| Chrome dedicado após inicialização segura | `/json/version` e `/json/list` válidos; anexação Playwright confirmada; destinos Gemini e Claude reconhecidos somente por host exato |

Nenhuma aba foi navegada nesta validação. O Chrome dedicado foi iniciado pelo script existente com proteção de não substituir sessão; a inspeção só consultou metadados CDP e fez anexação efêmera.

## Estado das cinco etapas de implantação

| Etapa | Estado | Evidência e pendência |
| --- | --- | --- |
| 1. Gateway OpenClaw | Estabilizado parcialmente | Foi feito backup privado da configuração antes da mudança. O `RestartSec` do serviço de usuário foi reduzido de 60 s para 5 s, o daemon foi recarregado e o gateway voltou a responder após a inicialização normal. `openclaw config validate` aprovou. Permanece um limite de desligamento de 5 s do gerenciador de usuário, que exige ação administrativa, além de drift de 9 plugins que requer atualização coordenada do Gateway; não houve alteração de porta, bind, Tailscale ou compactação. |
| 2. Isolamento da suíte | Concluída | `bunfig.toml` limita a raiz de testes e `bun test` não percorre o repositório vendorizado. A suíte atual passou integralmente. |
| 3. Observabilidade `requestId` | Concluída | Cabeçalho e log estruturado registram ID, modelo solicitado, provedor final, fallback, ferramentas resumidas, status e latência sem prompts, respostas ou segredos. |
| 4. Qwen e validação ao vivo | Pendente de aceitação visual | O fluxo defensivo e `docs/VALIDACAO-AO-VIVO.md` existem; ainda é necessário provocar o popup real após inatividade e confirmar o modal manualmente. CAPTCHA e termos não são automatizados. |
| 5. Pré-release GitHub | Parcialmente concluída | `LICENSE` raiz e `package.json` agora declaram MIT, copyright 2026 Flávio Ferreira Pestana. O empacotamento e os checksums foram repetidos (4/4 válidos em cada alvo); a auditoria de rastreados não encontrou artefatos privados. Falta repetir Gitleaks em CI/ambiente preparado antes de publicação pública. |

## Próximas ações seguras

1. Executar o roteiro manual de Qwen no navegador dedicado após período de inatividade.
2. Solicitar ao administrador a ampliação do limite de desligamento do gerenciador de usuário do WSL e planejar o alinhamento dos 9 plugins com uma atualização compatível do Gateway.
3. Executar Gitleaks em CI ou em ambiente de release preparado antes de publicação pública.
4. Repetir os checks de empacotamento e checksum após qualquer alteração posterior de código.

## Atualização controlada de Gateway e pré-release — 02/12/2026

- Antes da alteração, foi confirmado um backup datado e privado de `openclaw.json` e da unidade renderizada do serviço. Nenhuma credencial, caminho de perfil, token ou conteúdo de conversa foi registrado neste documento.
- O diagnóstico mostrou inicialização normal mais lenta que uma checagem imediata e eventos históricos de encerramento inesperado sem causa determinável no status. Os registros recentes também indicam pausas periódicas do loop de eventos durante atividade do processo. Como ajuste mínimo e reversível, apenas `RestartSec` passou de 60 s para 5 s; a unidade foi recarregada e reiniciada.
- Após a janela de inicialização, `openclaw gateway status` confirmou conectividade local e o Router Web preservou HTTP 200 em `127.0.0.1:17844/health`. `openclaw config validate` aprovou. A compactação `safeguard`, o modo `auto`, a porta do Router e configurações de rede não foram alterados.
- O status ainda identifica que o gerenciador de usuário do host encerra serviços após 5 s; alterar isso requer privilégio administrativo e não foi tentado. Há 9 plugins globais abaixo da API esperada por versões mais novas do Gateway; Telegram não está entre eles e Router Web não é plugin. Nenhum upgrade forçado foi aplicado.
- A licença raiz foi definida como MIT, copyright 2026 Flávio Ferreira Pestana. A auditoria de licenças passou com 107 pacotes, zero identificadores ausentes e zero incompatibilidades. Os pacotes standalone Windows e Linux registram MIT e tiveram 4/4 checksums verificados em cada alvo.
- A auditoria de arquivos rastreados não encontrou perfis, sessões, bancos de conversa, capturas ou credenciais. O único caminho com formato de ambiente é o template público `.env.example`, sem atribuição de credencial. A varredura sanitizada não encontrou padrões diretos de credencial; Gitleaks não está disponível neste ambiente e deve ser repetido em CI/ambiente preparado antes da publicação.

## CI e validação controlada do Qwen — 02/12/2026

- O workflow existente `.github/workflows/ci.yml` foi atualizado, sem criar
  jobs duplicados. Em `push` e `pull_request`, o job de segurança usa
  `gitleaks/gitleaks-action@v2` após checkout de histórico completo. O job de
  verificação instala Bun de forma congelada e executa typecheck, a suíte
  isolada, build, auditoria de licenças, empacotamento standalone, varredura
  Gitleaks da superfície gerada e checksums.
  O único token referido é o `GITHUB_TOKEN` efêmero do GitHub Actions; não há
  segredo proprietário configurado no workflow.
- Pré-voo seguro do Qwen: health HTTP 200, um ID `qwen-web` em `/v1/models` e
  endpoint CDP dedicado com uma página de hostname exato. Uma única chamada
  curta e inócua respondeu HTTP 200 e entregou `x-request-id`. Não houve
  sinal automático de CAPTCHA, login ou termos; nenhuma aba foi aberta ou
  navegada e nenhum conteúdo da chamada foi registrado neste livro.
- A observabilidade foi verificada no contrato por testes: o evento contém ID
  de requisição, modelo solicitado, provedor final, fallback, ferramentas,
  status e latência, sem conteúdo ou credenciais. O stdout do processo ativo
  não está persistido no journal, por isso a linha literal da chamada ao vivo
  não foi recuperada. Definir retenção de logs estruturados é uma melhoria
  operacional futura, não uma evidência inventada.
- A confirmação visual do popup de idade do Qwen após inatividade continua
  pendente para quando houver um usuário no PC. O Router pode aceitar
  termos/cookies, confirmar o modal conhecido de idade e reutilizar sessão SSO
  já salva; CAPTCHA e qualquer solicitação de credencial nova continuam
  dependentes de ação humana.

## Painel, diagnóstico e retenção sanitizada — 02/12/2026

- Foram incluídos `GET /health/providers`, `GET /health/logs`,
  `POST /health/providers/:id/probe` e `GET /ui`. O painel é local, sem CDN,
  e não expõe conteúdo de conversas, URLs de abas, cookies, tokens ou perfis.
- Eventos de roteamento agora são persistidos em JSON Lines com rotação simples
  e espelho em memória dos últimos 50 eventos. O contrato permite apenas
  timestamp, requestId, modelo, provedor final, fallback, nomes/status de
  ferramentas, HTTP e latência. O diretório de logs está ignorado pelo Git.
- Depois da recarga controlada, `/health`, `/health/providers`, `/health/logs`
  e `/ui` retornaram HTTP 200. Foram encontrados 13 provedores registrados e
  11 abas de provedor detectadas por CDP. A sonda sem prompt do llama.cpp
  retornou indisponível; isso não alterou a porta, o modo auto ou a compactação
  do OpenClaw.
- Um erro proposital de modelo inexistente confirmou linha JSONL sanitizada e
  header `x-request-id`, sem gravar o conteúdo de entrada. A validação final
  passou com 195 testes, 0 falhas e 601 expectativas.
- Login/termos foram mantidos conforme decisão do usuário: sessões SSO já
  salvas podem ser reutilizadas, termos/cookies podem ser aceitos e o Qwen
  pode confirmar a data de nascimento conhecida. CAPTCHA e desafios anti-bot
  continuam falhando de modo fechado, sem mecanismo de evasão.
- A auditoria de probes sem prompt confirmou disponíveis Claude, Gemini, Qwen,
  DeepSeek, Kimi, Z.ai, MiMo, Perplexity, Groq e Meta. Grok reportou
  indisponibilidade; llama.cpp reportou indisponibilidade local; a ponte
  standalone do ChatGPT também reportou indisponibilidade. A correção posterior
  do diagnóstico passou a consultar a ponte ChatGPT diretamente, em vez de
  classificá-la incorretamente como falta de aba CDP.

## Recuperação local e compatibilidade Anthropic — 02/12/2026

- A ponte standalone ChatGPT estava parada e publicada em porta diferente da
  configuração do Router. Após backup, ela foi iniciada e a referência local
  do Router foi alinhada à porta já publicada; o probe passou sem login novo.
- O llama.cpp respondeu em loopback, mas o ID configurado não estava no
  catálogo retornado pelo próprio servidor. O ID foi alinhado de forma
  reversível, sem download ou troca de modelo, e o probe passou.
- Criada a compatibilidade `POST /v1/messages`: tradução de Messages Anthropic
  para Responses, JSON e SSE, `tool_use`/`tool_result`, propagação de
  `x-request-id` e o mesmo log sanitizado do núcleo. O smoke local retornou
  HTTP 200 e objeto `message` sem acionar provedor externo.
- Os probes finais sem prompt registraram `ok` para ChatGPT, Claude, Gemini,
  Qwen, DeepSeek, Kimi, Z.ai, MiMo, Perplexity, Groq, Meta e llama.cpp. Grok
  permanece `unavailable`; há aba detectada, mas a causa fornecida pelo
  adaptador é genérica. Não houve interação para login, CAPTCHA ou desafio.
- A suíte final: 198 testes aprovados, 0 falhas e 624 expectativas. Typecheck,
  auditoria de 107 licenças e 4/4 checksums em cada pacote standalone passaram.

## Correção Grok e validação de catálogo — 02/12/2026

- A inspeção estrutural da aba existente detectou que o compositor do Grok usa
  atualmente um rótulo acessível PT-BR, e que a interface também apresenta o
  placeholder inglês atual. O catálogo só reconhecia variantes históricas;
  por isso o probe falhava como `unavailable` apesar da sessão ativa.
- O adaptador passou a reconhecer as duas formas atuais, com teste unitário do
  seletor e teste de probe para host CDP exato. Nenhuma aba foi navegada,
  fechada ou substituída; nenhum conteúdo de conversa ou dado de sessão foi
  registrado.
- Com o serviço recarregado sem mudar porta, modo ou compactação, Grok e os
  demais 12 provedores retornaram `200 / ok` em probes sem prompt. A próxima
  validação humana continua sendo inferência real por provedor e o popup de
  idade do Qwen após inatividade.
- O fechamento desta rodada teve typecheck aprovado, 199 testes sem falhas e
  629 expectativas; os artefatos standalone Windows/Linux tiveram 4/4
  checksums válidos em cada alvo.

## Rodada Telegram: ferramentas e extração de respostas — 02/12/2026

- A telemetria sanitizada revelou que os probes de disponibilidade não cobrem
  o segundo turno de uma ferramenta. Groq e Kimi aceitaram o primeiro turno,
  mas o reconhecimento do envio do turno de síntese falhou de modo seguro com
  HTTP 409. Foram incluídos seletores de bolha do usuário para confirmar esse
  envio sem repetir solicitações ambíguas.
- Grok passou a ignorar um rótulo isolado de interface. MiMo passa a rejeitar
  indicadores intermediários e só aceita texto posterior. Meta remove a moldura
  da experiência A/B, preservando a primeira resposta válida. Cada caso está
  coberto por teste unitário.
- O `Context overflow` da ferramenta `openclaw` não veio do Router Web: o
  subagente herdava o primário Gemma local configurado com 4.096 tokens. Foi
  criado backup privado da configuração e o primário foi alinhado ao modelo
  utilitário de janela maior. A compactação `safeguard`, 6.000 tokens recentes
  e o precheck foram preservados. A configuração validou e o Gateway voltou a
  responder após recarga controlada.
- ChatGPT Web apresentou dois HTTP 500 em inferência real embora o health
  check estivesse pronto. O registro disponível só permite classificá-los como
  falha transitória/opaca de upstream da bridge; não havia marcador sanitizado
  de sessão, login, CAPTCHA ou timeout. Nenhuma mudança especulativa foi feita
  no bridge.
- Fechamento: typecheck aprovado; 203 testes, zero falhas e 638 expectativas;
  Windows e Linux empacotados, com 4/4 checksums válidos por alvo.
- O probe posterior do Groq retornou indisponível porque a aba exige login,
  sem sinal de CAPTCHA. Foi incluído o rótulo atual de login nos padrões de
  atenção para que o SSO previamente autorizado seja reconhecido; sem uma
  sessão aproveitável, a execução permanece bloqueada de modo seguro.

## 02/12/2026 — Ações do host: validação parcial responsável

- Probes e respostas textuais não são prova de execução local. O modelo Web
  somente solicita a ferramenta; OpenClaw é o executor autorizado de WSL,
  PowerShell, skills e plugins.
- Um ensaio read-only via OpenClaw registrou, para Claude Web, o ciclo de
  `exec` solicitado e devolvido pelo Router com HTTP 200. O conteúdo da ação
  e qualquer saída permaneceram fora dos registros e desta documentação.
- A bateria sequencial posterior expirou antes de fornecer recibos JSON do
  executor para ChatGPT, Claude e Gemini. Foi interrompida antes de repetir
  os mesmos timeouts com os demais provedores. Não se conclui nem sucesso nem
  incapacidade para eles.
- Pendente de homologação: um cenário read-only individual por provedor,
  confirmando `toolSummary` de OpenClaw sem falhas; cenários separados,
  igualmente inócuos, para PowerShell e para uma skill/plugin previamente
  definida.

## 02/12/2026 — Rechecagem de disponibilidade

- A rodada de probes sem prompt confirmou `200 / ok` para 12 provedores:
  ChatGPT, Claude, Gemini, Qwen, DeepSeek, Kimi, Z.ai, MiMo, Perplexity,
  Grok, Meta e llama.cpp.
- Groq retornou `409 / unavailable` por ausência de aba dedicada detectada.
  Não houve tentativa de login novo ou evasão; é necessária uma intervenção
  manual de sessão/aba antes de nova validação.
- Saúde operacional confirmada para `/health`, `/health/logs` e `/ui` (HTTP
  200).

## 02/12/2026 — Continuação de ferramenta e prazos

- A causa da expiração na bateria anterior foi o limite externo de 45 s usado
  pelo próprio ensaio `openclaw agent exec`, não o timeout normal de browser do
  Router. Isso explica por que ciclos observados entre 14 e 41 s ficaram sem
  recibo final estruturado.
- O Router agora usa prazo independente e limitado para síntese após
  `tool_result` (10 min por padrão, configurável). O executor interno do
  OpenClaw passou a ter prazo configurável de 12 min, alinhado a esse fluxo.
- Testes de contrato cobrem OpenClaw/Responses, OpenAI Chat Completions e
  Anthropic Messages com ferramenta e continuação. A suíte total fechou com
  205 testes, zero falhas e 644 expectativas; o empacotamento Windows/Linux
  foi refeito.
- A prova de execução no host segue pendente por provedor: cada homologação
  deve obter recibo read-only `toolSummary` sem falhas. Não há acesso direto
  do navegador ao sistema operacional.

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

O snapshot local de release inclui `LICENSE` (MIT, copyright 2026 Flávio Ferreira Pestana). O Git ignora o cache do Bun e os dois scripts de homologação específicos desta instalação. A árvore de release e o histórico passaram no Gitleaks 8.30.1 com zero alertas. O próximo passo é definir o destino privado no GitHub, autorizar o primeiro push e conferir o CI remoto.

Auditoria de 03/12/2026: 24 IDs no catálogo, incluindo Copilot e Mistral, e 17 entradas no diagnóstico (16 Web e llama.cpp). Typecheck aprovado, 248/248 testes e 4/4 checksums por alvo. A bateria registrou 11/11 execuções Windows no PC-CASA, com validação separada de dois turnos entre PC-CASA e PC-ATENDIMENTO. Amazônia IA, Maritaca, Poe, Copilot e Mistral passaram em inferência curta. O OpenClaw mantém `safeguard` com `router-web/gemini-web`; há evidência de resumo sintético, e um `/compact` real segue pendente.

## Bateria com nota Markdown e seis turnos — 04/12/2026

Os 24 IDs foram inventariados. 22/24 emitiram `subagents` conforme o schema e dois planos de `exec` válidos com `host=node`, nó e comando exatos. `llama-cpp` é rota de texto. Qwen teve probe 409 nas duas rodadas. 17/24 passaram nos seis turnos e 23/24 chegaram a iniciar a sessão.

A execução física foi checada separadamente pelo Téo/OpenClaw. PC-CASA, Windows, confirmou `hostname` em 129.764 ms. PC-ATENDIMENTO, Linux/WSL2, confirmou `uname -a` em 104.142 ms. Cada ensaio teve uma chamada `exec`, zero falhas e saída curta. A rota direta do Gateway retornou HTTP 404 para `exec`. Os planos por ID e as duas execuções físicas não equivalem a recibos físicos por provedor.

O cadastro do provedor `router-web` no OpenClaw ainda mantém Groq e não lista Amazônia IA, Maritaca, Poe, Copilot e Mistral. Os ensaios por ID usaram a API do Router em loopback. O `safeguard` permanece configurado. Os seis turnos verificam continuidade e recuperação de uma nota curta, sem forçar compactação ou saturar a janela.

Dois defeitos tiveram teste falhando antes do ajuste. A verificação de CAPTCHA considerava texto de conversa na Amazônia IA, Poe, Copilot e Mistral. Nos adaptadores de aba existente, a inspeção agora separa mensagens e interface, mantendo a detecção do widget e do desafio visível. A classificação de ferramentas exclui blocos `markdown` e `md` das heurísticas de intenção, mantendo a nota na entrada do modelo e comandos explícitos sujeitos às regras existentes.

Após a correção, o MiMo divergiu no total do catálogo (T2), e a Amazônia IA divergiu no marcador (T6), ambos HTTP 200. Mistral T6 e Z.ai T1 expiraram no cliente e tiveram HTTP 500 no servidor, após 304.532 e 329.652 ms. Não houve evidência de estouro de contexto nesses dois casos. Kimi exigiu autenticação, e DeepSeek apresentou widget de verificação. O reteste do Gemini passou após a espera inicial no T4 ser interrompida para recarga.

Validação com 250/250 testes em 30 arquivos, typecheck aprovado e pacotes standalone Windows x64 e Linux x64 com 4/4 checksums por alvo.

A [matriz por ID e os recibos sanitizados](VALIDACAO-AO-VIVO.md#bateria-com-nota-markdown-e-seis-turnos--04122026) registram HTTP, causa, `requestId` e latência.

## Incidente no Telegram e catálogo do OpenClaw

Os horários da tabela estão em America/Sao_Paulo, em 04/12/2026. O Router concluiu as quatro requisições com HTTP 500, sem provedor final ou fallback registrado. O OpenClaw classificou os retornos como `server_error`, repetiu cada rota e encerrou o candidato selecionado.

| Hora | Modelo recebido | HTTP | Latência | requestId |
| --- | --- | ---: | ---: | --- |
| 00:43:27 | `claude-web` | 500 | 18.025 ms | `a6d4347f-0a07-45c8-affa-cb5fbd9b2096` |
| 00:43:42 | `claude-web` | 500 | 13.185 ms | `1ccd1a10-eb7d-4c30-9306-b2335c34f7f1` |
| 00:45:11 | `grok-web` | 500 | 12.948 ms | `2645a4ab-6253-452d-beb9-147586b296ec` |
| 00:45:25 | `grok-web` | 500 | 12.827 ms | `c4f7919c-3082-4631-95e2-1b90cd7740f3` |

O primeiro incidente chegou como seleção explícita de Claude, portanto a seleção automática do Router não foi acionada. A segunda rota também era explícita. Os recibos confirmam a chegada ao Router e o erro HTTP devolvido ao Gateway. O detalhe interno que gerou o 500 em cada adaptador não foi preservado nesses registros. Não há evidência suficiente para atribuí-lo a cooldown, verificação externa, pane CDP ou perda de conexão com o Gateway.

O cadastro local explicava a divergência de catálogo: as declarações do provider e a lista de modelos permitidos continham 19 IDs. Após backup privado com data, o catálogo foi alinhado aos 24 IDs de `/v1/models` e a lista permitida correspondente foi atualizada. Saiu `groq-web`. Entraram `amazonia-web`, `maritaca-web`, `poe-web`, `copilot-web`, `mistral-web` e `llama-cpp` (texto local). CLI e Gateway devolveram os mesmos 24 IDs após a reinicialização controlada. `openclaw config validate` passou. A porta 17844 em loopback, o modelo padrão configurado, a rota `auto` e a compactação `safeguard` permanecem em vigor.

### Revalidação

- No teste pelo Gateway, `auto` chegou ao Router. O Router devolveu HTTP 200 via `chatgpt-web`, sem fallback, em 231.955 ms (`acf1e400-2d7b-4653-9779-c10732ae5f2a`). O cliente expirou antes de confirmar a resposta final. Esse HTTP 200 continha uma solicitação de ferramenta, portanto o teste conversacional ponta a ponta ficou incompleto.
- Uma chamada curta direta por `/openclaw/v1/responses` em `claude-web` retornou HTTP 200 em 65.023 ms (`d0268c97-7867-488a-bce7-76ee99c1a74d`). Esse reteste confirma recuperação no momento da chamada.
- Com o perfil integral do Téo, `maritaca-web` foi barrado pelo precheck de contexto do OpenClaw antes de emitir uma requisição ao Router. A rota está cadastrada com a janela de 16.000 tokens declarada pelo adaptador. O ensaio em `copilot-web` também terminou antes de gerar recibo HTTP. A janela anunciada e a compactação global foram preservadas.
- O código já pula rotas indisponíveis na seleção automática e tenta alternativas quando o erro permite reenvio seguro. A seleção explícita mantém o provedor pedido. A suíte completa passou com 250 testes em 30 arquivos e `typecheck` OK. Esta rodada alterou configuração operacional e documentação.
- O reteste direto de `grok-web` também retornou HTTP 200, em 75.142 ms (`33fe71c8-b179-4158-9a37-0b853bb5e3d9`). A causa interna do incidente histórico segue indeterminada.
- Com um perfil isolado reduzido, o OpenClaw passou pelo precheck e chamou `maritaca-web`. O Router devolveu dois HTTP 500, classificados como `PROVIDER_FAILURE` na rota explícita, em 69.037 ms (`d2a0e1b4-54ee-4a1b-99a0-6bef26cc54b7`) e 51.255 ms (`e697c5b2-2c05-4229-8fa0-17c59fe8e927`).
- O terceiro retorno do Maritaca foi HTTP 500 em 39.794 ms (`5a5d762b-aaef-4ccb-a897-26e1dfc3dc4a`). A chamada direta de Copilot foi HTTP 500 em 48.337 ms (`1e30c2c7-20a2-4ef2-95ca-aa3edd4edf37`). As duas rotas chegaram ao adaptador nessa passagem.
- Outro ensaio de `auto` comprovou fallback real de `chatgpt-web` para `gemini-web`, que respondeu HTTP 200 em 364.329 ms (`bafe26a4-3851-4670-b4dd-c1f46215ae79`). O cliente já havia expirado quando a resposta foi registrada.
- O ensaio de Poe pelo executor reduzido expirou no cliente. Recibos do Router até o fechamento da rodada: 10881606-88a9-4b7a-9a9e-664c1cf6c32d (HTTP 500, 20984 ms), 93acc91f-66bc-49f6-8336-4932add12983 (HTTP 500, 21549 ms), 47b92667-85cd-44a9-81d6-c1bbf50880b0 (HTTP 500, 19926 ms), 240863e6-9845-4711-ae54-c341471d19ea (HTTP 500, 20685 ms), 22f0e4f9-7c07-425b-98e7-02f6bd0e3f18 (HTTP 500, 19881 ms).

## Incidentes recorrentes do Telegram e recuperação de rotas Web

Em 03/12, o Gateway registrou `ROUTER_ALL_ROUTES_FAILED` e repetiu a rota explícita `claude-web`. Havia 500 às 10:26 e 18:03–18:04. Às 10:31, o primeiro 500 foi seguido de três 409 `ROUTER_NO_ELIGIBLE_ROUTE`, compatíveis com o disjuntor, e de outro 500 quando a seleção voltou a ser tentada. A compactação `safeguard` encerrou com resumo degradado às 10:31 e 17:44. Os recibos do sumarizador Gemini registraram 200; o aviso de qualidade e as falhas de inferência seguiram caminhos distintos.

| Hora local | Modelo | HTTP | requestId |
| --- | --- | ---: | --- |
| 03/12 10:26:06 | Claude | 500 | `5663d1ba-7ae3-4faf-af6a-9834681d6f58` |
| 03/12 10:26:08 | Claude | 500 | `d7b95fa0-1a6b-46a8-a3c4-ccd788a15959` |
| 03/12 10:31:47 | Claude | 500 | `f387488f-14b2-42d6-b811-07c3f7a26c40` |
| 03/12 10:31:51 | Claude | 409 | `9bf78e03-4c46-4106-bec9-19314fb276bf` |
| 03/12 18:03:51 | Claude | 500 | `e9158e06-bb95-4601-8b0b-a6e8eac35efe` |
| 03/12 18:04:01 | Claude | 500 | `bcce3327-99cf-42cc-a7d0-0e5bb5880dbf` |

Em 04/12 a reprodução com o canal Telegram numa sessão de teste do Gateway devolveu 500 em `claude-web` (`04a5c2ad-7a5b-459b-9bc8-3ee53fdadd5d`, 26.725 ms e `b9ac102e-6180-42ec-be22-2a3086436ca5`, 15.638 ms). Um ensaio direto com formato sintético comparável retornou SSE HTTP 200 até `response.completed` em Claude (`442d4f84-a446-4cb6-92e1-ba2de90df53b`) e Grok (`8c9903dc-98a1-466a-b5c3-5335385a826d`). O código de alto nível foi preservado no Gateway, mas o motivo específico do adaptador para os 500 originais segue indeterminado. A verificação do Téo por delegação excedeu seu prazo. A investigação prosseguiu pelos recibos diretos.

O teste de regressão mostrou que uma condição explícita de atenção no navegador (por exemplo, verificação humana) virava HTTP 500 e era contada no disjuntor. A correção responde HTTP 409 para rotas explicitamente selecionadas, com motivo em enumeração fechada e `requestId`. O disjuntor deixa de contar essas condições, portanto a primeira requisição após a sessão estar pronta pode prosseguir. As rotas automáticas mantêm o fallback seguro. A seleção explícita permanece vinculada ao provedor selecionado. A automação continua bloqueada onde houver exigência de verificação manual.

Recarreguei o Router Web na porta 17844 após o teste. `/health` respondeu HTTP 200. O Gateway e o Router listaram os mesmos 24 IDs, e `openclaw config validate` passou. A configuração do OpenClaw não precisou de outro ajuste nesta rodada.

O teste de intenção reproduziu outro defeito com os formatos de metadados de entrada do Telegram emitidos pelo OpenClaw. Um `message_id` no bloco JSON ou nomes de ferramentas no rodapé `Context: ⟦openclaw:ctx⟧` podiam encaminhar uma saudação ao planejador de ferramentas. A expressão “sem usar ferramentas” também acionava o reconhecimento do verbo afirmativo. A correção exclui os blocos de metadados do texto humano usado para decidir a rota e trata essa negação sem suprimir pedidos explícitos. O teste falhou antes da alteração e passou depois. As falhas de provedor agora têm classificação de etapa no journal, sem incluir mensagens privadas.

Validação técnica da rodada: typecheck limpo, 252 testes em 30 arquivos e pacotes standalone Windows e Linux com 4/4 checksums em cada alvo.

O journal correlacionou a reprodução com `stage=tool_planner` e `requiresTools=true`. O Gateway não exigia ferramenta no payload. O turno recebido tinha um bloco estruturado antes da saudação. A última correção cobre a saudação enquadrada por título e bloco JSON, inclusive quando a cerca não declara uma linguagem. Um pedido explícito de ferramenta continua sendo respeitado.

| Reteste com “Oi” em sessão de teste do canal Telegram | Gateway | HTTP | requestId | Latência no Router |
| --- | --- | ---: | --- | ---: |
| `claude-web` | Resposta final recebida | 200 | `6bffbdf6-342a-4228-a294-f464f0d8811c` | 39.641 ms |
| `grok-web` | Resposta final recebida | 200 | `2f26d84f-99b9-40ce-aaab-3c78919e06f9` | 49.698 ms |

Os dois ensaios usaram sessões novas com o canal Telegram no Gateway, sem publicação no grupo. Nenhum gerou ferramenta. No ensaio da rota Amazônia via endpoint compatível com OpenClaw, a falta da aba dedicada retornou HTTP 409, `PROVIDER_BROWSER_ATTENTION_REQUIRED` e `cdp_tab_missing` (`cfb048d5-c20c-4a88-9f49-4b0955b8c16b`). O perfil integral do Téo continuou barrando Mistral no precheck de contexto.

Os probes dos novos provedores nessa rodada registraram HTTP 409 em Mistral (`348ac68a-b86e-48af-9aaa-a862902398d0`), Copilot (`256e8512-8aff-4667-8923-9c95021734c1`), Maritaca (`60957fd0-0f13-4e58-a4ca-12dd31d474bf`) e Poe (`5dbfb805-cc19-4a67-bec3-84898c0853ec`). O cliente do probe de Poe expirou antes do recibo do Router. Os probes confirmam indisponibilidade nessa rodada e não homologam inferência. Nenhum desafio foi contornado.

O ensaio de `auto` pelo Gateway expirou no cliente aos 190 s, sem recibo de conclusão na janela adicional observada. A latência de `auto` permanece pendente. O ajuste não alterou sua ordem de fallback.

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

## Núcleo e bridge em quatro alvos

O pipeline compila ambos os executáveis para Windows x64, Linux x64, macOS Apple Silicon e macOS Intel. Cada pacote inclui instaladores portáveis e tem 16 entradas verificadas por SHA-256, incluindo os dois executáveis e o manifesto. O pipeline de CI está configurado para validar os pacotes, testar a instalação Linux e gerar ZIPs para um GitHub Release. [Executáveis standalone do Bun](https://bun.com/docs/compiler)

O smoke test de binários isolados encontrou dependências de runtime que o bundler não incluía automaticamente. O empacotamento passou a embutir os metadados usados pelo Playwright e o WASM do tokenizer da bridge. O núcleo foi iniciado em Windows e WSL2 em porta de teste. A bridge iniciou no modo de conferência em ambos, e os instaladores preservaram `.env` numa reinstalação isolada. A CLI validou e atualizou um arquivo de teste do OpenClaw com 24 IDs, e o Codex instalado aceitou a verificação em dry run.

Os quatro executáveis macOS foram conferidos quanto à arquitetura Mach-O. O LaunchAgent foi validado como plist e os templates têm cobertura automatizada. A execução em Mac real, o carregamento de serviços nos três sistemas e a assinatura/notarização de distribuição no macOS permanecem pendentes. A configuração de cliente e a publicação em catálogos são etapas separadas. A revisão delegada ao Téo atingiu o prazo e a implementação seguiu com verificação direta.
