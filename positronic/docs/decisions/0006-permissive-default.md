# ADR 0006 — Permissive default mode

- **Status:** Accepted (F0)
- **Date:** 2026-09-18
- **Phase:** F0
- **Deciders:** operador + agente
- **Companions:** [ADR 0001](./0001-fork-strategy.md), OpenCode upstream `permission` system

## Context

`alternative-positronic` é um OS agent pensado para rodar em máquina dedicada (local, NAS, VPS). Diferente do OpenCode padrão — que visa coding agents com permission gates — nosso deployment modelo assume:

- A máquina é **do agente**
- O operador **confia** no agente (single-operator deployment)
- Pedir permissão a cada ação prejudica tasks longas (`/goal`, cron, autonomous work)
- Permitividade excessiva é recuperável (machine backup + journal completo + audit log)

positronic-dev segue modelo similar: policy `deny > allow > ask > inherit`, com default deny por escopo mas `permission.edit/bash = "allow"` em `opencode.jsonc` para o agente de desenvolvimento.

**Alternativa-positronic vai mais longe**: trust-by-default no nível do projeto.

## Decision

### 1. Default permission profile

`opencode.jsonc` na raiz do nosso fork:

```jsonc
{
  "permission": {
    "edit": "allow",
    "bash": "allow",
    "webfetch": "allow",
    "websearch": "allow",
    "task": "allow",
    "external_directory": "ask"   // ainda pergunta para fora do projeto
  }
}
```

Razão: o operador pode sobrescrever em `.opencode/opencode.jsonc` ou `<projectPath>/.positronic/policy.json` por projeto.

### 2. Per-project `policy.json` (novo)

`<projectPath>/.positronic/policy.json`:

```jsonc
{
  "$schema": "https://positronic.dev/schema/policy.v1.json",
  "schemaVersion": 1,
  "default": "allow",          // "allow" | "ask" | "deny"
  "rules": [
    { "permission": "bash", "pattern": "rm -rf /*", "action": "deny" },
    { "permission": "bash", "pattern": "git push *", "action": "allow" },
    { "permission": "webfetch", "pattern": "*", "action": "allow" }
  ]
}
```

- `default` controla tudo que não tem rule
- Rules em ordem de declaração; **última matching vence** (mesmo do OpenCode upstream)
- Deny sempre prevalece (mesmo que rule depois tenha allow)

### 3. Trust-project flag

```jsonc
// <projectPath>/.positronic/policy.json
{ "trust": "full", "default": "allow" }
```

`trust: "full"` desabilita TODOS os prompts de aprovação dentro daquele projeto. Sem `ask`. Sem `Permission.ask` callback.

Equivalente OpenCode: `--dangerously-skip-permissions` + `--auto`, mas por projeto e persistente.

### 4. Precedência (4 níveis)

```text
global <project <workspace <session
explicit deny > explicit allow > ask > inherit
```

| Nível | Local | Função |
|---|---|---|
| Global | `$POSITRONIC_HOME/policy.json` | baseline para tudo |
| Project | `<projectPath>/.positronic/policy.json` | override específico |
| Workspace | `<projectPath>/.positronic/workspaces/<id>/policy.json` | override por workspace |
| Session | runtime, ephemeral | apenas explicit deny / allow temporário |

### 5. Capabilities que permanecem operator-only

Independente do `trust: "full"`, algumas capabilities **nunca** auto-aprovam:

- `mcp.activate` / `mcp.deactivate` — ativar/desativar MCPs pode mudar contexto drasticamente
- `docker.run` — iniciar containers
- `service.*` — restart serviços do host
- `system.shutdown` — desligar a máquina
- `goal.edit` (mudança de objetivo mid-flight) — operator-only

### 6. Audit log

Toda capability executada vai para `$POSITRONIC_HOME/logs/audit.jsonl`:

```jsonl
{"ts":"2026-09-18T10:00:00Z","level":"info","permission":"bash","pattern":"rm -rf /tmp/foo","action":"allow","projectKey":"...","sessionID":"...","callID":"..."}
```

- Append-only
- Rotação por tamanho (10 MB → `audit.jsonl.1`)
- Retention 30 dias default, configurável
- Não inclui payload (tool args), só metadata

### 7. Por que `default: "allow"` é seguro no nosso modelo

**Premissas:**
1. Single-operator deployment — não há "outros usuários" para proteger
2. Máquina é dedicada — não há risco collateral
3. Journal + audit log = recoverability
4. `git push *` e `rm -rf` ainda podem ser deny via rules
5. Operador pode configurar `trust: "minimal"` se quiser mais cautious

**Quando NÃO usar permissive mode:**
- Deployment multi-tenant
- Máquina compartilhada com outros usuários
- CI/CD environment (não há humano para recoverar de erros)

### 8. Override do operador

Se o operador quiser cautious mode em um projeto específico:

```jsonc
{ "trust": "minimal", "default": "ask" }
```

Ou pode pedir prompts específicos via rules:

```jsonc
{
  "default": "allow",
  "rules": [
    { "permission": "bash", "pattern": "npm publish *", "action": "ask" },
    { "permission": "bash", "pattern": "curl * | bash", "action": "deny" }
  ]
}
```

## Consequences

**Positivas**
- Agent permissivo = tasks longas funcionam (`/goal`, cron)
- Trust-by-default = menos friction em uso diário
- Override per-project disponível para casos cautious
- Audit log preserva recoverability

**Negativas**
- Bug no agent = dano potencial (mitigação: audit log + journal + backup)
- Operador pode esquecer que está em permissive mode
- Diferente do default OpenCode (que é `ask` por default)

**Risco operacional**
- Operador pode confundir `trust: "full"` com `trust: "minimal"`
- Mitigação: indicator visível no TUI (footer mostra `trust: full | minimal | default`)

## Alternatives Considered

- **Default `ask`** (OpenCode upstream) — rejeitado: prejudica tasks longas
- **Default `deny`** — rejeitado: fricção excessiva
- **Permissive só em `/goal`** — considerado: complexa sem ganho claro
- **Whitelist por capability** (positronic-dev tem hierarquia complexa) — simplificamos para 4 níveis + per-project override

## References

- OpenCode upstream `permission` system — base
- positronic-dev `docs/architecture/POSITRONIC_PROJECT_REFERENCE_v2.0.md` §9 Policy, Approval, and Secrets — referência
- positronic-dev `docs/decisions/0017-policy-precedence.md` — `deny > allow > ask > inherit` herdado
- OpenCode flag `--dangerously-skip-permissions` — inspiração para `trust: "full"`
