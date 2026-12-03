# Backend: estado verificado

## Implementado / coberto no núcleo

- Bearer opcional em loopback; obrigatório no listener fora de loopback. Diagnósticos e inferência protegidos quando habilitado.
- Limite de corpo de 16 MiB no transporte e no parser, JSON malformado rejeitado.
- Catálogo de IDs validado antes de chamar provedor; pin explícito não troca de rota silenciosamente.
- Deduplicação de execução concluída; efeito desconhecido preservado em exceções; resultado falhado exige reconciliação.
- Auto para após envio ambíguo, mesmo com outros candidatos disponíveis.
- Executor rejeita ok textual sem chamada exec comprovada no resumo de ferramentas.

## Limites e pendências

O bearer é compartilhado por instalação, sem modelo multiusuário ou isolamento entre diferentes titulares de token. O health público contém metadados básicos e IDs registrados; rever redução desses dados antes de rede externa. HTTP não oferece transporte seguro em rede aberta.

`assertSecretFree` só examina chaves de objetos em caminhos que o chamam; não comprova sanitização de texto livre. Erros de provedores e resultados de ferramentas exigem política de redação/retenção. Nenhuma auditoria de dependências em registro ou de segredos históricos foi declarada concluída.

Não há Stripe, OAuth próprio, email transacional nem contas SaaS no escopo. Browser login continua no perfil dedicado do usuário. Integração Web pela interface e serviços documentados próprios; não implementar endpoints privados observados nas referências.

Nenhuma migração do banco em produção foi executada. O valor -1 cabe no INTEGER existente; adaptar consumidores que interpretem o campo como booleano. Execuções anteriores com registro 0 em erro permanecem semanticamente não confiáveis.
