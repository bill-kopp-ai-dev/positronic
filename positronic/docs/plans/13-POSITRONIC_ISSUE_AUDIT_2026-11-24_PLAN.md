# Plano 13 — Ciclo de auditoria das issues abertas

**Aberto em 2026-11-24.** Ciclo de revisão das issues 0029, 0035, 0036 e 0048 contra
o checkout e contra a release nativa instalada. O ciclo não altera código de produto:
qualifica o que já está resolvido, encerra o que está resolvido e registra com precisão
o que falta. Nenhuma release foi instalada e nenhum estado operacional foi mudado.

| Issue | Resultado do ciclo | Destino |
| --- | --- | --- |
| [0029](../issues/0029-mcp-metadata-version-flag-corrupts-the-registry.md) | Prevenção qualificada na release instalada e no gate de CI; diagnóstico nomeado e recuperação de registry ilegível inexistentes no código | permanece aberta |
| [0035](../issues/closed/0035-project-slash-flows-run-without-authoritative-registry-tools.md) | Fluxos de Projects qualificados na TUI instalada | encerrada |
| [0036](../issues/closed/0036-project-commands-and-operational-containers-fail-after-issue-0035.md) | Comandos de Projects e recusa de argumentos qualificados na TUI instalada | encerrada |
| [0048](../issues/0048-tui-pasted-text-and-project-list-markdown.md) | Expansão da colagem e renderização Markdown qualificadas na TUI instalada; fixtures de exclusão de marcador e de colagem de imagem ainda faltando | permanece aberta |

## Método

1. Leitura do checkout para cada afirmação das issues: parser e handlers de Projects em
   `packages/opencode/src/session/prompt.ts`, adaptadores de slash command em
   `packages/tui/src/component/prompt/`, regras de renderização em
   `packages/tui/src/routes/session/streaming-part.tsx`, validação e leitura do
   registry MCP em `packages/positronic-mcp-docker/src/managed.ts`.
2. Conferência da identidade da instalação antes de qualquer verificação: release
   `0.1.0-native.2740b3136177.aa9cb39e1b95`, serviço `positronic-broker-native.service`
   `active`, `NRestarts=0`.
3. Uma execução única de harness por pty contra a TUI instalada, com evidência em
   arquivo e log de tela bruto, cobrindo `/projects-list`, `/projects-list *`,
   `/project-open` e a colagem multi-linha.
4. Conferência das duas chamadas inválidas de metadata MCP e do SHA-256 do registry
   antes e depois.
5. Checagens do repositório: catálogo e `verify` do fork, `check:arch`,
   `docs:capabilities:check`, typecheck dos pacotes afetados e varredura dos links
   relativos nos arquivos tocados.

## Execução consolidada

Evidência: `/tmp/positronic-issue-audit-consolidated-222826.json`; tela bruta:
`/tmp/positronic-issue-audit-consolidated-screen-222826.log`. Resultado `qualified`,
sem falha. Versão da release: `0.1.0-native.2740b3136177.aa9cb39e1b95`.

| Verificação | Resultado |
| --- | --- |
| `mcp server metadata weather 9 --version=false` | `Error: use --server-version to set the managed server version` (saída 1) |
| `mcp server metadata weather 9 --server-version=""` | `Error: invalid MCP server metadata` (saída 1) |
| SHA-256 do registry MCP antes e depois | `b105f3d890eac047e59252565cd50efb5bf59eb8fc7fa732ea8454e02f44126b`, idêntico |
| `/projects-list` | Resposta do registry autoritativo pintada como Markdown; sem `##` nem `**` literais; `alternative-positronic` e `percival-osm` com `Caminho`, `Chave` e `Criado`; cápsula inválida em aviso separado (`pblabs-landing-pages`) |
| `/projects-list *` | `[invalid-input] /projects-list does not accept arguments or flags`; a listagem não executou |
| `/project-open percival-osm` | `Opened g6qSdNSGdM9nMKCgU-AIAueinwEtNgyJIDEj880Umwg`, destino `~/Projects/percival-osm`, sem `operator-required` |
| Colagem multi-linha | Prompt admitido `msg_46b448f16583454fa34f52360bc313db` com o texto expandido e sem `[Pasted ~N lines]`; uma única entrada na sessão |
| `state.json` antes e depois | Idêntico: `activeProjectPath: /home/bill/Projects/positronic-bean-IaC` |

Mecânica do compositor, registrada para reproduzir a execução: o popup de autocomplete
abre para comandos `/`; quando o comando casa, o primeiro `Enter` seleciona o item e o
segundo envia; quando há argumento que não casa, o primeiro `Enter` já envia. `Escape`
executa `hide()`, que apaga o composer quando o texto começa com `/` e não termina em
espaço — por isso o harness pressiona `Enter` até ver o marcador da resposta, em vez de
usar `Escape`. Com 45 linhas de viewport o heading da listagem sai da área pintada e o
`##` literal do texto persistido ocupa o lugar do Markdown; o harness usa 160 linhas
para ver o heading pintado.

## 0029 — prevenção qualificada, diagnóstico e recuperação pendentes

