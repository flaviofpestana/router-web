# Melhorias derivadas de evidência

Amostra externa: dois relatos de dois projetos, ambos hospedados no GitHub; sem notas, tendência estatística ou conclusão de falha atual. Um relato é de 2025. Ler feedback.md como triagem histórica, não comparação de qualidade ou testemunho comercial. Os relatos do usuário nesta conversa são evidência de necessidade do próprio projeto e não foram publicados como reviews.

| Prioridade | Problema / fundamento | Melhoria | Tamanho / estado |
|---|---|---|---|
| 1 | Envio aceito pode perder resposta; o core repetia em outro provedor | Parada terminal e reconciliação | S; implementado B01 |
| 2 | Texto ok não comprova ação no host; próprio teste reproduziu | Recibo com efeito desconhecido e evidência exec | S; implementado B02/B03 |
| 3 | Seleção errada pode mascarar provedor; próprio teste reproduziu | Rejeitar ID desconhecido; depois observar variante interna | S/M; validação implementada, variante pendente |
| 4 | Relatos de token/aba em references reforçam ciclo por turno | Isolar tarefa/turno e validar ownership do target antes de envio | M; parte já existe, concorrência pendente |
| 5 | Instalação com dependências irmãs não é reproduzível | Bridge com contrato versionado e instalador de diretório limpo | M; pendente |
| 6 | Operador confunde catálogo com login e execução pronta | Painel/doctor com estados separados e prova datada | M; especificado |

Posicionamento recomendado: router local para operadores de agentes que precisam saber qual provedor recebeu o turno e se a ferramenta foi executada no host certo. Alternativas futuras: foco em diagnóstico de sessões Web ou kit de adaptadores verificáveis para desenvolvedores. As três são hipóteses de produto, não demanda de mercado comprovada.

Não prometer ausência de bloqueio, gratuidade dos provedores, execução irrestrita nem compatibilidade universal. O diferencial deve ser comportamento verificável e falhas explícitas.
