# Router Web

![Logótipo do Router Web: W estilizado com circuito e seta](assets/router-web-logo.png)

## Baixar o Router Web

**[↓ Windows x64](https://github.com/flaviofpestana/router-web/releases/download/v0.1.0/router-web-windows-x64.zip)** · ZIP com instalador PowerShell

**[↓ macOS Apple Silicon](https://github.com/flaviofpestana/router-web/releases/download/v0.1.0/router-web-darwin-arm64.zip)** · ZIP com instalador shell

**[↓ macOS Intel](https://github.com/flaviofpestana/router-web/releases/download/v0.1.0/router-web-darwin-x64.zip)** · ZIP com instalador shell

**[↓ Linux x64 / WSL2](https://github.com/flaviofpestana/router-web/releases/download/v0.1.0/router-web-linux-x64.zip)** · ZIP com instalador shell

[SHA256SUMS](https://github.com/flaviofpestana/router-web/releases/download/v0.1.0/SHA256SUMS) · [Todas as versões](https://github.com/flaviofpestana/router-web/releases) · [Como instalar](#pacotes-standalone-para-instalação)

## Sobre

O Router Web reúne provedores de IA acessados pelo Chrome dedicado, APIs
configuradas e modelos locais via Ollama ou llama.cpp num único serviço. O
cliente pode selecionar um modelo explicitamente ou usar `auto`, que prioriza
rotas Web, depois API e por fim rotas locais, conforme a disponibilidade.

O serviço expõe interfaces compatíveis com OpenAI e Anthropic e uma rota
Responses para o OpenClaw. O cliente executor controla as permissões e a
execução das ferramentas. O [painel local](#painel-local) e
`GET /health/providers` mostram o estado das rotas da instância. A presença
de um ID no catálogo indica que a rota está registrada. Confira o estado
da sessão e a disponibilidade antes de usá-la.

<details>
<summary>English · Español · 简体中文 · 한국어 · हिन्दी · Deutsch · Filipino</summary>

- **English** — Local AI router for web providers, APIs, Ollama and llama.cpp, with OpenClaw integration.
- **Español** — Enrutador local de IA para proveedores web, API, Ollama y llama.cpp, con integración con OpenClaw.
- **简体中文** — 本地 AI 路由器，统一接入网页服务、API、Ollama 和 llama.cpp，并可与 OpenClaw 集成。
- **한국어** — 웹 제공업체, API, Ollama, llama.cpp를 연결하는 로컬 AI 라우터이며 OpenClaw와 통합할 수 있습니다.
- **हिन्दी** — वेब सेवाओं, API, Ollama और llama.cpp के लिए स्थानीय AI राउटर, जो OpenClaw से जुड़ सकता है।
- **Deutsch** — Lokaler KI-Router für Web-Anbieter, APIs, Ollama und llama.cpp mit OpenClaw-Integration.
- **Filipino** — Lokal na router ng AI para sa mga web provider, API, Ollama at llama.cpp, na maaaring ikonekta sa OpenClaw.

</details>

## Pacotes standalone para instalação

Baixe o ZIP da [release v0.1.0](https://github.com/flaviofpestana/router-web/releases/tag/v0.1.0)
para o seu sistema. Os quatro alvos incluem o núcleo com o comando MCP e a
bridge ChatGPT. Confira o ZIP com o `SHA256SUMS` da release, extraia o pacote
inteiro e execute o instalador dentro da pasta extraída.

| Sistema | Alvo | Pasta padrão | Inicialização opcional |
| --- | --- | --- | --- |
| Windows | `windows-x64` | `%LOCALAPPDATA%\RouterWeb` | Tarefa Agendada do usuário |
| Linux | `linux-x64` | `${XDG_DATA_HOME:-~/.local/share}/router-web` | Unidade `router-web.service` via `systemd --user` |
| macOS | `darwin-arm64` (Apple Silicon), `darwin-x64` (Intel) | `${XDG_DATA_HOME:-~/.local/share}/router-web` | LaunchAgent `com.router-web.agent` |

```powershell
.\install.ps1
# Inicialização automática opcional para o usuário
.\install.ps1 -Service
```

```sh
sh install.sh
# Inicialização automática opcional para o usuário
sh install.sh --service
```

O instalador verifica os SHA-256 internos do pacote antes de copiar os
executáveis. Na primeira instalação, cria `.env` a partir de `.env.example`.
A reinstalação preserva `.env`.

Para iniciar manualmente, entre na pasta instalada e rode
`router-web serve --local-service`. Use `.\router-web.exe serve --local-service`
no PowerShell ou `./router-web serve --local-service` no Linux e macOS.
O endereço do serviço é `127.0.0.1:17844`.

Para gerar os quatro pacotes a partir do código-fonte, execute
`bun run package:standalone` e `bun run verify:standalone`. Os arquivos
ficam em `dist/release/`. O CI empacota os ZIPs e gera o índice
`SHA256SUMS` dos arquivos de release.

## Painel local

Com o Router Web em execução, abra `http://127.0.0.1:17844/ui` no navegador
do computador onde o serviço está rodando. `127.0.0.1` sempre aponta para
o dispositivo que abriu o endereço. No celular ou em outro computador, ele
aponta para esse outro dispositivo.

Se o painel der erro no próprio computador, abra
`http://127.0.0.1:17844/health`. Se também houver erro de conexão, inicie o
Router Web com `router-web serve --local-service` e confira a mensagem de
inicialização. Se `/health` responder HTTP 200, use o caminho completo
`/ui` com `http://`.

## O que foi testado

| Plataforma ou cliente | Evidência |
| --- | --- |
| Windows x64 | ZIP instalado pelo PowerShell em pasta de teste, sem registrar serviço. O núcleo serviu `/health` e `/ui` com HTTP 200. A bridge passou em `--check`. |
| Linux x64 | ZIP instalado via `sh install.sh` no WSL2 e no runner Linux do GitHub, sem registrar serviço. O núcleo respondeu e a bridge passou em `--check`. |
| macOS Apple Silicon e Intel | Arquiteturas dos dois executáveis e template LaunchAgent conferidos. Instalação e execução nativas pendentes. |
| OpenClaw | Cadastro dos 24 modelos validado em configuração isolada. Ensaios reais anteriores incluíram respostas e ferramentas no OpenClaw. |
| Codex CLI | A CLI carregou o perfil gerado e concluiu uma inferência pelo Router Web. Codex Desktop requer validação separada. |
| Claude Code | A chamada direta em `/v1/messages` retornou HTTP 200. O cliente Claude Code 2.1.337 enviou uma mensagem com papel `system` dentro de `messages`, e a v0.1.0 respondeu HTTP 400. A integração com esse cliente ainda requer ajuste. |
| Antigravity | O servidor MCP do Router respondeu a inicialização e listagem em teste direto. Uso dentro do Antigravity e seleção como provedor de modelo seguem sem homologação. [Documentação MCP do Antigravity](https://antigravity.google/docs/mcp) |

Para detalhes sobre os contratos e configurações de cliente, consulte
[Integrações de clientes](docs/INTEGRACOES-CLIENTES.md).

## Executar o núcleo

Use Bun 1.4.2, Chrome dedicado com CDP para os provedores Web e um cliente executor como OpenClaw para chamadas de ferramentas. Para inferência local, configure um modelo no Ollama ou no servidor llama.cpp. O ChatGPT exige a ponte standalone incluída neste repositório ou outra ponte compatível configurada separadamente.

```sh
bun install --frozen-lockfile
cp .env.example .env
bun run typecheck
bun test
bun run build
bun start
```

No PowerShell, use `Copy-Item .env.example .env`. Ajuste o endereço CDP ao navegador dedicado da instalação. O servidor permanece em `127.0.0.1:17844` por padrão. O postinstall aplica um ajuste específico de inicialização CDP ao Playwright; uma versão incompatível deve interromper a instalação.

`bunfig.toml` fixa a raiz da suíte em `tests/`. Os repositórios em `work/`
continuam disponíveis para estudo e comparação, mas não fazem parte dos testes
oficiais do Router Web.

## Quickstart para instalações novas

1. **Pré-requisitos:** Windows, Linux ou macOS, Chrome dedicado para o Router Web,
   Bun 1.4.2 para execução pelo código-fonte ou o pacote standalone gerado.
   Mantenha o navegador dedicado separado de perfis pessoais.
2. **Inicie o Router:** no clone do projeto, rode `bun install
   --frozen-lockfile` e `bun start`; para uma distribuição empacotada, use o
   executável Router Web do alvo correto. A porta padrão é exclusivamente
   `127.0.0.1:17844`.
3. **Chrome dedicado:** inicie-o com depuração remota local e autentique as
   contas desejadas uma primeira vez. O Router reaproveita somente abas
   existentes cujo hostname corresponde exatamente ao provedor e pode aceitar
   termos/cookies, confirmar o modal de idade conhecido do Qwen e tentar o
   botão SSO de uma sessão já salva.
4. **Verifique localmente:** abra `http://127.0.0.1:17844/ui`. O painel mostra
   o estado das abas, permite probes leves e oferece os blocos de configuração
   para clientes compatíveis.
5. **Configure o cliente:** use a base OpenAI-compatível
   `http://127.0.0.1:17844/v1` ou a variante OpenClaw
   `http://127.0.0.1:17844/openclaw/v1`. Consulte
   [docs/INTEGRACOES-CLIENTES.md](docs/INTEGRACOES-CLIENTES.md) antes de
   integrar clientes que usam protocolos diferentes.

Não há promessa de suporte contínuo a interfaces Web de terceiros. CAPTCHA,
limites de conta e mudanças de interface podem exigir ação humana; o Router não
implementa evasão de verificações anti-bot.

### llama.cpp

Defina `ROUTER_WEB_LLAMA_CPP_URL` com a URL base de loopback do servidor, incluindo `/v1`. Defina `ROUTER_WEB_LLAMA_CPP_MODEL` com o ID exato listado por esse servidor. Reinicie o núcleo e selecione `llama-cpp` em `/v1/models` ou envie `router-web/llama-cpp` no corpo de uma requisição Responses.

A rota aceita texto e anuncia uma janela conservadora de 4.096 tokens. Envie contexto curto. O Router verifica o catálogo do processo local e bloqueia redirecionamentos HTTP. Para confirmar a inferência, faça uma chamada de teste e confira `router_web.provider_id` no recibo.

## Interface HTTP

| Método | Rota | Uso |
|---|---|---|
| GET | `/health` | Processo ativo; público |
| GET | `/health/providers` | Saúde e capacidades registradas; não dispara uma conversa |
| GET | `/health/logs` | Últimos 50 eventos sanitizados de roteamento |
| POST | `/health/providers/:id/probe` | Probe leve e fail-closed de um provedor registrado |
| GET | `/ui` | Painel HTML local, servido apenas em loopback |
| GET | `/v1/models` | Catálogo de identificadores suportados |
| POST | `/v1/responses` | Inferência, chamadas de ferramentas e SSE |
| POST | `/v1/chat/completions` | Camada de compatibilidade Chat Completions sobre `/v1/responses` |
| POST | `/v1/messages` | Camada Anthropic Messages sobre `/v1/responses` |

## Observabilidade

Toda resposta em `/v1/*` e no alias `/openclaw/v1/*` inclui o header
`x-request-id`. Um valor válido recebido nesse header é preservado; caso
contrário, o Router Web gera um UUID. Respostas de inferência também expõem
`router_web.request_id`, `provider_id`, `fallback_chain` e `tool_execution`.

O log `[router-web] request` usa uma lista fixa de campos: requestId, modelo
solicitado, provedor final, fallback, nomes/status de ferramentas, HTTP e
latência. Ele não registra prompt, resposta, argumentos de ferramenta, cookies,
tokens, cabeçalhos de autorização ou perfis de navegador.

O serviço persiste os eventos em `logs/router-web.jsonl` no diretório de
trabalho. Quando a próxima linha ultrapassaria 512 KiB, o arquivo ativo passa
a `logs/router-web.1.jsonl` e substitui a rotação anterior. O buffer em memória
retém 50 eventos. A rotação é por tamanho e os arquivos não expiram por data.
Conserve os dois arquivos somente durante o diagnóstico. Para limpá-los,
pare o Router Web, apague os dois JSONL e inicie o serviço novamente. A
reinicialização também limpa o buffer. Não publique esses arquivos nem os
inclua em issues, commits ou ZIPs. O Git ignora `logs/` e arquivos JSONL.

Quando `ROUTER_WEB_ACCESS_TOKEN` estiver configurado, envie `Authorization: Bearer <seu-token>` em todas as rotas exceto `GET /health`. Escutar fora de loopback exige esse token. Para rede externa, configure também transporte HTTPS e controle de acesso no ambiente de implantação. O corpo das requisições tem limite de 16 MiB.

Exemplo de corpo para `/v1/responses`:

```json
{"model":"gemini-web","input":[{"role":"user","content":"Olá"}],"stream":false}
```

`auto` permite fallback; uma escolha explícita de provedor permanece fixa. IDs desconhecidos são rejeitados.

`POST /v1/chat/completions` traduz o subconjunto comum de Chat Completions para a mesma pipeline de `/v1/responses`: mensagens `system`, `developer`, `user`, `assistant` e `tool`; conteúdo textual e `image_url` em mensagens de usuário; funções em `tools`, `tool_choice`, `parallel_tool_calls`, `max_tokens`/`max_completion_tokens` e `stream`. O formato de erro, as respostas normais, as chamadas de função e os eventos SSE terminados por `[DONE]` seguem a forma esperada por clientes OpenAI comuns. O streaming é básico e bufferizado: a inferência interna termina antes de o Router Web emitir os chunks `chat.completion.chunk`; não há repasse incremental de tokens do provedor.

`POST /v1/messages` oferece a camada Anthropic Messages para clientes como
Claude Code: traduz `system`, `messages`, `max_tokens`, `tools` e
`tool_choice` para Responses, devolvendo JSON ou a sequência SSE de mensagens
Anthropic. Use `ANTHROPIC_BASE_URL=http://127.0.0.1:17844` e um modelo do
catálogo, por exemplo `ANTHROPIC_MODEL=claude-web`. Ferramentas permanecem
sob controle do cliente executor; esta camada não concede acesso ao host ao
provedor Web.

Não é uma implementação integral da API da OpenAI. Campos não mapeados são ignorados; áudio, arquivos, `response_format`/JSON mode, múltiplas escolhas (`n`), logprobs e controles de amostragem/stop não têm garantia de suporte. Use `/v1/responses` para o contrato nativo e recursos específicos do Router Web.

## Ferramentas e isolamento

O router produz chamadas estruturadas; o cliente executor recebe a chamada, aplica suas permissões e devolve o resultado. Um site de IA não ganha acesso automático à máquina. Não use a sandbox de um provedor como prova de execução no host.

O resultado de envio incerto retorna `PROVIDER_POST_DISPATCH_AMBIGUITY` (HTTP 409) e interrompe o fallback. Confira o destino antes de tentar novamente. No subsistema de recibos, `side_effects_performed` é `1` (sim), `0` (não) ou `-1` (desconhecido). Uma exceção não prova ausência de efeitos. A deduplicação por ID não oferece garantia universal de exactly-once após crash.

Use somente o Chrome dedicado e reutilize abas existentes. O Router pode
reutilizar uma sessão SSO existente, aceitar termos/cookies e concluir a
confirmação de idade conhecida do Qwen. CAPTCHA, login que peça credenciais
novas e limites de conta exigem intervenção humana; Browser Use ou outro
controlador não elimina esses controles nem garante ausência de bloqueios.

## Estado dos provedores

Adaptadores existem para ChatGPT, Claude, Gemini, Qwen, DeepSeek, Kimi, Z.ai, MiMo, Perplexity, Grok e Meta, além das cinco integrações abaixo. Consulte o [registro de validação](docs/VALIDACAO-AO-VIVO.md) para conferir os ensaios de inferência e ferramentas.

Groq, Phind, HuggingChat e You.com foram retirados do catálogo ativo. O Router Web em `127.0.0.1:17844` expõe 24 IDs em `/v1/models`, incluindo `auto`.

`typecheck` aprovado, 248/248 testes e 4/4 checksums por alvo na auditoria de 03/12/2026. O estado de publicação está na [auditoria para GitHub](docs/AUDITORIA-READINESS-GITHUB-2026-12-02.md).

| Provedor | ID | Host e rota aceitos | Probe | Inferência |
| --- | --- | --- | --- | --- |
| Amazônia IA | `amazonia-web` | `plataforma.amazoniaia.com.br` | HTTP 200 · `ok` | HTTP 200 · marcador exato |
| Maritaca AI | `maritaca-web` | `chat.maritaca.ai` | HTTP 200 · `ok` | HTTP 200 · resposta exata |
| Poe | `poe-web` | `poe.com` | HTTP 200 · `ok` | HTTP 200 · resposta exata |
| Microsoft Copilot | `copilot-web` | `copilot.com` | HTTP 200 · `ok` | HTTP 200 · resposta exata |
| Mistral | `mistral-web` | `chat.mistral.ai/work` | HTTP 200 · `ok` | HTTP 200 · resposta exata |

Os cinco adaptadores exigem uma única aba correspondente no Chrome dedicado, autenticação confirmada e compositor interativo. Os probes consultam a estrutura da aba sem enviar mensagens.

Para repetir voluntariamente a aceitação no ambiente do servidor:

```sh
bun scripts/validate-web-providers.ts qwen-web deepseek-web
```

O script executa somente `hostname`, valida argumentos antes da execução e grava recibos privados em `replica/evidence/`. Não reenvia inferência automaticamente. Exige que a resposta tenha o hostname e um marcador exclusivo, além da origem `response_source: browser` e do provedor fixado. A origem sozinha informa de onde o texto foi extraído; não prova que o texto seja uma resposta válida da IA. O planejador local pode produzir a chamada de ferramenta sem consultar o site, portanto um teste de `hostname` sem síntese Web é insuficiente.

## Distribuição

O código próprio do Router Web é licenciado sob **AGPL-3.0-only**, copyright (C) 2026 Flávio Ferreira Pestana. A adoção da AGPL preserva os termos MIT das cópias já disponibilizadas sob essa licença. A bridge vendorizada conserva sua licença MIT e cada dependência mantém seus avisos. Consulte [LICENSE](LICENSE), [avisos de terceiros](docs/THIRD_PARTY_NOTICES.md) e [proveniência da release](docs/RELEASE_PROVENANCE.md).

O Git ignora sessões, bancos, capturas, logs e lançadores específicos desta instalação. Consulte o [estado da release](docs/standalone-release-status.md), as [regras de contribuição](CONTRIBUTING.md) e a [política de segurança](SECURITY.md). `private: true` em `package.json` protege contra publicação acidental como pacote.
