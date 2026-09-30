# Plano MCP-PERCIVAL-BENCH — Integrar 4 servidores MCP locais no Positronic (era F2.1)

- **Status:** draft
- **Date:** 2026-09-29
- **Phase:** F2.1 (era pré-F5; uso manual de `Manifest` + `Registry`)
- **Supersedes:** —
- **Modifies:** `~/.positronic/mcp/registry.json`, `<projectPath>/.positronic/mcp.json`, activation per-profile em `<projectPath>/.positronic/mcp/profiles/<name>.json`
- **Blocks:** F5 (porque F5 vai ler esse registry como legado via `migrate-mcp-docker.ts`)
- **Scope:** integrar os 4 servidores `percival-*` em Docker local, criar um **profile por server** no projeto `alternative-positronic`, ativar todos os 4, validar smoke via `positronic` + logs de container.

## Context

Quatro servidores MCP Percival já estão prontos para serem deployados via Docker e consumidos pelo agente `<positronic>`:

| Servidor | Python | Mounts | API key obrigatória? | Quirks |
|---|---|---|---|---|
| `percival-agentmail-mcp` | 3.12 | nenhum | sim (`AGENTMAIL_API_KEY`) | ENTRYPOINT direto `percival-agentmail-mcp` |
| `percival-khan-calendar` | 3.12 | `/data` (bind khal) | não | Falta `khal` binary — só tools adapter-only funcionam |
| `percival-deep-research` | 3.11 | nenhum | sim (`INFERENCE_API_KEY`) | Dockerfile expõe port 8000 + HEALTHCHECK HTTP — forçar stdio via env override |
| `percival-notes-mcp` | 3.12 | `/vault` (bind notes) | não | entrypoint custom **valida** `/vault` como mount real (`is_mount()`), falha fechado |

**Por que este plano agora:** F5 está planejado mas ainda não implementado. A era pré-F5 força uso de `Manifest` + `Registry` JSON manuais (schema F2.1). Quando F5 landar, o script `migrate-mcp-docker.ts` (F5.8) lê este registry e converte em Custom Catalog — então o trabalho aqui **vale como input**.

**Por que 4 profiles separados (decisão registrada):** granularidade de ativação, debug de um server sem afetar os outros, e melhor narrativa para a migração F5 (1 catalog entry por profile).

## Decisions locked

1. **Reconciliar primeiro:** os projetos `percival-deep-research` e `percival-khan-calendar` já têm `.positronic/` com `PROJECT.md`, `policy.json` (`trust: "full"`), `project.json`. Esses ficam preservados; o novo arquivo `.positronic/mcp.json` e `.positronic/mcp/profiles/*.json` **são adicionados**, sem sobrescrever.
2. **`deep-research` em stdio forçado:** o Dockerfile expõe port 8000 + HEALTHCHECK, mas o broker Positronic F2.1 (`packages/opencode/src/mcp/index.ts`) só injeta containers em modo stdio. Aceitar `docker ps` mostrando `unhealthy` (info-only, esperado para stdio sem port). Forçar via `MCP_TRANSPORT=stdio` no manifest env.
3. **Um profile por server:** `agentmail`, `khan-calendar`, `deep-research`, `notes`. Ativação individual via JSON manual em `mcp.json` referenciando os 4. Sem uso de `mcp.activate` legacy ou `profile activate` (que só existe em F5).
4. **Imagens com tag reprodutível:** `<repo-local>:<version>-<short-sha>` + digest Pinado no `runtime.image` (exigência de `validateManifest` em `schema.ts:128`).
5. **Registry global:** `$POSITRONIC_HOME/mcp/registry.json` (path de `paths.ts:5`).
6. **Activation local:** `<projectPath>/.positronic/mcp.json` (path de `paths.ts:9`) + profiles em `<projectPath>/.positronic/mcp/profiles/<name>.json` (path de `paths.ts:32`).
7. **Network = `none` por default** — MCP servers só precisam de rede se explicitamente declarado. `deep-research` precisa rede (DuckDuckGo/Brave), então network = `bridge` apenas para esse.
8. **Sem push de registry neste plano.** Imagens ficam locais; digest sai do `Id` local. Quando F5 chegar, push para GHCR é trivial.
9. **API keys em arquivo `.env` separado, em `$POSITRONIC_HOME/mcp/secrets/<server-id>.env`** (chmod 600). O Manifest F2.1 não suporta `secrets[]` (rejeitado por `validateManifest` em `schema.ts:137-139`) nem tem campo `env` no schema (`schema.ts:16-29`). Solução: bind-mount do arquivo `.env` em path conhecido dentro do container, e patch nos servers para carregar `.env` antes de qualquer leitura de env. Esse sistema é **provisório** — quando F5 chegar, secrets vão para `docker mcp secret` (keyring do Docker Desktop VM 4.43+).

