# Livro Mestre — Router Web

**Atualizado em:** 01 de dezembro de 2026\
**Projeto local:** `C:\Users\Flavio\Documents\Codex\2026-09-16\e\work\token-free`\
**Objetivo:** consolidar o que foi implementado, validado, observado e ainda pendente para que o Router Web possa evoluir de instalação pessoal para uma publicação responsável no GitHub.

## 1. Propósito e limites

O Router Web é uma ponte local compatível com APIs de chat que encaminha pedidos para sessões Web já autenticadas em um navegador dedicado, além de rotas locais como `llama.cpp`/Ollama. Ele permite que o OpenClaw escolha um modelo do catálogo ou o modo `auto`, preserve respostas em streaming e, quando permitido pela política do agente, devolva chamadas de ferramentas ao host para execução local.

O projeto não deve contornar autenticação, CAPTCHA, limites, cobrança, nem os termos de uso de provedores. Cada conector Web depende de sessão do próprio usuário, pode mudar sem aviso e deve informar indisponibilidade de forma explícita. Credenciais, cookies, perfis de navegador, bancos de sessão, tokens e capturas privadas ficam fora do repositório e deste documento.

## 2. Arquitetura consolidada

```text
Telegram / OpenClaw / clientes OpenAI-compatíveis
                 │
                 ▼
       Router Web HTTP + SSE (17844)
                 │
     ┌───────────┼─────────────────┐
     ▼           ▼                 ▼
 adaptadores  roteador auto   rotas locais
 Web/CDP      e fallbacks     llama.cpp / Ollama
     │
     ▼
 Chrome dedicado, com sessão do usuário
```

Os adaptadores Web usam um navegador separado e CDP, com controle de posse de página para reduzir colisões entre provedores. A ponte de ferramentas separa: (1) a geração Web de uma solicitação estruturada; (2) a execução pelo host OpenClaw; e (3) a síntese final pelo provedor Web. Isso evita apresentar o navegador como se tivesse acesso direto ao sistema.

## 3. Catálogo e estado atual

O servidor local ativo em `http://127.0.0.1:17844` expõe modelos `auto`, `auto-low`, `auto-medium`, `auto-high`, ChatGPT Web, Claude Web, Gemini Web, Qwen Web, DeepSeek Web, Kimi Web, Z.ai, MiMo, Perplexity, Groq, Grok, Meta e `llama-cpp`.

O catálogo de adaptadores inclui ChatGPT, Claude, Gemini, Qwen, DeepSeek, Kimi, Z.ai, MiMo, Perplexity, Groq, Grok e Meta. O Drael foi removido do catálogo e do backlog ativo por decisão do usuário. A disponibilidade real de cada item depende da página autenticada e do estado da conta naquele momento; presença no catálogo não é certificação contínua.

`auto` é o modo recomendado para o dia a dia: ele escolhe entre rotas elegíveis e pode cair para rotas locais/configuradas. A atribuição exibida por uma resposta de modelo Web deve ser tratada como metadado do roteador; para auditoria conclusiva, correlacionar cada resposta com o identificador de requisição e os logs do Router Web.

## 4. Integração OpenClaw

Em 01/12/2026, a configuração local do OpenClaw foi ajustada e passou na validação de esquema:

- provider legado `token-free` preservado por compatibilidade, agora apontando para `http://127.0.0.1:17844/openclaw/v1`;
- três entradas (`router-web-0.1`, `router-web-0.1-medium`, `router-web-0.1-high`) alinhadas à mesma base URL;
- `contextWindow: 128000` e `contextTokens: 30000` para o orçamento prático de sessão;
- compactação automática habilitada em `agents.defaults.compaction`, modo `safeguard`, preservando os últimos 6000 tokens e com `midTurnPrecheck.enabled: true`.

Isso corrige o desalinhamento histórico para a porta `17843`, enquanto o Router Web ativo responde na `17844`. A compactação é global para os agentes que usam esses padrões, portanto reduz risco de sessão contaminada ou excessivamente longa quando Router Web é selecionado, mas não substitui uma nova sessão para conversas já corrompidas.

Há um alerta independente do `openclaw gateway status`: a instalação de serviço agendado está ausente, a porta configurada do gateway está ocupada e a checagem local reporta incompatibilidade de token. O Router Web em `17844` respondeu HTTP 200 na mesma verificação. Esse alerta de instalação/autenticação do gateway precisa de reparo controlado antes de afirmar saúde fim a fim do Telegram após reinicializações.

## 5. Correções implementadas nesta etapa

### Qwen: verificação de idade após inatividade

O Qwen pode apresentar novamente um modal de data/ano de nascimento após uma sessão ociosa. O adaptador já tentava selecionar `1988` e confirmar o modal. A detecção foi ampliada para reconhecer, em português e inglês:

- `ano de nascimento`;
- `birth year` e `year of birth`;
- `date of birth` e `birthdate`;
- mensagens de confirmação de idade.

Essa preparação ocorre antes do envio da mensagem, reduzindo a chance de uma caixa modal interceptar o envio. O seletor continua restrito ao modal/página atual e somente escolhe a opção `1988` quando ela está disponível.

### Contexto e prompts grandes

