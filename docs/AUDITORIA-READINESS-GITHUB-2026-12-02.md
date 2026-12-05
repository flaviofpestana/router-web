# Auditoria de readiness para GitHub — 02/12/2026

## Abertura pública e publicação da v0.1.0

- Com autorização do proprietário, o Router Web passou à visibilidade pública. Antes da abertura, o GitHub confirmou CI aprovado em `main` (`05ee8a2`) e no commit da release (`a5c9119`). A revisão dos 222 arquivos rastreados não encontrou arquivos sensíveis ou `.env`. O `.env.example` é o template e o campo de token está vazio. [Repositório público](https://github.com/flaviofpestana/router-web) · [CI pré-publicação](https://github.com/flaviofpestana/router-web/actions/runs/47457969413)
- A release `v0.1.0` foi publicada com os ZIPs de Windows x64, Linux x64, macOS Apple Silicon e macOS Intel e o `SHA256SUMS`. Os cinco hashes SHA-256 conferem com os arquivos validados. [Release v0.1.0](https://github.com/flaviofpestana/router-web/releases/tag/v0.1.0)

## Licença, governança e retenção para abertura pública

- O código próprio do Router Web adota `AGPL-3.0-only`, copyright (C) 2026 Flávio Ferreira Pestana. A bridge vendorizada conserva a licença MIT e as 107 dependências mantêm seus avisos. As versões previamente disponibilizadas sob MIT conservam seus termos.
- [CONTRIBUTING.md](../CONTRIBUTING.md) define licença de contribuições, testes e privacidade. [SECURITY.md](../SECURITY.md) define o canal de divulgação responsável, as fronteiras de loopback e a execução de ferramentas pelo cliente.
- O serviço mantém `logs/router-web.jsonl`, uma rotação `logs/router-web.1.jsonl` substituída ao ultrapassar 512 KiB e 50 eventos em memória. A política é por tamanho. Para limpeza, pare o Router Web, remova os dois JSONL e reinicie; o buffer é descartado com o processo. Retenha os arquivos somente durante o diagnóstico e mantenha-os fora do Git, dos ZIPs e de relatos públicos.
- A tag `v0.1.0` identifica a fonte correspondente ao commit `a5c91197b8eef22ce076f3a659053a08c35f2c43`. O CI aprovou 262/262 testes, 16/16 checksums por alvo e Gitleaks sem alertas. [CI da migração](https://github.com/flaviofpestana/router-web/actions/runs/47457264821) · [Fonte da release](https://github.com/flaviofpestana/router-web/tree/v0.1.0)

## Histórico do primeiro push e do rascunho MIT

- Primeiro push para `main` com o commit `3a78eabddadd7d0b77abef92ee195ce6afa158b3`. [Repositório privado](https://github.com/flaviofpestana/router-web)
- No primeiro CI, o Gitleaks tentou usar o pai do commit raiz, e o teste de portabilidade dependia de um lançador local ignorado. A correção passou a varrer o histórico inteiro e manteve a checagem do lançador quando ele estiver presente. [Primeira execução](https://github.com/flaviofpestana/router-web/actions/runs/47454256323)
- CI aprovado no commit `d3857623b79a3dfd699cf0c55421e9d7e8207a9a`. Typecheck, 262/262 testes, build, auditoria de licenças, Gitleaks com zero alertas no histórico e na superfície de release, e 16/16 checksums SHA-256 por alvo. A instalação e os dois binários foram testados no runner Linux. [CI aprovado](https://github.com/flaviofpestana/router-web/actions/runs/47454650349)
- O rascunho inicial usou o commit aprovado desta rodada. Os quatro ZIPs correspondiam ao código do primeiro push. O commit seguinte alterou somente CI e testes.
- Os hashes SHA-256 retornados pelo GitHub coincidiram com os cinco anexos locais da rodada inicial, incluindo o próprio `SHA256SUMS`.

## Estado histórico desta auditoria — 03/12/2026

Auditoria de 03/12/2026: 24 IDs no catálogo, incluindo Copilot e Mistral, e 17 entradas no diagnóstico (16 Web e llama.cpp). Typecheck aprovado, 248/248 testes e 4/4 checksums por alvo. A bateria registrou 11/11 execuções Windows no PC-CASA, com validação separada de dois turnos entre PC-CASA e PC-ATENDIMENTO. Amazônia IA, Maritaca, Poe, Copilot e Mistral passaram em inferência curta. O OpenClaw mantém `safeguard` com `router-web/gemini-web`; há evidência de resumo sintético, e um `/compact` real segue pendente.

- Loopback confirmado na porta `17844`. `/health`, `/health/providers`, `/health/logs` e `/v1/models` em HTTP 200.
- Gitleaks 8.30.1 com zero alertas no histórico, na árvore de release e nos pacotes Windows/Linux. O Git ignora `.bun-cache/` e os dois scripts de homologação específicos desta instalação.
- O snapshot local de release inclui a licença MIT raiz. A conferência da árvore não encontrou paths de credenciais, perfis, sessões, logs ou bancos. `.env.example` é o template. O destino remoto ainda precisa ser definido.
- Auditoria de licenças com 107 dependências, zero licenças ausentes e zero identificadores não suportados. Dois pacotes da bridge preservam notices e licenças.
- O CI está configurado e ainda precisa executar no GitHub. Se o destino pertencer a uma organização, o job atual precisa da licença da action. Consulte o [upstream do Gitleaks Action](https://github.com/gitleaks/gitleaks-action#environment-variables).

## Ações registradas na auditoria de 03/12/2026

1. Definir o destino GitHub privado e autorizar o primeiro push. Confirmar Gitleaks, build e checksums no CI remoto.
2. Validar visualmente o popup de idade do Qwen após inatividade. Validar um `/compact` real em uma sessão de teste quando houver janela autorizada para inferência.
3. Para publicação e suporte, definir retenção dos logs e documentos de release. Homologar em versões concretas os clientes que serão anunciados como suportados. Expandir a matriz multi-node dos cinco provedores novos somente se essa capacidade entrar no escopo de suporte.

## Registro histórico de 02/12/2026

## Escopo verificado

- Código TypeScript, testes isolados, licença MIT e CI.
- Contrato de observabilidade sanitizada, painel local e diagnóstico de
  provedores.
- Empacotamento standalone Windows/Linux e arquivos rastreáveis.

## Estado confirmado

| Área | Situação |
| --- | --- |
| Licença | MIT, copyright 2026 Flávio Ferreira Pestana. |
| CI | Workflow de push/PR com histórico Gitleaks, Bun, testes, pacote e checksums. |
| Privacidade | Logs JSONL permitem somente timestamp, requestId, modelo, provedor, fallback, nomes/status de ferramentas, HTTP e latência; o buffer em memória mantém no máximo 50 eventos. |
| Rede | Router e UI permanecem em loopback. |
| Catálogo | 12 provedores Web e llama.cpp são listados no diagnóstico; listagem não é prova de sessão autenticada ou resposta ao vivo. |

## Probes controlados de 02/12/2026

Os probes não enviam prompt: somente verificam a ponte/aba já existente e o
compositor. Claude, Gemini, Qwen, DeepSeek, Kimi, Z.ai, MiMo, Perplexity, Groq
e Meta responderam `ok`. Grok, llama.cpp e a ponte standalone do ChatGPT
responderam `unavailable`. O diagnóstico do ChatGPT foi corrigido para consultar
a ponte, não CDP; o estado indisponível restante é operacional, não ausência de
aba. Cada resposta trouxe `x-request-id`. Isto confirma disponibilidade de
preparo, não uma resposta de inferência para cada provedor.

## Gates antes de publicação pública

1. Executar o workflow CI em um repositório remoto e confirmar Gitleaks,
   artefatos e checksums no runner do GitHub.
2. Fazer ensaio humano por provedor para confirmar login inicial e CAPTCHA. O
   Router pode reutilizar SSO salvo, aceitar termos/cookies e confirmar o popup
   conhecido de idade do Qwen, sem tentar evadir controles anti-bot.
3. Validar cada integração planejada na versão concreta do cliente, começando
   por Claude Code, Qwen Code e qualquer configuração suportada do Codex.
4. Revisar o modelo de ameaça de logs persistidos e definir retenção/limpeza
   apropriada para a instalação de produção.
5. Criar release notes, política de suporte e instruções de contribuição antes
   de remover `private: true` ou publicar o repositório.

## Não alegado por esta auditoria

- Não houve push, criação de repositório público ou execução do CI remoto.
- Não houve tentativa de resolver CAPTCHA ou limites de terceiros. Termos,
  cookies, sessão SSO já salva e confirmação conhecida de idade fazem parte do
  fluxo autorizado do Chrome dedicado.
- Nenhum conteúdo privado de conversa, cookie, token, resposta ou URL de aba
  foi colocado nos documentos de release.
