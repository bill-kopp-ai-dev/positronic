# Roteiro W.b/F3.0.1 — Percurso TUI real dos quatro servidores MCP

> Documento de orientação para coletar a evidência exigida pelo
> relatório
> [`POSITRONIC_F3_MCP_SMOKE_<data>.md`](../reports/POSITRONIC_F3_MCP_SMOKE_2026-10-20.md),
> seção 3 — **Smoke Percival MCP v2**. Esse é o gate humano que fecha
> F3.0.1 em conjunto com a fixture agent-driven
> [`tests/integration/mcp-local-image-smoke/run-f3-0-1.ts`](../../../tests/integration/mcp-local-image-smoke/run-f3-0-1.ts).
>
> **Origem:** [F3.0.1 do plano de execução F3](./POSITRONIC_F3_EXECUTION_PLAN.md#f301--smoke-e2e-mcp-de-quatro-servidores-antigo-r9)
> — antiga R9, decisão #3 do F3.0.1 (2026-10-19) e gate humano
> W.b declarado nas linhas 872–875 do plano.
>
> **Modo de operação:** *Stop and Inform*. O operador é o único
> responsável pelo percurso; o agente permanece passivo enquanto este
> roteiro é executado.

> **📌 Revisão de 2026-10-20 — seis desvios autorizados (D1–D6).**
> A verificação de pré-condições encontrou conflitos que tornavam o
> percurso original inaplicável. O operador autorizou em 2026-10-20:
>
> **Nota de fechamento 2026-10-21 UTC:** o desvio **D6 (issue 0017) está
> resolvido** — o `notes` voltou a integrar o inventário e o gate W.b
> do F3.0.1 fechou em **4 de 4 com `notes_get_status succeeded`**.
> As entradas abaixo refletem o estado no dia do smoke (D6 como
> desvio); a §12 traz o fechamento atualizado.
>
> - **D1** — rodar na **HOME real**, **sem** `install` (§2 cancelado) e
>   **sem** `delete` (§7 cancelado). Servidores reais são reconfigurados e
>   permanecem ativados.
> - **D2** — **corrigir** o `khan-calendar` de `network: bridge` para
>   `network: none` com workspace sintético confinado.
> - **D3** — **corrigir** os rótulos da TUI para os literais do código
>   vigente (`Configure network, mounts and tools`, `Discover and allow
>   tools`, `Switch to Local`/`Switch to Global`).
> - **D4** — o mount do Khan no workspace sintético é **gravável**
>   (read-only quebraria `discover tools` e `khan_get_status`).
> - **D5** — o `Project context` do smoke é **`cevap-unesp`** (projeto de
>   baixa importância, com `.positronic/mcp/` vazio).
> - **D6** — **a chamada segura de `notes_get_status` está fora do escopo
>   deste smoke.** O servidor `notes` falha em reconectar (entrada do
>   container emite `the configured vault path is not readable and
>   writable by the container user`, registrado na
>   [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md)).
>   A correção **não** faz parte de F3.0.1. O gate W.b da §6 passa a
>   contar **3/4** chamadas seguras confirmadas
>   (`mail_get_status`, `khan_get_status`, `research_quick_search`);
>   `notes_get_status` é registrada como `blocked-by-issue-0017`.
>
> **Leia a [§0.1](file:///../../docs/plans/POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md) antes
> de executar.** As decisões D1–D6 **prevalecem** sobre o texto original
> em qualquer conflito.

---

## 0. Pré-condições (antes de tocar na TUI)

| Verificação | Comando/Como confirmar | Estado |
|---|---|---|
| **Docker Engine ativo** | `docker info` retorna JSON sem `ERROR` | ☑ `29.7.2`, driver `overlayfs`, 14 containers / 14 running, 34 images |
| **Imagens locais presentes por ID imutável** | `docker image inspect sha256:<ID-completo> --format '{{.Id}}'` para as quatro imagens; tag/registry documentam procedência, sem pull implícito | ☑ 4/4 conferem com [TEST-GUIDE.md:L1830-L1833](file:///../../../../TEST-GUIDE.md#L1830-L1833) |
| **Mounts de credenciais existentes** | Checar `~/.positronic/mcp` (ou a HOME em uso): ver se há caminhos de vault para Notes | ☑ `secrets/agentmail.env` e `secrets/deep-research.env` presentes |
| **Servidor Positronic em `opencode serve`** ativo | `systemctl --user status positronic-broker-native.service` e probe autenticado descrito no [runbook nativo](../native-broker.md); conferir PID, versão e HOME | ☑ ver bloco de evidência abaixo |
| **Positronic HOME não bloqueada** por locks stale | `ls ~/.positronic/mcp/registry.lock` (deve estar ausente) | ☑ ausente (glob sem matches) |

### Evidência da verificação (2026-10-20, antes do percurso)

Verificado por `systemctl --user status` e pelo probe oficial do serviço:

```
Active: active (running) since 2026-10-20 13:58:26 -03
Main PID: 1034 (opencode)
opencode serve --hostname 127.0.0.1 --port 4096
opencode server listening on http://127.0.0.1:4096
health: {"healthy": true, "version": "0.1.0-native.cb6f864f568c.dirty.8002f62cdb64"}
HOME: /home/bill/.positronic   (projects=/home/bill, port=4096)
engine: 3ff6ad9a-7b61-4001-847a-8bffd1742cc7  docker context: default
```

> ✅ **O PID 1034 do serviço é o mesmo `pid` gravado nos 6
> `owner.json`** de `~/.positronic/mcp/executions/`. Isso **confirma** que
> as 6 execuções com `state: "acquired"` pertencem ao processo supervisionado
> e não são órfãos de um run anterior. Nenhum `recover-runs` é necessário.

**Containers ativos e seus servidores** (6 = os 6 do inventário):

| Container | Imagem | Servidor |
|---|---|---|
| `positronic-mcp-5c9fa1cb…` | `e75fdd4abc8a` | `weather` |
| `positronic-mcp-028e2ccc…` | `265891c14514` | `deep-research` |
| `positronic-mcp-873db8ce…` | `ef4082ef1390` | `notes` |
| `positronic-mcp-0a349a65…` | `55cd5a038d22` | `khan-calendar` |
| `positronic-mcp-2174c85f…` | `67f8ada63989` | `osm` |
| `positronic-mcp-e911e239…` | `e104ac754951` | `agentmail` |

> **Tags de procedência** (documentam origem, conforme §0):
> `percival-agentmail-mcp:0.4.0-f7-test-keyfile-4ff291ec7a33`,
> `percival-khan-calendar:0.4.0-d8d4122-f3-2500221a747e`,
> `percival-deep-research:3.0.1-9e8272b-f3-608be1420abd`,
> `percival-notes-mcp:0.1.5-f7-test-vaultpath-0012523b9a96`.
> Nenhum pull implícito foi feito; tudo resolvido por ID local.

> ⚠️ **O diretório `~/.positronic-reports/` existia com modo `0755`
> (drwxr-xr-x) e vazio.** O §8 exige `0700` porque o
> `mcp-audit-<UTC>.jsonl` pode carregar dados de vault.
> **Corrigido em 2026-10-20** para `0700`, junto com os dois subdiretórios
> do percurso (vault do Notes e workspace do Khan).

> **Regra geral:** se qualquer pré-condição falhar, **pare e reporte**
> (W.b/F3.0.1 não autoriza efeitos secundários). Não tente destravar
> a HOME ou reciclar containers.

---

## 0.1 Decisões do operador sobre este percurso (2026-10-20)

Seis desvios foram encontrados na verificação de pré-condições (e durante a §6)
e autorizados explicitamente pelo operador. **Vigem sobre o texto original
deste roteiro.**

| # | Desvio | Decisão |
|---|---|---|
| **D1** | **Escopo: rodar na HOME real, sem deletar ao final.** A "HOME de ensaio provisionada" da §1 não existe. Os seis IDs reais do operador já estão instalados. O percurso passa a reconfigurar os 4 servidores reais (`agentmail`, `khan-calendar`, `deep-research`, `notes`) e **não** executa o `delete` da §7. | Autorizado — escopo HOME real |
| **D2** | **Khan Calendar corrigido para `network: "none"`.** A configuração real estava em `bridge` com mount gravável de host path real. Passa a `none` + workspace sintético confinado à fixture. | Autorizado — corrigir |
| **D3** | **Rótulos da TUI corrigidos** para os literais do código vigente. | Autorizado — corrigir |
| **D4** | **Mount do Khan permanece gravável.** O roteiro original não especifica o modo de escrita. O Khan precisa gravar `khal.db`; um mount read-only quebraria `discover tools` e a chamada `khan_get_status`. | Autorizado — gravável |
| **D5** | **Projeto do smoke é `cevap-unesp`** (baixa importância; `.positronic/mcp/` vazio; `trust: minimal`). | Autorizado — `cevap-unesp` |
| **D6** | **A chamada segura de `notes_get_status` está fora do escopo do smoke.** O container do `notes` sobe e morre imediatamente por recusa do entrypoint da imagem diante da permissão `0700` do vault — ver [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md). Correção registrada em 0017, **não** tratada em F3.0.1. Gate W.b da §6 sai de 4/4 para **3/4**; `notes_get_status` registrado como `blocked-by-issue-0017`. | Autorizado — fora do escopo |

### D1 — O que muda no percurso

| Passo original | Versão autorizada |
|---|---|
| §2 — Install local image (×4) | **Substituído por reuso.** Os IDs já existem; o broker rejeita com `MCP server ID already exists` ([`managed.ts:523`](file:///../../packages/positronic-mcp-docker/src/managed.ts#L523)). O percurso começa no §3 (Configure). |
| §7 — Delete tipado (×4) | **Não executar.** Ver §7 reescrita abaixo. |
| §5 — Transição G→L | **Executar** (os 4 estão em `scope: global`, logo a transição é real). |
| §8 — Audit | Executar; a ausência de `delete_*` é o resultado esperado de D1. |
| §11.2 — Sem containers leftover | **Relaxada.** Ver §11. |

> **Pré-condição nova decorrente de D1:** como não haverá `delete`, os 4
> servidores ficam **ativados e reconfigurados** ao final. Se o operador
> quiser o inventário anterior, o caminho é `MCP actions → Restore deleted
> server from backup` apenas para os casos já cobertos por
> [`managed.ts:827`](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L827)
> — não há snapshot do estado *pré-smoke* deste percurso, **portanto não
> existe rollback automático do inventário**.

> **Regra de quiescência:** sem `delete`, nenhum dos 10 containers
> `positronic-mcp-*` é destruído. Se o operador encerrar a TUI, eles
> permanecem. Isso é o comportamento autoritativo esperado.

### D2 — Khan Calendar: configuração alvo

A configuração atual tem `network: "bridge"` e monta
`~/.local/share/positronic-test-mcp/khan-calendar` (host path real, com
`khal.conf` real) em modo gravável. Aplicar, **via TUI** (não editando
`mcp/servers/khan-calendar.json` à mão):

| Campo | Valor alvo |
|---|---|
| Network | **No network · container stays offline** ([rótulo literal](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L290)) |
| Mount | workspace sintético da fixture → `/data`, **gravável** (D4) |
| `KHAN_WORKSPACE_DIR` | `/data` |

> **D4 — por que gravável e não read-only.** O roteiro original deixa o
> modo de escrita implícito. O Khan Calendar **precisa gravar** no
> workspace: `discover tools` inicializa o `khal.db` e a chamada segura
> `khan_get_status` consulta essa base. Um mount read-only faria ambas
> falharem. Autorizado pelo operador em 2026-10-20 como **gravável**.
>
> A escolha permanece segura por construção, e não por read-only:
>
> - O alvo é um diretório **novo e vazio**, criado pelo agente, fora de
>   `~/.positronic/` e fora de `~/.local/share/positronic-test-mcp/`
>   (o `khal.conf` real que a configuração anterior alcançava).
> - O container roda com `network: "none"` (D2), então a escrita não sai
>   da máquina.
> - O diretório tem modo `0700` e é **descartável**: o operador pode
>   apagá-lo ao final sem perda.
>
> **Não reutilizar** o path antigo
> `~/.local/share/positronic-test-mcp/khan-calendar` — ele contém estado
> real de calendário.

> O diretório sintético foi criado em 2026-10-20 com modo `0700`:
> `/home/bill/.positronic-reports/f3-0-1-khan-workspace-20261020T172539Z`.
> Fica **fora** de `~/.positronic/` para não virar parte do inventário.

---

## 1. Entrar na rota MCP

Abrir `positronic` conecta por `attach` ao servidor supervisionado da ponte.
Conferir o endpoint `127.0.0.1:4096`, versão e HOME antes do percurso. A senha
Basic auth e o token `mcp/operator.token` são credenciais distintas; usar o
fluxo administrativo existente que envia `x-positronic-operator`, sem tokens
em argv/URL. Fechar a TUI deve preservar o serviço.

> **D1 (2026-10-20):** este percurso roda na **HOME real** do operador e
> **não** apaga nada ao final. Os quatro IDs (`agentmail`, `khan-calendar`,
> `deep-research`, `notes`) **já existem** no inventário real, todos em
> `scope: global` e `activated: true`. Portanto:
>
> - **Não use uma HOME de ensaio** — a instrução original foi suspensa.
> - **Não execute a §2 (Install local image).** O broker rejeita o ID
>   duplicado com `MCP server ID already exists`
>   ([`managed.ts:523`](file:///../../packages/positronic-mcp-docker/src/managed.ts#L523)).
>   O percurso começa no **§3 (Configure)**.
> - **Não execute a §7 (Delete tipado).** Foi invertida por D1.
>
> Efeito aceito: os 4 servidores reais serão **reconfigurados** (allowlist
> revisada, Khan passa a `network: none`, transições G↔L executadas) e
> **permanecem instalados e ativados** ao final.


| Passo | Atalho / comando | Confirmação esperada |
|---|---|---|
| Abrir TUI MCP | `Ctrl+Shift+M` (atalho registrado em [`packages/tui/src/config/keybind.ts:234`](file:///../../packages/tui/src/config/keybind.ts#L234)) — ou `/mcp` no prompt | Cabeçalho `MCP` com seções Overview / Installed / Global / Local / Discover |
| (Opcional) Definir projeto atual | `/projects` e selecione o projeto em que as imagens Percival já estão configuradas | Projeto aparece como "Current project" no rodapé |

### D5 — Projeto do smoke: `cevap-unesp` (2026-10-20)

O operador escolheu **`cevap-unesp`** (`/home/bill/Projects/cevap-unesp`)
como `Project context` do percurso — projeto de baixa importância, o que
torna o smoke reversível caso algo precise ser desfeito.

| Item | Valor verificado |
|---|---|
| Project root | `/home/bill/Projects/cevap-unesp` |
| Project ID | `J8ZWGC4caNY0q762KCbsl7tLpGg6ec-tDDKoCcEq1DWZY` |
| Estado no navigator | `OPEN (1)`, `opened · just now` |
| `.positronic/` | `project.json`, `policy.json`, `memory/`, `mcp/` (vazio), `state.sqlite` |
| `trust` do projeto | **`minimal`** ([policy.json](file:///../../../../home/bill/Projects/cevap-unesp/.positronic/policy.json)) |
| `trust` da HOME | `full` ([policy.json](file:///../../../../home/bill/.positronic/policy.json)) |

> **Por que `cevap-unesp` é uma boa escolha:** o `.positronic/mcp/` está
> **vazio**, então o `Switch to Local` do §5.2 não colide com nenhum setup
> pré-existente. E o projeto tem `trust: minimal`, então uma configuração
> errada não escapa para dados de outros projetos.

> ⚠️ **Impacto do `trust: "minimal"` na §6.** Em
> [`store.ts:211`](file:///../../packages/positronic-policy-hierarchy/src/store.ts#L211),
> `trust === "minimal"` faz **toda** permissão sem regra explícita cair em
> `action: "ask"`. A hierarquia resolve `full` (HOME) primeiro, mas o
> documento do **projeto** tem precedência por escopo
> ([`candidateForDocument`](file:///../../packages/positronic-policy-hierarchy/src/store.ts#L215)),
> e o projeto declara `minimal`. Consequência: durante a §6, a chamada de
> tool via o agente pode disparar um **prompt de permissão** em vez de
> executar. Isso **não** afeta o §3.1/§5 (operações administrativas pela
> TUI, que usam `x-positronic-operator`). Se a §6 travar num prompt `ask`,
> é o trust do projeto — não um bug do smoke. O operador pode aprovar
> interativamente ou usar `default` no lugar de `minimal`.

**Evidência a registrar:**
- Imagem do terminal mostrando as 5 seções (ou transcrição curta: `seções observadas: overview, installed, global, local, discover`).
- Timestamp UTC (capture com `date -u +%FT%TZ`).

### Evidência coletada — §1 APROVADA (2026-10-20)

```
seções observadas: overview, installed, global, local, discover
installed: 6 · 6 on
  agentmail · khan-calendar · deep-research · notes · weather · osm
escopo: todos global · Ready
imagem exibida (agentmail): sha256:e104ac7549510d4fff5c103c66f60ddc105b297dc4ee430801cd0bb6e1ecc104
tools allowlist (agentmail): 24
seção LOCAL: "No servers. Press a to install a local image"
project context: /home/bill/Projects/cevap-unesp
```

| Verificação | Resultado |
|---|---|
| 5 seções navegáveis por tecla `1`–`5` | ✅ |
| Inventário `6 installed · 6 on` | ✅ bate com [registry.json](file:///../../../../home/bill/.positronic/mcp/registry.json) |
| Todos `global · Ready` | ✅ bate com `scope: "global"`, `activated: true` |
| Image ID exibido | ✅ ID do AgentMail, já conferido no §0 |
| Seção `LOCAL` vazia | ✅ coerente — os 6 estão em global; populará após o §5.2 |
| `Project context` | ✅ `cevap-unesp` (D5) |

> **Ressalva — `TOOLS · 24` é a allowlist herdada, não a revisada.** As 24
> tools do AgentMail batem exatamente com `allowedTools` de
> [`agentmail.json`](file:///../../../../home/bill/.positronic/mcp/servers/agentmail.json),
> ou seja, estão **todas liberadas** — incluindo `mail_send_email`,
> `mail_delete_message` e `mail_delete_thread`. A §3.1.1 exige revisar e
> **rejeitar** as que leem/modificam estado externo. Esta linha de base é
> o input do gate humano do §3.1.1, não um resultado.

---

## 2. ~~Install-local (1× por servidor, para os 4 IDs)~~ — SUBSTITUÍDO POR D1

> **⚠️ PASSO SUSPENSO (D1, 2026-10-20).** Não execute esta seção. Os
> quatro IDs já estão instalados no inventário real, e o broker rejeita a
> instalação duplicada com `MCP server ID already exists`
> ([`managed.ts:523`](file:///../../packages/positronic-mcp-docker/src/managed.ts#L523)).
> Comece pelo **§3**.

<details>
<summary>Texto original (mantido para histórico — não executar)</summary>

A TUI oferece `Install local image` no diálogo **MCP actions** (ver [`packages/tui/src/feature-plugins/positronic/mcp/manage.tsx:826`](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L826)).

> Ordem sugerida: **AgentMail → Khan Calendar → Deep Research → Notes**.

### 2.1 AgentMail

| Passo TUI | Resposta do operador | Por quê |
|---|---|---|
| Entrar em **Installed** → acionar **MCP actions** → **Install local image** | `sha256:<imageId-AgentMail>` (escolha na lista) | Imagem local por `sha256` completo; registry privado não obrigatório |
| **Server ID** | `agentmail` | minúsculo, sem espaços |
| **Display name** | `AgentMail (Percival)` | identidade humana |
| **Description** | `Real Percival AgentMail for F3.0.1 supervised run` | |
| **Version** | `<tag-da-imagem>` (ex.: `0.7.1`) | |
| **Scope** | `Local` → escolhe o(s) projeto(s) atual(is) | cobre a sessão Positronic |

**Evidência a coletar (transcrição):**
```
install agentmail: imageId=<sha256...>, scope=local, projectsAllowed=[<chave-projeto>], revision=1, ts=<UTC>
```

### 2.2 Khan Calendar

| Passo TUI | Resposta |
|---|---|
| Install local image | `sha256:<imageId-Khan>` |
| Server ID | `khan-calendar` |
| Display name | `Khan Calendar (Percival)` |
| Description | `Real Percival Khan Calendar for F3.0.1 (network: none per F3.0.1 #2)` |
| Version | `<tag>` |
| Scope | `Local` |

> **Decisão F3.0.1 #2:** Khan Calendar só é coberto no provider atual, com
> `network: "none"` e `KHAN_WORKSPACE_DIR` apontando ao diretório
> confinado à fixture. Em produção pode ser `bridge` se o operador já
> configurou — registre o que vale.

### 2.3 Deep Research

| Passo TUI | Resposta |
|---|---|
| Install local image | `sha256:<imageId-DeepResearch>` |
| Server ID | `deep-research` |
| Display name | `Deep Research (Percival)` |
| Description | `Real Percival Deep Research for F3.0.1 (network: bridge)` |
| Version | `<tag>` |
| Scope | `Local` |

> **Decisão F3.0.1 #1:** Deep Research usa stdio MCP; as APIs externas
> (consulta pública fixa) são feitas **dentro do container** via rede
> `bridge`, não pelo transporte MCP. A TUI aceita `network: bridge` aqui.

### 2.4 Notes

| Passo TUI | Resposta |
|---|---|
| Install local image | `sha256:<imageId-Notes>` |
| Server ID | `notes` |
| Display name | `Notes (Percival)` |
| Description | `Real Percival Notes for F3.0.1 (discardable vault)` |
| Version | `<tag>` |
| Scope | `Local` |

**Evidência a coletar:**
```
install notes: imageId=<sha256...>, scope=local, projectsAllowed=[<chave-projeto>], revision=1, ts=<UTC>
```

> Não copie credenciais reais nem o conteúdo da vault para o relatório.

</details>

---

## 3. Configure (1× por servidor)

**D3 (2026-10-20):** os rótulos abaixo foram corrigidos para os literais
do código vigente. A TUI oferece, em **MCP actions**:

| O que o roteiro dizia | **Rótulo real na TUI** |
|---|---|
| `Configure` | **`Configure network, mounts and tools`** ([manage.tsx:816](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L816)) |
| `Discover tools using these settings` | **`Discover and allow tools`** ([manage.tsx:817](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L817)) — abre o mesmo editor de setup; dentro dele o item é `[ Discover tools using these settings ]` ([manage.tsx:304](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L304)) |

Caminho: **MCP actions → Configure network, mounts and tools**.

### 3.1 Para cada servidor (AgentMail / Khan / Deep Research / Notes):

| Etapa TUI | Decisão do operador |
|---|---|
| Network | **AgentMail: `bridge`** \| **Notes: `none`** \| **Khan: `none` (F3.0.1 #2 + D2)** \| **Deep Research: `bridge`** |
| Mounts | **AgentMail**: mount read-only do host para o vault (não versione o path absoluto!) \| **Khan**: `KHAN_WORKSPACE_DIR` → diretório confinado, **gravável** (D4) \| **Deep Research**: nenhum \| **Notes**: vault descartável `f3-0-1-notes-vault-20261020T172539Z` |
| Discover tools | Clicar **`[ Discover tools using these settings ]`** (`[space]` ou `return`) — [manage.tsx:304](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L304) |
| **REVISÃO DA ALLOWLIST** antes de ativar | **Veja o quadro abaixo** |
| Save | **`[ Save setup ]`** — só habilita com ≥1 tool marcada ([manage.tsx:322](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L322)) |

**Rótulos literais da rede** ([manage.tsx:289-L291](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L289-L291)):

| Valor | Texto exibido |
|---|---|
| `none` | `○ No network · container stays offline` |
| `bridge` | `○ Internet access · bridge network` |
| `host` | `○ Host network · shares this computer's network (advanced)` |

> **STOP AND INFORM — D2 resolvido (2026-10-20).** O workspace
> sintético e a vault descartável foram criados pelo agente:
>
> | Uso | Path | Modo |
> |---|---|---|
> | Workspace Khan (D2) | `/home/bill/.positronic-reports/f3-0-1-khan-workspace-20261020T172539Z` | `0700` |
> | Vault Notes (descartável) | `/home/bill/.positronic-reports/f3-0-1-notes-vault-20261020T172539Z` | `0700` |
>
> São **dois diretórios distintos** — não reaproveitar o mesmo path.
> A vault do Notes começa vazia e é descartável ao final do smoke.
>
> No editor do `khan-calendar`, o mount deve apontar o workspace Khan
> para `/data` em modo **gravável** (D4 — o Khan precisa escrever o
> `khal.db`), com `KHAN_WORKSPACE_DIR=/data`. Na TUI, o item aparece
> como `☐ Read/write · select for read only`; deixe-o **desmarcado**
> para manter escrita ([manage.tsx:297](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L297)).
> O workspace começa vazio — se o `discover tools` exigir um calendário
> inicializado, pare e reporte em vez de popular com dados reais.

#### 3.1.1 REVISÃO DA ALLOWLIST (gate humano obrigatório)

Antes de marcar uma tool como `☑`:

| Pergunta | Resposta |
|---|---|
| A tool anunciada na `tools/list` é **uma das 4 chamadas seguras** listadas no `TEST-GUIDE.md` ([seção R9](../../../TEST-GUIDE.md#L1805-L1812))? (`mail_get_status`, `khan_get_status`, `research_quick_search`, `notes_get_status`) | ☐ sim para todas as que entram na allowlist |
| A tool **lê/modifica estado externo**? | Se sim, **NÃO incluir** na allowlist ainda que o servidor anuncie — registrar a oferta como "rejeitada pelo operador" |
| A tool exige parâmetros que exigem revisão do schema? | Anotar o nome do parâmetro no relatório |

**Evidência a coletar (1 entrada por servidor):**
```
review <id>:
  - announced_tools: [<nomes separados por vírgula>]
  - allowed_for_F3.0.1: [<nomes>]
  - rejected: [<nomes>]
  - reviewer: <iniciais-do-operador>
  - ts: <UTC>
```

> Cópia exata do `discover-tools` deve ir como anexo se for curta
> (`< 50 linhas`), caso contrário cite os IDs e mantenha o nome das
> tools declaradas verbatim.

---

## 4. Activate (1× por servidor)

**D3:** o rótulo real é **`Activate`** (ou **`Deactivate`**, se já estiver
ativo — [manage.tsx:815](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L815)).
Quando há setup pendente, o primeiro item do menu é o
`nextAction()` ([manage.tsx:814](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L814)),
exibido como **"Resolve → Activate"**. Caminho: **MCP actions → Activate**.
A TUI aciona `managed.activate(id, true, revision)` (ver [`packages/tui/src/feature-plugins/positronic/mcp/manage.tsx:870`](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L870)).

> **⚠️ D1 — os 4 servidores já estão `activated: true`.** O menu vai
> mostrar **`Deactivate`**, não `Activate`. **Não clique em `Deactivate`.**
> Se o smoke exigir reativação explícita, use apenas o item `nextAction()`
> ("Resolve → Activate") que aparecer no topo do menu.

**Confirmação esperada:** a configuração aparece como `Setup complete`; o
estado operacional só aparece como `Ready` quando o cliente MCP da geração
atual conectou e carregou o catálogo no contexto observado. `Starting`,
`Degraded`, `Not started` ou `Not observed here` não aprovam disponibilidade.
Use **MCP actions → Reconnect** após uma falha e aguarde a próxima observação.

**Evidência a coletar (1 entrada por servidor):**
```
activate <id>: revision=<n+1>, setup=<state>, runtime=<state>, generation=<opaque>, ts=<UTC>
```

> **Se aparecer `status: pending-configuration` ou `image-missing`:**
> pare. Não force re-activate sem voltar para Configure. Reportar no
> relatório em "Transições não concluídas".

---

## 5. Transição Global ↔ Local (2× por servidor: G→L → L→G)

### 5.1 Pré-condição da sessão

Confirme que a sessão Positronic continua **conectada** durante a transição; o teste do plano é exatamente esse: o `refreshKey` muda **sem reiniciar** o `opencode serve`.

### 5.2 Global → Local (G→L)

| Passo TUI | Decisão |
|---|---|
| **MCP actions → `Switch to Local`** ([manage.tsx:818](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L818)) | O rótulo é dinâmico: `Switch to Local` quando o servidor é global, `Switch to Global` quando é local. Escolha o projeto no picker que aparece a seguir. |

> **D3:** os rótulos `Manage scope` e `Change scope` do roteiro original
> **não existem**. O único caminho é **`Switch to Local`** /
> **`Switch to Global`**, e a lista de projetos é escolhida no
> `ProjectPicker` ([manage.tsx:629-L635](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L629-L635)).
> `Manage allowed projects` ([manage.tsx:821](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L821))
> só aparece quando o servidor **já** é local — é o caminho de refinamento,
> não o de mudança de escopo.

**Evidência (1 entrada por servidor):**
```
transition <id>: global→local, projectsAllowed=[<chave-projeto>], refreshKey_before=<hash>, refreshKey_after=<hash>, ts=<UTC>
```

### 5.3 Local → Global (L→G)

Repita no sentido inverso (**MCP actions → `Switch to Global`**), confirme a transição e digite o `id` do servidor quando a TUI pedir (`confirmationId === id`).

> **Nota de D1:** os 4 servidores **começam** em `scope: global`, então o
> G→L da §5.2 é uma transição real e deve mudar o `refreshKey`. Ao
> contrário do que a verificação preliminary sugeriu, não há risco de
> `refresh-not-observed` na §5.2 — apenas confirme que o `Switch to Local`
> foi de fato acionado e não "nenhum projeto selecionado".

**Evidência (1 entrada por servidor):**
```
transition <id>: local→global, projectsAllowed=[], refreshKey_before=<hash>, refreshKey_after=<hash>, ts=<UTC>
```

> **Atenção ao `audit.jsonl`**: o caminho é
> `$POSITRONIC_HOME/logs/audit.jsonl` (resolve `~/.positronic/logs/audit.jsonl`).
> Cada transição grava linhas com shape
> `{ts, capability:"experimental.positronic.mcp.server.transition", id, result:"started"|"committed"|"failed", project, tool}`. Use essas linhas como **evidência secundária** se a captura da TUI ficar ruidosa.

---

## 6. Chamada segura por servidor

A TUI normalmente não expõe um "Run tool" direto. Use o caminho real de invocação: dentro da conversa Positronic ativa, solicite a tool via MCP configurada:

| Passo TUI / prompt | Comando |
|---|---|
| Em uma sessão ativa, prompt da TUI | `:mcp-<id>` (autocomplete de MCP, ver [`packages/tui/src/component/prompt/autocomplete.tsx:452`](file:///../../packages/tui/src/component/prompt/autocomplete.tsx#L452)) — ou usando o nome da tool diretamente como entrada do `tool` |

> A tool invocada deve ser apenas uma das 4 chamadas seguras. Não tente
> tools que não passaram pela allowlist.

> **⚠️ STOP AND INFORM — D6 (2026-10-20).** A chamada segura do `notes`
> (`notes_get_status`) **não** é executada neste smoke. O container do
> `notes` falha em reconectar: o entrypoint da imagem emite
> `the configured vault path is not readable and writable by the
> container user` e aborta antes do handshake MCP. A causa raiz
> comprovada (permissão `0700` do bind mount versus o usuário efetivo
> do container) e o defeito de resiliência secundário
> (`RestartPreventExitStatus=78`) estão registrados na
> [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md)
> — **fora do escopo de F3.0.1**. A correção do vault (UID do container,
> preparação do diretório) é trabalho de F4/F5. O gate W.b desta seção
> passa a exigir **3 de 4** chamadas seguras confirmadas; a entrada
> `notes_get_status` é registrada como `blocked-by-issue-0017`.

**Evidência (1 entrada por servidor):**
```
call <id>.<tool>: arguments={<chave>=<valor>}, outcome=success|denied|blocked-by-issue-0017, ts=<UTC>
```

> **Não cole o payload bruto** se contiver credenciais. Sintetize os
> argumentos (`{query: "..."}` é seguro; um payload IMAP/SMTP **não é**).

**Contagem esperada do gate W.b — D6:**
```
safe_calls_expected: 4   # mail_get_status, khan_get_status,
                         # research_quick_search, notes_get_status
safe_calls_success: 3   # notes_get_status bloqueada por issue-0017
safe_calls_blocked: 1   # notes_get_status
```

---

## 7. ~~Delete tipado (1× por servidor)~~ — CANCELADO POR D1

> **⚠️ PASSO CANCELADO (D1, 2026-10-20).** **Não executar esta seção.**
> O percurso roda na HOME real ([§1](file:///../../docs/plans/POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md)) e
> os 4 servidores são os MCPs de produção do operador. Executar o `delete`
> derrubaria 4 de 6 MCPs reais (`revision` 14/8/14/17), sem que exista
> snapshot do inventário *pré-smoke* para rollback — o `restore` do menu
> ([manage.tsx:827](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L827))
> só recupera backups de deletes anteriores, não o estado atual.
>
> **Estado final esperado:** os 4 servidores permanecem instalados,
> ativados, com escopo `global` (restaurado na §5.3), Khan em
> `network: none` e allowlists revisadas.
>
> **No relatório (§9), preencher "Exclusões tipadas" como
> `N/A — cancelado por D1`,** e as linhas `delete_started`/`delete_committed`
> do `audit_summary` (§8) como `0`, com nota explicativa.
>
> O texto original fica abaixo para histórico.

<details>
<summary>Texto original (mantido para histórico — NÃO executar)</summary>

### 7.1 Sequência recomendada

> Faça **na ordem inversa da install**: Notes → Deep Research → Khan → AgentMail.

| Passo TUI | Decisão |
|---|---|
| No painel do servidor → **MCP actions → Delete server** | abrir diálogo |
| Tipar confirmação | `<id-do-servidor>` literal (ex.: `notes`) — **sem aspas** |

A TUI chama `managed.delete(id, revision, confirmation)` (ver [`packages/tui/src/feature-plugins/positronic/mcp/manage.tsx:789`](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L789)), que valida `confirmation === id` antes de remover.

**Evidência (1 entrada por servidor):**
```
delete <id>: confirmation_typed=<id>, revision=<n>, backup=<path-relativo-privado>, ts=<UTC>
```

> O backup é gerado em `$POSITRONIC_HOME/mcp/backups/<UTC>-<id>-<uuid>/` —
> preserve o `<path-relativo-privado>` mas **não o conteúdo** no relatório.

### 7.2 Se o servidor está em escopo `local` com `allowedProjects`

A TUI abre um diálogo extra "Delete saved setup" (ver [`packages/tui/src/feature-plugins/positronic/mcp/manage.tsx:801`](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L801)). Escolha a opção **delete saved setup** e tipa `delete` para confirmar.

**Evidência extra:**
```
delete-retained <id>: projectRoot=<path>, confirmation_typed=delete, ts=<UTC>
```

</details>

---

## 8. Coleta final do audit

Após todo o percurso:

```bash
jq -c 'select(.capability | startswith("experimental.positronic.mcp.server"))' \
   "$POSITRONIC_HOME/logs/audit.jsonl" \
   > "$HOME/.positronic-reports/f3-0-1-mcp-audit-<UTC>.jsonl"
```

Em seguida **remova** qualquer linha que carregue `project` ou `tool` apontando para credenciais (Khan: tokens de calendário; Notes: conteúdo da vault). Cole apenas **contagens**:

```
audit_summary (D1 + D6 — esperado):
  configure_started: 4        # substitui install_* (não houve install; ver §2)
  configure_committed: 4
  activate_started: 0         # já estavam activated:true (ver §4/D1)
  activate_committed: 0
  transition_started: 8       # G→L × 4 + L→G × 4
  transition_committed: 8
  call_allowed: 3             # D6: notes_get_status não invocada neste smoke
  call_succeeded: 3           # mail_get_status, khan_get_status, research_quick_search
  call_blocked: 1             # D6: notes_get_status (issue-0017)
  delete_started: 0           # §7 cancelada por D1
  delete_committed: 0
```

> **Contagem acumulada:** `audit.jsonl` já contém **304** linhas
> `experimental.positronic.mcp.server*` de execuções anteriores. Faça o
> `jq` com um filtro de **timestamp** (`--slurp` + `select(.ts >= $since)`,
> com `since` = início do percurso) para separar o smoke de hoje do
> histórico. Sem isso, os números acima ficam contaminados.

Anexe o `mcp-audit-<UTC>.jsonl` em
`~/.positronic-reports/` (privado, modo `0700`), **não** no relatório
público.

---

## 9. Preencher o relatório

[`docs/reports/POSITRONIC_F3_MCP_SMOKE_<data>.md`](../reports/POSITRONIC_F3_MCP_SMOKE_2026-10-20.md), seção 3 — preencha:

| Linha do relatório | Fonte |
|---|---|
| Linhas 31–34 (`AgentMail — tools anunciadas`, etc.) | passo 3.1.1 + 6 |
| Linha 39–42 (`IDs das imagens`) | **D1: §2 foi cancelado** — preencher com os IDs do inventário real + `docker image inspect … --format '{{.Id}}'` (mesmos valores de [TEST-GUIDE.md:L1830-L1833](file:///../../../../TEST-GUIDE.md#L1830)) |
| Linha 47–48 (Transição G→L e L→G) | passos 5.2 e 5.3 |
| Linha 49 (Exclusões tipadas) | **`N/A — cancelado por D1`** (§7 não executada) |
| Linha 50 (chamadas seguras) | **3 de 4** — `notes_get_status` registrada como `blocked-by-issue-0017` (D6, ver §6); resultados `success` para `mail_get_status`, `khan_get_status`, `research_quick_search` |
| Linha 51 (Resultado final) | **aprovado-com-ressalvas** (gate W.b sai de 4/4 para 3/4 em razão de D6; correção registrada em [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md), fora do escopo de F3.0.1) |

Atualize também o `data UTC` do relatório para a data real do ensaio.

> **Ajustes adicionais de D1/D2 no relatório:**
>
> - Registrar que Khan Calendar passou a `network: none` com workspace
>   sintético **gravável** (D2 + D4) e que a configuração anterior era
>   `bridge` com host path real gravável — é uma **mudança de segurança
>   efetiva** no inventário de produção, não apenas evidência de smoke.
>   A mudança é segura por construção: destino novo/vazio, `0700`,
>   `network: none`, descartável; o path antigo
>   `~/.local/share/positronic-test-mcp/khan-calendar` (com `khal.conf`
>   real) deixa de ser alcançado.
> - Registrar que a §2 (`install`) não ocorreu: os 4 servidores foram
>   **reconfigurados in-place**, com `revision` incremento a partir de
>   14/8/14/17.
> - Registrar que a §7 (`delete`) não ocorreu e que **não existe snapshot
>   pré-smoke** do inventário.
> - **D6 (2026-10-20):** registrar que `notes_get_status` foi declarada
>   **fora do escopo deste smoke** porque o container do `notes` falha em
>   permanecer ativo — o entrypoint da imagem aborta antes do handshake
>   MCP com `the configured vault path is not readable and writable by
>   the container user`; investigar e corrigir é trabalho da
>   [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md),
>   não de F3.0.1. O gate W.b da §6 termina em **3/4** chamadas seguras
>   confirmadas; o desvio deve aparecer tanto no relatório de F3.0.1
>   quanto no `POSITRONIC_ISSUE_0017_2026-10-20.md` para manter o vínculo.

---

## 10. Critérios de parada e escalonamento

| Sintoma | Ação |
|---|---|
| TUI mostra `(409)` durante a transição | Pare. Não repita. Reportar `[scope-conflict]` no relatório — exige nova autorização. |
| `audit.call_denied` para uma das 4 tools seguras | A allowlist não foi conferida; volte ao passo 3 e refaça com review registrada. |
| `image-missing` após install | Cancelar install; reverificar `docker image ls localhost:5000/percival/...`. |
| Servers remanescentes após delete | Listar `[id1, id2, …]` e explicar por que ficaram. Não usar `mutate("delete", …)` à força fora da TUI. |
| `refreshKey` **não** muda entre G e L | Reportar `[refresh-not-observed]`. Pode indicar servidor Positronic reiniciado indevidamente — exige verificação. |

---

## 11. Após concluir

1. Encerrar a sessão TUI com `Ctrl+C` (a sessão Positronic permanece; `Ctrl+Shift+M` reabre).
2. ~~Confirmar que nenhum container leftover das 4 imagens permanece~~ → **D1: verificar em vez de exigir.** Não execute `docker rm` nem recicle containers. Reporte o estado:
   ```bash
   docker ps --filter name=positronic-mcp --format '{{.Names}}\t{{.Status}}'
   ```
   Como não houve `delete` (D1), os containers dos 4 servidores **permanecem rodando** — esse é o resultado esperado. Registre apenas como **evidência de que nada foi destruído**, junto com o timestamp. Os 6 diretórios em `~/.positronic/mcp/executions/` com `state: "acquired"` (todos do mesmo `pid`/`boot`) são o estado autoritativo de ownership (Issue 0015) e **não** devem ser limpos à mão.
3. Atualizar o cabeçalho do relatório substituindo "stub" pelo resultado real (`aprovado`, etc.), e registrar `Exclusões tipadas` como `N/A — cancelado por D1`.
4. Fornecer o relatório preenchido ao agente na conversa para as próximas etapas (F3.0.3).

> **⚠️ STOP AND INFORM antes de encerrar (D1).** Como o percurso
> reconfigurou 4 MCPs de produção e **não há snapshot pré-smoke**, o
> operador precisa decidir conscientemente o estado final de cada servidor.
> Antes do `Ctrl+C`, reportar o inventário resultante
> (`cat ~/.positronic/mcp/registry.json`) e aguardar confirmação de que
> o estado final é aceitável. O agente **não** deve encerrar a TUI por
> conta própria.

---

**Esse roteiro é a parte 1/2 do F3.0.1.** A parte 2 (a execução da
fixture agent-driven `bun tests/integration/mcp-local-image-smoke/run-f3-0-1.ts`)
será rodada pelo agente quando autorizado; o output entra na seção 2
do mesmo relatório.

---

## 12. Fechamento do runbook (2026-10-20, atualizado 2026-10-21 UTC)

**Status final: aprovado (gate W.b 4 de 4).** D6 foi convertido em
desvio histórico pela resolução da
[Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md)
em 2026-10-21 UTC.

- **Gate W.b — chamadas seguras (estado atual):**
  - ✅ `mail_get_status` (agentmail), `khan_get_status` (khan-calendar),
    `research_quick_search` (deep-research) — **3 de 4** confirmadas
    em 2026-10-20 (no dia do smoke).
  - ✅ `notes_get_status` — **confirmada em 2026-10-21 UTC**, audit
    `experimental.positronic.mcp.server.call id=notes tool=notes_get_status
    result=succeeded` (release
    `0.1.0-native.2546acbe5ea7.dirty.dbc585d12abf`).
  - **Gate W.b total: 4 de 4 aprovado.**

- **Inventário pós-smoke (D1):** 6 servidores permanecem em
  `scope: global, activated: true`. Não houve `delete` (§7 cancelada
  por D1) e **não há snapshot pré-smoke** para rollback. Containers
  ativos: **6 de 6** desde a remediação do `notes` (vault com ACL
  restrita para UID 65532, preservando owner/conteúdo/operador UID 1000).
  Mudança de segurança efetiva: Khan Calendar trocou `network: bridge`
  por `network: none` + workspace sintético (D2/D4).

- **Auditoria:** janela 2026-10-20T17:00Z → 2026-10-21T00:11Z, com
  adições da remediação (containers `notes` attempted/failed/succeeded
  e a chamada segura). Arquivo privado:
  `~/.positronic-reports/f3-0-1-mcp-audit-20261020T230300Z.sanitized.jsonl`
  (modo `0600`). Paths de host redatados; **não** anexar ao relatório
  público. O relatório público está atualizado para refletir o gate
  W.b final (4/4 aprovado) em
  [`docs/reports/POSITRONIC_F3_MCP_SMOKE_2026-10-20.md`](../reports/POSITRONIC_F3_MCP_SMOKE_2026-10-20.md),
  §3 e §4, com `status: aprovado`.

- **Pendência que sobrevive:** defeito secundário
  `RestartPreventExitStatus=78` do serviço `positronic-broker-native.service`,
  registrado pela própria
  [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md)
  (follow-up operacional fora do escopo de F3.0.1).

> **STOP AND INFORM.** O `Ctrl+C` da TUI foi aplicado pelo operador
> em 2026-10-20. Antes de qualquer novo percurso MCP, conferir o
> inventário atual (`cat ~/.positronic/mcp/registry.json`) e aplicar
> `docker ps --filter name=positronic-mcp` para confirmar que os 5
> containers persistidos correspondem ao estado autoritativo.

