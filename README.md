# Router Web

Router local de modelos Web, API, Ollama e llama.cpp, com prioridade Web > API > local e integração ao OpenClaw pelo protocolo Responses.

**Estado: desenvolvimento / pré-lançamento.** O catálogo lista somente rotas registradas nesta instância. A presença de um modelo não comprova login, disponibilidade ou execução de ferramentas. Consulte `GET /health/providers` e a auditoria em [replica/README.md](replica/README.md).

## Pacotes standalone para instalação

O núcleo, a bridge ChatGPT e o comando MCP são distribuídos para `windows-x64`, `linux-x64`, `darwin-arm64` e `darwin-x64`. Extraia o pacote inteiro em uma pasta e execute o instalador no sistema correspondente.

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

O instalador verifica SHA-256 antes de copiar os executáveis. O Windows usa `%LOCALAPPDATA%\RouterWeb`. Linux e macOS usam `${XDG_DATA_HOME:-~/.local/share}/router-web`. A opção de serviço registra uma tarefa no Windows, uma unidade de usuário no Linux ou um LaunchAgent `com.router-web.agent` no macOS. Para iniciar manualmente, entre na pasta instalada e execute `router-web serve --local-service`. O serviço usa `127.0.0.1:17844`. A configuração inicial vem de `.env.example` e a reinstalação preserva a configuração existente.

Gere e verifique os quatro pacotes com `bun run package:standalone` e `bun run verify:standalone`. Os arquivos ficam em `dist/release/`. A CI prepara arquivos ZIP para anexar a um GitHub Release. A publicação é uma operação separada.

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
