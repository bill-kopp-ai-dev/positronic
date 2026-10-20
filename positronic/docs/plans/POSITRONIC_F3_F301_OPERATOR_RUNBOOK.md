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

---

## 0. Pré-condições (antes de tocar na TUI)

| Verificação | Comando/Como confirmar | Estado |
|---|---|---|
| **Docker Engine ativo** | `docker info` retorna JSON sem `ERROR` | ☐ |
| **Imagens locais presentes por ID imutável** | `docker image inspect sha256:<ID-completo> --format '{{.Id}}'` para as quatro imagens; tag/registry documentam procedência, sem pull implícito | ☐ |
| **Mounts de credenciais existentes** | Checar `~/.positronic/mcp` (ou a HOME em uso): ver se há caminhos de vault para Notes | ☐ |
| **Servidor Positronic em `opencode serve`** ativo | `systemctl --user status positronic-broker-native.service` e probe autenticado descrito no [runbook nativo](../native-broker.md); conferir PID, versão e HOME | ☐ |
| **Positronic HOME não bloqueada** por locks stale | `ls ~/.positronic/mcp/registry.lock` (deve estar ausente) | ☐ |

> **Regra geral:** se qualquer pré-condição falhar, **pare e reporte**
> (W.b/F3.0.1 não autoriza efeitos secundários). Não tente destravar
> a HOME ou reciclar containers.

---

## 1. Entrar na rota MCP

Abrir `positronic` conecta por `attach` ao servidor supervisionado da ponte.
Conferir o endpoint `127.0.0.1:4096`, versão e HOME antes do percurso. A senha
Basic auth e o token `mcp/operator.token` são credenciais distintas; usar o
fluxo administrativo existente que envia `x-positronic-operator`, sem tokens
em argv/URL. Fechar a TUI deve preservar o serviço.

Os seis IDs reais já existem na HOME do operador. Para instalar os quatro
IDs deste roteiro, usar uma HOME de ensaio provisionada; não reinstalar por
cima do inventário real. Delete/reinstall na HOME real exige plano de backup
e ação explícita sobre os IDs existentes.


| Passo | Atalho / comando | Confirmação esperada |
|---|---|---|
| Abrir TUI MCP | `Ctrl+Shift+M` (atalho registrado em [`packages/tui/src/config/keybind.ts:234`](file:///../../packages/tui/src/config/keybind.ts#L234)) — ou `/mcp` no prompt | Cabeçalho `MCP` com seções Overview / Installed / Global / Local / Discover |
| (Opcional) Definir projeto atual | `/projects` e selecione o projeto em que as imagens Percival já estão configuradas | Projeto aparece como "Current project" no rodapé |

**Evidência a registrar:**
- Imagem do terminal mostrando as 5 seções (ou transcrição curta: `seções observadas: overview, installed, global, local, discover`).
- Timestamp UTC (capture com `date -u +%FT%TZ`).

---

## 2. Install-local (1× por servidor, para os 4 IDs)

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

---

## 3. Configure (1× por servidor)

A TUI oferece **Configure** ou **Discover tools using these settings**.
Caminho típico: **`MCP actions → Configure`** (ver [`packages/tui/src/feature-plugins/positronic/mcp/manage.tsx:579`](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L579)).

### 3.1 Para cada servidor (AgentMail / Khan / Deep Research / Notes):

| Etapa TUI | Decisão do operador |
|---|---|
| Network | **AgentMail: `bridge`** \| **Notes: `none`** \| **Khan: `none` (F3.0.1 #2)** \| **Deep Research: `bridge`** |
| Mounts | **AgentMail**: mount read-only do host para o vault (não versione o path absoluto!) \| **Khan**: `KHAN_WORKSPACE_DIR` → diretório confinado \| **Deep Research**: nenhum \| **Notes**: vault descartável `~/.positronic-reports/f3-0-1-notes-vault-<UTC>/` |
| Discover tools | Clicar **Discover tools using these settings** (`[space]` ou `return`) |
| **REVISÃO DA ALLOWLIST** antes de ativar | **Veja o quadro abaixo** |
| Save | Sair do editor |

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

Após o Configure, volte ao painel do servidor e selecione **Resolve → Activate** (ou **MCP actions → Activate** se já estiver configurado). A TUI aciona `managed.activate(id, true, revision)` (ver [`packages/tui/src/feature-plugins/positronic/mcp/manage.tsx:870`](file:///../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L870)).

**Confirmação esperada:** o servidor aparece como `◉ Activated` na lista, com `status: ready`.

**Evidência a coletar (1 entrada por servidor):**
```
activate <id>: revision=<n+1>, status=ready, ts=<UTC>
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
| No painel do servidor → **MCP actions → Manage scope → Global → Local** | escolhe esse caminho se a TUI mostrar; senão **Manage allowed projects** + **Apply** |

**Evidência (1 entrada por servidor):**
```
transition <id>: global→local, projectsAllowed=[<chave-projeto>], refreshKey_before=<hash>, refreshKey_after=<hash>, ts=<UTC>
```

### 5.3 Local → Global (L→G)

Repita no sentido inverso (**MCP actions → Change scope → Local → Global**), confirme a transição e digite o `id` do servidor quando a TUI pedir (`confirmationId === id`).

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

**Evidência (1 entrada por servidor):**
```
call <id>.<tool>: arguments={<chave>=<valor>}, outcome=success|denied, ts=<UTC>
```

> **Não cole o payload bruto** se contiver credenciais. Sintetize os
> argumentos (`{query: "..."}` é seguro; um payload IMAP/SMTP **não é**).

---

## 7. Delete tipado (1× por servidor)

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
audit_summary:
  install_started: 4
  install_committed: 4
  activate_started: 4
  activate_committed: 4
  transition_started: 8    # G→L × 4 + L→G × 4
  transition_committed: 8
  call_allowed: 4
  call_succeeded: 4
  delete_started: 4
  delete_committed: 4
```

Anexe o `mcp-audit-<UTC>.jsonl` em
`~/.positronic-reports/` (privado, modo `0700`), **não** no relatório
público.

---

## 9. Preencher o relatório

[`docs/reports/POSITRONIC_F3_MCP_SMOKE_<data>.md`](../reports/POSITRONIC_F3_MCP_SMOKE_2026-10-20.md), seção 3 — preencha:

| Linha do relatório | Fonte |
|---|---|
| Linhas 31–34 (`AgentMail — tools anunciadas`, etc.) | passo 3.1.1 + 6 |
| Linha 39–42 (`IDs das imagens`) | passo 2 + `docker image inspect … --format '{{.Id}}'` |
| Linha 47–48 (Transição G→L e L→G) | passos 5.2 e 5.3 |
| Linha 49 (Exclusões tipadas) | passo 7 |
| Linha 51 (Resultado final) | aprovado / aprovado-com-ressalvas / reprovado |

Atualize também o `data UTC` do relatório para a data real do ensaio.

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
2. Confirmar que **nenhum container leftover** das 4 imagens permanece: `docker ps -a --filter ancestor=localhost:5000/percival/...`.
3. Atualizar o cabeçalho do relatório substituindo "stub" pelo resultado real (`aprovado`, etc.).
4. Fornecer o relatório preenchido ao agente na conversa para as próximas etapas (F3.0.3).

---

**Esse roteiro é a parte 1/2 do F3.0.1.** A parte 2 (a execução da
fixture agent-driven `bun tests/integration/mcp-local-image-smoke/run-f3-0-1.ts`)
será rodada pelo agente quando autorizado; o output entra na seção 2
do mesmo relatório.
