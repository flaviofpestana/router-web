# Router Web — contexto ativo

## Estado do sistema

- Serviço local em `127.0.0.1:17844`, `/health` HTTP 200. Catálogo com 24 IDs, incluindo `auto`.
- Auditoria de 04/12/2026: typecheck OK, 262/262 testes. Núcleo e bridge para Windows/Linux x64 e macOS arm64/x64, 16/16 checksums por alvo. Execução nativa no Mac pendente.
- Estados abaixo representam a última evidência documentada. A disponibilidade Web depende da sessão do Chrome dedicado.
- Bateria de 04/12/2026: 22 IDs passaram no schema e nos dois planos de nó, 17 passaram nos seis turnos. Os recibos físicos dos dois nós e a matriz por ID estão em `docs/VALIDACAO-AO-VIVO.md`.

## Provedores

| ID | Rota/tipo | Probe ou inferência | Exec |
| --- | --- | --- | --- |
| `auto` (+ variantes) | Roteamento local | Catálogo ativo | Depende da rota |
| `chatgpt-web` (+ variantes) | Bridge Web | Inferência verificada | Homologado |
| `claude-web` | Web | Inferência verificada | Homologado; multi-node validado |
| `gemini-web` | Web | Inferência verificada | Homologado |
| `qwen-web` | Web | Inferência verificada | Homologado; popup de idade pendente |
| `deepseek-web` | Web | Inferência verificada | Homologado |
| `kimi-web` | Web | Probe OK na última revalidação | Homologado |
| `zai-web` | Web | Inferência verificada | Homologado |
| `mimo-web` | Web | Inferência verificada | Homologado |
| `perplexity-web` | Web | Inferência verificada | Homologado |
| `grok-web` | Web | Inferência verificada | Homologado |
| `meta-web` | Web | Inferência verificada | Homologado |
| `llama-cpp` | Local | Texto | Rota sem ferramentas |
| `amazonia-web` | Web | Probe 200; inferência 200 exata | Sem ensaio multi-node |
| `maritaca-web` | Web | Probe 200; inferência 200 exata | Sem ensaio multi-node |
| `poe-web` | Web | Probe 200; inferência 200 exata | Sem ensaio multi-node |
| `copilot-web` | Web | Probe 200; inferência 200 exata | Sem ensaio multi-node |
| `mistral-web` | Web | Probe 200; inferência 200 exata | Sem ensaio multi-node |

## Regras operacionais

- Fixar loopback e porta 17844. Preservar `auto` e compactação `safeguard` do OpenClaw.
- `PC-CASA`: Windows/PowerShell. `PC-ATENDIMENTO`: WSL2/bash.
- Usar sessão autenticada existente. Parar diante de login ou CAPTCHA.
- Omitir prompts, respostas privadas, credenciais, URLs de sessão e caminhos de perfil. Sem push automático.
- Metadados de entrada do Telegram não contam como pedido de ferramenta. Atenção manual em rota explícita retorna 409 sem abrir disjuntor. Timeout após envio confirmado encerra a tentativa sem reenvio.
- Consulta de IP local usa exec somente leitura. Acompanhamento sobre um comando anterior não dispara nova execução.

- Claude Web homologado em 04/12 no grupo Telegram, com PC-ATENDIMENTO (WSL2), acompanhamento sem novo exec e PC-CASA (Windows). Recibos em VALIDACAO-AO-VIVO.md.

## Pendências imediatas

- Validar visualmente o popup de idade do Qwen após inatividade.
- Catálogo OpenClaw alinhado aos 24 IDs do Router. Pendente: resposta rápida em auto e uso dos novos modelos no perfil integral do Téo; Maritaca falhou no precheck de contexto.
- Validar `/compact` em sessão de teste. O sumarizador `router-web/gemini-web` passou em ensaio sintético.
- [GitHub público](https://github.com/flaviofpestana/router-web). [v0.1.0 publicada](https://github.com/flaviofpestana/router-web/releases/tag/v0.1.0). Raiz AGPL-3.0-only, bridge vendorizada MIT.
