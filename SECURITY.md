# Política de segurança

## Divulgação responsável

Use **Security → Report a vulnerability** no GitHub quando a opção estiver
disponível. Se o canal estiver desativado ou você não tiver acesso ao
repositório, contate o mantenedor por um canal privado já estabelecido para
combinar o envio. Evite abrir issues públicas para relatar vulnerabilidades.

Informe a versão ou o commit afetado, o impacto, os pré-requisitos e o
comportamento observado. Use uma instalação própria com dados sintéticos e
compartilhe identificadores e logs apenas após sanitização. Preserve cookies,
sessões, tokens, prompts e respostas no ambiente local. Combine com o mantenedor
o momento da divulgação para permitir triagem, correção e aviso aos usuários.

## Fronteiras de confiança

- A instalação local usa `127.0.0.1:17844`. Mantenha a API, o painel e o CDP
  dedicado em loopback. Processos com acesso ao ambiente local podem alcançar
  serviços em loopback. Mantenha o Chrome dedicado separado dos perfis pessoais.
- Sessões e autenticação dos provedores pertencem à instalação local.
  Realize login e verificações de acesso diretamente no navegador dedicado.
- O Router Web traduz pedidos e retornos de ferramentas. O executor do cliente
  define as permissões, aprova e executa ações no host. A sessão Web não recebe
  acesso direto ao terminal nem ao sistema de arquivos do host.
- Os recibos em JSONL contêm metadados de roteamento. A política de rotação e
  limpeza está no [README](README.md).
