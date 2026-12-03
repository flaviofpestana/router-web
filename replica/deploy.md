# Preflight de lançamento

Estado em 06/11/2026: **pré-lançamento; núcleo e rotas Web principais validados, com gates administrativos e de empacotamento ainda abertos**. Nenhum deploy público foi executado.

| Gate | Estado |
|---|---|
| Testes, typecheck e build do núcleo | Passou em 06/11: 178 testes, 0 falhas, 530 asserções; typecheck e build passaram |
| Matriz de paridade e must-haves | parity.md; existem requisitos incompletos |
| Zero S1/S2 abertos | Reavaliar B05/B07 contra o estado atual antes do release |
| Instalação do núcleo em cópia limpa | Passou: install, typecheck, build, testes e smoke HTTP |
| Ponte ChatGPT sem worktrees irmãs | Passou: bridge standalone usa fonte vendorizada no próprio repositório |
| Licença e proveniência | Pendente; não atribuída automaticamente |
| Secret scan dos candidatos e histórico | Passou em 06/11: Gitleaks nos 183 candidatos e no histórico Git atual, 0 findings |
| Brand sweep | Compatibilidade legada permanece; não declarar clean |
| Matriz de certificação live atual | ChatGPT, Claude, Gemini, Qwen, DeepSeek, Z.ai, MiMo, Perplexity, Groq, Grok e Meta passaram; Kimi indisponível por capacidade |
| CI GitHub executado | Workflow reforçado em 06/11 com install congelado, typecheck, testes, build, auditoria de licenças, empacotamento standalone, checksums e Gitleaks do histórico completo; execução remota depende da publicação/push |
| Empacotamento Windows/Linux | Pendente; build local não é instalador multiplataforma |
| Domain, DNS, billing e stores | N/A para o recorte local |
| Autorização de publicar | Não solicitada nesta fase; resultado ainda tem bloqueadores |

Publicar requer um manifesto explícito revisado. Nunca usar git add indiscriminado nesta pasta histórica. Arquivos ignorados continuam em disco e arquivos já rastreados não são removidos por ignore.

O protocolo de deployment futura deve preservar perfis e credenciais, usar banco e backup próprios, testar migração em cópia, monitorar somente saúde e permitir rollback sem repetir ações aceitas. Não instalar versões novas de dependências de produção para “atualizar” sem teste do contrato.

Não há URL pública, DNS configurado ou release criada. Estas ausências são estado do projeto, não falha de uma execução tentada.
