# Router Web standalone release status (2026-11-06)

## Release v0.1.0 sob AGPL-3.0-only

Os manifestos dos quatro alvos obtêm a licença raiz de `package.json`.
Cada ZIP inclui o texto AGPL, a licença MIT original da bridge vendorizada,
os avisos de terceiros e os checksums internos. A
[tag v0.1.0](https://github.com/flaviofpestana/router-web/tree/v0.1.0)
identifica a fonte correspondente. A distribuição permanece em rascunho
no GitHub privado até decisão do mantenedor.

## Verificação de 03/12/2026

`typecheck` aprovado, 248/248 testes em 30 arquivos e 4/4 checksums de cada alvo da bridge standalone. Gitleaks 8.30.1 retornou zero alertas no histórico, na árvore de release e nos pacotes. Auditoria de 107 dependências sem licenças ausentes ou identificadores não suportados. Essa rodada histórica usou MIT no código próprio. Ver [auditoria para GitHub](AUDITORIA-READINESS-GITHUB-2026-12-02.md).

## Registro histórico

## Verificação de 02/12/2026

### Atualização de diagnóstico local

- O Router persiste eventos sanitizados em JSONL rotacionado, mantém os últimos
  50 em memória e serve diagnóstico local em `/health/providers`,
  `/health/logs` e `/ui`.
- Após recarga controlada, os quatro endpoints de saúde/UI retornaram HTTP 200;
  havia 13 provedores registrados e 11 abas detectadas por CDP. A sonda sem
  prompt para llama.cpp reportou indisponibilidade, sem tentar inferência nem
  alterar configuração.
- O código permite aceitar termos/cookies, reutilizar uma sessão SSO já salva e
  concluir o modal conhecido de idade do Qwen. CAPTCHA, credencial nova e
  desafios anti-bot continuam a exigir ação humana e falham fechados.
- Typecheck e suíte oficial atuais: 195 pass, 0 fail, 601 expectativas.
- Probes sem prompt: Claude, Gemini, Qwen, DeepSeek, Kimi, Z.ai, MiMo,
  Perplexity, Groq e Meta `ok`; Grok, llama.cpp e a ponte ChatGPT
  `unavailable`. O probe do ChatGPT consulta a ponte standalone, não exige CDP.

### Recuperação local e Messages API

- A ponte standalone do ChatGPT estava parada e sua porta publicada não
  correspondia à configuração do Router. O serviço local foi iniciado e a
  configuração do Router foi alinhada à porta local já publicada, após backup
  das unidades. O probe passou sem login novo.
- O servidor llama.cpp já respondia em loopback, mas o ID de modelo configurado
  não correspondia ao único ID anunciado pelo próprio servidor. A configuração
  foi alinhada a esse catálogo local e o probe passou, sem download de modelo.
- Foi implementado `POST /v1/messages`, com tradução Anthropic Messages para
  Responses, JSON/SSE, `tool_use`/`tool_result`, `x-request-id` e logs
  sanitizados. O smoke local passou sem chamar provedor Web.
- Estado final dos probes: ChatGPT, Claude, Gemini, Qwen, DeepSeek, Kimi,
  Z.ai, MiMo, Perplexity, Groq, Meta e llama.cpp `ok`; Grok `unavailable`.
  A aba Grok está detectada, mas o adaptador não fornece uma causa mais precisa
  que indisponibilidade; não houve tentativa de login ou CAPTCHA.
- A suíte final passou com 198 testes, 0 falhas e 624 expectativas. Os pacotes
  Windows e Linux foram regenerados e os quatro checksums de cada alvo foram
  verificados.

- Foi adicionada pré-validação fail-closed do endpoint CDP antes de qualquer `connectOverCDP`, com consulta a `/json/version` e `/json/list` e seleção de página existente somente por hostname exato do provedor.
- Testes de regressão cobrem endpoint indisponível, lista de destinos inválida e ausência de vazamento de erro interno. Um teste adicional impede que o inicializador do Chrome dedicado grave o caminho do perfil em log.
- Verificação atual: `typecheck` aprovado; suíte isolada: 191 pass, 0 fail, 578 expectativas, 25 arquivos; Router: HTTP 200 na porta `17844`; catálogo: 20 modelos e Drael ausente.
- O teste controlado de CDP confirmou inicialização do Chrome dedicado, consulta de metadados, anexação efêmera e identificação de páginas Gemini/Claude por host exato, sem registrar URLs de abas.
- O empacotamento standalone foi repetido após esta mudança: Windows x64 e Linux x64, com 4/4 checksums validados em cada alvo. A licença raiz foi definida como MIT, copyright 2026 Flávio Ferreira Pestana. Permanecem a validação visual ao vivo de Qwen depois de inatividade e a repetição de Gitleaks em ambiente preparado antes de qualquer publicação.

## Pacotes atuais

O bridge ChatGPT Web usa o snapshot vendrado em `vendor/codex-chatgpt-web/src`, com licença e proveniência preservadas. O entry point é `scripts/standalone-web.ts`; os launchers portáveis estão em `scripts/start-standalone-web.ps1` e `scripts/start-standalone-web.sh`.

`bun run package:standalone` recompilou os alvos Windows x64 e Linux x64 com Bun 1.4.2 e 349 módulos por alvo. Cada diretório em `dist/release` contém 13 arquivos: executável standalone, launchers, `RELEASE-MANIFEST.json`, `SHA256SUMS`, documentação, notices, proveniência e textos de licenças. Os quatro arquivos cobertos por cada `SHA256SUMS` foram verificados com `sha256sum -c`: 4/4 OK em cada alvo.

Os binários atuais incluem a correção de prompt hygiene que suprime, na origem vendrada, o aviso de exibição `Local tools unavailable` em turnos OpenClaw. A política de segurança não foi removida: o contrato de transporte ainda limita acesso ao computador local e proíbe alegar operações locais sem evidência real.

## Compatibilidade e validação

- `/v1/chat/completions` está implementado como camada de compatibilidade sobre `/v1/responses`; o SSE básico usa `chat.completion.chunk` e `[DONE]`, mas é bufferizado, não token-a-token do provedor.
- Focados Chat Completions + prompt hygiene: 9 pass, 0 fail, 37 asserções, 2 arquivos.
- Suíte oficial: 178 pass, 0 fail, 530 asserções, 23 arquivos.
- Typecheck: passou.
- Auditoria de licenças: 107 pacotes, 0 licenças ausentes, 0 famílias não suportadas.

## Scanner dedicado

Gitleaks v8.30.1 foi executado pela imagem `zricethezav/gitleaks:latest` no digest `sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f`, com segredos 100% redigidos nos relatórios.

- Superfície candidata de fonte (`git ls-files --cached --others --exclude-standard` copiada para staging): 183 arquivos, status 0, 0 findings em 06/11/2026.
- Histórico Git atual: 1 commit, status 0, 0 findings em 06/11/2026.
- `dist/release/router-web-bridge-linux-x64`: 13 arquivos, status 0, 0 findings.
- `dist/release/router-web-bridge-windows-x64`: 13 arquivos, status 0, 0 findings.

## Gates abertos

- **RESOLVIDO (02/12/2026):** licença raiz MIT, copyright 2026 Flávio Ferreira Pestana. `LICENSE` raiz e `package.json` declaram MIT; os manifestos standalone também registram MIT.
- **REMOVIDO DO ESCOPO (2026-11-27):** Drael não integra o catálogo nem o backlog ativo.
- Ensaio em cópia limpa passou: instalação congelada, typecheck, build, suíte e smoke HTTP. Com `ROUTER_WEB_CDP_URL` apontando para o Chrome dedicado, `/health` registrou os 14 provedores esperados.
- Gemini Web passou o teste live de ferramenta + síntese em 06/11/2026, com `exec` executado localmente, resposta final contendo o marcador retornado, provedor efetivo `gemini-web`, `rerouted=false` e sem fallback.
- Qualquer mudança posterior na superfície de release exige repetir scanner, checksums e empacotamento.

`scripts/start-core.ps1` continua específico desta máquina e ignorado; não faz parte da superfície portável.

## Verificação de 28/11/2026

- O catálogo em execução retornou 20 modelos, com `llama-cpp` e sem Drael.
- O relato de uso no Jarvis confirma uma sessão com `router-web/auto` e respostas no Telegram. No intervalo informado, o SQLite do serviço registrou uma tentativa malsucedida no ChatGPT Web às 23:43:17 e sucessos no Qwen Web às 23:43:45, 01:12:30, 01:14:35 e 01:16:17, no horário de Brasília. O último sucesso coincide com a resposta que atribuiu a execução ao Gemini 4 Neon. A transcrição não traz um identificador de requisição para correlação inequívoca.
- O Téo revisou em execução isolada o contrato de chamadas paralelas. O adaptador existente agora preserva o texto do assistente, agrupa chamadas na mesma mensagem e valida associação entre chamada e resultado. Identificadores inválidos não são substituídos por valores sintéticos. O backend local de texto rejeita histórico estruturado de ferramentas.
- O evento `response.completed` expõe o provedor efetivo também em SSE. A verificação de regressão usa a resposta do roteador como evidência da rota. A interface do Telegram ainda precisa consumir essa informação ou obter o último turno da própria sessão.
- O endpoint loopback de llama.cpp listou o modelo configurado e o ensaio direto respondeu HTTP 200 com o marcador esperado e 4 tokens de saída. O Router Web em execução também devolveu o marcador com `provider_id=llama-cpp` e estado `completed`. A suíte encerrou com 182 testes aprovados. Typecheck e build passaram.
- Os princípios reutilizados da auditoria OniFides foram ensaio isolado, verificação independente em registros, limite de saída e evidência antes de promover uma versão. O estado da fábrica OniFides ficou fora do escopo da implantação.

### Referências técnicas consultadas

| Referência | Aplicação ao Router Web |
| --- | --- |
| [Infera](https://github.com/viditshah5656/Infera/commit/b202a7d942721451bad551ca9e077e40b40dbe25) | Aplicado ao contrato do evento terminal SSE e à verificação da rota. |
| [codex-chatgpt-web](https://github.com/miuuyy/codex-chatgpt-web/commit/065a478e380c75080d2d304db5db46915a160a92) | Identidade da prévia de anexos é candidata a um ensaio isolado de anexos em integrações compatíveis. |
| [gemini-web2api-go](https://github.com/zexadev/gemini-web2api-go/commit/928cacefeed35ad0990d8649d598dd2929c8a7a3) | Sanitização de logs é candidata à revisão do empacotamento. |
| [Gemini-API](https://github.com/HanaokaYuzu/Gemini-API/commit/f14269ab3271f7d481191610195bd8c9ffee02e4), [gemini-web-api](https://github.com/FarisHijazi/gemini-web-api/commit/164685bd76e05a19bc8823fc9fdbb6e136addcf4) | A revisão encontrou alterações de CI e geração de imagens. Nenhuma delas entrou no adaptador nesta etapa. |
| [llama.cpp](https://github.com/ggml-org/llama.cpp), [LiteLLM](https://github.com/BerriAI/litellm/commit/89813239c4dadc032818ea0567bb13795ad5ee5c), [Portkey AI Gateway](https://github.com/Portkey-AI/gateway) | Referências para verificar disponibilidade real do modelo, explicitar aliases retirados e distinguir falhas recuperáveis de solicitações que podem ter sido executadas. |

A implementação foi feita no código existente do Router Web. Nenhum código dos repositórios comparados foi importado. Antigravity segue sem integração homologada como provedor. Ainda faltam ensaio no Téo e na Lumi com o código novo, empacotamento e autorização da licença raiz.

## Implantação local de 29/11/2026

O serviço Router Web foi reiniciado no WSL para carregar a correção. O endpoint `/health` retornou HTTP 200 com estado `ok`. Antes do reinício, o evento final SSE não incluía o provedor. Depois do reinício, o teste pelo endpoint ativo retornou HTTP 200, estado `completed`, `provider_id=llama-cpp` e o marcador `LOCAL_OK`. A exibição do provedor no Telegram ainda precisa ser validada.

## Atualização de pré-release — 01/12/2026

- O servidor ativo permaneceu em `127.0.0.1:17844`; o modo `auto` e os modelos Web continuam no catálogo. Drael permanece fora do catálogo e do backlog.
- O OpenClaw WSL foi validado e reiniciado com compactação `safeguard`, preservando 6.000 tokens recentes e `midTurnPrecheck` ativo. O gateway real é um serviço systemd no WSL; não deve ser duplicado por um gateway Windows concorrente.
- `bunfig.toml` limita a suíte oficial ao diretório `tests/`. O comando direto `bun test` passou com **187 testes, 0 falhas, 571 asserções e 24 arquivos**; `bun run typecheck` passou.
- Foi criado o evento estruturado `[router-web] request`, associado a `x-request-id`, sem conteúdo de prompt/resposta, tokens, cookies, argumentos de ferramentas ou headers de autorização. O recibo `router_web` inclui `request_id`, provedor final, cadeia de fallback e resumo de ferramenta.
- Foram regenerados os pacotes standalone Windows x64 e Linux x64 usando o Bun local 1.4.0; cada diretório contém 13 arquivos, `RELEASE-MANIFEST.json` e `SHA256SUMS`. A verificação de checksums é registrada como requisito desta atualização.
- `bun run license:audit` passou: 107 pacotes, 0 licenças ausentes, 0 famílias não suportadas e licença raiz MIT.

## Atualização de pré-release — 02/12/2026

- O workflow reutilizado `.github/workflows/ci.yml` agora executa em `push` e
  `pull_request`: checkout com histórico completo, `gitleaks/gitleaks-action@v2`,
  instalação congelada do Bun, typecheck, suíte oficial isolada, build,
  auditoria de licenças, empacotamento standalone, varredura Gitleaks da
  superfície gerada e verificação de checksums.
  Ele usa somente o `GITHUB_TOKEN` efêmero fornecido pelo GitHub Action; nenhum
  segredo proprietário é necessário.
- `bun run typecheck` passou e a suíte oficial isolada passou com **191 testes, 0 falhas, 578 expectativas e 25 arquivos**.
- Os pacotes Windows x64 e Linux x64 foram regenerados e seus manifestos registram licença MIT; a verificação independente dos `SHA256SUMS` confirmou **4/4** arquivos em cada alvo.
- A auditoria de arquivos rastreados não encontrou perfis, sessões, bancos de conversa, capturas ou artefatos de credenciais. O único caminho com formato de ambiente é o template público `.env.example`, sem atribuição de credencial. A varredura estática sanitizada não encontrou padrões diretos de credencial. Gitleaks não está instalado localmente e não há runtime de contêiner; executar Gitleaks em CI/ambiente preparado continua um gate de publicação.
- O Gateway OpenClaw recebeu apenas ajuste reversível de `RestartSec` de 60 s para 5 s após backup privado da configuração. Ele voltou a responder após sua janela normal de inicialização; o limite de desligamento do gerenciador de usuário e o drift de plugins exigem ação administrativa/atualização coordenada e não foram forçados.
- O Gitleaks não está instalado e não havia runtime Docker local. Uma varredura estática sanitizada não encontrou credenciais rastreadas; uma coincidência foi classificada como constante de código vendorizado, não segredo. Repetir Gitleaks em ambiente preparado continua obrigatório antes da publicação.

## Atualização Grok — 02/12/2026

- Corrigido o adaptador `grok-web` para o compositor atual localizado e para a
  variante inglesa de placeholder. O adaptador continua fail-closed quando não
  encontra um elemento editável inequívoco.
- A recarga preservou `127.0.0.1:17844`, o modo `auto` e a compactação
  `safeguard`. O probe de todos os 13 provedores sem prompt passou (`200 / ok`).
- A validação posterior concluiu com typecheck aprovado, 199 testes, 0 falhas,
  629 expectativas e checksums 4/4 em Windows x64 e Linux x64.
- Ainda é necessária validação humana de inferência por provedor e observação
  do popup de idade do Qwen após inatividade.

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

## Núcleo e bridge em quatro alvos

O pipeline compila ambos os executáveis para Windows x64, Linux x64, macOS Apple Silicon e macOS Intel. Cada pacote inclui instaladores portáveis e tem 16 entradas verificadas por SHA-256, incluindo os dois executáveis e o manifesto. O pipeline de CI está configurado para validar os pacotes, testar a instalação Linux e gerar ZIPs para um GitHub Release. [Executáveis standalone do Bun](https://bun.com/docs/compiler)

O smoke test de binários isolados encontrou dependências de runtime que o bundler não incluía automaticamente. O empacotamento passou a embutir os metadados usados pelo Playwright e o WASM do tokenizer da bridge. O núcleo foi iniciado em Windows e WSL2 em porta de teste. A bridge iniciou no modo de conferência em ambos, e os instaladores preservaram `.env` numa reinstalação isolada. A CLI validou e atualizou um arquivo de teste do OpenClaw com 24 IDs, e o Codex instalado aceitou a verificação em dry run.

Os quatro executáveis macOS foram conferidos quanto à arquitetura Mach-O. O LaunchAgent foi validado como plist e os templates têm cobertura automatizada. A execução em Mac real, o carregamento de serviços nos três sistemas e a assinatura/notarização de distribuição no macOS permanecem pendentes. A configuração de cliente e a publicação em catálogos são etapas separadas. A revisão delegada ao Téo atingiu o prazo e a implementação seguiu com verificação direta.
