## Parity: 61.3 / 100

features 61.3  (22 counted, must-haves 8 of 18 done)

Not shippable yet: 10 must-have features are not done.

## By area, weakest first
- Distribuição                  37.5  (4 features)
- Identidade                    50.0  (1 features)
- Browser                       50.0  (2 features)
- Ferramentas                   50.0  (1 features)
- Contexto                      50.0  (2 features)
- Operação                      56.2  (3 features)
- HTTP                          70.0  (4 features)
- Segurança                     75.0  (2 features)
- Roteamento                   100.0  (3 features)

## Missing, in build order
- [must] Distribuição: Instalação portável da ponte ChatGPT, no  (R01; scripts históricos importam diretórios irmãos não distribuídos)
- [must] Distribuição: Licença e avisos de proveniência, no  (Licença própria não definida; provenance ainda precisa inventário)
- [must] Browser: Perfil dedicado e reutilização de aba, partial  (R03/R04; código existente; propriedade do endpoint e concorrência entre processos ainda requerem validação)
- [must] Browser: Seletores específicos por plataforma, partial  (R03; fixtures e testes históricos; faltam provas atuais de todos os sites)
- [must] Contexto: Isolamento do turno e da continuação, partial  (R01/R05; testes existentes; cache volátil e cenário concorrente entre agentes pendentes)
- [must] Distribuição: Verificação CI no GitHub, partial  (Workflow criado; equivalentes locais executados; ainda não rodou remoto)
- [must] Ferramentas: Ferramentas estruturadas com retorno ao cliente, partial  (R01/R02/R05; testes de contrato; faltam ciclos nativos atuais em todos os agentes)
- [must] Identidade: Seleção real do modelo dentro do site, partial  (R01; identidade da rota não prova variante interna do site)
- [must] Operação: Cooldown e espaçamento, partial  (R02/R05; governor existente; limites reais variam e não há garantia contra bloqueio)
- [must] Segurança: Logs sanitizados com retenção, partial  (R01; existem mensagens de erros livres; falta auditoria de redaction/retention)
- [should] HTTP: Compatibilidade Chat Completions, no  (R02/R03; /v1/chat/completions ainda ausente)
- [should] Operação: Painel operacional, no  (R02; design especificado sem UI implementada)
- [should] Contexto: Compactação com orçamento real, partial  (R01; tratamento de excesso existe; variante/conta precisam orçamento validado)
- [should] HTTP: Texto em SSE progressivo, partial  (R01/R02; eventos corretos mas adaptadores podem esperar resposta inteira)

## Left out on purpose (not scored)
- Billing e aplicativo móvel: Fora do recorte do router local; não há serviço de cobrança proposto

## Yours, not in the original (not scored)
- Execução confirmada por toolSummary
- Resultado desconhecido preservado no recibo
- Certificação atual Téo e Lumi
