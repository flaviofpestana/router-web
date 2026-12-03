# Engenharia reversa funcional do Router Web

Data: 26/10/2026. Objetivo: melhorar o router existente a partir de documentação e comportamentos públicos das referências. A stack Bun/TypeScript/SQLite e o nome Router Web foram preservados.

## Aplicação das onze skills

| Skill | Entrega | Limite / estado |
|---|---|---|
| replica-recon | [recon.md](recon.md), [features.csv](features.csv) | Cinco referências; documentação pública, sem reproduzir endpoints privados |
| replica-architect | [architecture.md](architecture.md) | Arquitetura real e sequência de melhorias |
| replica-design | [design/components.md](design/components.md), tokens | Especificação do painel futuro; não é UI implementada |
| replica-build | [build-log.md](build-log.md) | Correções implementadas no núcleo |
| replica-backend | [backend.md](backend.md) | Autenticação, limites, recibos e idempotência |
| replica-test | [test-plan.md](test-plan.md), [bugs.md](bugs.md) | Regressões reproduzidas; evidência final em verification.md |
| replica-diff | parity.md | Métrica do recorte funcional; não mede o código inteiro nem certifica lançamento |
| replica-entrepreneur | [reviews.csv](reviews.csv), feedback.md, [fixes.md](fixes.md) | Dois relatos públicos, amostra pequena e histórica |
| replica-brand | [brand.md](brand.md), brand.json | Nome existente; compatibilidade legada preservada |
| replica-launch | [launch/launch-plan.md](launch/launch-plan.md) | Material de pré-lançamento; stores e cobrança fora do recorte |
| replica-deploy | [deploy.md](deploy.md) | Preflight com bloqueadores; nenhuma publicação realizada |

Aplicar as onze perspectivas não significa concluir todos os requisitos de cada uma. SaaS multiusuário, pagamentos, aplicativos móveis, domínio e stores não fazem parte deste router local. Painel, empacotamento e validação ao vivo ainda têm trabalho próprio.

## Conclusão técnica

O principal investimento deve ser confiabilidade da execução: vínculo ao turno e ao host, parada após envio incerto, isolamento de contexto, seleção comprovável do provedor e instalação reproduzível. Adicionar nomes ao seletor não resolve essas propriedades.

O núcleo já tem adaptadores, política de fallback e testes úteis. A verificação final passou em uma cópia limpa: 115 testes, TypeScript, build e smoke do servidor. A publicação permanece bloqueada por portabilidade da ponte ChatGPT, proveniência/licença, auditoria dos arquivos distribuídos e falta de uma certificação atual dos fluxos nativos completos. Consulte [verification.md](verification.md), bugs.md e deploy.md.

## Delegação verificada

Uma síntese delimitada foi enviada ao Ollama após probe com marcador esperado. Modelo solicitado: `gemma4:31b-cloud`; modelo reportado: `gemma4:31b`; resposta concluída (`done=true`). Prazo: 50 segundos, uma tentativa, máximo de 1.500 tokens. Foram enviados fatos técnicos sanitizados, sem credenciais ou histórico pessoal. Evidência privada preservada fora do diretório público em `work/ollama-jobs/replica-router-20261026/` do workspace pai.

Verificação independente: aceita a priorização de evidência, identidade e preparo do repositório. Corrigidas três sugestões do rascunho: cookies não precisam ser separados por conversa, pois a conta autenticada pertence ao Chrome dedicado; nenhum throttle garante impedir bloqueios; A validação Lumi/Gemini permanece no backlog. Drael foi retirado do escopo em 2026-11-27. Licença não foi atribuída automaticamente.
