# Router Web — Checkpoint 2026-11-05 (Téo executor)

## Estágio encerrado

- `/v1/chat/completions` está implementado em `src/service/chat-completions.ts`, roteado por `src/service/app.ts` e traduzido para a pipeline canônica de `/v1/responses`. O subconjunto validado cobre mensagens textuais, `image_url`, chamadas/retornos de função, aliases Router Web, erros fail-closed e SSE básico.
- Corrigido o objeto dos frames SSE de Chat Completions para `chat.completion.chunk`. O streaming é bufferizado: a inferência interna termina antes da emissão dos chunks; não há passthrough incremental do provedor.
- README atualizado com a rota, o subconjunto suportado e os limites explícitos; campos não mapeados não têm garantia de suporte.
- Prompt hygiene: o bridge vendrado não emite mais o aviso duplicado `Local tools unavailable` em turnos OpenClaw, inclusive sem catálogo de ferramentas. O filtro defensivo por fases permanece no adaptador. As salvaguardas continuam no `transportContract`, que proíbe inventar inspeções, comandos, edições ou verificações locais sem evidência real.
- Pacotes standalone Windows x64 e Linux x64 recompilados com Bun 1.4.2 a partir do código atual; 349 módulos por alvo. Cada diretório contém 13 arquivos, incluindo executável, manifesto, checksums, notices e proveniência. Os quatro itens listados em cada `SHA256SUMS` foram verificados com sucesso.

## Verificações exatas

- Testes focados: `bun test tests/service/chat-completions.test.ts tests/providers/chatgpt-web-strip.test.ts` — **9 pass, 0 fail, 37 asserções, 2 arquivos**.
- Suíte oficial: `bun run test` — **173 pass, 0 fail, 515 asserções, 23 arquivos**.
- Typecheck: `bun run typecheck` — **sucesso**.
- Licenças: `bun run license:audit` — **107 pacotes**, famílias `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC` e `MIT`; **0 undeclared, 0 unsupported**; vendor `codex-chatgpt-web` identificado como MIT.
- Scanner dedicado: gitleaks **v8.30.1**, imagem `zricethezav/gitleaks:latest` no digest `sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f`, com `--redact=100`. Resultado: **184 arquivos / 0 findings** na superfície candidata de fonte; **13 arquivos / 0 findings** no pacote Linux x64; **13 arquivos / 0 findings** no pacote Windows x64. Todos os três processos terminaram com status 0.

## Drael

**DEFERRED/BLOCKED:** a auditoria objetiva encontrou apenas referências de backlog/documentação. Não existe adaptador Drael em `src/providers`, registro em `src/service/server.ts`, teste de contrato nem aceitação live. O suporte não está praticamente pronto e nenhuma engenharia grande foi iniciada neste estágio.

## Pendências humanas e gates restantes

- **RESOLVIDO EM 02/12/2026:** a licença raiz é MIT, copyright 2026 Flávio Ferreira Pestana. O `LICENSE` raiz foi criado, a compatibilidade foi revalidada e os pacotes foram regenerados. Este checkpoint preserva os demais dados históricos.
- Repetir gitleaks e checksums se qualquer arquivo da superfície de release mudar antes da publicação.
- O ensaio final em cópia limpa e a certificação live do Gemini continuam pendentes; não foram alterados por este estágio.
- Drael exige decisão de prioridade e um estágio próprio de implementação/aceitação.

## Decisão de 2026-11-27

Drael retirado do escopo por solicitação do usuário. As observações acima são históricas; não constituem backlog ativo.
