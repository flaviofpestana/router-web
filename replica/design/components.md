# Especificação do painel futuro

Aplicação de replica-design: especificação original para o operador. Nenhuma tela foi medida nem copiada das referências. Tokens são propostos, não extraídos de screenshots. O projeto atual é HTTP e não usa Tailwind; mapping Tailwind é N/A até uma escolha real de frontend.

| Componente | Estados obrigatórios | Evidência / acessibilidade |
|---|---|---|
| ProviderCard (S02) | não configurado, login necessário, pronto, em geração, cooldown, falha | Nome e estado em texto; cor nunca como único sinal; health não significa exec aprovado |
| RouteReceipt (S04/S05) | selecionado, enviado, chamada recebida, executado, resultado desconhecido | Provedor, variante verificada ou desconhecida, host, hora e ID copiáveis; nunca mostrar credenciais |
| ActionButton | padrão, foco, desabilitado, executando | button semântico; foco visível; ação manual de diagnóstico não envia prompt |
| ErrorNotice | antes do envio, depois de envio incerto, sessão expirada | Motivo e próximo passo; role=status para aviso e alert apenas quando necessário; não sugerir retry cego |
| SecretInput | vazio, preenchido em memória, rejeitado | password, label visível; não salvar token em localStorage, URL ou logs |

Layout planejado: uma coluna a 390px; lista e detalhe a 1440px. Fonte do sistema sem download; acento terracota próprio; espaçamento em base 4. Respeitar prefers-reduced-motion. Não há primitivas, screenshots ou teste visual concluídos; esta etapa não equivale a painel pronto.
