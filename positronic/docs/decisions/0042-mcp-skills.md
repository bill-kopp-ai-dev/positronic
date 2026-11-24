# ADR 0042 — MCP e descoberta de skills

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) define o agente nativo como alvo e preserva os MCPs Docker. Os adendos sobre transporte e controller OCI descrevem a implantação anterior. Os contratos de gestão, identidade e recuperação continuam aplicáveis.

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Broker local e raízes canônicas/legadas de skills precisam participar do runtime e ACP.

## Decision

Preservar broker e discovery; legado somente leitura; contratos de plugin permanecem públicos.

A família inclui a fachada de descoberta/tools do executor host em
`packages/opencode/src/positronic/runtime/` e suas regressões `runtime-tools*`,
classificadas explicitamente pelo gerador. Essa superfície reutiliza VCS e
manutenção sem expor `managedServers` ao agente. Skills orientam descoberta
por intenção; contexto e permissões permanecem dinâmicos conforme a
[ADR 0054](./0054-oci-mcp-executor.md) e o
[plano de execução](../plans/closed/POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md).

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `mcp-skills`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

A correção de `dirty` da issue 0034 compara os arquivos capturados com o conjunto
rastreado elegível, preservando detecção de alterações e exclusões reais. O
catálogo foi reconciliado com a fonte e os testes do commit `a644307f` durante
a P1 do [plano de acesso Docker](../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md);
a prova no executor instalado permanece pendente nesse plano.

## Regression

