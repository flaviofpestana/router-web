# Verificação independente — 26/10/2026

## Resultado desta rodada

| Verificação | Resultado efetivamente observado |
|---|---|
| Regressões antes das correções | B01, B02, B03, B04 e B06 falharam nas condições descritas em bugs.md |
| Testes direcionados de execução/listener após primeiro lote | 11 passaram, 0 falhas |
| Suíte no workspace após primeiro lote | 115 passaram, 0 falhas, 282 expectativas, 19 arquivos |
| Instalação limpa dos candidatos com lockfile | Passou; 6 pacotes instalados e postinstall CDP aplicado |
| TypeScript na cópia limpa | `bun run typecheck`, exit 0 |
| Build na cópia limpa | `bun run build`, exit 0; 24 módulos; saída dist/server.js |
| Suíte final na cópia limpa, incluindo catálogo corrigido | 115 passaram, 0 falhas, 283 expectativas, 19 arquivos |
| Boot do servidor compilado em loopback/porta efêmera/banco em memória | Passou; health 200, catálogo sem bearer 401, catálogo autenticado 200, ID desconhecido 400 |
| Inferências Web no smoke de boot | 0; não valida login nem geração em sites |
| Matriz replica-diff | 61,3/100; 22 linhas pontuadas; 8 de 18 must-haves concluídos |
| Contraste replica-design | 9 pares, 0 falhas AA |
| Pesquisa replica-entrepreneur | 2 relatos; 1 plataforma de origem (GitHub), 2 projetos; sem notas; amostra insuficiente para tendência |
| Sweep replica-brand em src | exit 1; 83 ocorrências em 14 arquivos, principalmente identificadores legados |
| Inspeção preliminar de credenciais em candidatos | 82 arquivos examinados naquele instante; zero arquivos com os padrões limitados testados |
| Proteção dos arquivos de runtime | git check-ignore confirmou .openclaw, .tmp, work, .env, banco e lançadores locais excluídos |
| GitHub Actions remoto | Não executado; workflow preparado |
| Publicação, produção e Telegram | Nenhuma alteração de serviço ativo, deploy, push ou mensagem de teste |

A primeira tentativa de build no workspace falhou com exit 127 porque o subprocesso não encontrou bun no PATH do WSL. A repetição com PATH restrito ao comando concluiu; o build e instalação limpa também concluíram. Nenhuma mudança global de PATH ou autenticação foi feita.

## Limites das evidências

O pacote de cópia limpa contém o núcleo e os candidatos de código/documentação, sem o browser autenticado, banco real ou lançadores locais ignorados. Isso comprova instalação, compilação, testes e boot do núcleo. Não comprova independência da ponte ChatGPT, qualidade dos provedores ao vivo ou execução no host dos agentes nesta data.

O scan preliminar procura apenas formatos de chaves comuns, PEM e JWT. Não detecta todo segredo em texto livre, arquivos ignorados ou histórico Git. Não equivale a auditoria de segurança completa. Alterações editoriais posteriores ao scan precisam entrar na revisão final do manifesto.

O brand sweep não está limpo: não apagar identificadores de compatibilidade cegamente. O resultado deve orientar uma migração versionada ou um escopo formal de exceções. O teste de contraste vale para os tokens propostos; ainda não existe painel para certificar acessibilidade.

O escore de paridade é ponderado sobre um recorte de funções documentadas das referências. Não é porcentagem do programa concluído, prova de superioridade ou taxa de sucesso em produção. Requisitos com validação incompleta foram marcados como partial.

## Evidências preservadas localmente

Log do primeiro lote: work/test-replica-20261026.log. Caminho da cópia limpa: work/replica-clean-path.txt. Smoke de processo: work/runtime-smoke-20261026.ts. Arquivos privados permanecem ignorados e não são parte da distribuição. Outputs dos comandos finais foram conferidos nesta sessão; não foram anexados logs com perfis ou tokens.

## Próximos cinco trabalhos por critério de aceite

1. **Ponte portável:** instalar e usar ChatGPT em diretório independente, sem imports da worktree de referência; contrato e versão do bridge explícitos.
2. **Validação nativa por agente/provedor:** pedir comando de leitura, verificar tool call e host, devolver resultado e saudação seguinte; testar Téo e Lumi sem misturar sessões.
3. **Observabilidade segura:** diagnóstico por estágio (preparo, envio, geração, ferramenta, resposta), redaction de erros/resultados e retenção com limite de espaço/tempo.
4. **Contexto e concorrência:** provar propriedade de abas/turnos com dois agentes e após restart/cancelamento, sem repetição de envios já aceitos.
5. **Release candidate:** resolver licença/proveniência, completar manifesto, scan de segredos/histórico, CI remoto e matriz de suporte com provas datadas; só então apresentar publicação para decisão.
