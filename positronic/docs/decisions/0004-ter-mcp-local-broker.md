# ADR 0004-ter — MCP gerenciado pelo Positronic com imagens locais

- **Status:** Accepted (2026-10-01)
- **Decisores:** operador e agente
- **Substitui:** [ADR 0004-bis](./0004-bis-mcp-docker-catalog.md)
- **Plano:** [Capability MCP](../plans/POSITRONIC_CAPABILITY_MCP_PLAN.md)

## Contexto

O caminho de invocação F2.1 usa o broker Positronic e já executa servidores
`stdio` em containers. A direção F5 introduziu Docker MCP profiles e catálogo,
mas seu gate do agente não foi concluído. Para testar as imagens já construídas,
exigir um catálogo OCI e o plugin `docker mcp` cria dependências sem benefício
operacional imediato. Há servidores para todos os projetos e servidores restritos
a projetos definidos; a ativação precisa ser uma decisão separada do alcance.

## Decisão

1. O Positronic mantém o inventário, o controle de acesso e o broker dos seus
   servidores MCP. Docker Engine e Docker CLI são as únicas dependências de
   execução dos containers. Docker Desktop, `docker mcp` e catálogo OCI não
   participam do caminho de invocação.
2. Instalações novas começam desativadas. `scope: global` aplica uma configuração
   global a todos os projetos; `scope: local` exige liberação explícita de cada
   projeto e uma configuração própria por projeto. Ativação, configuração,
   imagem presente e allowlist de tools são gates independentes.
3. Imagens construídas no host são fixadas pelo ID completo `sha256:…`.
   Referências OCI `nome@sha256:…` existentes continuam aceitas. A execução
   usa `docker run --pull=never`, após inspeção da imagem.
4. Registro v1 permanece legível durante a migração. A promoção para v2 exige
   backup e não pode criar duas conexões para o mesmo ID/projeto. Descoberta e
   instalação por repositório ficam reservadas para uma entrega futura.
5. A TUI é a interface primária de instalação, ativação, configuração e
   exclusão. Mutações HTTP exigem credencial administrativa distinta dos tokens
   remotos. O gate é conferido novamente em cada chamada de tool.

## Consequências

O projeto assume a manutenção de um broker pequeno, dos schemas, da migração e
da autorização. OAuth compartilhado e distribuição de catálogos deixam de ser
vantagens disponíveis nesta etapa. A imagem local só é portável mediante
exportação ou publicação futura. Nenhuma exclusão do inventário remove imagem,
dados montados ou credenciais do host.