- `packages/opencode/test/cli/acp/skills.test.ts`
- `packages/opencode/test/mcp/catalog.test.ts`
- `packages/opencode/test/mcp/request.test.ts`
- `packages/opencode/test/mcp/cancellation-transports.test.ts`
- `packages/positronic-skill-workshop/test/protect.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Substituir glue por hooks públicos equivalentes sem recriar registries paralelos.

## Consequences and alternatives

Manter agora. Reavaliar a cada bump/release, especialmente patches acima de
seis meses. Não há patch dessa idade neste corte. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — issue 0015 (2026-10-20)

A [ADR 0046](0046-mcp-execution-ownership.md) define ownership por execução,
cleanup verificado no Engine, descoberta compartilhada com prazo e recuperação
de donos mortos. Comandos desejados continuam estáveis; UUID/CID são adquiridos
no start. Serve usa o FileLock existente para excluir outra autoridade na HOME.
Testes e resultados ficam no relatório da issue 0015.

## Adendo — issue 0017 (2026-10-20)

O cliente MCP conectado, a lista de tools carregada e a geração efetiva são
expostos como observação da instância. Leituras administrativas não iniciam
conexões. Apply de escopo retorna o commit e a reconciliação runtime em campos
separados; reconexão explícita reutiliza o semáforo por instância. O estado de
setup do perfil não prova disponibilidade do cliente.
# Adendo — diagnóstico do entrypoint MCP (issue 0017, 2026-10-20)

O transporte gerenciado drena stderr desde antes do start, conserva somente
uma cauda limitada em memória e publica mensagens reconhecidas por allowlist.
Saída arbitrária, argv, env e caminhos não entram no audit nem na API. Cada
tentativa tem UUID, etapa e resultado durável, mesmo quando o container já foi
removido. Falhas de initialize são distintas de tools/list e de fechamento
posterior. Cleanup intencional não conta como falha de runtime.

Bind mounts precisam ser preparados para o UID/GID efetivo da imagem,
inclusive ACLs de diretório e arquivos existentes. A validação no host prova
somente acesso do broker; não prova acesso do container. Não mudar usuário,
chmod ou ownership implicitamente. A UI e o guia de operação explicam esse
contrato. Candidatos com labels Percival são reportados em leitura, sem adoção
ou cleanup. Saúde efêmera continua fora do registry v2 (ADR 0046).

## Adendo — Stage-2 (2026-11-02)

A [ADR 0053](./0053-trusted-vps-mcp-policy.md) registra as decisões aprovadas
para VPS dedicada, identidade/lock, hardening e chamadas MCP. A execução, os
checks e os limites de qualificação ficam no plano Stage-2 ativo.

## Adendo — A-007 / E1: integração Session V2 (2026-11-04)

Contrato definido para implementação no escopo já autorizado por Bill. A
aplicação compõe uma ponte Location-scoped com as instâncias efetivas de
`MCP.Service` e `InstanceStore.Service` do servidor. Core recebe somente uma
extensão de inscrição canônica; não importa o gestor MCP. A ponte usa contexto
explícito, reconcilia antes da materialização e revalida a geração e a política
antes do envio. Nomes derivados da identidade original têm inscrição exclusiva
com escopo; mudanças invalidam chamadas anunciadas anteriormente.

Schemas externos usam validação JSON Schema sem coerção ou remoção de campos;
recursos sem suporte fiel não são anunciados. Erros MCP preservam estado de
erro, conteúdo e dados estruturados através da fronteira canônica e durável.
O contrato completo, pontos de composição, mudanças necessárias e limites estão
no [registro técnico Stage-2 §29](../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md#29-a-007-e1--contrato-e-composição-da-integração-v2-2026-11-04).
Este adendo define o desenho; não declara E2–E4 implementadas ou qualificadas.


## Adendo — A-007 / E2 (2026-11-04)

Implementação entregue conforme E1: extensão canônica Location-scoped,
composição com o gestor compartilhado da aplicação, chamada protegida e
preservação de erros no histórico durável. A evidência focal usa MCP stdio real
e provedor simulado; a matriz E3 e a prova com LLM real E4 permanecem pendentes.
Contrato aplicado, arquivos e limites no [Stage-2 §30](../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md#30-a-007-e2--descoberta-e-execução-mcp-no-v2-2026-11-04).

## Adendo — A-007 / E3 (2026-11-04)

As regressões automatizadas ampliam a cobertura para isolamento por Location e
escopo Global/Local, catálogo mutável, schemas, permissões, revogação,
interrupção, deadlines e histórico durável. O V2 preserva envelopes MCP de erro
sem aplicar o schema de sucesso a esses erros, reobserva a identidade após a
autorização gerenciada e conserva o dialeto do schema de saída. Ferramentas que
exigem execução por tasks são recusadas explicitamente. Não há retry automático
de resultado incerto. Métodos, fixtures, correções e limites constam do
[Stage-2 §31](../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md#31-a-007-e3--regressões-automatizadas-2026-11-04).
A prova com provedor LLM real permanece em E4.


## Adendo — A-007 / E4 (2026-11-04)

O validador aceita a anotação booleana `x-fastmcp-wrap-result` do FastMCP.
A implementação da imagem qualificada usa essa anotação para anunciar o
envelope `{ result: ... }`, cuja estrutura continua validada por
`properties`/`required`; o Positronic preserva o envelope recebido e anunciado.
Outros keywords desconhecidos e valores não booleanos continuam recusados.
As regressões cobrem draft-07 e 2020-12, ausência do envelope e tipos inválidos.

A prova com MiniMax-M2.5, Calendar real, stdio gerenciado, persistência e
continuação está registrada no [Stage-2 §32](../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md#32-a-007-e4--llm-real-e-mcp-real-2026-11-04).
Ela qualifica somente `khan_get_status` nessa identidade e transporte; E5
conserva a conciliação final de A-007.

## Adendo — transporte OCI (2026-11-05)

A [ADR 0054](0054-oci-mcp-executor.md) define o executor restrito da migração
local. A listagem de imagens da TUI passa pela capability, conservando o mesmo
contrato HTTP e as autorizações administrativas. O runtime OCI não acessa o
Engine nem transmite argv Docker arbitrário. Verificações ficam no plano ativo.
O transporte gerenciado transmite também o ambiente de conexão ao cliente
stdio da ponte durante discovery administrativo, cujo chamador não fornece
um ambiente explícito. Segredos não são adicionados ao argv nem ao protocolo.
# Extensão 0028 (2026-11-05)

O catálogo desta família inclui jobs de manutenção do executor OCI sob o
contrato da ADR 0054. Bill autorizou executar o plano de remediação 0026–0028;
receitas host delimitam os projetos e imagens derivadas. Não há proxy de
shell/Docker arbitrário nem alteração de ownership de outros gestores.

## Extensão 0031 — publicação pelo host, 2026-11-06

O pacote MCP hospeda uma concessão VCS independente de receitas de imagem,
usando a mesma ponte autenticada, policy host separada e fachada Effect.
`experimental.positronic.mcp.vcs.publish` não registra uma nova ferramenta de
shell nem altera permissões de sessão. A ADR 0054 define isolamento de hooks,
credenciais, CAS/FF e recibos. Evidências e decisão D1 ficam no
[plano 0031](../plans/closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md).


## Extensão 0032 — 2026-11-08

A [ADR 0054](0054-oci-mcp-executor.md#diagnóstico-e-administração-pelo-agente--issue-0032-2026-11-08)
registra as decisões de Bill para diagnóstico seguro, administração de policy
via tools legado/V2, autorização verificável pelo host, CLI equivalente e skill
orientadora. O backend único conserva escopo, CAS, recibos e recuperação;
credencial comum da ponte não concede essa autoridade. Evidências e pendências
operacionais ficam no [plano ativo](../plans/closed/POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md).

## Extensão 0033 — 2026-11-09

A [ADR 0054](0054-oci-mcp-executor.md#referências-de-saídas-de-build--issue-0033-2026-11-09)
estende o executor com nome reservado por job, identidade de manifesto/config
verificada, dependências locais por recibo e remoção seletiva durável. Grants,
permissões, snapshot/scan/SBOM e autoridade do gestor são preservados. Execução
e qualificação ficam no [plano 0033](../plans/closed/POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md).

## Adendo — P3 / Docker direto e locks OCI (2026-11-10)

A família `mcp-skills` incorpora a seleção explícita do backend Docker, registros
v2 e locks por descritor definidos no adendo da [ADR 0046](0046-mcp-execution-ownership.md),
sob a ADR 0055. A ponte host permanece para VCS/policy/manutenção. Provas,
identidades de candidatas e pendências ficam no plano de acesso Docker ativo.

## Adendo — P4 / descoberta e ferramentas Docker (2026-11-10)

`runtime_capabilities` agora projeta a configuração Docker direta sem sondar o
Engine nem plugins durante a geração do contexto. Recipes e grants gerenciados
continuam uma superfície distinta: ausência de recipe não significa ausência
de Docker; uma operação pelo shell não produz recibo nem gate de scan/SBOM.
`image_build` e `image_remove` saem dos runners legado/V2. Seus schemas e a
leitura interna permanecem para recuperar chamadas/recibos históricos; o
pipeline de manutenção continua acessível pela CLI tipada. `image_scan`,
`image_job` e `image_authorize` continuam nativas. A ponte host permanece para
VCS, policy e manutenção; não houve alteração no executor operacional. Os
resultados e limites estão no [plano de acesso Docker §9](../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md#p4--descoberta-ferramentas-e-redução-da-ponte).

## Adendo — P6 / ledger de atualização em construção (2026-11-10)

O ledger host privado inicia a implementação da atualização da ADR 0055 com
identidade imutável, retry idempotente, exclusão por deployment e gravação
durável. Seu único estado é `awaiting-barrier`: não expõe rollout nem inicia
efeitos até integrar e provar a barreira da autoridade de sessões, drain e
controlador independente. A implementação parcial e suas limitações constam
do plano ativo; não constitui suporte operacional a atualização ou rollback.

## Adendo — recuperação OCI e HOME efêmero (2026-11-13)

Leases de execução OCI continuam exigindo o inode do arquivo de lease, mas não
comparam `st_dev`: um HOME bind-mounted pode receber outro device number quando
um namespace OCI é recriado, embora o inode do caminho permaneça estável. Leases
host ainda exigem device e inode. O executor também fornece um tmpfs privado em
`/app/.local` para imagens não-root cujo HOME interno é root-owned; dados do
MCP continuam persistindo somente nos bind mounts declarados pelo perfil.

## Adendo — reconciliação limitada e cleanup após aquisição rejeitada (2026-11-15)

Refresh de tools por Location usa um worker coalescido: notificações recebidas
durante uma leitura solicitam nova leitura no mesmo worker, evitando uma fiber
pendente por evento. Cleanup de transporte distingue uma aquisição sem handle
de uma execução adquirida cujo close falhou. A primeira continua registrada no
lifecycle audit como falha de aquisição; a segunda permanece erro de cleanup
para recuperação pelo ownership existente. Sem retry implícito ou ampliação de
permissões. Método e limites da qualificação estão no
[plano de recuperação MCP §P2](../plans/deprecated/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md#p2--implementação-e-limites-de-recursos).

## Adendo — serviços Compose opcionais por profile (2026-11-15)

O controller Docker compara o inventário ativo com a configuração efetiva
resolvida pelo Compose. A validação do arquivo fonte também pode encontrar
serviços explicitamente condicionados por `profiles`; esses serviços não fazem
parte do inventário padrão enquanto nenhum profile for ativado. Serviços extras
sem profile continuam bloqueando a validação. A regressão fica coberta por
`packages/positronic-mcp-docker/test/update-host-layout.test.ts`.

## Adendo — inventário passivo de MCP (E2.1, 2026-11-22)

A autoridade expõe um inventário passivo dos servidores MCP visíveis na Location
atual. A projeção reutiliza o registro instalado, o estado que o broker já
mantém e a evidência de ownership das execuções abertas. Ela não lê o Engine,
não adquire, não faz discovery, handshake, reconnect nem gestão, e não percorre
outras Locations para montar a página. As superfícies existentes
`mcpInstalled`, `activeConfigs` e `reconcileManaged` continuam fora deste
caminho: elas leem status de todos os servidores, inspecionam imagens e
reconciliam execuções.

Cada linha carrega chave de linha opaca, label, escopo Global/Local, label de
apresentação da Location e o estado conhecido (`connected`, `degraded`,
`not-observed`) com motivo sanitizado. A chave deriva do servidor e da
Location, permanece estável enquanto a execução muda e não revela path, CID,
argv ou credencial. A ordem é estável e a página é recortada por `offset` e
`limit`, com 16 linhas por página e teto de 64.

A visibilidade é aplicada antes de qualquer resolução de amostra: um servidor
Global ativado aparece em toda Location, um Local apenas nos projetos atribuídos
e um servidor desativado fica fora do inventário. Um servidor ativado sem
observação válida é `not-observed`, nunca "conectado". A Location aparece pelo
nome do projeto ou como `Home`, sem path absoluto, e um registro ilegível é
declarado como `registry-unavailable`, nunca como lista vazia.

O contrato fica em `packages/opencode/src/mcp/inventory.ts`, exposto pelo broker
como `MCP.managedInventory()`. As regressões são
`packages/opencode/test/mcp/inventory.test.ts` e
`packages/opencode/test/mcp/inventory-broker.test.ts`. A leitura de memória por
instância, a revalidação de Engine, owner e geração e a aba MCP são E2.2.

## Adendo — amostra passiva de memória MCP (E2.2, 2026-11-22)

O endpoint autenticado do painel usa apenas a página visível e prefere
`memory.current` bruto do cgroup v2 do container já adquirido. Quando esse
caminho não está legível, lê `memory_stats.usage` pela API sem stream do mesmo
Engine Unix fixado na aquisição. A coleta só publica quando Engine, CID,
labels de HOME/run/owner/instance/context/server, estado, PID e cgroup
conferem antes e depois. Não descobre, adquire, reconcilia, troca de Engine ou
consulta `docker stats`; fontes sem valor bruto validado produzem motivo
sanitizado e ausência de bytes. A TUI rotula a fonte e cancela/descarta
respostas após sair, atualizar ou trocar página.

O endpoint é `GET /experimental/positronic/mcp/inventory`, protegido por
`requireMcpOperator()`. O cliente consulta apenas na aba ativa, preserva a
seleção pela chave da linha e cancela a requisição ao sair. A memória permanece
independente do estado de conexão e não é somada ao Agent. A prova de custo,
isolamento e limites está no [Resultado E2.3 do Plano 10](../plans/10-POSITRONIC_AGENT_STATS_TUI_PLAN.md#resultado-e23--2026-11-22); ela não sobe o servidor HTTP completo nem captura uma TUI real, trabalho que permanece em E4.

## Adendo — alinhamento das fixtures com o contrato de aquisição (2026-11-24)

O contrato de execução compartilhada ganhou `holder`, `joined` e `contexts`
quando a leitura de memória por instância passou a exigir a identidade do
holder e os contextos da execução. As fixtures que substituem o acquire real
continuavam devolvendo a forma anterior, e o typecheck de
`packages/opencode` passou a falhar em
`test/mcp/inventory-broker.test.ts` e `test/mcp/location-tools-managed.test.ts`.
As duas fixtures agora devolvem `holder` novo por aquisição, `joined` falso e
`contexts` vazio, que é o caso de uma execução sem contexto compartilhado. O
contrato do produto não muda: é alinhamento de teste com o contrato já
publicado, e os dois arquivos de teste continuam cobrindo o caminho que
compram. O catálogo de fontes incorporadas foi regenerado e verificado.
