# Modelo de acesso dos operadores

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