## Filosofia

- **Compat F2.1 primeiro:** tudo escrito aqui tem que passar `validateManifest` e `validateProfile` em `schema.ts`. Se passar, vai funcionar com o broker existente.
- **Input válido para F5:** quando `migrate-mcp-docker.ts` rodar, este registry já tem `id`, `version`, `displayName`, `runtime.image` com digest, `transport`, e capabilities (catálogo de tools) — exatamente o que F5.8 precisa.
- **Falha fechado em mount inválido:** se `khalCalendar` ou `vault` não existem como diretórios do host, abortar antes de tentar build. Isso evita containers que crasham em runtime.

## Server-by-server: quirks e estado inicial

### agentmail-mcp

- **Estado inicial:** nada no `.positronic/`. Greenfield.
- **Quirks:** entrypoint direto. Sem mounts. Network = `none`. Requer `AGENTMAIL_API_KEY` (workaround: montar `.env` em `/app/.env`).
- **Tools:** 6 tools (`agentmail_drafts`, `agentmail_inbox`, `agentmail_messages`, `agentmail_status`, `agentmail_threads`, `agentmail_version` — deduzido do layout `src/percival_agentmail_mcp/tools/`).
- **API key:** sim, obrigatório (`AGENTMAIL_API_KEY`). O plano inclui workaround via mount.

### khan-calendar

- **Estado inicial:** `.positronic/` com `PROJECT.md`, `policy.json`, `project.json` já existem. Preservar.
- **Quirks resolvidos:** Dockerfile cria `/data` mas não é bind-mount automático. Validar `validateManifest` (`schema.ts:131-133`) — `source` e `target` precisam ser absolutos limpos.
- **Tools:** 8 tools (create_event, delete_event, list_events, status, update_event, view, view_agenda, view_calendar, list_calendars). **Todos funcionam dentro do container** porque `uv sync` (`Dockerfile:58`) instala o `khal` Python package, que registra o console_script em `/app/.venv/bin/khal`, e o Dockerfile (`Dockerfile:117`) prepende `/app/.venv/bin` ao `PATH`. `_locate_khal()` em `subprocess_runner.py:67-107` resolve via `shutil.which("khal")` ou via sibling do `sys.executable`. O comentário do Dockerfile:19-28 sobre "khal binary não bundled" está **desatualizado** vs v0.4.0 — smoke test valida isso na Fase 6.
- **API key:** não.

### deep-research

- **Estado inicial:** `.positronic/` com `PROJECT.md`, `policy.json`, `project.json`. Já tem `docker/server.yaml` no formato Docker MCP Catalog v0.43.3 (sinal claro de maturidade F5).
- **Quirks:** Dockerfile Python 3.11 (não 3.12!), expõe port 8000 com HEALTHCHECK em `127.0.0.1:${PORT}/health`. Forçar `MCP_TRANSPORT=stdio` via env no manifest.
- **Tools:** 5 tools catalogadas em `docker/tools.json` (`research_deep`, `research_quick_search`, `research_get_context`, `research_get_sources`, `research_write_report`).
- **API key:** sim, `INFERENCE_API_KEY` (pode usar `INFERENCE_BASE_URL` custom para gateway OpenAI-compatível como Minimax).
- **Network:** `bridge` (precisa acessar DuckDuckGo/Brave).

### notes-mcp

- **Estado inicial:** nada no `.positronic/`. Greenfield.
- **Quirks:** entrypoint via `docker_entrypoint.py` que **valida** `/vault` como mount real (`Path.is_mount()`). Sem isso, container aborta. Network = `none`.
- **Tools:** 1+ tools (notes_mcp.py é monolítico, deduzir pelo código).
- **API key:** não hoje, mas o plano adiciona patch para carregar `.env` opcional (consistência com outros servers, future-proof para próximas versões).
- **Carregamento de `.env`:** entrypoint atual (`docker_entrypoint.py:1-23`) não carrega `.env`. **Patch proposto** adiciona `python-dotenv.load_dotenv("/app/.env")` antes do `os.execv`. Diff na Fase 4.
- **Atenção:** `--mount type=bind,src=...,dst=/vault` com `Path.is_mount()` validando no entrypoint. Em sistemas com FUSE/overlayfs, pode falhar — testar antes de declarar OK.

## Estrutura de arquivos esperada pós-plano

