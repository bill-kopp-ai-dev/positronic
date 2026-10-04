# ADR 0011 — Policy Hierarchy (`@positronic/policy-hierarchy`)

- **Status:** Accepted (F1)
- **Date:** 2026-09-18
- **Phase:** F1.5
- **Deciders:** operador + agente
- **Companions:** ADR 0003 (server mode), ADR 0005 (project organization), ADR 0006 (permissive default), ADR 0007 (projects), ADR 0010 (schedules)

## Context

F1 já introduziu projetos, journal, goals e schedules, mas suas capabilities e
as permissões de tool ainda dependiam apenas do ruleset linear upstream. ADR
0006 define uma cadeia de quatro scopes, `trust: "full"` por projeto e um audit
log append-only. A solução deve preservar o mecanismo de aprovação do OpenCode
em vez de criar um caminho paralelo para tools ou schedules.

## Decision

### Package and policies

`@positronic/policy-hierarchy` vive em
`source/opencode/packages/positronic-policy-hierarchy/`.

```text
$POSITRONIC_HOME/
├── policy.json                                # global
└── logs/audit.jsonl                           # append-only

<project>/.positronic/
├── policy.json                                # project
└── workspaces/<workspaceID>/policy.json       # workspace
```

Os documentos são JSON e aceitam tanto a forma F1.1 existente (`{ "trust":
"full" }`) quanto a forma estendida:

```json
{
  "schemaVersion": 1,
  "trust": "full",
  "default": "allow",
  "rules": [
    { "permission": "bash", "pattern": "rm -rf /*", "action": "deny" },
    { "permission": "bash", "pattern": "git push *", "action": "allow" }
  ]
}
```

`action` aceita `allow | deny | ask | inherit`. `inherit` é exclusivo ao
documento Positronic; rules enviados ao `PermissionV1` upstream continuam
usando o schema nativo `PermissionV1.Rule` (`allow | deny | ask`). Isso mantém
compatibilidade wire e não amplia permissões upstream fora do runtime local.

### Resolution

O serviço avalia global, project, workspace, rules de sessão efêmeras, grants
efêmeros vinculados ao run de um schedule e o ruleset herdado do OpenCode. Para
uma rule, a ordem final é:

```text
explicit deny > explicit allow > explicit ask > inherit
```

Em empate, a source mais específica vence:

```text
inherited < schedule-run < global < project < workspace < session
```

`schedule-run` não é um documento persistido. Só está presente no contexto do
fiber durante o turno agendado e contém grants aprovados para a revisão atual
do schedule. Como a prioridade da ação é avaliada antes da source, um `deny`
explícito em qualquer scope vence um grant `allow`. Grants não são copiados
para regras de projeto ou sessão.

`trust: "full"` converte um resultado `ask` (ou ausência de resultado) em
`allow`; não converte `deny`. `trust: "minimal"` usa `ask` quando nada foi
decidido; `trust: "default"` preserva o fallback upstream (`ask`). Session
rules são apenas `allow` ou `deny`, são em memória e desaparecem no restart.

### Permission integration

`packages/opencode/src/permission/index.ts` chama
`Policy.Service.authorize()` para cada pattern recebido em `Permission.ask`.
O ruleset do agent, do session e aprovações temporárias é passado como a camada
`inherited`, portanto o fluxo normal de `allow`, `deny` e prompts permanece
inalterado. O erro ao ler policy ou registrar audit falha fechado como `deny`:
um estado de policy desconhecido nunca permite executar uma tool.

Este é também o dispatcher que schedules usarão quando F1 expuser triggers em
`opencode serve`: nenhuma execução recebe um bypass de policy.

### Audit

Cada autorização no dispatcher `PermissionV1` produz uma linha JSONL em
`$POSITRONIC_HOME/logs/audit.jsonl`, serializada no processo e aberta em append
mode `0600`. O evento contém timestamp, permission, pattern, decisão, source,
project key, session e call ID quando disponíveis. Payloads de tools não são
gravados e padrões com credenciais URL, bearer tokens ou valores nomeados como
token/secret/password/api key são redigidos. Rotation/retention ficam para F3
(R-Alt-11).

### Implementation boundary

O dispatcher descrito nesta ADR é `PermissionV1`, disponibilizado pelo
`AppLayer` legado. O `opencode serve` atual usa `PermissionV2`, que ainda não
consulta `Policy.Service`. Logo policy/audit não protegem as chamadas V2 até a
integração F1.8; o comportamento fail-closed desta ADR vale apenas para o
caminho V1 já ligado.

## Consequences

- Policies por projeto influenciam permissões reais de tools no caminho V1.
- `trust: "full"` torna automação não-interativa sem neutralizar bloqueios
  explícitos.
- Modificar `policy.json` manualmente é refletido na próxima autorização.
- Falha de I/O do audit reduz disponibilidade, mas preserva a propriedade
  fail-closed.

## Alternatives Considered

- Reimplementar approval fora de `Permission.ask`: rejeitado, pois permitiria
  bypass do fluxo upstream e duplicaria pending approvals.
- Fazer `allow` do session sobrescrever `deny` global: rejeitado pelo requisito
  de precedence de ADR 0006.
- Persistir rules de sessão: rejeitado; a semântica é deliberadamente efêmera.
