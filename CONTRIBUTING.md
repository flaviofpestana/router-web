# Contribuindo com o Router Web

Ao enviar uma contribuição para o código próprio do Router Web, você
concorda em licenciá-la sob **AGPL-3.0-only**. Envie apenas material que você
pode licenciar. Para código de terceiros, identifique a origem e preserve
os termos, direitos autorais e avisos. A bridge vendorizada conserva a licença MIT.

## Pull requests

1. Abra uma issue para propor uma mudança ampla. Para um problema de segurança,
   use o canal privado descrito em [SECURITY.md](SECURITY.md).
2. Crie uma branch e limite a mudança ao problema descrito. Para um bug,
   primeiro escreva um teste de regressão que falhe. Depois aplique a correção e
   confirme que o teste passa.
3. Execute `bun install --frozen-lockfile`, `bun run typecheck` e `bun test`.
   Para alterações em dependências ou empacotamento, rode também
   `bun run license:audit`, `bun run package:standalone` e
   `bun run verify:standalone`.
4. Abra o PR com o problema, as alterações, os resultados verificados e as
   limitações conhecidas. Aguarde revisão e CI aprovado antes de mesclar.

## Privacidade

- Use fixtures sintéticas. Exclua prompts e respostas privadas, credenciais,
  cabeçalhos de autorização, cookies, sessões, perfis de navegador e URLs de
  conversa dos diffs, testes, issues e PRs.
- Revise os arquivos preparados no Git. Não inclua `.env`, logs JSONL, capturas,
  bancos locais, cache ou binários em commits. Use `.env.example` para exemplos
  sem segredos.
- Preserve a fronteira de permissões do cliente executor e o fluxo manual de
  autenticação do navegador dedicado.
