# Relatório F3.0.1 — Smoke MCP sem credenciais

**Plano:** [F3.0.1 — Smoke E2E MCP de quatro servidores (antigo R9)](../plans/POSITRONIC_F3_EXECUTION_PLAN.md#f301--smoke-e2e-mcp-de-quatro-servidores-antigo-r9)

**Data UTC:** 2026-10-20.

**Status:** fixture automatizada aprovada em cinco runs (três sequenciais e duas concorrentes). Smoke operacional Percival v2 aprovado separadamente. Seção 3 permanece pendente do percurso humano W.b; ver [relatório 0015](POSITRONIC_ISSUE_0015_2026-10-20.md).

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

Esta seção **não pode ser preenchida pelo agente**. É o gate humano
W.b/F3.0.1 e exige:

- Percurso pela TUI real (`/mcp`) dos quatro servidores v2;
- `install-local` → `configure` → `discover-tools` → revisão da allowlist →
  `activate` → transição Global ↔ Local sem reiniciar `opencode serve`;
- `delete` com confirmação tipada.

| Item | Resultado |
|---|---|
| AgentMail — tools anunciadas |  |
| AgentMail — `mail_get_status` (chamada segura) |  |
| Khan Calendar — tools anunciadas |  |
| Khan Calendar — `khan_get_status` (chamada segura) |  |
| Deep Research — tools anunciadas |  |
| Deep Research — `research_quick_search` (consulta fixa MCP) |  |
| Notes — tools anunciadas |  |
| Notes — `notes_get_status` (vault descartável) |  |
| Transição Global → Local sem reinício (`refreshKey` mudou) |  |
| Transição Local → Global sem reinício (`refreshKey` mudou) |  |
| Exclusões tipadas |  |

**Identificadores das imagens Percival** (somente `sha256:...`):

| Servidor | Image ID |
|---|---|
| AgentMail |  |
| Khan Calendar |  |
| Deep Research |  |
| Notes |  |

**Vínculo da execução:** o operador anexa o relatório do `percival-v2.ts`
a esta seção sem incluir credenciais, mounts reais ou conteúdo de tools.

## 4. Critério de aceite F3.0.1

- 4/4 IDs passaram na fixture sem credenciais (item 2).
- 4/4 IDs passaram no smoke Percival com allowlist revisada (item 3).
- Nenhum dos relatórios inclui credenciais, paths absolutos do HOME ou
  payload bruto de tool calls.
- Decisões de 2026-10-19 (transporte único `stdio`, Khan Calendar coberto
  apenas para o provider atual, CI/release postergada para F4.F1) estão
  preservadas.

**Resultado:** fixture aprovada. Aceite conjunto F3.0.1 permanece pendente da seção 3 humana. O [smoke operacional automatizado](issue-0015-2026-10-20/percival.json) passou 4/4, mas não substitui W.b.

**Próximo passo:** F3.0.3 — Pipeline integrada Stage II do Journal
(`journal-bridge-g2.test.ts`), após agente apresentar evidência da execução
acima para o operador.
