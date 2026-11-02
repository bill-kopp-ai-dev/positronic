# Modelo de acesso dos operadores

## Autoridade da empresa

O Positronic pertence à Positronic Bean Labs (PBLabs), de Bill Kopp
(`bill.kopp.dev@gmail.com`). Bill é o único decisor final para decisões que
exijam aprovação do owner/empresa. Essa autoridade empresarial é distinta do
acesso técnico: revisões, implementação e operações de runtime podem ser
delegadas, mas a delegação não transfere a aprovação final. O site
`labs.positronicbean.com` está em desenvolvimento e não é um endpoint
operacional. Esta declaração não concede acesso à instalação nem autoriza
publicação, implantação ou mudanças em produção.

O servidor `opencode serve` é a autoridade da instalação. Basic auth e bearer
tokens autenticam operadores da instalação; eles não representam identidades
humanas isoladas nem criam uma fronteira de autorização entre pessoas.

O produto aceita operadores cooperantes que compartilham a autoridade concedida
à instalação. A separação entre projetos é lógica e depende do escopo de cada
recurso e das atribuições por projeto. Um operador autorizado pode agir sobre
os recursos que a instalação expõe, inclusive recursos globais.

Não use esta configuração para expor uma mesma instalação a pessoas não
confiáveis esperando isolamento por token. A ACL por usuário e o modelo
multi-tenant não fazem parte do contrato atual. Conceda acesso ao servidor
somente a operadores que compartilham essa confiança.

Valores `env` de configurações MCP ficam no armazenamento privado da instalação
e são usados pelo runtime. Superfícies públicas de inspect e transição mostram
nomes e referências de variáveis, sem os valores configurados.

A VPS dedicada é ambiente de confiança do agente, que preserva capacidade
administrativa e acesso ao Engine Docker. O gestor integrado a `opencode serve`
aplica identidade aprovada, hardening, auditoria e recuperação no seu caminho
de execução. Isso não impede administração direta por shell no host. Supervisor
separado é evolução opcional, conforme a
[ADR 0053](../positronic/docs/decisions/0053-trusted-vps-mcp-policy.md).