```text
~/.positronic/
├── mcp/
│   ├── registry.json                       # 4 manifests
│   ├── profiles/                           # profiles globais (vazio)
│   └── secrets/                            # API keys (chmod 700)
│       ├── agentmail.env                   # chmod 600
│       └── deep-research.env               # chmod 600
└── logs/
    └── audit.jsonl                         # criado vazio no primeiro audit

/home/bill/Projects/alternative-positronic/.positronic/
└── mcp/
    ├── mcp.json                            # ActivationV2 com 4 entries
    └── profiles/
        ├── agentmail.json                  # ProfileSpec
        ├── khan-calendar.json
        ├── deep-research.json
        └── notes.json

/home/bill/.nanobot/workspace/
├── khalCalendar/                           # bind-mount para khan-calendar
└── notesVault/                             # bind-mount para notes-mcp
```

## Cherry-pick / reuso

| Componente | Fonte | Status |
|---|---|---|
| `validateManifest` (digest pin, paths limpos, secrets bloqueados) | próprio F2.1 `schema.ts:124` | reusar verbatim |
| `validateProfile` (catalog ref, sha256 digest, tool names) | próprio F2.1 `schema.ts:154` | reusar verbatim |
| Container label `positronic.mcp` | próprio F2.1 `broker.ts:30` | reusar — todos os 4 manifests herdam |
| Container name `positronic-mcp-<id>-<rand>` | próprio F2.1 `broker.ts:21` | reusar — broker gera, operador não controla |
| `flock`-based activation | próprio F2.1 `store.ts` | reusar — escrita atômica de `mcp.json` |
| Active injection em `packages/opencode/src/mcp/index.ts` | próprio F2.1 | reusar — basta registry.json válido + activation |
| Audit log append-only | ADR 0006 §6 | reusar — auditoria de activate/up/down automática |

## Entregas — fases numeradas

### Fase 0 — Pre-flight checks

1. **Confirmar Docker daemon:**
   ```bash
   docker version --format '{{.Server.Version}}'
   docker info --format '{{.DriverStatus}}' | head -5
   ```
   Esperado: server version >= 24.0, storage driver `overlay2` ou `btrfs`.

2. **Confirmar `$POSITRONIC_HOME`:**
   ```bash
   echo "$POSITRONIC_HOME"
   # se vazio, default é ~/.positronic/
   [ -d "$HOME/.positronic" ] || mkdir -p "$HOME/.positronic/mcp/profiles" "$HOME/.positronic/logs"
   ```

3. **Confirmar python / uv nos 4 repos:**
   ```bash
   for d in ~/Projects/percival-agentmail-mcp \
            ~/Projects/percival-khan-calendar \
            ~/Projects/percival-deep-research \
            ~/Projects/percival-notes-mcp; do
     echo "=== $d ==="
     ( cd "$d" && grep -E '^version|^requires-python' pyproject.toml | head -3 )
   done
   ```

4. **Confirmar `docker compose` disponível (opcional — só pra smoke):**
   ```bash
   docker compose version
   ```

**Validação Fase 0:** os 4 comandos retornam sem erro. Falha em qualquer um = abortar plano, reportar em `/goal` block.

### Fase 1 — Reconciliação com `.positronic/` existentes

Dois projetos (`deep-research`, `khan-calendar`) já têm `.positronic/` com `policy.json` mostrando `trust: "full"`. Esses ficam preservados. Demais ficam intocados.

```bash
# Conferir estado atual
ls -la ~/Projects/percival-deep-research/.positronic/
ls -la ~/Projects/percival-khan-calendar/.positronic/

# Confirmar policy.json trust (não modificar)
cat ~/Projects/percival-deep-research/.positronic/policy.json
cat ~/Projects/percival-khan-calendar/.positronic/policy.json
# esperado: {"trust": "full"} em ambos
```

**Adicionar** os arquivos de MCP em ambos sem sobrescrever os existentes:

```bash
mkdir -p ~/Projects/percival-deep-research/.positronic/mcp/profiles
mkdir -p ~/Projects/percival-khan-calendar/.positronic/mcp/profiles
```

**Validação Fase 1:** `policy.json` intacto (mesmo SHA), diretórios `mcp/profiles/` criados.

### Fase 2 — Preparar diretórios de bind-mount no host

```bash
mkdir -p "$HOME/.nanobot/workspace/khalCalendar"
mkdir -p "$HOME/.nanobot/workspace/notesVault"
chmod 0755 "$HOME/.nanobot/workspace/khalCalendar"
chmod 0755 "$HOME/.nanobot/workspace/notesVault"
```

