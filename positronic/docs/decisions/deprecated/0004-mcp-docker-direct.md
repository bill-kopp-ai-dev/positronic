# ADR 0004 — MCP Docker via direct docker run (no Docker MCP Gateway)

> **Status atual.** Esta decisão inicial foi substituída por 0004-bis e depois por [0004-ter](.././0004-ter-mcp-local-broker.md). A [ADR 0057](.././0057-native-agent-runtime.md) define o agente nativo. O lifecycle MCP gerenciado permanece em Docker e o acesso geral ao Engine segue a ADR 0055.

- **Status:** Superseded historicamente por 0004-bis e 0004-ter
- **Date:** 2026-09-18
- **Phase:** F0
- **Deciders:** operador + agente
- **Companions:** [ADR 0001](.././0001-fork-strategy.md), positronic-dev [ADR 0032](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0032-container-broker-mcp-gateway.md) (referência divergente)

## Context

MCP servers devem rodar isolados em containers Docker. Existem dois caminhos arquiteturais:

1. **Docker MCP Gateway** (escolha do positronic-dev, ADR 0032) — gateway intermediário que gerencia containers e expõe `stdio` único
2. **Wrapper próprio + `docker run` direto** — broker dentro do nosso `@positronic/mcp-docker` que invoca docker CLI

**positronic-dev optou por Gateway**:
- Reusa infra Docker oficial
- Resource limits, network policies vêm prontos
- Profile system built-in
- Menos código para escrever

**Alternativa-positronic decide diferente**: `docker run` direto via broker próprio.

## Decision

### 1. ADOPT direct `docker run` via internal Container Broker

`@positronic/mcp-docker` contém um Container Broker que:
- É o **único caminho** no sistema que invoca `docker run` / `docker stop` / `docker rm`
- Lê manifests JSON com `runtime.type: "container", runtime.image: "..."`
- Gerencia lifecycle: pull → start → healthcheck → tracking → stop → cleanup
- Expõe `stdio` ao MCP client (igual ao Gateway faria)
- **NÃO expõe** Docker socket ao LLM — capabilities passam pelo broker

### 2. Por que NÃO usar Docker MCP Gateway

| Aspecto | Docker MCP Gateway | Nosso wrapper |
|---|---|---|
| Dep externa | sim (Docker Desktop Toolkit + Gateway) | nenhuma |
| Install complexity | média (Toolkit + catalog + profiles) | baixa (só Docker engine) |
| Config syntax | profiles YAML | JSON simples |
| Custom images | precisa estar no catalog | qualquer registry |
| Networking | políticas do Gateway | policies do nosso broker |
| Resource limits | via Gateway | via nosso broker |
| Compatibilidade | só Docker Desktop | qualquer Docker host (rootless OK) |

**Razões principais:**
1. **Menos dependência externa** — não precisamos de Docker Desktop Toolkit, só Docker engine
2. **Mais simples de auditar** — nosso broker é nosso código, podemos ler e modificar
3. **Rootless-friendly** — Docker MCP Gateway assume Docker Desktop; rootless setup tem caveats
4. **Schema JSON próprio** — mais alinhado com positronic-dev ADR 0032 §"Declarative manifest" sem o profile layer
5. **Catalog próprio** — escrevemos nosso registry em `$POSITRONIC_HOME/mcp/registry.json` (não dependemos do Docker Hub MCP namespace)

### 3. Manifest schema

```ts
interface McpManifest {
  id: string                       // "github"
  version: string                  // "1.0.0"
  displayName: string
  description: string
  runtime: {
    type: "container"              // só container por enquanto
    image: string                  // "mcp/github@sha256:..." (digest obrigatório)
  }
  transport: "stdio" | "http"      // só stdio inicialmente
  scope: "global" | "project"      // registry ou per-project
  mounts?: Array<{                 // bind mounts permitidos
    source: string
    target: string
    readonly?: boolean
  }>
  network?: "host" | "bridge" | "none"   // default "bridge"
  secrets?: Array<{               // refs, não valores
    secretRef: string             // "github.default"
    envName: string               // "GITHUB_TOKEN"
  }>
  capabilities?: string[]         // capability hints
}
```

