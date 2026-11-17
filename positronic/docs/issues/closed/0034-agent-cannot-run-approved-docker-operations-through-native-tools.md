# Issue 0034 — O agente não consegue executar operações Docker aprovadas pelas tools nativas

> **Revisão de 2026-11-17:** issue encerrada no escopo e na implantação históricos registrados abaixo. Pela [ADR 0057](../../decisions/0057-native-agent-runtime.md), o alvo do agente é nativo; a integração nativa e a distribuição geral não foram qualificadas por este encerramento. MCPs continuam em Docker. Critérios e alternativas anteriores que conflitem com a resolução registrada são histórico.

> **P8 — 2026-11-11:** resolvida para a instalação local. O shell no agente OCI
> executa Docker geral via socket Unix; os casos `dirty` passaram com recibos
> usando o executável host instalado, e o corte/health/rollback estão
> registrados na [seção P7](../../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md#p7--fixture-bindings-e-imagem-qualificada-2026-11-11-conclusão).
> O controlador host-owned instalado concluiu wake sem trabalho. O executor
> continua para VCS, policy e manutenção tipada. F5.0/F6.0 gerais permanecem
> abertos; esta resolução local não declara distribuição geral.

> **Nova decisão arquitetural — 2026-11-09:** Bill aceitou o agente OCI como
> administrador confiável do Docker do host. A [ADR 0055](../../decisions/0055-trusted-host-docker-access.md)
> e o [plano de refatoração](../../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md)
> substituem a proibição de CLI/socket/argv Docker geral e a solução exclusivamente
> tipada descritas abaixo. Conformance será executável pela via direta; atualizar
> serviços host ainda exige mecanismo independente de rollout/rollback. Os
> critérios funcionais permanecem, com conciliação em P5/P6/P8 do novo plano.
> Issue aberta; decisão aceita não comprova harness, atualização ou implantação.

> **P5 — 2026-11-10:** harness Notes, chamada segura via gestor isolado e cadeia
> de imagens passaram; a correção `dirty` foi testada no checkout, mas ainda
> não no executor instalado. A exigência histórica abaixo de recipe restrita
> cede à execução direta e evidência equivalente previstas na ADR 0055. Veja o
> [registro P5](../../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md#p5--conformance-e-cadeia-de-imagens-2026-11-10-parcial).
> Atualização e rollback continuam em P6/P7; a issue permanece aberta.

| Campo | Valor |
| --- | --- |
| Status | **Resolvida localmente em P8** — Docker geral e rollout local qualificados; distribuição geral permanece em F5.0/F6.0 |
| Severidade | **Média-alta** — build, scan, SBOM e gestão do pin existem, mas a validação do container e o rollout do executor continuam dependendo de passos manuais no host |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-10, durante o fechamento da remediação da bateria funcional Notes |
| Componentes | [packages/positronic-mcp-docker/src/maintenance.ts](../../../../packages/positronic-mcp-docker/src/maintenance.ts), [packages/positronic-mcp-docker/src/executor.ts](../../../../packages/positronic-mcp-docker/src/executor.ts), grants/recipes de manutenção host, rollout do `positronic-docker-executor.service` e harnesses Docker dos projetos |
| Relações | [0028](./0028-oci-agent-cannot-maintain-container-image-lifecycle.md) — manutenção tipada existente; [0030](./0030-host-executor-cannot-verify-the-built-container-runtime.md) — fase de verificação ausente; [0032](./0032-host-executor-failures-are-not-diagnosable-by-the-agent.md) — diagnóstico e ciclo de manutenção host; [0033](./0033-executor-built-images-are-untagged-and-carry-only-the-config-digest.md) — referências de imagens produzidas pelo executor |

## Resumo

As tools nativas dão ao agente acesso **mediado e tipado** ao Docker Engine do
host para operações autorizadas de imagem: build, scan, status, cancelamento,
autorização e remoção seletiva. Não expõem Docker CLI, execução arbitrária de
comandos no host/container, nem uma operação aprovada para rodar o harness de
conformidade de um projeto contra uma imagem. Tampouco há um fluxo nativo para
reconstruir e atualizar o próprio executor host a partir de uma revisão de
código publicada.

Isso foi observado ao encerrar a remediação Notes. A imagem candidata D foi
construída, escaneada e exercitada pelo MCP real, mas o
`scripts/docker-ci-conformance.py` do projeto não podia ser chamado pelas tools
disponíveis. A correção do cálculo `dirty` foi implementada e publicada em
`alternative-positronic/main` (`a644307fc24c72457b55e696f1cc7b8df705aa76`), mas
não podia ser instalada no `positronic-docker-executor.service` por uma
interface nativa. O agente acabou solicitando que Bill executasse comandos de
host para concluir ambos os passos.

## Evidência

| Evidência | Resultado observado |
| --- | --- |
| `runtime_capabilities(project="percival-notes-mcp")` | O projeto Notes anuncia recipe `canonical`, build/scan/authorize permitidos e gate `[HIGH, CRITICAL]`; isto concede pipeline de imagem, não argv livre de Docker. |
| `positronic mcp maintenance --help` | Ações disponíveis: `capabilities`, `submit`, `scan`, `status`, `cancel`, `authorize`, `remove`; não há execução de harness nem atualização do executor. |
| Job Notes `9611052434b01420acf374086a571ffc056ef26ea7f5e9d7ce2bcdcaec366b99` | Build no host concluído (`engine`, `build`, `scanner-version`, `scan`, `sbom` com exit 0; 0 findings), image ID `sha256:0c8fdf7500c2ec989adbfcf512cded3575032f6cd9540e62570e99b782e614d6`, commit `7c1a87e…`, `dirty: true`. Prova que o executor host alcançou o Engine para o pipeline autorizado. |
| Shell deste agente: `command -v docker` | `docker` não está instalado no ambiente do agente. Isso **não** prova indisponibilidade do Engine host: o job acima completou pela interface mediada. |
| `scripts/docker-ci-conformance.py` | Invoca `docker run` para verificar UID opcional e o contrato stdio `initialize` + `tools/list`; não recebe chamadas do agente nem corre dentro do pipeline atual de manutenção. |
| Correção do `dirty` | Implementada e testada em `packages/positronic-mcp-docker`, publicada no commit `a644307f`; teste focal 10/10 passou. Ela compara os caminhos capturados com os caminhos rastreados elegíveis, ignorando entradas excluídas como `AGENTS.md`. |
| Deploy do executor corrigido | Não executado: o binário é compilado no `positronic/Dockerfile` e usado pelo serviço host; a sessão não tem `systemctl`, Docker CLI nem uma tool de rollout suportada. Um novo recibo real ainda é necessário para provar `dirty: false`. |
| Alvo Notes | `positronic mcp server show notes` confirma image ID D já ativo na revisão 25, configuração `eb88e213-fe47-4f62-a02b-ad773145752d`, fixture F3. A bateria MCP anterior passou; o harness Docker e a verificação do executor atualizado continuam pendentes. |
| Recipe de build do Positronic | `runtime_capabilities(project="alternative-positronic")` anuncia `buildAvailable: false` (`dockerfile-unavailable`) e associação MCP não configurada; o build canônico do core usa `positronic/Dockerfile` e `positronic/scripts/positronic-docker-build.py`, não o `Dockerfile` padrão da recipe genérica. |

## Lacuna específica

Há duas operações dependentes do host que hoje não podem ser concluídas de
ponta a ponta pelo agente:

1. **Verificar uma imagem pelo harness aprovado do projeto.** A sessão pode
   pedir build/scan/SBOM e depois testar as tools através de um MCP pinado. Não
   pode executar o harness do projeto contra o image ID imutável produzido,
   nem anexar o resultado ao recibo de build.
2. **Atualizar o executor host.** A alteração do pacote precisa entrar em uma
   imagem Positronic compatível; o binário do executor tem de ser instalado no
   deployment gerenciado e o serviço reiniciado com controle de sessões,
   ownership, rollback e verificação de saúde. Não existe recipe/grant ou
   operação nativa para realizar esse rollout de forma segura e auditável.

O executor não deve receber um shell genérico ou encaminhar argv arbitrário de
Docker para resolver a lacuna. A ausência dessas operações é diferente de
ausência de Docker Engine: o Engine está acessível ao executor host e o build
tipado já demonstrou isso.

## Impacto

- O operador precisa copiar e executar comandos manualmente no host para
  verificar a imagem e implantar a correção do executor.
- O agente não consegue fechar autonomamente a trilha
  `fonte publicada → executor atualizado → build limpo → conformance → pin
  promovido`, nem produzir um recibo completo que vincule esses passos.
- A interface pode ser confundida com falta de Docker Engine; na evidência
  observada, a limitação é a ausência de operações host específicas e
  controladas, não de acesso do executor ao Engine.
- Builds, scan/SBOM, autorização, pin e validação funcional MCP continuam
  disponíveis pelas interfaces existentes; esta issue não os substitui.

## Caminho proposto

Adicionar capacidades nativas **específicas, policy-bound e com recibo**:

1. Uma recipe de verificação do projeto fixa harness, digest/revisão do
   harness, argumentos permitidos, timeout, limites de saída, identidade da
   imagem e mounts/env declarados. O executor roda o container em isolamento
   mínimo (por exemplo, rede `none` para Notes), sem argv livre, e registra
   `imageId`, digest do harness, exit code, resultado e hashes de saída; saída
   sensível permanece host-side ou é redigida/limitada.
2. Um fluxo host-owned atualiza o executor a partir de uma revisão/imagem
   Positronic autorizada: verifica imagem e build record, não altera policy nem
   configuração MCP implicitamente, recusa atualização durante operações
   ativas, preserva a versão anterior e permite rollback. O resultado é
   consultável por um request ID durável. A recipe canônica precisa representar
   explicitamente `positronic/Dockerfile` e seus inputs/build args, ou o fluxo
   de build do core deve ser uma operação tipada própria.
3. O manager continua sendo a autoridade para promover o pin: imagem só fica
   marcada como qualificada depois dos gates da recipe e do MCP real. A
   promoção mantém o image ID imutável e a imagem anterior para rollback.

O desenho deve manter ownership Positronic/Percival separado. Para Notes, usar
somente a fixture F3 em testes de escrita; nunca montar o vault de usuário no
harness. Sem rede, mounts, env ou privilégios além dos declarados pela recipe.

## Critérios de resolução

- [ ] O agente consegue consultar capabilities e invocar uma operação host de
      conformance apenas para projetos/recipes autorizados e para o image ID
      exato produzido ou explicitamente associado.
- [ ] A operação executa o harness aprovado sem shell/argv Docker genérico,
      com timeout, limites de recursos/saída, isolamento e evidência recuperável
      por request ID.
- [ ] Harness ausente, hash inesperado, imagem divergente, timeout ou falha
      produzem diagnóstico tipado; uma verificação não aprovada não qualifica
      nem libera promoção.
- [ ] Há um fluxo suportado para construir/implantar/reiniciar a revisão do
      executor host, com preflight de ownership/sessões, confirmação de versão
      ativa, recibo durável e rollback verificável.
- [ ] Um build Notes limpo após o rollout da correção retorna `dirty: false`
      para `AGENTS.md` rastreado, mas continua retornando `dirty: true` para
      alteração/deleção real de arquivos incluídos no contexto.
- [ ] O harness Notes passa contra o image ID exato e as evidências ficam
      associadas ao candidato; o contrato stdio e uma chamada segura MCP passam
      no pin global Positronic Notes configurado com fixture F3.
- [ ] ADR 0054, runbook e documentação das tools descrevem a nova superfície,
      seus limites e a fronteira entre manutenção de imagem, conformance e
      promoção.

## Fora de escopo

- Expor Docker socket, shell remoto, `docker exec` genérico ou argv arbitrário.
- Fazer prune global, tocar imagens Percival, alterar o vault real ou conceder
  rede/mounts/segredos por omissão.
- Considerar build/scan/SBOM ou uma passagem MCP por si só como prova de
  conformance do container ou como promoção para produção.
