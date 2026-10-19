# Auditoria do exemplo OpenCode — F3.P / P1.4

Data: 2026-10-19. Fontes: superprojeto `965f96a7b193611cd341754bc61052820c0fa0a8`,
fork `83ac953e4599944b195feb43cb4f57d80467eb8f`. Inspeção estática;
o exemplo e o runtime não foram alterados nem executados nesta etapa.
P3.4 está absorvido por P1.4.

## Resultado por campo do JSONC

| Campo/comentário atual | Leitor ou situação observada | Ação definida para F3.A |
|---|---|---|
| `$schema` | Config upstream | Preservar referência; o schema público upstream pode não descrever extensões locais |
| `permission.*` (edit/bash/webfetch/websearch/task/external_directory/doom_loop) | Schema permission upstream e carregamento de config | Preservar regras explícitas; `ask` nos dois últimos não representa policy Positronic persistida |
| `experimental.positronic.enabled` e comentário de ativação | `PositronicExperimental` aceita JSON adicional, sem leitor de ativação encontrado | Remover campo e afirmação de que todos os packages leem esse bloco |
| `home`, `projects_root` | Sem leitores; `positronic-projects/src/paths.ts` resolve env/HOME e acrescenta `Projects` | Remover campos; documentar `POSITRONIC_HOME`/`POSITRONIC_PROJECTS` fora do JSONC |
| `trust_default` | Sem leitor; policy persistida governa Journal/Memory | Remover; seed de `policy.json` permissiva apenas se ausente, sem bypass de deny |
| `mcp_docker_broker.registry_path/default_network/require_digest_pinning` | Sem leitores dessas opções; `mcp-docker/src/paths.ts` e managed/broker v2 são a autoridade | Remover bloco ilustrativo; inventário/perfis/ativação têm fluxo próprio |
| `memory.backend` | `MemoryRuntime.layer` lê config global estrita; `GlobalStorage` escolhe Graphify/SQLite | Preservar `graphify`; corrigir comentário que diz ser ignorado; SQLite é escolha explícita, sem failover |
| `memory.graphify_endpoint` | Aceito pelo schema, sem leitor no adapter global atual | Remover; não prometer servidor Graphify HTTP obrigatório |
| `memory.graphify_max_contexts` | `resolveConfig` valida e resolve valor; input tem precedência sobre env; adapter global não usa pool de contextos por projeto | Retirar do exemplo mínimo; documentar compatibilidade, sem prometer efeito no grafo global ou precedência env maior |
| `memory.fallback_sqlite_path` | Campo aceito; adapter global usa geração sob HOME, não esse path de fallback | Remover do exemplo; não criar segundo storage nem inferir migração |
| `memory.dream_interval_hours` | Lido em `MemoryRuntime.Settings`; coordenador global usa `GlobalStorage.settings().intervalHours` | Retirar do exemplo mínimo; não anunciar que controla a cadência global |
| `memory.dream.enabled` (não presente no exemplo, mas aceito no schema) | Ativação global vem de `GlobalStorage.settings().dreamEnabled`, default false, mutação CAS | Não usar esse JSONC como ativador; settings CAS são a autoridade |
| `memory.recall.enabled` | `MemoryRuntime.Settings.recall`, lido do global, default false | Explicitar `false` no exemplo revisado |
| `journal.root_path/auto_append_on_completion` | Sem leitores; paths canônicos/OKF e autorização próprios | Remover bloco; não habilitar Journal automaticamente |
| `schedule.root_path/max_concurrent/max_attention_failures` | Sem leitores desses campos no runtime | Remover bloco; não prometer limites configuráveis por essas chaves |
| `goal.default_max_turns/default_max_duration_seconds/default_max_tokens/no_progress_threshold/evidence_required` | Sem leitores dessas chaves; criação de goal tem orçamento e gates próprios | Remover bloco; não fabricar orçamento default por configuração ilustrativa |
| Strings `${VAR:-...}` | `opencode/src/config/variable.ts` substitui `{env:VAR}` e `{file:path}`; não executa expansão shell | Remover strings ilustrativas; somente substituições realmente suportadas quando necessárias |
| Comentário “Default agent build” | Agente upstream; independente do exemplo de storage | Pode permanecer como contexto, sem alegar ativação por campos ignorados |

Busca cobriu fontes `.ts/.tsx` de `packages/`, com conferência dos leitores
em core/config, opencode/config, Memory global, paths e serviços Positronic.
Campo preservado pelo schema JSON não comprova aplicação no runtime.

## Config global efetiva C06

`Config.loadGlobal()` lê, nesta ordem, `config.json`, `opencode.json` e
`opencode.jsonc` em `Global.Path.config`. O launcher define
`XDG_CONFIG_HOME=$POSITRONIC_HOME/runtime/config`; o path efetivo é
`runtime/config/opencode/opencode.jsonc`. `OPENCODE_CONFIG` é mesclado em
`Config.get()` por instância, sem substituir `getGlobalStrict()` usado
por Memory. Portanto, só apontar esse env para o exemplo não configura
Memory global. Preservar todos os arquivos existentes; diagnosticar conflito
ou config inválida, sem escrever configuração corretiva sobre customizações.

Conteúdo mínimo proposto para o artefato F3.A (junto às regras permission
explicitamente preservadas do exemplo e ao bloqueio de upgrade na imagem):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "autoupdate": false,
  "experimental": {
    "positronic": {
      "memory": {
        "backend": "graphify",
        "recall": { "enabled": false }
      }
    }
  }
}
```

`autoupdate: false` deve ser acompanhado dos bloqueios CLI/HTTP de C02/C22;
sozinho não contém todos os caminhos. Dream, Heartbeat, MCP e OKF mantêm
seus gates fora desse exemplo. Não inserir credenciais na imagem/config seed.

## Validação que permanece em F3.A

Em HOME temporário, comprovar schema e carregamento global/instância,
backend selecionado e recall desligado. Exercitar Graphify e SQLite
explicitamente em processo nativo, sem fallback, sem migração de grafos.
Testar config preexistente/inválida, reexecução, seed exclusivo e descoberta
de assets sem checkout. Usar segredos sintéticos para conferir o leitor
real de cada provider; nenhum provider real está autorizado em F3.P.
