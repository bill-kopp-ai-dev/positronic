# ADR 0004-bis — MCP Docker Catalog (Superseded ADR 0004)

- **Status:** Accepted (F4) — Supersedes [ADR 0004](./0004-mcp-docker-direct.md)
- **Date:** 2026-09-29
- **Phase:** F4
- **Deciders:** operador + agente
- **Supersedes:** [ADR 0004](./0004-mcp-docker-direct.md) (Aceito em F0)
- **Companions:** [ADR 0005](./0005-project-organization.md), [ADR 0006](./0006-permissive-default.md) §5

## Context

Em F0 (set/2026), o ADR 0004 decidiu construir broker próprio (`ContainerBroker` em `packages/positronic-mcp-docker/src/broker.ts`) com três argumentos principais:

1. **Tamanho mínimo de código auditável** — não dependência de runtime externo
2. **Não dependência de Docker Desktop** — rootless-friendly, qualquer Docker host
3. **Controle total sobre digest pinning e secrets** — sem lacunas de segurança desconhecidas

A implementação em F2.1 entregou 10 capabilities operator-only, validação rigorosa de manifest, digest pin obrigatório, label Docker de ownership, lock de ativação e integração com o upstream MCP via `activeConfigs`. Auditoria em F3 mostrou que o broker funciona, mas:

- Reimplementa ciclo de container que `docker` CLI já faz
- Reimplementa gestão de secrets que Docker Desktop (4.43+) já faz no keyring do VM
- Não tem build provenance / SBOM assinados para servidores do catálogo
- Sem OAuth flow integrado
- Sem custom catalogs via OCI registry

Em mar/2026 (tag v0.40.0), a Docker publicou [`docker/mcp-gateway`](https://github.com/docker/mcp-gateway) — o CLI Go que implementa o **MCP Gateway** com 300+ servidores verificados no [Docker MCP Catalog](https://hub.docker.com/mcp), Custom Catalogs via OCI registry, profiles nomeados compartilháveis, OAuth flow completo, build provenance + SBOM assinados, e verificação de assinaturas via `--verify-signatures`. Em set/2026 (Docker Desktop 4.62+) o conjunto é Beta GA, com adoção crescente em Claude Code, Cursor, OpenCode e Zed.

**Argumentos que mudaram:**

1. **Tamanho de código auditável.** Manter broker próprio exigiu 326 linhas em `broker.ts` + 188 linhas em `schema.ts` + 248 linhas em `store.ts` + 5 testes. A camada `docker mcp` cobre **mais** com 1.6k stars e releases quinzenais — não menos auditável, **mais** battle-tested.
2. **Não dependência de Docker Desktop.** Verdade ainda hoje — porém o instalador standalone em `~/.docker/cli-plugins/docker-mcp` (Linux/macOS) e no PATH do Windows elimina essa dependência para servidores headless. Trade-off aceitável: o operador aceita instalar Docker CLI plugin em vez de rodar broker próprio.
3. **Digest pinning e secrets.** Docker CLI exige imagens com digest (não tag mutável) em catalog entries, e Docker Desktop armazena secrets no keyring do VM (4.43+) — **mais seguro** que nosso bloqueio rudimentar (que rejeitava secrets sem resolver implementado).

## Decision

Substituir o broker próprio por uma **camada fina** sobre `docker mcp` que mantém as garantias que construímos:

1. **Substrate: `docker mcp` CLI** (`Bun.spawn(["docker", "mcp", ...])`). Wrapper Positronic chama o CLI Docker — não importa o binário Go diretamente. Single point of integration, fácil mock em testes.
2. **Wrapper de segurança preservado** — `validateManifest` (digest pin obrigatório), label Docker `positronic.mcp` em todos containers, flock-based activation, audit log extendido em `$POSITRONIC_HOME/logs/audit.jsonl`.
3. **Custom Catalog privado obrigatório** — repo `positronic-mcp-catalog` em registry OCI do operador (`ghcr.io/bill-kopp-ai-dev/positronic-mcp-catalog`). Catálogo público Docker é opt-in por profile, não default.
4. **Global vs Local** (refina ADR 0005 §3) — profiles globais em `$POSITRONIC_HOME/mcp/profiles/`, profiles per-project em `<projectPath>/.positronic/mcp/profiles/`. Activation em `<projectPath>/.positronic/mcp.json` aponta para ambos.
5. **Agent invocation é opt-in** (modifica ADR 0006 §5) — `mcp.invoke` é agent-allowed **somente** se origem do servidor está em `policy.mcp.trustedCatalogs` (default `[]`). Sem entrada = zero invocação pelo LLM. Operator-only capabilities (activate/deactivate, run, etc.) permanecem.

## Consequências da substituição

**Positivas**

- Acesso imediato a 300+ servidores verificados Docker-built com build provenance + SBOM assinados
- OAuth flow integrado, secrets no keyring do VM (mais seguro que bloqueio rudimentar)
- Custom Catalogs via OCI registry (push/pull/curate/tag), versionamento Git-friendly
- Profiles compartilháveis via OCI (`docker mcp profile push/pull`)
- Build provenance verificável em runtime (`docker mcp gateway run --verify-signatures`)
- Manutenção deixa de ser nossa — Docker cuida de breaking changes, novos transports (SSE/streaming HTTP), OAuth providers

**Negativas**

- **Docker Desktop 4.62+ como dependência** (ou `docker-mcp` standalone em `~/.docker/cli-plugins/`)
- Migração F2.1 → F4 obrigatória — script `migrate-mcp-docker.ts` automatiza
- Beta da `docker mcp` — API pode mudar entre versões; pin em versão fixa + camada `catalog.ts` isola forma
- Catálogo público Docker é superfície de ataque se mal-curado — mitigated por trustedCatalogs gate

**Risco operacional**

- Custom Catalog privado vira ponto único de falha se mal-curado — mitigated por CI workflow que valida schema + digest
- Operator pode esquecer de setar trustedCatalogs e ficar sem invocação pelo LLM — mitigated por onboarding guide + warning na CLI

## Alternativas consideradas

- **Manter broker próprio (status quo F2.1)** — rejeitado: reimplementa o que Docker CLI já faz, sem ganho claro
- **Wrapper minimal que só expõe `docker mcp` direto sem policy wrapper** — rejeitado: perde audit log, digest pin validation, trustedCatalogs gate
- **Usar MCP Inspector TUI / cc-switch-tui** — rejeitado: não cobrem gestão de catálogos, frameworks diferentes do nosso Solid
- **IBM MCP Context Forge** — rejeitado: self-hosted Python gateway, adiciona dependência operacional sem ganho vs Docker CLI mantido pelo vendor

## Implementation

Ver [Plano F5 — MCP Catalog Refactor](../plans/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) §Entregas F5.1–F5.12.

## References

- [ADR 0004](./0004-mcp-docker-direct.md) — Superseded
- [ADR 0005](./0005-project-organization.md) — Global vs Local refinamento
- [ADR 0006](./0006-permissive-default.md) — operator-only list modificada
- [Docker MCP Catalog and Toolkit](https://docs.docker.com/ai/mcp-catalog-and-toolkit/)
- [docker/mcp-gateway](https://github.com/docker/mcp-gateway)
- [docker/mcp-registry](https://github.com/docker/mcp-registry)