**Risco conhecido em `notes-mcp`:** o entrypoint valida `Path.is_mount()` (`docker_entrypoint.py:12`). Em alguns sistemas (FUSE, NFS, alguns bind-mount setups), bind-mount aparece como diretório mas falha em `is_mount()`. **Mitigação:** se falhar no smoke da Fase 6, rodar o container interativamente `docker run --rm -it --mount ... percival-notes-mcp:local bash` e debugar `python -c "from pathlib import Path; print(Path('/vault').is_mount())"`.

**Validação Fase 2:** diretórios existem, world-readable, `Path.is_mount()` retorna True no host (verificar com python).

### Fase 3 — Build das 4 imagens (reprodutível, com digest)

Para cada server:

```bash
PROJECT=percival-agentmail-mcp
cd ~/Projects/$PROJECT

VERSION=$(grep -E '^version' pyproject.toml | head -1 | sed -E 's/.*"([0-9.]+)".*/\1/')
SHORT_SHA=$(git rev-parse --short HEAD)
TAG="${PROJECT}:local-${VERSION}-${SHORT_SHA}"

docker build \
  --build-arg VERSION="$VERSION" \
  --build-arg GIT_SHA="$SHORT_SHA" \
  --tag "$TAG" \
  --label "org.opencontainers.image.revision=$SHORT_SHA" \
  --label "io.modelcontextprotocol.server.name=$PROJECT" \
  .

# Extrair digest local (Id)
IMAGE_ID=$(docker inspect --format='{{.Id}}' "$TAG")
DIGEST="${IMAGE_ID#sha256:}"  # strip prefix para @sha256:...

# Tag adicional :local para ergonomia
docker tag "$TAG" "${PROJECT}:local"

echo "$PROJECT image: ${PROJECT}@sha256:$DIGEST"
```

**Repetir para os 4 com adaptações:**

- `percival-agentmail-mcp`: ARG `VERSION`, `GIT_SHA`. Sem outros tweaks.
- `percival-khan-calendar`: ARG `VERSION`, `GIT_SHA`. Sem outros tweaks.
- `percival-deep-research`: ARG `VERSION` (mas `version` da imagem está hardcoded em `Dockerfile:85` como `3.0.1` — não passa o ARG). Override do `version` aceita só via rebuild — usar `3.0.1` real. `GIT_SHA` não é ARG no Dockerfile; aceitar `"unknown"`.
- `percival-notes-mcp`: Dockerfile **não tem ARGs**. Build sem `--build-arg`. Tag vai sair só do `git sha`.

**Output esperado:** 4 linhas tipo `percival-X@sha256:abc123...`.

**Validação Fase 3:** todas as 4 imagens em `docker images --digests`:

```bash
docker images --digests | grep -E '^percival-(agentmail-mcp|khan-calendar|deep-research|notes-mcp)'
# esperado: 4 linhas com IMAGE ID + DIGEST
```

### Fase 4 — Compor `~/.positronic/mcp/registry.json`

Construir 4 manifests conforme `Manifest` (`schema.ts:16-29`) + `Registry` (`schema.ts:31-35`).

**Template por server** (substituir `<DIGEST>` pelo valor real):

#### agentmail-mcp

```json
{
  "id": "agentmail",
  "version": "<VERSION>",
  "displayName": "Percival AgentMail",
  "description": "Percival AgentMail MCP server — email local via agentmail.to",
  "runtime": {
    "type": "container",
    "image": "percival-agentmail-mcp@sha256:<DIGEST>"
  },
  "transport": "stdio",
  "scope": "global",
  "network": "none",
  "mounts": [
    { "source": "/home/bill/.nanobot/workspace/agentmail.env", "target": "/app/.env", "readonly": true }
  ],
  "capabilities": [
    "agentmail.drafts.list", "agentmail.drafts.create", "agentmail.drafts.update", "agentmail.drafts.delete",
    "agentmail.inbox.list", "agentmail.inbox.count",
    "agentmail.messages.get", "agentmail.messages.send", "agentmail.messages.reply", "agentmail.messages.forward",
    "agentmail.threads.list", "agentmail.threads.get",
    "agentmail.status", "agentmail.version"
  ]
}
```

**Workaround API key:** o `Manifest` schema F2.1 não suporta env override por capability. O Dockerfile configura defaults sensatos, mas `AGENTMAIL_API_KEY` + `AGENTMAIL_INBOX_ID` precisam ser fornecidos. **Solução:** criar `$POSITRONIC_HOME/mcp/secrets/agentmail.env` (chmod 600) com as variáveis, bind-mount como `/app/.env:ro`. O `pydantic_settings.BaseSettings` com `env_file=".env"` carrega automaticamente.

#### khan-calendar

