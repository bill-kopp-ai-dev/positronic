# Stage-2 — Remediação do agente Positronic

**Data / revisão:** 2026-10-27 / 1.0.  
**ID / estado:** S2-AP / execução parcial em 2026-10-28.
**Checkout executor:** `/home/bill/Projects/alternative-positronic`.  
**Responsável:** executor técnico Positronic a designar por bill; revisão do fork/operação com bill.

## 1. Objetivo e fontes

Tratar os 11 achados da **seção 6** do
[relatório Positronic](../../../positronic-bean-IaC/docs/reports/2026-10-27-alternative-positronic-iac-readiness-report.md#6-achados-issues-e-inconsistências),
com as ações/aceites das seções 7 e 9: 11 ações (2 P0, 2 P1, 7 P2).
Baseline do diagnóstico e HEAD na emissão: `e869d8d185515937efad0388f1f03a3d1fba7142`;
há exclusões documentais preexistentes em `positronic/docs`, inclusive planos/ADRs.
O destino deste novo plano é `docs/plans/`, conforme solicitação do operador;
as referências F5.0/F6.0 são históricas, a reconciliar antes da execução.

[Coordenador stage-2](../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md)
— retorno S2-AP, seções 3 e 7. Consultar também a
[consolidação](../../../positronic-bean-IaC/docs/reports/2026-10-26-stage-1-consolidated-readiness-report.md)
e [D-01..D-06](../../../positronic-bean-IaC/docs/decisions/2026-10-27-iac-stage-1-scope-and-pilot-decisions.md).

Emissão inicial documental; execução local parcial registrada na seção 6.
Preservar `opencode serve` como autoridade, catálogo auditado por SHA,
CAS privado e fronteiras de packages. Não ampliar multi-tenancy: **D-02** aceita
operadores cooperantes, sem isolamento entre tokens da instalação. **D-03** mantém
F-001 P0 aberto até revisão do owner e build canônico; imagem diagnóstica não serve
como candidata. Nenhum aceite nativo/F5/F6 é reaberto ou fechado automaticamente.

## 2. Preparação da execução

- [ ] Ler `AGENTS.md`, `positronic/AGENTS.md` e tracker vigente; reconciliar com
  bill as referências F3.8/F5.0/F6.0/N2 e ADRs localmente excluídos, sem restaurá-los
  ou apagá-los por suposição. Registrar um owner de implementação por ação.
- [ ] Registrar SHA/worktree e pins distintos de build OCI/nativo; confirmar
  causa no candidato com HOME/config sintéticos, sem inferência paga.
- [ ] `R-04` define a ordem da auditoria do fork: restaurar primeiro as ADRs
  versionadas removidas e a política de imagem do histórico; só depois revisar
  o delta da família 0037 e das outras 14 famílias com o owner. Não desativar
  `verify` nem alterar hashes só para obter verde.
- [x] Decisões do operador de 2026-10-28/29 aplicáveis a este plano:
  `R-10` supersede `R-02` somente para o broker Percival: seu default é amplo
  conforme B14/B22/B23–B25, com mounts explícitos por perfil. Isso não decide o
  default/policy do executor próprio Positronic, que deve continuar explicitamente
  definido e testado no seu contrato; `R-03` remove dimensionamento de esforço, custo
  e prazo; `R-04` fixa restauração antes da revisão do delta; `R-05` fixa o
  tracker F3 canônico em `pblabs-mcp-index`, uma seção por imagem publicada e
  checkouts por link; `R-06` adota o schema externo de `server.json`,
  `pblabs.app.yaml` como extensão operacional versionada e exclui dependência
  do Docker MCP Catalog; `R-07` exige VEX por CVE ligado ao image ID e assinado
  pelo owner, com CVEs da imagem base tratados por herança; `R-08` requer pin
  aprovado e operação em janela única datada; `R-09` define a matriz de
  cancelamento/deadline por transporte, método e deadline, permitindo declarar
  limitações sem obrigar implementação geral de cancelamento. S2-C04 foi aceito
  e o harness comum foi demonstrado em Notes e Weather; isso não qualifica a
  implementação ou o transporte MCP próprios do Positronic.
- [x] `R-11` (2026-10-29): Trivy é o scanner padrão e está disponível no sistema;
  o agente pode executá-lo autonomamente quando necessário em candidatos locais,
  cobrindo todas as severidades e registrando versão, DB, SHA e image ID. Não
  montar Docker socket para escanear.
  O resultado local não substitui CI nem autoriza VEX, release ou promoção.

## 3. Backlog integral e aceite por ação

O estado de cada ação está registrado na tabela. Caminhos/causas citados vêm do relatório e devem
ser confirmados no SHA executor. Prioridades de origem preservadas.

| Ação | Achado / P | Trabalho e áreas previstas | Dependência / dono | Aceite verificável | Estado desta execução |
|---|---|---|---|---|---|
| A-001 | F-001 / P0 | Restaurar ADRs e política de imagem do histórico; só então revisar o delta da família 0037 e regenerar catálogo com `positronic/scripts/positronic-fork.py` após correções auditadas | Owner do fork; D-03; `R-04`; ADR 0044/F3.8/F5.F1 | `verify`, packaging e wrapper canônico passam; fontes restauradas, delta revisado, catálogo/build identificados; sem bypass diagnóstico | Caminho decidido por `R-04`; bloqueada até restaurar ADR 0031 e demais ADRs/política removidas e concluir a revisão do owner |
| A-002 | F-002 / P0 | Remover conteúdo expandido de `JsonError`/formatação pública em config/parse/CLI e superfícies HTTP afetadas | Contrato de erro; F5.F5, famílias 0034/0037 | Canários env/file/inline ausentes em CLI/HTTP/logs para erros de parse; código/path/posição úteis, falha preservada e arquivo original intacto | Implementada localmente; 115 testes de config/CLI, 6 testes HTTP de erro e typecheck de `packages/opencode` passam; canário cobre parser, CLI e serialização HTTP |
| A-003 | F-003 / P1 | DTO público/redaction para inspect/transições MCP e consumidores CLI/TUI; fingerprint/CAS privados preservados | Mapa de consumidores; C08/F6.2 | Basic/bearer/admin não recebem valores de env/secret; nomes/referências úteis; revisions e transições continuam válidas | Implementada localmente em inspect/configure/previews HTTP e CLI; 29 testes e typecheck do package passam; matriz HTTP Basic/bearer/admin pendente |
| A-004 | F-004 / P1 | Investigar retry Schedule 500 e isolamento de AppRuntime/env/authorities em testes HTTP | Causa demonstrada antes de patch; F5.F1/família 0036 | Caso isolado e conjunto Schedule/Journal/Memory pertinente verdes; explicar divergência sem excluir testes/aumentar timeout como disfarce | Verificada localmente: a chamada de teste não fornecia `ServerAuth.LocalOperator`; a suíte também trocava HOME após o `AppRuntime` global inicializar. Fixture usa o HOME sintético comum e autoridade local explícita; conjunto 30/0 |
| A-005 | F-005 / P2 | Triagem High por artefato com Trivy (`R-11`), SBOM runtime + inventário npm/Bun de build; corrigir inputs aplicáveis | Compatibilidade e decisão de postura; etapa 2 IaC/F5.F2; candidato canônico A-001 | Scan Trivy identificado por DB/data/SHA/image ID e SBOM build/runtime; cada finding corrigido ou decisão restrita, sem waiver genérico | Aberta; depende de candidato canônico A-001 |
| A-006 | F-006 / P2 | Documentar matriz de acesso de operadores cooperantes; tokens como credenciais de instalação, não identidades isoladas | D-02 já tomada; F5.F6/S2-C01 | Docs atuais e contrato declaram fronteira, segregação lógica por projeto e limite entre pessoas não confiáveis; nenhuma promessa de ACL por usuário | Verificada localmente em `docs/operator-model.md` e README; revisão cruzada do contrato S2-C01 pendente |
| A-007 | F-007 / P2 | Usar os formatos de metadata decididos e definir por ADR o executor/transporte antes de implementar F6.3 | S2-C01/C02/C03; F6.2/F6.3; etapas 4/5 IaC; `R-10`, `R-06` e `R-09` | `server.json` conforme schema externo versionado, extensão `pblabs.app.yaml` e destino `pblabs-mcp-index`; cliente real→executor restrito→MCP com positivos/negativos e recurso alheio preservado; bridge homologada; registrar suporte/limitações por transporte/método/deadline; sem CLI/socket Docker irrestritos no core | Decisões de metadata e matriz tomadas; mounts/default do executor Positronic e ADR de executor/transporte permanecem por definir/testar no escopo Positronic. R-10 não autoriza acesso amplo no Positronic. |
| A-008 | F-008 / P2 | Encadear fonte→build→release→instância; registrar candidato e preparar promoção separada | N2/F5; owner; etapas 2/3 IaC; `R-08` | Fonte/build identificados, pin aprovado, backup compatível e regressão no candidato; operação real em janela única datada e autorizada; instalada não é presumida igual ao checkout; rollout só com autorização | Política de pin/janela decidida; candidato e agendamento/autorização operacional ainda necessários |
| A-009 | F-009 / P2 | Corrigir runbooks/README Docker/layout/pins/fases e labels herdados | F5/F6 correntes e dois pins intencionais; F5.F7 | Paths/comandos conferidos em fixture, links válidos e metadata própria; histórico não rebatizado como execução atual | Parcial: README e guia de testes atualizados; auditoria completa de links e instruções legadas pendente |
| A-010 | F-010 / P2 | Preparar pipeline protegido e qualificação por release no produto | Namespace e publicação aprovada, gates locais; etapa 2 IaC/F5.F1/F2 | Manifesto/SHA/versão/plataforma/digest OCI reais, CI protegido, pull anônimo e smoke do mesmo artefato; build local não fecha gate externo | Aberta; gates de A-001, namespace e aprovação de publicação pendentes |
| A-011 | F-011 / P2 | Incorporar NNP e limites compatíveis ao Compose de referência | Sizing/workload com owner; F5.F3/F4; etapa 3 IaC | Compose validado, smoke e inspeção efetiva; recursos justificados, sem copiar limites de fixture como sizing final | Parcial: NNP adicionado e `docker compose config --quiet` passa; limites aguardam sizing/workload do owner |

### 3.1. Retornos exigidos pelos servidores MCP

| ID complementar | Trabalho sob o gestor Positronic | Origem / aceite | Estado desta execução |
|---|---|---|---|
| S2-AP-X01 | Padronizar hardening e inventário no spawn do gestor, com perfil por componente; reconciliação operacional separada pelo owner | Notes A-003, Research A-004/A-009, OSM A-013 e Weather LIFE-01: image ID/revision do candidato, init único, RO/cap-drop/NNP e mounts efetivos; revisão/CAS e dados preservados; responder a cada plano | Pendente; exige candidato e observação autorizada do runtime |

Essa subtarefa complementa A-007/A-008/A-011, sem aumentar as 11 ações de origem.
Não usar comandos ou registry Percival para operar recursos Positronic. O owner
confirma o runtime atual antes de qualquer troca; observações de 2026-10-27 não
são inventário permanente nem autorização de restart.

## 4. Sequência dos lotes

1. **AP-1 — Confidencialidade e regressão:** A-002/A-003/A-004. Reproduzir e testar
   cada superfície; projeto/CAS/auth process-global são áreas de regressão.
2. **AP-2 — Build suportado e contrato:** A-001 após revisão do owner e correções
   aprovadas; A-006/A-009; A-011 após sizing mínimo. Atualizar catálogo pelo fluxo
   suportado se a fonte incorporada mudar, não por edição avulsa de generated state.
3. **AP-3 — Qualificação e integração:** A-005/A-010; A-007 após ADR/contratos;
   A-008 e S2-AP-X01 preparam e recebem operação do dono em janela própria.

`R-03` remove a exigência de estimar esforço, custo ou prazo por lote. Contratos
mínimos podem ser revisados em paralelo; não bloquear proteção de segredos por
ausência do índice.
Publicação/instalação nativa/migração de HOME e runtime real são decisões próprias.

## 5. Qualificação técnica no projeto

- [ ] Regressões reproduzem os casos observados, inclusive canários sintéticos;
  resultados e comandos sanitizados, sem dumps de config/credenciais.
- [ ] Rodar `bun test` e `bun typecheck` **nos packages afetados**, nunca testes da
  raiz; checks de arquitetura/capabilities/catálogo aplicáveis conforme projeto.
  Usar pins de toolchain do produto e wrappers canônicos.
- [ ] Build canônico só aprovado com A-001 fechado; imagem direta diagnóstica não
  substitui esse aceite. Reconciliar `V-BUILD`, `V-RUN`, `V-CONFIG`, `V-DATA` e
  limites `V-MCP`/`V-FUNC`/`V-PILOT`/`V-REUSE` do relatório de agente.
- [ ] Provas de TUI interativa usam o launcher **`positronic`**. Checkout não é
  release instalada; nenhuma reinstalação/restart acompanha implicitamente teste.
- [ ] DTO/schema público e consumidores são coordenados; SDKs gerados somente
  pelos geradores suportados se afetados, com revalidação do CAS.

Limitação aceita D-02 é documentação concluída, não isolamento implementado.
Gates dependentes de publicação/execução externa continuam abertos até evidência;
projeto com transferência pendente deve ser relatado como parcial.

### 5.1. Harmonização com IaC — 2026-10-31

- A convenção de ownership `R-12` do coordenador IaC consolida Bill como owner
  e decisor final dos projetos PBLabs abrangidos, sem criar aprovações duplicadas.
  Isso não substitui os critérios técnicos nem autoriza publicação, instalação
  ou mudança de runtime não solicitada.
- `R-10` define o default amplo de mounts somente para o broker Percival;
  `mounts=[]` continua significando nenhum bind. Não transferir esse default para
  o broker Positronic. A arquitetura e a ADR C02 do Percival também não comprovam
  o executor, o transporte ou a fronteira Docker próprios deste produto; A-007
  continua exigindo evidência Positronic. O smoke DinD Percival+Notes não é prova
  nem autorização para piloto Positronic.
- O harness comum `pblabs-mcp-stdio/v1` está implementado em
  `../../../positronic-bean-IaC/scripts/mcp_stdio_conformance.py` e foi exercitado
  em Notes e Weather. Seu escopo é identidade/versão, `initialize`, `tools/list`,
  stdout de protocolo, UID opcional e encerramento; não substitui CI, testes
  funcionais, transporte HTTP ou a qualificação Positronic. A-007 e os gates do
  produto permanecem conforme seus critérios.
- A ação A-011 do plano IaC, sobre aquisição/provenance do bundle, é específica
  ao bootstrap Percival e ainda depende de release/atestação reais; não
  representa implementação do bootstrap ou release Positronic. VEX continua
  vinculado ao CVE e ao candidato/image ID revisados, com assinatura do owner
  por CVE para promoção no índice; nenhum resultado local se transfere a outro
  artefato.

## 6. Penúltima etapa — registrar execução neste plano

- [ ] Atualizar cada A-* e S2-AP-X01 com resultado, tracker F*/N* reconciliado,
  SHA inicial/final, ambiente, testes/evidências locais e cenários `V-*` afetados.
- [ ] Registrar decisões e riscos remanescentes; acrescentar nova revalidação à
  seção 9 do relatório IaC quando autorizado, preservando baseline e evidência.

| Data / owner | Ações / achados | SHA inicial → final | Mudança / evidências locais | Resultado / V-* / pendências |
|---|---|---|---|---|
| 2026-10-28 / executor Positronic; revisão Bill pendente | A-004/A-006 verificadas localmente; A-002/A-003 parciais; A-009 parcial; demais abertas | HEAD inicial `d63d22c515ca4527c25115841981fd2a87d3db8c` → commit que registra esta execução | `packages/opencode`: 115 testes de config/CLI + 6 HTTP de erro, typecheck; Schedule/Journal/Memory: 30/0, 226 assertions; `positronic-mcp-docker`: 29 testes e typecheck; Compose config válido; `positronic-fork.py verify` e `bun run check:arch` falham por ADR 0031 ausente no worktree | 2/11 aceites integrais locais; A-002/A-003 têm verificação HTTP/auth final pendente; `V-BUILD` aberto; sem imagem, publicação, runtime ou gates externos |

## 7. Última etapa — devolver resultado ao plano coordenador

- [ ] Reler o [stage-2 geral](../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md),
  atualizar **S2-AP na seção 3** e adicionar retorno na **seção 7**: contagem de
  ações verificadas/abertas, SHA/evidências, aceites locais/externos e bloqueios.
- [ ] Indicar impacto sobre M1 e etapas 2–5 do plano geral; preservar outros
  retornos. Sem acesso à IaC: enviar resumo e manter **aguardando sincronização**.
  Concluído exige aceites e retorno efetivo; transferência/decisão de risco não
  pode ser apresentada como correção técnica executada.