O Router limita a carga estruturada destinada aos provedores Web e constrói uma envoltória menor para o compositor do navegador. Contextos grandes devem ser resumidos/compactados automaticamente pelo OpenClaw; arquivos Markdown são úteis para material de referência, mas não devem ser anexados sem necessidade a cada chamada. Enviar apenas o resumo e trechos relevantes protege estabilidade e custo de contexto.

## 6. Evidências de validação

| Verificação | Resultado |
|---|---|
| Teste focal de `configurable-web` | 12 testes aprovados, 0 falhas após a alteração de detecção do Qwen |
| `openclaw config patch --dry-run --json` | esquema e resolubilidade aprovados, 6 operações previstas |
| `openclaw config validate` | configuração válida |
| Health Router Web | HTTP 200 em `127.0.0.1:17844/health` |
| Modelos expostos | catálogo retornou 20 IDs, incluindo `llama-cpp` e sem Drael |

O teste focal não equivale a aceitação visual ao vivo do modal. Uma validação manual controlada no Qwen, após inatividade suficiente para provocar o popup, continua recomendada antes de uma release.

## 7. Histórico técnico relevante

- Foram investigados e reaproveitados padrões de projetos de ponte Web para ChatGPT e Gemini, sem copiar credenciais, cookies ou mecanismos de evasão.
- Foram criados adaptadores configuráveis e uma camada de compatibilidade OpenAI/OpenClaw para seleção por modelo, streaming e respostas de erro explícitas.
- O projeto recebeu caminhos locais para `llama.cpp` e Ollama, preservando uma alternativa sem dependência de interface Web.
- A integração de ferramentas foi separada da conversa Web para que operações de computador ocorram somente pelo host autorizado.
- Houve problemas históricos de HTTP 400, timeouts, seleção de página errada, respostas repetidas de contexto antigo e heartbeat contaminando a sessão principal. As correções arquiteturais incluem seleção de aba por domínio, controle de posse da página, respostas de erro classificadas, compactação preventiva e uso de sessões novas para recuperar contexto.
- Aceitações HTTP anteriores registraram rotas Web bem-sucedidas para diversos provedores; Kimi tinha indisponibilidade por lotação no período registrado. Esses resultados são históricos, não uma garantia atual.

## 8. Release e segurança

O empacotamento standalone anterior gerou alvos Windows x64 e Linux x64, manifestos e checksums. Auditorias registradas também apontaram ausência de segredos na superfície candidata e dependências com licenças conhecidas. Contudo, a publicação permanece bloqueada até decisão humana sobre:

1. licença raiz do projeto;
2. titular de copyright;
3. nova varredura de segredos, auditoria de licenças, checksums e empacotamento depois de qualquer mudança na superfície de release;
4. confirmação de que documentação e mensagens não prometem suporte garantido a provedores Web de terceiros.

Nunca versionar diretórios de sessão, perfis Chrome, variáveis `.env`, bancos de dados de conversas, gravações, tokens ou credenciais.

## 9. Pendências priorizadas

1. **Gateway OpenClaw:** reparar a instalação controlada do serviço e o token de checagem; confirmar que o Telegram continua respondendo após reinício.
2. **Suite completa:** executar typecheck e todos os testes após esta alteração do Qwen; corrigir apenas falhas reproduzíveis ligadas ao Router Web.
3. **Qwen ao vivo:** provocar com segurança o modal de idade e confirmar seleção de `1988`, confirmação e envio da mensagem na aba Qwen existente.
4. **Provedores com atenção humana:** validar individualmente páginas que exibam CAPTCHA, termos, escolha de modelo ou conta expirada. Não automatizar evasão de CAPTCHA.
5. **Observabilidade:** atrelar a resposta Telegram a um `requestId`, provedor final, fallback e resultado de ferramenta, sem expor conteúdo sensível nos logs.
6. **Lançamento:** decidir licença/titular, atualizar versões de dependências de forma revisada e repetir pipeline de release.

## 10. Comandos úteis, sem segredos

```powershell
# Router Web
Invoke-WebRequest http://127.0.0.1:17844/health
Invoke-WebRequest http://127.0.0.1:17844/v1/models

# OpenClaw
openclaw config validate
openclaw gateway status

# Testes (Bun local desta máquina)
& 'C:\Users\Flavio\.token-free\runtime\bun.exe' test tests/providers/configurable-web.test.ts
& 'C:\Users\Flavio\.token-free\runtime\bun.exe' run typecheck
& 'C:\Users\Flavio\.token-free\runtime\bun.exe' test
```

## 11. Arquivos de referência

- `README.md` — uso e estado do catálogo.
- `docs/CHECKPOINT-2026-11-05.md` — checkpoint histórico e decisões.
- `docs/RELEASE_PROVENANCE.md` — proveniência e fronteira de privacidade.
- `docs/standalone-release-status.md` — situação de empacotamento e bloqueadores.
- `src/providers/web/configurable-web.ts` — adaptador Web configurável e tratamento do Qwen.
- `tests/providers/configurable-web.test.ts` — teste focal da detecção do popup.

## 12. Conclusão operacional

O Router Web possui uma base funcional: roteamento local, catálogo Web/local, integração OpenClaw, ferramenta host-bridge e compactação preventiva. A etapa concluída em 01/12/2026 fortalece especificamente a recuperação do Qwen após inatividade e evita que o OpenClaw use uma URL de Router Web inativa. Para lançamento público, o trabalho restante é principalmente de verificação repetível, observabilidade e decisões de licença — não de ocultar limitações de provedores Web.