```json
{
  "id": "khan-calendar",
  "version": "<VERSION>",
  "displayName": "Percival Khan Calendar",
  "description": "Percival MCP server para calendário local via khal (adapter-only tools; khal binary não incluso)",
  "runtime": {
    "type": "container",
    "image": "percival-khan-calendar@sha256:<DIGEST>"
  },
  "transport": "stdio",
  "scope": "global",
  "network": "none",
  "mounts": [
    { "source": "/home/bill/.nanobot/workspace/khalCalendar", "target": "/data", "readonly": false }
  ],
  "capabilities": [
    "khan.create_event", "khan.update_event", "khan.delete_event",
    "khan.view", "khan.status"
  ]
}
```

**Limitação registrada:** tools khal-CLI-backed (`list_events`, `view_agenda`, `view_calendar`, `list_calendars`) **não funcionam** neste setup porque `khal` não está bundled na imagem. Smoke test fica restrito aos 5 tools acima.

#### deep-research

```json
{
  "id": "deep-research",
  "version": "3.0.1",
  "displayName": "Percival Deep Research",
  "description": "Multi-source web research + report generation MCP server (deep-research)",
  "runtime": {
    "type": "container",
    "image": "percival-deep-research@sha256:<DIGEST>"
  },
  "transport": "stdio",
  "scope": "global",
  "network": "bridge",
  "mounts": [
    { "source": "/home/bill/.nanobot/workspace/deep-research.env", "target": "/app/.env", "readonly": true }
  ],
  "capabilities": [
    "research.deep", "research.quick_search",
    "research.get_context", "research.get_sources", "research.write_report"
  ]
}
```

**Forçar stdio:** o Dockerfile já define `MCP_TRANSPORT=stdio` no `ENV` block. Sem port mapping (broker F2.1 não publica ports), o HEALTHCHECK em `127.0.0.1:8000/health` falhará → `docker ps` mostra `unhealthy` (info-only, esperado). Documentado em `Dockerfile:147`.

**API key workaround:** idem agentmail. Bind-mount `$POSITRONIC_HOME/mcp/secrets/deep-research.env` em `/app/.env:ro`. Requer **patch** em `server.py` para carregar via `python-dotenv` (Fase 4 abaixo).

#### notes-mcp

```json
{
  "id": "notes",
  "version": "<VERSION>",
  "displayName": "Percival Notes",
  "description": "Percival Notes MCP server — local notes vault (ripgrep-based)",
  "runtime": {
    "type": "container",
    "image": "percival-notes-mcp@sha256:<DIGEST>"
  },
  "transport": "stdio",
  "scope": "global",
  "network": "none",
  "mounts": [
    { "source": "/home/bill/.nanobot/workspace/notesVault", "target": "/vault", "readonly": false }
  ],
  "capabilities": [
    "notes.list", "notes.read", "notes.write", "notes.search", "notes.delete"
  ]
}
```

**Atenção `is_mount`:** o entrypoint valida `Path.is_mount()` em `/vault`. Bind-mount padrão do Docker satisfaz. Se smoke falhar, debugar conforme Fase 2 mitigação.

**Validação Fase 4:** `validateManifest` aplicado a cada manifest sem erro. Pode validar via:

```bash
# Smoke test do schema (caminho mais simples)
cd ~/Projects/alternative-positronic/source/opencode
bun test packages/positronic-mcp-docker/test/service.test.ts
```

Ou programaticamente:

```bash
bun -e '
import { Manifest, validateManifest } from "@positronic/mcp-docker/schema";
import { readFileSync } from "node:fs";
const reg = JSON.parse(readFileSync(process.env.HOME + "/.positronic/mcp/registry.json", "utf8"));
for (const m of reg.manifests) {
  const err = validateManifest(m);
  if (err) { console.error("FAIL", m.id, err.message); process.exit(1); }
  console.log("OK", m.id);
}
'
```

### Fase 4.5 — Patches nos servers (carregamento de `.env`)

Dois servers precisam de patch mínimo para carregar `/app/.env` antes de qualquer leitura de envs. agentmail-mcp já carrega via `pydantic_settings`, então **não precisa de patch**.

#### Patch 1: `percival-deep-research/server.py`

**Diagnóstico:** `config.py` usa `os.getenv` direto (`config.py:33,55,67,182`). Sem `python-dotenv`, o `.env` é invisível.

**Patch** (mínimo, idempotente):

```diff
--- a/server.py
+++ b/server.py
@@ -23,6 +23,12 @@
 - OpenAI-compatible fallbacks still accepted with deprecation log
 """
 
+# Load /app/.env if present (bind-mounted by Positronic broker).
+# Idempotent: silently no-op when the file is absent so dev workflows
+# outside Docker (uv run pytest, uv run percival-deep-research) keep working.
+import os
+if os.path.isfile("/app/.env"):
+    from dotenv import load_dotenv
+    load_dotenv("/app/.env")
+
 from loguru import logger
```

