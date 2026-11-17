# ADR 0004-bis — MCP Docker Catalog (Superseded ADR 0004)

- **Status:** Superseded em 2026-10-01 pela [ADR 0004-ter](../0004-ter-mcp-local-broker.md)
- **Date:** 2026-09-29
- **Phase:** F5
- **Deciders:** operador + agente
- **Supersedes:** [ADR 0004](../0004-mcp-docker-direct.md) (Aceito em F0)
- **Companions:** [ADR 0005](../0005-project-organization.md), [ADR 0006](../0006-permissive-default.md) §5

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

O projeto [`docker/mcp-gateway`](https://github.com/docker/mcp-gateway) fornece o CLI Go que implementa o MCP Gateway, catálogos OCI, profiles nomeados e OAuth. O conjunto de comandos de `docker mcp` está documentado para Docker Desktop 4.62+, enquanto a documentação de profiles exige 4.63+. O plugin standalone requer validação no host. Assinaturas cobrem imagens Docker MCP suportadas, não todo servidor de terceiros ou remoto.

**Argumentos que mudaram:**

1. **Tamanho de código auditável.** O broker próprio reimplementa o ciclo de containers. `docker mcp` fornece as operações de catálogo, profile e Gateway, mas continua exigindo um wrapper auditável para as garantias Positronic.
2. **Não dependência de Docker Desktop.** Verdade ainda hoje — porém o instalador standalone em `~/.docker/cli-plugins/docker-mcp` (Linux/macOS) e no PATH do Windows elimina essa dependência para servidores headless. Trade-off aceitável: o operador aceita instalar Docker CLI plugin em vez de rodar broker próprio.
3. **Digest pinning e secrets.** O Gateway aceita entradas com tags mutáveis e servidores remotos. O Positronic deve validar separadamente o digest do conteúdo do catálogo e o digest da imagem local antes de liberar uma tool ao agente. Credenciais OAuth são estado do Docker e podem ser compartilhadas entre profiles; o profile por projeto não isola contas.

## Decision

Substituir o broker próprio por uma **camada fina** sobre `docker mcp` que mantém as garantias que construímos:

1. **Substrate: `docker mcp` CLI** com argv estruturado, tempo e saída limitados para comandos curtos. O Gateway `stdio` é um processo duradouro separado. O wrapper chama o CLI Docker sem importar o binário Go.
2. **Wrapper de segurança verificável** — `validateManifest` permanece somente para F2.1. A entrada de catálogo tem validador próprio. Não há label customizada, controle individual de containers ou `flock` demonstrados no Gateway; o lock F2.1 usa criação de diretório. Auditoria e verificação de origem devem ser implementadas antes de permitir invocação. No smoke do plugin v0.43.3, `dynamic-tools` adicionou tools internas como `mcp-add`, `mcp-config-set` e `mcp-activate-profile` mesmo quando o profile permitia apenas `duckduckgo.search`. O gate deve excluir essas tools internas da descoberta do agente e não confiar apenas na allowlist Docker.
3. **Catálogo customizado** — o artefato OCI de F3 requer publicação e referência versionada reais antes do E2E. O catálogo público pode ser inspecionado sem ativar servidores para o agente.
4. **Global vs Local** — arquivos em `$POSITRONIC_HOME/mcp/profiles/` e `<projectPath>/.positronic/mcp/profiles/` são especificações Positronic. A composição de ativações v2 gera um profile Docker reservado por projeto; não modificar profiles alheios.
5. **Agent invocation é opt-in** — descoberta e chamada exigem ativação, tool habilitada, origem exata verificável e `policy.mcp.trustedCatalogs` no projeto (default `[]`). A política global pode restringir e workspace/sessão só podem restringir mais. `trust: full` não autoriza mutações MCP ou Desktop.

## Consequências da substituição

**Positivas**

- Acesso a servidores do catálogo Docker sujeito a inspeção e ativação explícita
- OAuth integrado, com credenciais compartilháveis entre profiles no host
- Custom Catalogs via OCI registry (push/pull/curate/tag), versionamento Git-friendly
- Profiles compartilháveis via OCI (`docker mcp profile push/pull`)
- Verificação de assinatura dos servidores Docker que a suportam; imagens de terceiros exigem verificação própria
- Manutenção deixa de ser nossa — Docker cuida de breaking changes, novos transports (SSE/streaming HTTP), OAuth providers

**Negativas**

- Docker Desktop 4.63+ como baseline para profiles, ou plugin `docker-mcp` standalone com comandos comprovados no host; Desktop CLI é opcional
- Migração F2.1 → F5 requer preflight, backups, equivalência de configuração e ação explícita do operador; o script de conversão ainda precisa ser implementado
- Beta da `docker mcp` — API pode mudar entre versões; versão fixa e teste de contrato são necessários antes da reconciliação
- Catálogo público Docker requer inspeção de servidor e opt-in por projeto antes de qualquer tool agent-allowed

**Risco operacional**

- Custom Catalog privado vira ponto único de falha se mal-curado — mitigated por CI workflow que valida schema + digest
- Operator pode esquecer de setar trustedCatalogs e ficar sem invocação pelo LLM — mitigated por onboarding guide + warning na CLI

## Alternativas consideradas

- **Manter broker próprio (status quo F2.1)** — rejeitado: reimplementa o que Docker CLI já faz, sem ganho claro
- **Wrapper minimal que só expõe `docker mcp` direto sem policy wrapper** — rejeitado: perde audit log, digest pin validation, trustedCatalogs gate
- **Usar MCP Inspector TUI / cc-switch-tui** — rejeitado: não cobrem gestão de catálogos, frameworks diferentes do nosso Solid
- **IBM MCP Context Forge** — rejeitado: self-hosted Python gateway, adiciona dependência operacional sem ganho vs Docker CLI mantido pelo vendor

## Implementation

Ver [Plano F5 — MCP Catalog Refactor](../../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) §Entregas F5.0–F5.6. O Gateway usa `docker mcp gateway run --profile <id>` por `stdio`; a configuração MCP do usuário prevalece em colisões. Nenhum `docker mcp tools call` direto recebe as garantias do gate Positronic.

## References

- [ADR 0004](../0004-mcp-docker-direct.md) — Superseded
- [ADR 0005](../0005-project-organization.md) — Global vs Local refinamento
- [ADR 0006](../0006-permissive-default.md) — operator-only list modificada
- [Docker MCP Catalog and Toolkit](https://docs.docker.com/ai/mcp-catalog-and-toolkit/)
- [docker/mcp-gateway](https://github.com/docker/mcp-gateway)
- [docker/mcp-registry](https://github.com/docker/mcp-registry)
