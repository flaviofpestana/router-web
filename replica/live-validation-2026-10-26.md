# Aceitação local — 26/10/2026

## Critério

Cliente de teste HTTP Responses → ferramenta estruturada → executor local fixo `hostname` → resultado com marcador exclusivo gerado pelo executor → síntese na página do mesmo provedor. A aprovação exige hostname e marcador presentes na resposta, `provider_id` correto, `response_source=browser` e `browser_provider` correto. A tag não é uma credencial.

Este teste não usa Telegram e não certifica a Lumi, variantes internas dos sites, todas as ferramentas ou estabilidade prolongada. As chamadas estruturadas podem vir do planejador local; não foram apresentadas como decisões originadas no site. Metadados de navegador informam a origem da extração, não validam por si sós seu conteúdo.

## Resultados mais recentes

| Provedor | Resultado | Evidência |
|---|---|---|
| Claude | Passou | `web-acceptance-1793067984137.jsonl` |
| Qwen | Passou após corrigir Enviar | `web-acceptance-1793067984137.jsonl` |
| DeepSeek | Passou | `web-acceptance-1793067615731.jsonl` |
| Z.ai | Passou após excluir rótulos de carregamento/modelo | `web-acceptance-1793068121705.jsonl` |
| Xiaomi MiMo | Passou após extrair a resposta inteira | `web-acceptance-1793067984137.jsonl` |
| Perplexity | Passou | `web-acceptance-1793067615731.jsonl` |
| Grok | Passou após reconhecer editor em português | `web-acceptance-1793068121705.jsonl` |
| Meta | Passou | `web-acceptance-1793067615731.jsonl` |
| Gemini | Não aprovado: recusou a síntese solicitada após execução local | `web-acceptance-1793067984137.jsonl` |
| Kimi | Não aprovado: aviso de lotação, agora falha explícita em vez de resposta de IA | `web-acceptance-1793067984137.jsonl` |
| Groq | Não aprovado: navegador exige atenção/login ou aceitação de termos | `web-acceptance-1793067615731.jsonl` |
| ChatGPT | Não revalidado nesta rodada | Ponte separada |
| Drael | Pendente | Sem adaptador |

Recibos completos permanecem em `replica/evidence/`, excluídos do Git por conterem dados da instalação. Uma tentativa preliminar antes de o socket abrir (`1793067601892`) falhou por prontidão do serviço, sem inferência nos sites; o script agora verifica `/health` antes de iniciar.

## OpenClaw nativo do Téo

Além do cliente HTTP, foi executada uma sessão isolada via `openclaw agent --agent main --model router-web/qwen-web`, sem entrega ao Telegram. O pedido solicitou `hostname` e explicação breve. Run `00fb558a-123e-4333-90ef-47f509e9e759`: status ok, ferramenta `exec` confirmada no terminalReceipt, uma chamada, zero falhas, provedor/modelo efetivo router-web/qwen-web e rerouted=false. A resposta explicou o hostname real. Recibo integral privado: `/tmp/router-web-qwen-live-20261026.json` no WSL.

Na mesma sessão, a pergunta seguinte "Qual foi o nome retornado no teste anterior?" recuperou corretamente o hostname anterior sem nova ferramenta: run `8af3b9a0-2116-4179-a66b-028d18e2f261`, status ok, successfulToolNames vazio e rerouted=false. Recibo privado `/tmp/router-web-qwen-followup-20261026.json`. Isso valida uma continuação conversacional com preservação do resultado, sem repetir o comando.

## Correções e verificação

- Preservação do histórico após ferramentas: requisitos e resultados antigos ficam disponíveis como dados; o planejamento da tarefa atual continua delimitado pela última mensagem humana. A alteração anterior que apagava todo o histórico foi corrigida.
- Qwen: botão específico `button.send-button` observado; Enter sozinho não enviava neste perfil.
- Z.ai: GLM-5.2 e Thinking... eram retornados antes de a resposta aparecer; agora são ignorados.
- MiMo: `.markdown-blocks` inclui todos os parágrafos; o seletor genérico anterior retornava apenas a tag final.
- Kimi: aviso real de lotação reconhecido antes/depois do envio.
- Grok: editor observado com role combobox e rótulo português reconhecido.
- Testes finais: 125 passaram, zero falhas; 322 expectativas. Typecheck do núcleo e do script de aceitação e build executados separadamente.

## Delegação

Escopo: revisão textual sanitizada da regra de descarte de histórico, sem arquivos ou comandos. Rota solicitada `gemma4:31b-cloud` via Ollama; modelo retornado pela API `gemma4:31b`. Probe `ROUTER_REVIEW_READY` passou. Uma chamada de revisão, timeout 45 s, limite 700 tokens; concluída. A recomendação de preservar contexto foi conferida no código e reproduzida por regressões inicialmente falhas antes da implementação. Codex executou e verificou as mudanças. Nenhuma autenticação/modelo do Desktop foi alterado.

## Gates de lançamento ainda abertos

Empacotamento independente da ponte ChatGPT, licença/proveniência, CI remoto, auditoria de segredos do manifesto/histórico, limites de logs, concorrência entre agentes/processos, recuperação após crash, identidade da variante interna e validação real nos canais Téo/Lumi. O catálogo registrado não equivale a lista de provedores aprovados.