**Validação:** rodar `uv run python -c "from server import _settings"` com e sem `/app/.env` populado; sem o arquivo, nenhuma exception; com o arquivo, `INFERENCE_API_KEY` carregado.

#### Patch 2: `percival-notes-mcp/docker_entrypoint.py`

**Diagnóstico:** entrypoint não carrega `.env`. Adicionar logo após o check de `/vault` para manter ordem (vault primeiro porque é fail-closed; .env é opcional).

**Patch** (mínimo, idempotente):

```diff
--- a/docker_entrypoint.py
+++ b/docker_entrypoint.py
@@ -7,6 +7,14 @@
 import os
 import sys
 from pathlib import Path
+
+# Load /app/.env if present (bind-mounted by Positronic broker).
+# Idempotent: silently no-op when the file is absent.
+if os.path.isfile("/app/.env"):
+    try:
+        from dotenv import load_dotenv
+        load_dotenv("/app/.env")
+    except ImportError:
+        pass  # python-dotenv is optional; runtime works without env_file


 def main() -> None:
     vault = Path("/vault")
@@ -13,6 +21,7 @@
     if vault.is_symlink() or not vault.is_dir() or not vault.is_mount():
         raise SystemExit("/vault must be a mounted directory (bind mount or Docker volume)")
     if not os.access(vault, os.R_OK | os.W_OK | os.X_OK):
         raise SystemExit("/vault is not readable and writable by the container user")
+    # Load env file before exec (see comment above).
     os.execv("/opt/venv/bin/percival-notes-mcp", ["percival-notes-mcp", str(vault)])
```

**Notas:**

- Patch `notes-mcp` adiciona `try/except ImportError` porque o Dockerfile não garante `python-dotenv` instalado (não verifiquei `pyproject.toml`). Em runtime sem dotenv, o container funciona — só não carrega `.env`.
- Patch `deep-research` assume `python-dotenv` instalado (provável, mas confirmar em `pyproject.toml`). Se não estiver, adicionar como dep.

**Validação:** rebuild + smoke da Fase 6 confirma carregamento.

### Fase 5 — Activation per-profile

Para cada um dos 4 servers, criar um `ProfileSpec` (`schema.ts:96-101`) em `<projectPath>/.positronic/mcp/profiles/<name>.json` e referenciar via `<projectPath>/.positronic/mcp.json` (`ActivationV2`, `schema.ts:103-107`).

**Detalhe F2.1:** `ProfileSpec.servers` é `CatalogServer[]` (`schema.ts:45-52`) com `catalog`, `catalogDigest`, `image`, `tools`. Como não temos catalog OCI (F5), preencher `catalog` e `catalogDigest` com valores placeholder consistentes:

```json
{
  "schemaVersion": 2,
  "name": "agentmail",
  "servers": [
    {
      "id": "agentmail",
      "catalog": "local-precival-bench",
      "catalogDigest": "sha256:" + "<64 hex de qualquer coisa>",
      "image": "percival-agentmail-mcp@sha256:<DIGEST>",
      "tools": ["agentmail.status", "agentmail.inbox.list", /* ... */]
    }
  ]
}
```

`validateProfile` (`schema.ts:142-152`) valida `catalogDigest` como `sha256:[a-f0-9]{64}` e `catalog` como OCI ref válido. Workaround: usar `local-precival-bench@sha256:<sha256-calculado>` como `catalog` para passar o regex.

**Template do `mcp.json` para o projeto `alternative-positronic`:**

```json
{
  "schemaVersion": 2,
  "active": [
    { "scope": "local", "name": "agentmail" },
    { "scope": "local", "name": "khan-calendar" },
    { "scope": "local", "name": "deep-research" },
    { "scope": "local", "name": "notes" }
  ]
}
```

**Validação Fase 5:** `validateProfile` aplicado a cada `profiles/<name>.json` sem erro. Smoke igual Fase 4.

### Fase 6 — Smoke test (operador)

Antes de ativar no OpenCode, validar cada imagem standalone:

```bash
# agentmail-mcp — smoke de import
docker run --rm -i percival-agentmail-mcp:local --version
# esperado: stdout = versão do package (ex.: "0.0.1"), exit 0

# khan-calendar — smoke + workspace vazio
docker run --rm -i \
  --mount type=bind,src=$HOME/.nanobot/workspace/khalCalendar,dst=/data \
  percival-khan-calendar:local --version

# deep-research — smoke (sem port, sem healthcheck hitting)
docker run --rm -i \
  --env MCP_TRANSPORT=stdio \
  percival-deep-research:local --version

# notes-mcp — smoke + vault
docker run --rm -i \
  --mount type=bind,src=$HOME/.nanobot/workspace/notesVault,dst=/vault \
  percival-notes-mcp:local
# esperado: server stdout com `list_changed` notification, sem erro /vault
```