Digest pinning **obrigatório** — sem `latest` em imagens de MCP. (Mesmo rigor do positronic-dev ADR 0032 §2.)

### 4. Container Broker contract

```ts
interface ContainerBroker {
  pull(manifest: McpManifest): Effect<{ imageId: string }>
  start(manifest: McpManifest, opts: StartOpts): Effect<{
    containerId: string
    stdio: { input: Writable, output: Readable }
  }>
  stop(containerId: string): Effect<void>
  logs(containerId: string, opts: LogsOpts): Effect<Stream<string>>
  list(): Effect<ContainerInfo[]>
  inspect(containerId: string): Effect<ContainerInfo>
}
```

Internamente usa `@opencode-ai/containers` (já existe no upstream) OU Dockerode. Único caller: nosso `@positronic/mcp-docker`.

### 5. Per-project activation

```jsonc
// <projectPath>/.positronic/mcp.json
{
  "active": ["github", "postgres"],
  "profiles": {
    "github": { "secrets": ["github.default"] }
  }
}
```

- Tool descriptions dos MCPs ativos **só são injetadas** no system context do projeto
- MCPs inativos ficam no registry mas não poluem a janela de contexto
- Switch via `mcp activate / deactivate` capability

### 6. Capability surface (registradas no broker)

- `mcp.list` — lista todos os manifests (operator-only)
- `mcp.inspect` — vê status + tools (operator-only)
- `mcp.search_capabilities` — busca por capability hint (operator-only)
- `mcp.activate` — ativa em um projeto (operator-only)
- `mcp.deactivate` — desativa (operator-only)
- `docker.list` — lista containers ativos (operator-only)
- `docker.logs` — logs de container (operator-only)
- `docker.pull` — pull de imagem (operator-only)

**Todas operator-only** — o agente **nunca** invoca diretamente. Operator decide via UI/CLI/slash.

### 7. Registry global vs per-project

| Local | Conteúdo |
|---|---|
| `$POSITRONIC_HOME/mcp/registry.json` | todos os manifests disponíveis (catalog) |
| `<projectPath>/.positronic/mcp.json` | quais MCPs estão ativos nesse projeto |

Broker lê registry, valida activation contra registry, inicia container, expõe stdio.

## Consequences

**Positivas**
- Zero dependência de Docker Desktop Toolkit / Gateway
- Schema JSON próprio + auditável
- Compatível com rootless Docker
- Tool descriptions filtradas por projeto

**Negativas**
- Mais código para escrever (~200-400 linhas para broker + manifests)
- Não reusa features do Gateway (catalog curation, profiles cross-cutting)
- Resource limits, network policies — escrevemos do zero

**Risco operacional**
- Se bug no broker vazar socket → LLM acessa Docker sem controle
- Mitigação: broker roda no mesmo processo do `opencode serve`, sem expor socket; capabilities todas operator-only; testes de segurança antes de F2.1

## Alternatives Considered

- **Docker MCP Gateway** (positronic-dev) — rejeitado: dependência externa + assume Docker Desktop
- **Podman + podman-compose** — considerado: mais secure por default; rejeitado para F0 por fricção; re-avaliado em F3
- **Firecracker / microVMs** — over-engineering para F0
- **Containerd direto (sem Docker CLI)** — mais baixo nível; rejeitado por complexidade

## References

- positronic-dev [ADR 0032](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0032-container-broker-mcp-gateway.md) — divergimos
- positronic-dev [ADR 0033](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0033-mcp-runtime-fidelity.md) — MCP runtime fidelity (referência)
- positronic-dev `docs/architecture/POSITRONIC_PROJECT_REFERENCE_v2.0.md` §14 MCP and Container Runtime — modelo de domínio preservado
- OpenCode upstream `packages/containers/` — código de container que podemos reusar
- [Docker MCP Catalog](https://docs.docker.com/ai/mcp-catalog-and-toolkit/catalog/) — referência para schemas de MCP, mas registry próprio
