# Plano 22 — Histórico agrupado da TUI

**Planejado.** Pilotar uma visualização optante que resume sequências de ferramentas e raciocínio e permite expandi-las no histórico de sessão. Usar o [Plano 21](20-POSITRONIC_OPENTUI_UPGRADE_PLAN.md) como base. O piloto usa a projeção de mensagens e partes que a TUI já reconcilia entre legado e V2. [Agrupamento upstream](https://github.com/anomalyco/opencode/pull/63207) · [ADR 0040](../decisions/0040-tui-capabilities.md)

## Implementação por fases

Executar sobre a base do Plano 20. Integrar a âncora do Plano 21 antes de qualificar o piloto.

### Fase 1 — Baseline da janela reconciliada

- [x] Medir a base sobre OpenTUI `0.9.9` com histórico misto longo, paginação, streaming e troca de sessão. O sync hidrata uma janela inicial de até 30 mensagens e mantém cursores separados para legado e V2. A página anterior substitui a janela corrente. Consumir a projeção reconciliada da janela exibida e reusar as fixtures do Plano 12 e a metodologia aplicável da Fase 15 do Plano 8. [Sync](../../../packages/tui/src/context/sync.tsx) · [Rota de sessão](../../../packages/tui/src/routes/session/index.tsx)

**Critérios de conclusão**

- [x] Registrar histórico, roteiro e ambiente da comparação, incluindo troca de sessão e paginação de uma janela mista.

**Registro — 2026-11-27.** Revisão avaliada `46f65c160e89ae216f88a8b1dc4cb54294a8dba7`
(`main`), Bun `1.4.2`, OpenTUI `0.9.9` em `@opentui/core`, `@opentui/keymap` e
`@opentui/solid`, Solid `1.9.16` com o patch local, Linux x86_64 (Omarchy,
kernel `7.2.15-1-omarchy`). A âncora do Plano 21 já está integrada: a
preferência `tui.session.submit_scroll` e a preservação da âncora de rolagem
existem nesta revisão e foram mantidas na medição.

Histórico da janela reconciliada: `4b5e218155` (bootstrap adiado, primeiro
limite de hidratação), `b1d6cafcc5` (paginação mista, um cursor por fonte) e
`ea9dcac015` (janela de 30 mensagens e diff diferido). O comportamento medido
nesta fase é o dessas três mudanças, sem alteração de código de runtime.

Roteiro, fixo e repetível:

- Fixture versionada
  [plan22-window-baseline.test.tsx](../../../packages/tui/test/fixture/plan22-window-baseline.test.tsx),
  executada com `bun test` em `packages/tui`. Quatro cenários sobre um
  histórico misto de 64 mensagens (32 legadas e 32 V2, alternadas no tempo),
  consumindo a mesma projeção reconciliada da janela exibida que a rota de
  sessão usa (`sync.data.message` mais `sync.data.part`).
- Sonda viva em
  `~/.local/state/positronic-eval/runs/p22-phase1-20261127T135418Z/fixture/`
  (`seed-mixed-history.ts` e `server-window-probe.ts`), conforme a metodologia
  da Fase 15 do Plano 8: perímetro isolado, evidência persistente fora de
  `/tmp`, relógio e métricas da TUI e do servidor separados.

Ambiente da comparação: servidor do checkout com `HOME`, `XDG_*` e `TMPDIR`
próprios, provider determinístico local em `127.0.0.1:14742`, servidor em
`127.0.0.1:14751`, projeto isolado e histórico misto semeado no banco do
perímetro (32 linhas em `message`/`part` e 32 em `session_message`). Sem MCP,
sem chamada externa e sem estado operacional tocado. Controle adicional com
servidor do checkout, `HOME` limpo, sem configuração Positronic, sem stub e
sem dados semeados, em `127.0.0.1:14761`.

Resultados do baseline (fixture):

| operação | requisições | janela | partes | observação |
|---|---|---|---|---|
| abertura | 4 (sessão, legado, V2, todo) | 30 mensagens | 30 | 15 legadas e 15 V2, tempo 1034–1063 |
| página anterior | 2 (uma por fonte, `limit=15`) | 30 mensagens substituídas | 30 | tempo 1004–1033; as 30 recentes saem da retenção |
| streaming | 0 | 30 após o corte | 30 | a mensagem viva entra e a mais antiga sai com suas partes |
| troca de sessão | 4 na nova, 0 na volta | 2 janelas | 60 | a janela visitada permanece retida no estado |

Tempos no fixture: 1–3 ms por operação, em renderer de teste e transporte
simulado.

Servidor vivo, mesma sessão mista semeada: a hidratação usa as mesmas 4
requisições (3–9 ms cada); `GET /session/:sessionID/message?limit=15` devolve
15 mensagens com `x-next-cursor` (base64url de `{id,time}`) e cabeçalho `link`
com `rel="next"`; `GET /session/:sessionID/message?limit=15&before=<cursor>`
devolve as 15 mensagens mais antigas. A fonte V2 respondeu 500, conforme a
pendência abaixo.

Pendência observada, que bloqueia as fases seguintes: `GET
/api/session/:sessionID/message` responde 500 em toda sessão existente, com
`Unbound layer node: @opencode/v2/SessionExecution` no log do servidor. A
reprodução independe da fixture: o controle sem configuração Positronic, sem
stub e sem dados semeados falha igual, e a leitura legada responde 200 nos
dois casos. Como `sync.session.sync` espera as duas janelas com
`throwOnError: true`
([sync.tsx](../../../packages/tui/src/context/sync.tsx#L1340)), a hidratação da
sessão falha contra esta revisão e a TUI fica com a janela vazia (medido no
contexto de sync da TUI montado contra o servidor vivo: 0 mensagens e 0
partes). Pelo mesmo defeito o servidor do checkout não executa turno, no
caminho legado e no V2, e a página mista viva ficou medida apenas na fonte
legada. A correção pertence ao core da sessão V2 e não está no escopo desta
fase; a evidência está em `reports/v2-read-defect.md`, na pasta da rodada.

Limites: a fixture é renderer com transporte simulado e mede janela, volume de
requisições e retenção no estado da TUI, não memória de processo real nem
latência de terminal real; a retenção foi medida em tamanho de estado
(mensagens e partes por sessão), não em RSS ou heap; a página mista viva
cobriu só a fonte legada; nenhuma release nativa foi instalada e o servidor
foi o do checkout em perímetro isolado.

Verificação: `bun test test/fixture/plan22-window-baseline.test.tsx
test/fixture/plan12-qualification.test.tsx test/cli/cmd/tui/sync.test.tsx
test/cli/cmd/tui/sync-undefined-messages.test.tsx
test/cli/cmd/tui/sync-v2-live.test.tsx` em `packages/tui`, 36 testes e 0
falhas, com a fixture do Plano 12 reusada como regressão; `bun typecheck` em
`packages/tui`; `python3 positronic/scripts/positronic-fork.py verify` e `bun
run check:arch`, 28 patches verificados, com o catálogo da família
`tui-capabilities` regenerado para incluir a nova fixture.

### Fase 2 — Agrupamento e identidade de expansão

- [ ] Agrupar sequências contíguas de ferramentas e raciocínio que já são visíveis na mesma mensagem de assistente. Respeitar os limites de texto, compactação e revert e as preferências de detalhes e raciocínio. Identificar a expansão pela sessão, mensagem e parte que inicia o grupo. Preservar expansão e âncora enquanto o item estiver na janela, com um destino previsível quando a página mudar. Reusar os renderizadores de detalhes e o contrato de âncora do Plano 21.

**Critérios de conclusão**

- [ ] Verificar que limites de mensagem, texto, compactação e revert encerram o grupo e que as preferências de visibilidade continuam valendo.
- [ ] Verificar expansão e âncora após atualização da janela e destino previsível ao paginar.

### Fase 3 — Preferência e acesso aos detalhes

- [ ] Expor uma preferência optante com a visualização detalhada como padrão. Mostrar falha e pedido de ação no grupo fechado. Preservar acesso a diffs, saídas disponíveis, seleção, cópia, navegação por mensagem e o conteúdo que a exportação já extrai do histórico. Uma mensagem incompleta histórica segue a política de renderização vigente, com a regressão do Plano 13 coberta.

**Critérios de conclusão**

- [ ] Conferir que a configuração inicial abre o histórico detalhado e que o piloto conserva as ações e saídas da mesma mensagem.

### Fase 4 — Chamadas com trabalho em segundo plano

- [ ] Distinguir o estado da chamada exibida no histórico do estado da operação que ela iniciou. Um retorno de handle de `bash` ou `task` pode concluir a chamada enquanto o processo ou a filha continuam ativos. Exibir o estado observado da chamada e manter acesso ao handle. O painel do Plano 23 consulta o desfecho vivo quando houver interface do servidor. Goals e agendas continuam usando suas identidades de origem e seus workshops. [Shell](17-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md#registro-de-execução) · [Delegação](19-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md#registro-de-execução) · [Painel](23-POSITRONIC_TUI_ACTIVITY_PANEL_PLAN.md)

**Critérios de conclusão**

- [ ] Exercitar uma chamada concluída com handle e operação ainda ativa, conferindo a exibição do estado da chamada e o acesso ao handle.

## Fase 5 — Verificação e recuperação

- [ ] Rodar testes focados e `bun typecheck` em `packages/tui` com Bun `1.4.2`. Exercitar terminal estreito e largo, falhas, permissão pendente, revert, paginação, eventos atrasados, retorno de handle com trabalho ativo e a limitação de mensagens históricas sem `time.completed`. Comparar cópia e exportação para a mesma janela nas duas visualizações. Verificar o retorno ao histórico detalhado pela preferência.
- [ ] Comparar o mesmo roteiro, histórico e ambiente com o agrupamento ligado e desligado. Medir abertura, rolagem, troca de sessão, volume de requisições, pico e retenção de memória da TUI e do servidor separadamente. Registrar o efeito sobre a leitura e manter o piloto optante enquanto a decisão de default estiver pendente. [Fixtures da TUI](../../../packages/tui/test/fixture/plan12-qualification.test.tsx) · [Plano 8](closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-15--qualificação-integrada-da-tui-e-perfil-de-retenção) · [Plano 13](closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução)

## Registro de execução

Fase 1 concluída em 2026-11-27: baseline da janela reconciliada medido na
revisão `46f65c160e`, com fixture versionada e sonda viva em perímetro
isolado. O registro completo está na própria fase.

Pendência aberta para as fases seguintes: `GET /api/session/:sessionID/message`
responde 500 nesta revisão, porque o nó `@opencode/v2/SessionExecution` não está
vinculado no grafo do servidor. A hidratação da sessão falha contra o servidor
do checkout e a página mista viva ficou medida apenas na fonte legada. A
correção pertence ao core da sessão V2 e precisa de decisão de escopo.

Marcar cada caixa após verificar o item. Registrar abaixo da fase a revisão avaliada, o ambiente, a evidência e as pendências observadas.