A prevenção está no caminho de escrita: `validateServer` exige `version` textual e não
vazia, e `update()`/`mutate()` validam antes de `writeJson`. A release instalada
recusa as duas formas inválidas e deixa o registry byte a byte idêntico. A regressão
está no gate de CI (`.github/workflows/check.yml`, etapa "Managed MCP regressions") e
no teste `metadata refuses a value the registry schema would reject and keeps the
registry readable`
(`packages/positronic-mcp-docker/test/managed.test.ts:678`).

O critério que falta não é de teste, é de comportamento: `registry()`
(`packages/positronic-mcp-docker/src/managed.ts`, linha ~248) ainda devolve o erro
genérico `invalid MCP server registry`, sem nomear o campo nem o servidor, e
`restore()` (linha ~675) valida o registry antes de gravar, de modo que um arquivo
ilegível não tem caminho de recuperação suportado. A issue permanece aberta com os
critérios 1 e 3 cumpridos.

## 0035 e 0036 — encerradas

Os dois comandos foram digitados no composer da TUI real da release instalada.
`/projects-list` respondeu com o registry autoritativo renderizado em Markdown, e não
com a lista do contexto global; `/projects-list *` foi recusado antes de listar;
`/project-open percival-osm` alcançou o caminho do operador local, onde o relato
original via `operator-required`. O `state.json` e o registry MCP ficaram idênticos
antes e depois, e nenhum container foi tocado.

A reconciliação do runtime Docker candidate descrita na 0036 continua sendo registro
histórico: MCPs e Percival seguem em Docker, e este ciclo não reiniciou nem removeu
container algum.

## 0048 — qualificação instalada, dois fixtures pendentes

A colagem multi-linha chega ao prompt admitido com o texto expandido e sem o marcador,
e a resposta de `/projects-list` é pintada como Markdown, com o texto persistido
guardando o `##` literal. Isso qualifica a correção na release instalada, inclusive
o transporte PTY completo, que a fixture do checkout não cobria.

Continua aberto o critério que exige fixture de exclusão de marcador e de colagem de
imagens: o caminho de texto está provado, o de edição/exclusão e o de imagem não têm
cobertura de teste no pacote da TUI. Também segue sem regra de compatibilidade a
renderização de mensagens antigas gravadas sem `time.completed`.

## Pendências que saem deste ciclo

- [ ] **0029** — erro de leitura que nomeie o campo e o servidor, e caminho
      suportado de recuperação de registry ilegível, com backup do arquivo anterior.
      Barreira primária: `managed.ts` (`registry()`, `restore()`).
- [ ] **0048** — fixture de exclusão de marcador e de colagem de imagens em
      `packages/tui/test/prompt/part.test.ts`, pelo caminho de submit.
- [ ] **0048** — regra de compatibilidade para mensagens antigas sem
      `time.completed`.

## Limites

- A execução consumiu um turno real com o modelo `MiniMax-M3.1-Flash` pela submissão
  da colagem (≈72 mil tokens de entrada, ≈640 de saída, custo registrado 0). Nenhum
  outro prompt foi reenviado, e as sessões
  `ses_7be3302c06004d2887529de38859fe07`, `ses_c6af6ab947294046a295d6ab2d09e79c` e
  `ses_3b2d0642c5da43669e49733bf1d039d8` não foram tocadas; o heartbeat
  `ses_ea6b920d8ffevhkZXO1qigyp20` foi preservado.
- Em uma sondagem anterior deste ciclo o texto `MiniMax-M3.1` foi enviado como prompt
  ao modelo (`ses_4ec7ea636caf4963a8a5037123adcb5e`), disparando um turno real que
  ficou com a mensagem do assistente incompleta. Nenhum estado operacional mudou.
- Dívidas pré-existentes, fora do escopo deste ciclo: três falhas da suíte da TUI
  (fixtures de plugin `project-indicator`); ausência de espaços na coluna do
  compositor; intervalo do heartbeat que pode ficar abaixo de seis horas quando o
  servidor não está no ar o dia inteiro; causa histórica do `read` preso de 22/11.
- A edição e a exclusão de marcadores de colagem com offsets obsoletos é o defeito
  aberto que ainda acompanha a 0048.
- O checklist de runtime do [Plano 3](./closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md)
  continua válido como registro histórico; este ciclo não é a qualificação do Plano 3.

## Checks

Rodados a partir da raiz, com Bun 1.4.2, sem alterar fonte gerenciada:

- `python3 positronic/scripts/positronic-fork.py catalog` e `verify` — approves, sem delta de patch.
- `bun run check:arch` — aprovado.
- `bun run docs:capabilities:check` — aprovado.
- `bun typecheck` em `packages/tui` e `packages/positronic-mcp-docker` — limpos.
- `bun test test/managed.test.ts` em `packages/positronic-mcp-docker` — aprovado.
- Varredura dos links relativos nos arquivos tocados — sem alvo quebrado.

Nenhuma fonte incorporada foi alterada neste ciclo, então o catálogo do fork não
mudou e nenhuma ADR precisou de adendo.
