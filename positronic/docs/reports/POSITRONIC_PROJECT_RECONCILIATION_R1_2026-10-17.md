# R1 — Reconciliação de projetos com upstream

- **Data:** 2026-10-17
- **Resultado:** concluída, contrato ratificado explicitamente pelo operador.
- **Plano:** [R1 do plano residual](../plans/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r1-reconciliação-com-projectservice-upstream).
- **Decisão:** [ADR 0007 §6](../decisions/0007-projects-registry.md#6-active-project-tracking).
- **Bases locais:** superproject `e747f28d63934d0bac0d45e7330c13599b5fe85c`;
  fork `b546cec07e8bb1cbfdc117be5397d16ee8412848`. A implementação deste
  relatório está no diff de trabalho posterior a essas bases.

## Contrato entregue

A seleção efetiva do contexto segue
`sessão > OPENCODE_PROJECT válido > estado persistido válido > nada`.
Sessão no diretório global `POSITRONIC_HOME`, inclusive alias de seu
caminho real, e escopo global explícito selecionam nenhum projeto.
Env inválido gera aviso sem valor bruto e permite tentar `state.json`.

`RegistryImpl.withSession(placement, effect)` vincula um snapshot a uma
`Context.Reference` Effect indexada pela instância do registry. Durante a
execução, `opened()`/`restore()` e os indicadores de `info()`/`isOpen()`/
`list()` refletem esse snapshot. Outras sessões, restaurações e trocas
explícitas do operador não o substituem. Chamadas aninhadas sem placement
novo preservam a seleção; escopo global explícito pode substituí-la localmente.

Sessão/env não escrevem sua escolha em `state.json`. O Map global do
operador e a persistência por `open()`/`close()` continuam separados;
`restore()` fora da seleção de sessão mantém seu comportamento anterior,
inclusive limpeza de estado inválido. Leituras de contexto tratam estado
inválido como ausência, sem limpar o arquivo. Nenhum schema foi alterado.

## Integração e identidade

| Ponto | Comportamento |
|---|---|
| `positronic-projects/src/registry.ts` | Política de precedência, validação e snapshot local à execução Effect |
| `opencode/src/positronic/project-context.ts` | Reusa `ProjectV2.Service.resolve()` e fornece `directory`/`vcs.store` ao registry |
| `opencode/src/system-context/positronic.ts` | Aplica seleção no carregamento V2 por turno com `session.location.directory` |
| `opencode/src/session/system.ts` | Aplica a mesma resolução em `environment()` e `globalAgent()` do prompt legado |
| `positronic-global-agent/src/service.ts` | Consome a seleção para capsule, flags `active` e target do provider de Journal; sem placement, aplica env/estado |

O resolver é o mesmo usado por `Location` e pelo bridge
`Project.Service.fromDirectory()`. Não foi introduzido callback hipotético
de abertura, serviço global de sessão nem dependência Positronic no core.

Capsule e subdiretórios mapeiam ao filho direto validado de `Projects/`.
Symlink de raiz é recusado; caminho real de subdiretório escapando da
capsule não seleciona a capsule. Capsules aninhadas não são registradas.

Worktree externo só mapeia quando `vcs.store` identifica o diretório Git
compartilhado `<capsule>/.git` de uma capsule validada. Um clone independente
com o mesmo ID upstream não é esse vínculo. Layouts Git sem correspondência
inequívoca usam os fallbacks, sem expandir o confinamento do registry.

## Verificação

| Execução | Resultado |
|---|---|
| `positronic-projects`: suíte completa | 142 pass, 0 fail, 375 expectativas, 8 arquivos |
| `positronic-global-agent`: suíte completa | 42 pass, 0 fail, 234 expectativas, 2 arquivos |
| `opencode`: seleção de regressão/integração abaixo | 61 pass, 0 fail, 207 expectativas, 6 arquivos |
| Typecheck direto dos três packages alterados | passou |
| `positronic/scripts/positronic-typecheck.sh` | 13 tarefas bem-sucedidas, 10 cache hits |
| `bun run docs:capabilities:check` no fork | passou, sem drift |
| `git diff --check` nos dois repositórios | passou |

Total: **245 testes, 816 expectativas, zero falhas**. Foram adicionados
17 casos em `positronic-projects/test/selection.test.ts` e 4 casos em
`opencode/test/system-context/positronic-project.test.ts`.

Comandos executados por package:

```bash
cd source/opencode/packages/positronic-projects
bun test --timeout 30000 --only-failures
bun typecheck
```

```bash
cd source/opencode/packages/positronic-global-agent
bun test --timeout 30000 --only-failures
bun typecheck
```

```bash
cd source/opencode/packages/opencode
bun test test/system-context/positronic-project.test.ts \
  test/system-context/positronic.test.ts test/session/system.test.ts \
  test/cli/positronic-projects-cli.test.ts test/project/project.test.ts \
  test/project/instance.test.ts --timeout 30000 --only-failures
bun typecheck
```

Casos comprovados:

- Sessão vence env/estado; env válido por nome/key/path vence estado;
  env inválido usa estado; estado válido sozinho funciona após restart;
  ausência e estado inválido não criam/limpam arquivos durante contexto.
- `opened()`/`restore()`/`info()`/`isOpen()`/`list()` apresentam a mesma
  seleção, que não escapa para o caller após a execução.
- Sessão global ignora env/estado; capsule inválida, capsule aninhada,
  symlink de raiz e subdiretório escapando seguem o contrato.
- Duas seleções simultâneas sobrevivem a `restore()` global intercalado e
  a uma troca explícita do operador. `state.json` permanece idêntico quando
  nenhuma mutação explícita é solicitada.
- Sessão V2 persistida e relida pelo serviço real, em worktree Git real,
  seleciona a capsule registrada. Clone independente mantém o mesmo
  projectID upstream, mas usa fallback por ter outro diretório Git.
- Contextos V2 simultâneos de alpha/beta/global recebem capsule e target
  de Journal próprios. Prompt legado anuncia o mesmo projeto em
  `environment()` e `globalAgent()` e respeita a exceção global.

Na linha de base, `session/system.test.ts` falhava antes de executar seus
casos por `LocationServiceMap` não vinculado. O harness foi atualizado de
`LayerNode.compile()` para `AppNodeBuilder.build()`, que resolve a
dependência conforme o montador atual do fork. Seus 8 casos passaram.

## Limites e rollback

Os testes criam sessões V2 e carregam contexto, sem executar LLM. O provider
de Journal usado na integração não recebe autoridade: registra o target
solicitado e recusa a leitura. Isso comprova a composição do target e a
capsule selecionada, sem atestar leitura de notas por um worktree externo.
A seleção de contexto não substitui os controles atuais de autorização.

Fixtures, repositórios Git e estado de teste ficaram em diretórios
temporários. O HOME real do operador não foi alterado.

Rollback exige reverter a composição `withSession()` nos hosts V2/legado e
no Global Agent, retomando `restore()`/estado do operador, e registrar a
reversão normativa da ADR 0007. Não há migração de dados a desfazer:
`state.json`, projectKeys e capsules mantiveram seus formatos.