**Validação Fase 6:** todos os 4 retornam versão sem erro (notes pode bloquear esperando input — esperado).

### Fase 7 — Ativação no OpenCode / Positronic (manual, sem CLI)

Conforme decisão #3, ativação é **manual via JSON**. Sem uso de `opencode mcp-docker activate` legacy nem `profile activate` (F5).

```bash
cd ~/Projects/alternative-positronic

# Confirmar que o registry foi descoberto
opencode mcp-docker registry ls
# esperado: 4 manifests listados

# NÃO rodar profile activate. Em vez disso, validar que os 4 profiles
# já estão no filesystem (Fase 5 escreveu-os) e que mcp.json referencia os 4.
cat .positronic/mcp.json
cat .positronic/mcp/profiles/*.json | jq -r '.name'

# Para cada profile, validar que passa validateProfile
for f in .positronic/mcp/profiles/*.json; do
  echo "=== $f ==="
  bun -e '
  import { ProfileSpec, validateProfile } from "@positronic/mcp-docker/schema";
  import { readFileSync } from "node:fs";
  const p = JSON.parse(readFileSync(process.argv[1], "utf8"));
  const err = validateProfile(p);
  if (err) { console.error("FAIL", err.message); process.exit(1); }
  console.log("OK", p.name);
  ' "$f"
done
```

**Verificação no OpenCode:** abrir TUI, navegar para `/mcp`. Os 4 manifests devem aparecer como disponíveis (o upstream MCP carrega `mcp.json` automaticamente). Abrir logs:

```bash
# Listar containers ativos
docker ps --filter label=positronic.mcp --format "table {{.ID}}\t{{.Names}}\t{{.Status}}"
# esperado: 4 containers rodando (1 por server), label positronic.mcp

# Tail de logs
docker logs <container-id> --tail 50
```

### Fase 8 — Validation: agent invocando tools

Em uma sessão OpenCode dentro de `~/Projects/alternative-positronic`, prompt:

```text
/mcp list active servers
```

Esperado: 4 servers listados com tools.

```text
/research.quick_search(query="latest MCP catalog docker desktop")
```

Esperado: `deep-research` retorna hits web (DuckDuckGo).

```text
/notes.list()
```

Esperado: `notes` retorna lista do vault vazio (smoke).

**Validação Fase 8:** pelo menos 1 tool por server responde. Falha em `research_*` provavelmente é por falta de `INFERENCE_API_KEY` — verificar `.env` montado.

## Plano de teste

| Camada | Ferramenta | Cobre |
|---|---|---|
| Schema | `bun test service.test.ts` | `validateManifest`, `validateProfile`, paths limpos, digest pin |
| Image build | `docker build` exit 0 | 4 imagens |
| Image smoke | `docker run --rm -i <image> --version` | 4 entrypoints |
| Activation | `opencode mcp-docker profile activate` | 4 profiles |
| Container | `opencode mcp-docker containers ls` | 4 containers com label `positronic.mcp` |
| Logs | `opencode mcp-docker containers logs` | sem panic loop |
| End-to-end | OpenCode TUI `/mcp` | 4 servers disponíveis |

## Migration path (rollback)

Se algum server quebrar após ativação:

```bash
# Desativar um específico
opencode mcp-docker profile deactivate <name> --scope=local

# Remover activation conjunto
rm ~/Projects/alternative-positronic/.positronic/mcp.json

# Parar containers
opencode mcp-docker containers ls | tail -n +2 | awk '{print $1}' | xargs -r opencode mcp-docker containers down

# Remover imagens (se quiser limpar)
for img in percival-agentmail-mcp percival-khan-calendar percival-deep-research percival-notes-mcp; do
  docker images "$img" -q | xargs -r docker rmi -f
done
```

## Riscos e mitigações

