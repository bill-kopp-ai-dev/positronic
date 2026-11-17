# ADR 0004-ter — MCP gerenciado pelo Positronic com imagens locais

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) estabelece o agente nativo como alvo. Os servidores MCP continuam em containers Docker e os contratos de inventário, autorização e lifecycle desta ADR permanecem. O complemento OCI de 2026-11-09 descreve a implantação anterior.

> **Complemento de 2026-11-09 — [ADR 0055](./0055-trusted-host-docker-access.md):**
> o agente OCI terá Docker CLI e acesso administrativo direto ao Engine do host.
> `/mcp` e `positronic mcp server` conservam a autoridade da configuração desejada,
> pins, revisões, scopes e gates de tools; o CLI atende operações Docker gerais
> e harnesses. A execução direta não promove MCP nem autoriza editar os arquivos
> privados do gestor. Detectar drift e adaptar ownership/recovery faz parte do
> [plano de refatoração](../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md),
> ainda não implantado. Novas instalações continuam desativadas.

- **Status:** Accepted (2026-10-01)
- **Decisor:** Bill Kopp; agentes prestam apoio técnico
- **Substitui:** [ADR 0004-bis](./deprecated/0004-bis-mcp-docker-catalog.md)
- **Plano:** [Capability MCP](../plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md)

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
4. Somente registros v2 são aceitos. As instalações v1 foram removidas para
   reinstalação limpa, sem promoção, rollback v1 ou rota Legacy. Descoberta e
   instalação por repositório ficam reservadas para uma entrega futura.
5. A TUI é a interface primária de instalação, ativação, configuração e
   exclusão. Mutações HTTP exigem credencial administrativa distinta dos tokens
   remotos. O gate é conferido novamente em cada chamada de tool.
6. Transições de escopo e mudanças no conjunto de projetos locais usam uma
   prévia vinculada às revisões do inventário, perfis, imagem e paths canônicos.
   O commit exige a mesma proposta, confirmação tipada do ID ao ampliar o
   alcance e uma chave de idempotência. Perfis com mounts só são reaproveitados
   após decisão explícita para cada destino. Sem perfil seguro, salva-se apenas
   um rascunho desativado. Nenhuma credencial é incluída na prévia.
7. O inventário e os perfis permanecem no schema v2. Cada aplicação cria um
   snapshot privado em `mcp/backups/`, com `manifest.json` e cópias dos arquivos
   afetados, e um journal v1 em `mcp/transitions/<id>.json` com estado
   `preparing`, `committed` ou `failed`. Enquanto `preparing`, o broker nega
   publicação e invocação do servidor. Os perfis de destino são publicados
   antes do inventário; o inventário é o ponto de commit. Falhas preservam ou
   restauram os arquivos anteriores. O comando administrativo de recuperação
   restaura um snapshot somente após revalidar revisão, projetos e imagem.
   Snapshots não são removidos automaticamente; a retenção será operacional até
   existir uma política explícita de limpeza. Diretórios montados e imagens
   nunca fazem parte do snapshot.

## Adendo — issue 0017 (2026-10-20)

O registry v2 continua representando configuração desejada. A prontidão
operacional é uma projeção efêmera da instância `serve`, vinculada ao
`refreshKey` efetivo: configuração completa sem cliente e catálogo MCP
conectados não é `Ready`. Leituras administrativas não iniciam reconexões;
`Reconnect` e mutações HTTP que alteram elegibilidade ou perfil usam a
reconciliação serializada já pertencente ao serviço MCP.

Falha posterior ao commit não reverte escopo nem snapshot. A resposta separa
commit e observação runtime; revogação continua fechando o cliente e removendo
tools pelo gate existente. A TUI só afirma prontidão para a geração atual no
contexto observado. Observação ausente, falha ou geração divergente aparece
como estado operacional distinto.

## Consequências

O projeto assume a manutenção de um broker pequeno, dos schemas e da
autorização. OAuth compartilhado e distribuição de catálogos deixam de ser
vantagens disponíveis nesta etapa. A imagem local só é portável mediante
exportação ou publicação futura. Nenhuma exclusão do inventário remove imagem,
dados montados ou credenciais do host.
