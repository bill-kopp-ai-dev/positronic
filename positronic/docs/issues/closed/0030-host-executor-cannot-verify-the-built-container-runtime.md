# Issue 0030 — O executor host não executa a verificação de runtime da imagem construída

> **Revisão de 2026-11-17:** issue encerrada no escopo e na implantação históricos registrados abaixo. Pela [ADR 0057](../../decisions/0057-native-agent-runtime.md), o alvo do agente é nativo; a integração nativa e a distribuição geral não foram qualificadas por este encerramento. MCPs continuam em Docker. Critérios e alternativas anteriores que conflitem com a resolução registrada são histórico.

> **Revisão de caminho — 2026-11-09:** Bill aceitou acesso administrativo direto
> ao Docker do host pela [ADR 0055](../../decisions/0055-trusted-host-docker-access.md).
> O [novo plano](../../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md) substitui
> a exigência abaixo de recipe/argv restrito como única solução. Harnesses
> poderão rodar pelo shell com Docker CLI, vinculando evidência à imagem exata;
> critérios de runtime, diagnóstico e qualificação permanecem. A issue continua
> aberta até as provas P5 e a conciliação de critérios em P8. Nenhuma execução
> ou mudança de pin foi realizada por esta revisão documental.

> **P8 — 2026-11-11:** resolvida para o deployment local. Notes e Weather
> foram exercitados por harness/smoke contra as identidades registradas na
> [evidência P5](../../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md#p5--conformance-e-cadeia-de-imagens-2026-11-10-parcial),
> e a imagem ativa final está vinculada a C12 na seção P7. O shell Docker direto
> substitui a necessidade de adicionar uma fase de harness ao executor. A issue
> não define requisito geral de F5.0/F6.0 nem altera o pipeline tipado de recibos.

> **P5 — 2026-11-10:** o harness e o smoke passaram para a imagem Weather
> substituta `sha256:e1b73fa5…`; a imagem antiga `sha256:40fa10ff…` não estava
> disponível e o resultado não se aplica a ela. Pela ADR 0055, os critérios
> históricos de fase/recipe obrigatória abaixo são substituídos por execução
> direta com imagem exata, saída/exit e proveniência recuperáveis, gates
> aplicáveis e promoção explícita. Ver [evidências e pendências P5](../../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md#p5--conformance-e-cadeia-de-imagens-2026-11-10-parcial).
> A issue permanece aberta para conciliação em P8.

| Campo | Valor |
| --- | --- |
| Status | **Resolvida localmente em P8** — acesso direto e provas Notes/Weather registrados; distribuição geral permanece em F5.0 |
| Severidade | **Média** — o ciclo de manutenção fecha com build, scan e SBOM, mas sem evidência de que a imagem construída funciona como container; o passo de smoke previsto no runbook continua manual |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-06, durante o levantamento de cobertura da candidata Weather 0.10.0 |
| Componentes | [packages/positronic-mcp-docker/src/maintenance.ts](../../../../packages/positronic-mcp-docker/src/maintenance.ts) (pipeline de fases), [packages/positronic-mcp-docker/src/executor.ts](../../../../packages/positronic-mcp-docker/src/executor.ts) (operações do host), harness de verificação do projeto |
| Relação | [0028](./0028-oci-agent-cannot-maintain-container-image-lifecycle.md) — o critério "validação funcional" foi satisfeito pela conexão via gestor; falta a verificação de runtime do container. Campanha Weather WX-RF §10.4 (registro histórico em `percival-weather-mcp/docs/plans/2026-11-05-weather-functional-implementation-report.md`, fora deste checkout) |

## Resumo

O pipeline de manutenção do executor host percorre
`admitted → snapshot → engine → build → scanner-version → scan → sbom → complete`.
Não existe fase de verificação: o executor constrói, escaneia e gera SBOM, mas
não executa o harness de verificação do próprio projeto contra a imagem
resultante.

O agente não tem Docker no shell, e a ponte não encaminha `docker run`,
`docker exec` nem `docker inspect`. Consequência: o agente constrói, autoriza,
pina e valida **funcionalmente pela superfície MCP do gestor**, o que prova o
contrato stdio e o comportamento das tools — mas não prova as propriedades de
runtime do container.

## Evidência

Levantamento sobre `scripts/smoke-container.sh` e
`scripts/docker-ci-conformance.py` do Weather, contra a candidata pinada
`sha256:40fa10fffabb0678fdbf584a3a2d4c6531f633b4f2282ab92b33fbc3568e3b25`:

| Verificação | Cobertura pela validação do agente conectado |
| --- | --- |
| Transporte padrão stdio, handshake, `tools/list` com as nove tools | Coberta — e com mais profundidade, com chamadas reais às nove tools |
| `MCP_TRANSPORT=http`: `/healthz` e rejeição de `/mcp` sem bearer | Não coberta — exige execução própria da imagem com porta publicada |
| `MCP_TRANSPORT=http-loopback`: `/healthz` | Não coberta — exige `docker exec` dentro do container |
| Label `io.docker.server.metadata` materializada com nove tools | Coberta só por construção — o gestor não lê a label; a descoberta vem do `tools/list` em execução |
| Container com usuário não-root | Não coberta em runtime — `USER app` no Dockerfile é evidência estática, não do UID efetivo |
| `/mcp/mcp.yaml` embutido válido | Não coberta na imagem — o Dockerfile copia o arquivo do repositório |

Checagens estáticas que fecharam parte da lacuna: `build_oci_label.py --check`
aprovado; label do Dockerfile e `discover weather` com os mesmos nove nomes;
todos os argumentos usados nas chamadas reais presentes na label; `mcp.yaml`
do repositório válido, com `name: percival-weather-mcp`, `version: 0.10.0` e
`transport: stdio`.

O runbook de manutenção determina, após o build, "executar o smoke F1 (stdio) e,
se aplicável, o profile HTTP". Esse passo é manual hoje.

A promoção da candidata foi verificada no mesmo dia (2026-11-06), com a imagem
viva em escopo global e as nove tools exercitadas; a lacuna abaixo persiste
porque ela é de runtime do container, não de pin, de configuração nem de
comportamento das tools.

## Impacto

1. **Aceite sem cobertura de runtime.** Uma imagem pode ser pinada sem que
   transportes HTTP, usuário efetivo, manifesto embutido ou label
   materializada tenham sido observados na imagem realmente construída.
2. **Regressão de hardening invisível.** Perder `USER app` ou a remoção de
   `nsenter`/`mount`.setuid entre construções não é detectável pelo caminho
   atual.
3. **Promessa de autonomia quebrada.** O critério de 0028 "sem depender de o
   operador executar manualmente cada comando acessível apenas no host" fica
   parcial: o build é autônomo, a verificação não.
4. **Custo de auditoria.** O recibo do job comprova o que foi construído e o
   que foi encontrado, não o que foi exercitado.

## Caminhos possíveis

Bill é o único decisor; a escolha abaixo é dele.

1. **Fase `verification` no executor host.** O executor executa o harness de
   conformance do projeto contra a imagem construída, por receita fixa
   declarada na policy do projeto — comando fixo, sem argv livre — e anexa ao
   recibo stdout, stderr, código de saída, digest do harness e o image ID
   verificado. Fecha a lacuna para todos os projetos. Custo: alteração no
   Positronic, nova imagem do agente e revisão da fronteira de segurança.
2. **Execução no host, nesta candidata.** Bill executa
   `scripts/smoke-container.sh` e `scripts/docker-ci-conformance.py` contra
   `sha256:40fa10ff…` e anexa a saída ao aceite. Custo: uma sessão com Docker
   no host; não altera imagem, pin nem código, e não fecha a lacuna para
   outros projetos.
3. **Rejeitada: permitir argv livre no executor.** Romperia a fronteira que
   a ponte de manutenção existe para preservar — nenhum shell ou argv de
   Docker é encaminhado. Registrada para deixar a decisão explícita.

## Critérios de resolução

- [ ] A candidata Weather 0.10.0 tem as verificações 3, 4, 6 e 7 do smoke
      executadas contra `sha256:40fa10ff…`, por qualquer das duas vias
      aceitas, e a saída está referenciada no aceite.
- [ ] O job de manutenção tem uma fase de verificação que roda o harness do
      projeto contra a imagem construída, sem argv livre, com receita
      declarada por projeto.
- [ ] O recibo traz stdout, stderr, código de saída, digest do harness e o
      image ID verificado.
- [ ] A policy por projeto declara o harness permitido e o gate; falha de
      verificação impede a promoção e produz diagnóstico acionável.
- [ ] ADR, runbook e documentação do projeto refletem a fase nova, com a
      revisão da fronteira de segurança explicitada.