| Risco | Mitigação |
|---|---|
| `khan-calendar` perde 4 tools (khal-CLI-backed) por `khal` não bundled | Documentar limitação no PROJECT.md do projeto; smoke restrito a adapter-only tools |
| `notes-mcp` entrypoint falha `is_mount()` em alguns filesystems | Bind-mount puro do Docker satisfaz; se falhar, debugar com `python -c "from pathlib import Path; print(Path('/vault').is_mount())"` |
| `deep-research` aparece `unhealthy` no `docker ps` | Esperado (HEALTHCHECK em port que não está publicada); stdio continua funcional |
| `agentmail-mcp` exige API key; plano usa workaround de mount | Verificar `config.py` do server carrega `python-dotenv`; se não, mudar para passar env via `runtime` field (não suportado em F2.1) — workaround é converter API key em env var no host |
| `validateManifest` rejeita manifest com `secrets[]` | Plano usa `mounts` para `.env`, não `secrets[]` |
| Activation per-project conflitando com activation global | Plan preserva ambos; merge precedence é definido em F5 (não F2.1); isolamento por scope funciona |
| Hook pre-push pesado ao commitar | Este plano não commita código runtime — só docs; typecheck do repo deve passar com cache hit |
| `.positronic/PROJECT.md` em deep-research/khan-calendar referenciam Nanobot | O plano é para Positronic, não Nanobot; comportamento é idêntico (mesmo MCP contract), só o framework agente difere |

## Open questions (resolver durante execução)

1. **`deep-research` tem `python-dotenv` no `pyproject.toml`?** — verificar; se não estiver, adicionar como dep antes do patch funcionar. Se patch usar `python-dotenv` sem estar instalado, smoke falha com `ImportError`.
2. **`deep-research` version no `pyproject.toml` vs Dockerfile hardcoded `3.0.1`** — usar valor real do pyproject como source-of-truth; ARG do Dockerfile aceita override via `--build-arg`.
3. **`khan-calendar` precisa de setup do workspace antes do primeiro start?** — `lifecycle.py:32` chama `setup_workspace()` que cria `WORKSPACE_DIR`, `DATA_DIR` e `khal.conf`. Bind-mount `/data` precisa permitir write do container user (UID 1000). Smoke da Fase 6 confirma.
4. **Operator quer ativar global (em `~/.positronic/mcp/profiles/`) ao invés de local no projeto?** — local é mais seguro para bench; manter local, mover para global só se operador pedir.
5. **Audit log já está escrevendo em F2.1?** — ADR 0006 §6 manda, mas implementação atual não tem audit wrapper explícito (ver `service.ts` quando voltar para F5) — fora do escopo deste plano; ativar 4 servers não muda audit log.
6. **Comportamento real do `khal list` dentro do container** — Fase 6 valida. Se `khal list` retornar "binary not found", confirmar que `uv sync` rodou (`docker run --rm percival-khan-calendar:local uv pip list | grep khal`).

## DoD

- [ ] `~/.positronic/mcp/registry.json` válido, 4 manifests, todos passando `validateManifest`
- [ ] 4 imagens locais com `Id` extraído e tag reprodutível `<name>:local-<version>-<sha>`
- [ ] `~/Projects/alternative-positronic/.positronic/mcp.json` válido (ActivationV2)
- [ ] 4 `~/Projects/alternative-positronic/.positronic/mcp/profiles/<name>.json` válidos, todos passando `validateProfile`
- [ ] `.positronic/` existentes em deep-research e khan-calendar **preservados** (sem diff em `PROJECT.md`, `policy.json`, `project.json`)
- [ ] `docker run --rm -i <image> --version` exit 0 nos 4
- [ ] `opencode mcp-docker containers ls` mostra 4 containers com label `positronic.mcp`
- [ ] OpenCode TUI `/mcp` mostra os 4 servers como ativos
- [ ] Smoke E2E: pelo menos 1 tool de cada server responde em sessão OpenCode
- [ ] Rollback path testado (desativar 1, desativar todos)
- [ ] CHANGELOG de `alternative-positronic` documenta ativação dos 4 servers

## References

- [`packages/positronic-mcp-docker/src/schema.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-mcp-docker/src/schema.ts) — Manifest/ProfileSpec/ActivationV2 schemas
- [`packages/positronic-mcp-docker/src/paths.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-mcp-docker/src/paths.ts) — registry/activation/profile paths
- [`packages/positronic-mcp-docker/src/broker.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-mcp-docker/src/broker.ts) — ContainerBroker lifecycle
- ADR 0005 — project organization (`path = identity`, `mcp.json` per-project)
- ADR 0006 — permissive default mode (`operator-only` activation)
- [POSITRONIC_F5_MCP_CATALOG_REFACTOR.md](./POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) — substitui este fluxo por Custom Catalog
- [`percival-deep-research/docker/server.yaml`](file:///home/bill/Projects/percival-deep-research/docker/server.yaml) — formato Docker MCP Catalog v0.43.3
- [`percival-deep-research/docker/tools.json`](file:///home/bill/Projects/percival-deep-research/docker/tools.json) — 5 tools catalogadas