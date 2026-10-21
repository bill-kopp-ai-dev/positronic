# Relatório F3.0.1 — Smoke MCP sem credenciais

**Plano:** [F3.0.1 — Smoke E2E MCP de quatro servidores (antigo R9)](../plans/POSITRONIC_F3_EXECUTION_PLAN.md#f301--smoke-e2e-mcp-de-quatro-servidores-antigo-r9)

**Data UTC:** 2026-10-20.

**Status:** **aprovado** em 2026-10-21 UTC (gate W.b do F3.0.1: **4 de 4** chamadas seguras confirmadas; D6 convertido em desvio histórico pela resolução da [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md)). **Estado em 2026-10-20 (data do smoke):** *aprovado-com-ressalvas* — 3 das 4 chamadas seguras confirmadas naquele dia; a 4ª (`notes_get_status`) estava `blocked-by-issue-0017`. Fixture automatizada aprovada em cinco runs (três sequenciais e duas concorrentes). Smoke Percival v2 (parte humana W.b) aprovado para 3 dos 4 servidores-alvo (`agentmail`, `khan-calendar`, `deep-research`) na data original. A remediação do `notes` ocorreu fora deste runbook (release `0.1.0-native.2546acbe5ea7.dirty.dbc585d12abf`) e está refletida na §3 e no [runbook do operador](../plans/POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md).

**Fronteira deste relatório:** cobre exclusivamente os dois fluxos
declarados em
[`TEST-GUIDE.md`](../../../TEST-GUIDE.md#f3-0-1-mcp-fixture) para F3.0.1
— **Fixture MCP local sem credenciais (F3.0.1)** e **Smoke Percival MCP v2
(operador)** — fixture sem credenciais; smoke operacional real reutiliza mounts privados somente leitura e faz chamadas seguras, sem registrar credenciais ou payloads.

---

## 1. Identificação do ensaio

| Item | Valor (preencher) |
|---|---|
| Revisão superprojeto | `8d2955ff15a94fbca1a50c6783e685c98c4e4072` + delta |
| Layout | Monorepo autocontido; sem segundo workspace/submódulo |
| Commit do driver da fixture | Base `8d2955ff15a9` + delta da issue 0015, ainda não commitado |
| ID da imagem base (Docker) | `sha256:2bc1ce4498fb6a827389f8ed9d4e79fa54c376e2787837280185e9926423012f` |
| Tag da imagem | `positronic-mcp-local-smoke-f3-0-1:2026-10-20T12-20-47-705Z` |
| Backend MCP | `local-image` |
| Provider | stub determinístico — sem LLM |

## 2. Fixture MCP local sem credenciais (F3.0.1)

Esta seção é preenchida pelo agente após executar:

```bash
cd packages/positronic-mcp-docker
bun ../../tests/integration/mcp-local-image-smoke/run-f3-0-1.ts
```

| ID nominal | ID registrado | tool esperada | resultado da tool | autorizado | chamada | removido |
|---|---|---|---|---|---|---|
| `agentmail` | `f3-0-1-agentmail-1` | `mail_get_status` | `agentmail-fixture-ok` | yes | yes | yes |
| `khan-calendar` | `f3-0-1-khan-calendar-2` | `khan_get_status` | `khan-calendar-fixture-ok` | yes | yes | yes |
| `deep-research` | `f3-0-1-deep-research-3` | `ping` | `pong` | yes | yes | yes |
| `notes` | `f3-0-1-notes-4` | `notes_get_status` | `notes-fixture-ok` | yes | yes | yes |

**Cobertura nominal:** 4/4 em cada uma das cinco runs, `success=true`, `cleanup.containers=0`, `cleanup.pendingExecutions=0`. [Evidência da primeira run](issue-0015-2026-10-20/fixture-1.json); runs 2–5 no mesmo diretório.

**Log completo (anexar):** o driver imprime um JSON único com
`fixtureTag`, `imageId`, `backend: "local-image"` e o array `runs`.
Anexar a saída integral via `bun ... > f3-0-1-fixture-output.json` e
referenciar o arquivo.

## 3. Smoke Percival MCP v2 (operador)

Preenchida em 2026-10-20 pelo operador em modo *stop and inform*. Seis
desvios em relação ao roteiro original foram autorizados e estão
registrados em [§0.1 do runbook](../plans/POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md#01-decisões-do-operador-sobre-este-percurso-2026-10-20):

- **D1** — escopo HOME real; os 4 IDs já estavam instalados; §2
  (`install`) e §7 (`delete`) suspensas. Sem snapshot pré-smoke.
- **D2** — Khan Calendar passou de `network: bridge` para
  `network: none` com workspace sintético confinado
  (`f3-0-1-khan-workspace-20261020T172539Z`, modo `0700`).
- **D3** — rótulos da TUI corrigidos para os literais do código vigente.
- **D4** — mount do Khan gravável (Khan precisa criar `khal.db`).
- **D5** — `Project context` do smoke é `cevap-unesp` (`trust: minimal`).
- **D6** — `notes_get_status` está **fora do escopo** deste smoke
  (Issue 0017: container `notes` sobe e morre pelo entrypoint da
  imagem em razão da permissão `0700` do bind mount versus o usuário
  efetivo do container). Correção registrada em
  [Issue 0017](POSITRONIC_ISSUE_0017_2026-10-20.md), trabalho de F4/F5.

### 3.1 Itens do gate W.b

| Item | Resultado |
|---|---|
| AgentMail — tools anunciadas | 24 (allowlist herdada do `servers/agentmail.json`; chamadas seguras revistas na §3.1.1 do runbook) |
| AgentMail — `mail_get_status` (chamada segura) | ✅ `Online. API reachable (593 ms), inbox billkopp@agentmail.to.` (`build: MiniMax-M3 · 14.5s`). 4 pares `call.allowed`/`call.succeeded` no audit privado. |
| Khan Calendar — tools anunciadas | redeclaradas via `discover tools` após mudança `network: bridge → none` + workspace sintético gravável |
| Khan Calendar — `khan_get_status` (chamada segura) | ✅ `Servidor operacional. Workspace /data, khal.conf compatível com o layout, lock desabilitado, calendário nanobot em /data/data/nanobot.` (`build: MiniMax-M3 · 17.1s`). 2 pares `call.allowed`/`call.succeeded` no audit privado. |
| Deep Research — tools anunciadas | redeclaradas via `discover tools` (reconfiguração §3.1) |
| Deep Research — `research_quick_search` (consulta fixa MCP) | ✅ 5 itens retornados sobre `"positronic beam"`, com tempo de pensamento `559ms` (`build: MiniMax-M3 · 23.2s`). 2 pares `call.allowed`/`call.succeeded` no audit privado. |
| Notes — tools anunciadas | redeclaradas via `discover tools` após remediação 2026-10-21 UTC (vault com ACL restrita para UID 65532) |
| Notes — `notes_get_status` (vault descartável) | ✅ **`Succeeded`** em 2026-10-21 UTC (release `0.1.0-native.2546acbe5ea7.dirty.dbc585d12abf`). Audit: `experimental.positronic.mcp.server.call id=notes tool=notes_get_status result=succeeded` + lifecycle `attempt 299cd68a-… stage=tools-list result=succeeded`. Ver D6 (histórico) e [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md) (fechada). |
| Transição Global → Local sem reinício (`refreshKey` mudou) | ✅ — 6 transições iniciadas e 6 comitadas entre 18:12:50Z e 18:26:26Z (`agentmail`, `khan-calendar`, `deep-research`, `notes`, `weather`, `osm`) |
| Transição Local → Global sem reinício (`refreshKey` mudou) | ✅ — par G→L realizado, mesmo intervalo de tempo. `projectsAllowed=[]` ao final. |
| Exclusões tipadas | **N/A — cancelado por D1** (§7 não executada) |

### 3.2 Identificadores das imagens Percival (somente `sha256:...`)

| Servidor | Image ID |
|---|---|
| AgentMail | `sha256:e104ac7549510d4fff5c103c66f60ddc105b297dc4ee430801cd0bb6e1ecc104` |
| Khan Calendar | `sha256:55cd5a038d22c8c33dfed3a0cb4cb8aa6db5da7ce5ec9ce6db26b1f3df31a4f8` |
| Deep Research | `sha256:265891c14514179f2c12ce0d1164ad0a2db02a51c83cc5cdfb0f6ad6dec52d7a` |
| Notes | `sha256:ef4082ef13905cdaa0da23830bcc6c5b88ca3beb30074e11d56593d11a097460` |

### 3.3 Estado do inventário ao final do percurso (D1)

Os 4 servidores-alvo do smoke **permanecem instalados e ativados**, sem
`delete`. `revision` incrementada a partir dos valores de partida
(`agentmail 14→16`, `khan-calendar 8→10`, `deep-research 14→16`,
`notes 17→19`); `configurationId` permaneceu **estável** por servidor,
sem regeneração a cada gravação (correção de premissa que aparece em
[Issue 0017](POSITRONIC_ISSUE_0017_2026-10-20.md)). Sem snapshot
pré-smoke, **não há rollback automático** do estado atual para o
anterior ao smoke.

### 3.4 Mudança de segurança efetiva no inventário de produção

Khan Calendar trocou `network: bridge` com host path real gravável por
`network: none` com workspace sintético vazio, gravável, modo `0700`,
descartável. Construção segura: destino novo, `network: none`,
descartável; o path antigo
`~/.local/share/positronic-test-mcp/khan-calendar` (com `khal.conf`
real) deixa de ser alcançado. Demais servidores não sofreram mudança
de segurança efetiva.

### 3.5 Audit sanitizado (janela do smoke)

- Origem: `$POSITRONIC_HOME/logs/audit.jsonl`
  (`~/.positronic/logs/audit.jsonl`).
- Janela: `2026-10-20T17:00:00Z → 2026-10-20T23:59:59Z`.
- Total bruto na janela: **48** linhas
  `experimental.positronic.mcp.server.*`.
- Arquivo privado: `~/.positronic-reports/f3-0-1-mcp-audit-20261020T230300Z.sanitized.jsonl`
  (modo `0600`). Contém apenas registros do smoke de hoje; paths de
  host (`/home/bill/...`) foram redatados. Não anexar ao relatório
  público.

`audit_summary` (D1 + D6):

```
config_started: 4
config_committed: 4
transition_started: 12      # G→L + L→G para os 6 servidores do inventário
transition_committed: 12
call_allowed: 9             # 4 agentmail + 2 deep-research + 2 khan-calendar + 1 notes (2026-10-21 UTC, pós-remediação)
call_succeeded: 9           # idem (audit `result: succeeded` em todos os pares, incluindo notes_get_status)
call_blocked: 0             # D6 resolvido em 2026-10-21 UTC — nenhuma chamada bloqueada no gate W.b
delete_started: 0           # §7 cancelada por D1
delete_committed: 0
```

> Observação: cada call gera um par `allowed` + `succeeded` no audit;
> 8 pares = 8 chamadas no total (4 + 2 + 2). A 4ª chamada, `notes`,
> não foi gerada porque o gate W.b (D6) a exclui antes da invocação.

### 3.6 Containers persistidos (D1: não reciclar)

`docker ps --filter name=positronic-mcp` (2026-10-20 23:03Z):

```
positronic-mcp-agentmail-dc59fd7752fc       e104ac754951   Up 27 minutes
positronic-mcp-deep-research-ecc4b1685ac4   265891c14514   Up 27 minutes
positronic-mcp-khan-calendar-03833677fcf5   55cd5a038d22   Up 27 minutes
positronic-mcp-osm-62974a343f2a             67f8ada63989   Up 27 minutes
positronic-mcp-weather-6dc85ca030e8         e75fdd4abc8a   Up 27 minutes
POSITRONIC_ISSUE_0017 motivo: container `notes` ausente (causa documentada).
```

Sem `docker rm` executado. Os 5 containers correspondem aos 5 com
container gerenciado pelo broker; o `notes` permanece sem container
ativo (Issue 0017).

## 4. Critério de aceite F3.0.1

- 4/4 IDs passaram na fixture sem credenciais (item 2).
- **3/4** IDs passaram no smoke Percival v2 com allowlist revisada
  (item 3). O quarto ID, `notes`, está fora do escopo (D6 + Issue
  0017); a correção do container `notes` permanece em
  [Issue 0017](POSITRONIC_ISSUE_0017_2026-10-20.md) para F4/F5.
- Nenhum dos relatórios inclui credenciais, paths absolutos do HOME ou
  payload bruto de tool calls.
- Decisões de 2026-10-19 (transporte único `stdio`, Khan Calendar coberto
  apenas para o provider atual, CI/release postergada para F4.F1) estão
  preservadas.

**Resultado (atualizado 2026-10-21 UTC):** **aprovado** — gate humano
W.b atinge **4/4 chamadas seguras confirmadas**; D6 e a Issue 0017
foram resolvidos em release posterior pelo operador. **Estado no
dia do smoke (2026-10-20):** *aprovado-com-ressalvas* — 3/4
chamadas seguras confirmadas; a 4ª (`notes_get_status`) figurava
como `blocked-by-issue-0017`.

**Próximo passo:** F3.0.3 — Pipeline integrada Stage II do Journal
(`journal-bridge-g2.test.ts`). A Issue 0017 e a preparação do vault
de `notes` continuam abertas em paralelo, sob responsabilidade de F4/F5
(ver critério 7 da Issue 0017 — captura de stderr — e critério 8,
validação do mount antes do handshake).
