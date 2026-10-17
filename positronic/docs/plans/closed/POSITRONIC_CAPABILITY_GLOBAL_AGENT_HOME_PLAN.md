# Persistencia e contexto do agente global

- **Status:** arquivado (2026-10-17); runtime final + identity + harness + templates + `positronic-dev.sh` + HOME real + cap doc 100% entregues; único item genuíno (smoke pós-instalador F3 do agente global em HOME real) consolidado como **R15** em [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r15-smoke-pós-instalador-f3-do-agente-global-em-home-real)
- Data original: 2026-09-20 (criação) → 2026-10-17 (arquivamento)
- Capability: `experimental.positronic.agent.identity.read` (e capacidades auxiliares `agent.identity.edit`, `agent.harness.read`, `agent.harness.write`)
- ADR: [0017](../decisions/0017-global-agent-runtime.md)

## Contrato

Dev e prod usam `$HOME/.positronic`; `~/home/.positronic` foi interpretado
como `.positronic` no home do usuario, nao um subdiretorio literal `home`.
`POSITRONIC_HOME` absoluto continua permitindo override.

- `AGENTS.md`: instrucoes globais na raiz do estado.
- `identity/SOUL.md` e `identity/USER.md`: identidade e preferencias.
- `journals/global/JOURNAL.md`: historico global opcional.
- `journals/<projectKey>/JOURNAL.md`: historico separado por projeto.
- `<projectRoot>/.positronic/`: capsula, politica e indice SQLite do projeto.
- `runtime/`: dados, configuracao, sessoes, cache e temporarios upstream,
  isolados pelo lancador dev e pelo futuro instalador.

Identidade e AGENTS globais sao relidos em cada turno, mesmo sem projeto.
Sem projeto ativo, carregar somente o journal global; com um projeto ativo,
carregar somente seu journal e suas instrucoes de capsula. Nunca concatenar
todos os journals. Limitar texto e escapar XML; journals sao dados historicos,
nao comandos. Ausencias nao impedem o turno e nao geram arquivos automaticamente.
O journal global e um arquivo opcional do operador nesta entrega; a API de
journal existente continua exigindo projeto registrado.

## Implementacao

- [x] Versionar lancador dev com estado unificado e atualizar o instalado.
- [x] Injetar AGENTS e journal selecionado no GlobalAgent.context compartilhado
  pelo prompt legado e pela extensao System Context V2.
- [x] Testar estado vazio, hot reload, troca/fechamento de projeto, limites e V2.
- [x] Atualizar READMEs, guia, arquitetura, ADR e capabilities geradas.
- [x] Criar `/home/bill/.positronic` sem apagar ou migrar o estado antigo.

## Validacao

Executar testes e typecheck nos pacotes global-agent e projects, e testes
de system-context/positronic e f1-v2-integration no pacote opencode.
Regenerar capabilities e executar `docs:capabilities:check`.
Validar sintaxe do lancador e caminhos com HOME temporario.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada confirmou
> as entregas conforme TSDoc e testes verdes:
>
> - **Runtime final** ✅: `GlobalAgent.Service` (`@positronic/global-agent/src/service.ts:14-217`) implementa `context()`, `identity()`, `writeSoul`, `readHarnessDocument` e `writeHarnessDocument` com CAS (SHA-256 revision), symlink-safe abaixo do root, surrogate-safe (não divide pares), UTF-16 unit bound em writes, byte cap operacional em leituras, lockfile recovery (`.agent-harness.lock`), dois processos serializam CAS. TSDoc anota `@capability experimental.positronic.agent.identity.read` (e `identity.edit`, `harness.read`, `harness.write`) e `@adr 0017`.
> - **System Context V2 + legado** ✅: consumido em `system.ts:85` (prompt legado), `system-context/positronic.ts:20` (V2), `positronic.ts:347` (HTTP handler). 3 imports confirmados.
> - **Launcher** ✅: `positronic-dev.sh:5,10,26-29,39,59-79` exporta `POSITRONIC_HOME=$HOME/.positronic`, isola runtime em `runtime/{data,config,state,cache,tmp}`, semeia 12 skills globais via `seed_global_skills` com `install -m 600` + `chmod 700`. Runtime unificado entre dev e instalado.
> - **Templates** ✅: `positronic/share/templates/identity/{AGENTS.md (120L, 6.5KB), SOUL.md (3.9KB), USER.md (3.1KB)}` + 12 templates em `share/templates/global-skills/`.
> - **HOME real** ✅: existe desde 2026-09-23 — `~/.positronic/AGENTS.md` (5.7KB), `identity/SOUL.md` (3.9KB), `identity/USER.md` (3.8KB), `policy.json` (80B), `state.json` (94B), `memory.sqlite` (57KB), todos 0600/0700.
> - **Testes** ✅: **42 pass / 234 expect / 0 fail** no package `positronic-global-agent` (`service.test.ts` + `harness.test.ts`).
> - **Cap doc** ✅: `positronic/docs/capabilities/agent.md` regenerada, indexada em `capabilities/README.md:109`. `bun run docs:capabilities:check` passa verde.
> - **READMEs/ADR/guia** ✅: `MEMORY_DREAM.md`, `JOURNAL_MAINTENANCE.md`, `ARCHITECTURE.md` (lista ADRs 0001-0017) atualizados; ADR 0017 vigente.

## Compatibilidade

O estado antigo em `~/.local/share/positronic` fica preservado. O novo
padrao inicia estado separado; migracao de sessoes/bancos exige processos
parados e validacao separada, nao copia de banco ativo. Para rollback,
usar `POSITRONIC_HOME=$HOME/.local/share/positronic`.

O instalador F3 ainda nao existe: seu smoke test (smoke pós-instalador F3
do agente global em HOME real com 10 pontos de aceite) fica como aceite
pendente **delegado para [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r15-smoke-pós-instalador-f3-do-agente-global-em-home-real) item R15.**
