# Plano consolidado — Aceite operacional do broker nativo e MCP

> Atualização de 2026-11-02: a remediação corrente e suas decisões/evidências
> são mantidas no [Stage-2 S2-AP](../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).
> Docker Hub foi adiado; supervisor separado não bloqueia esta fase. Os aceites
> históricos deste documento não qualificam o novo artefato nem autorizam deploy
> ou reboot. N2 e demais operações nativas mantêm seu escopo próprio.


- **Data:** 2026-10-25.
- **Status:** planejado; consolidação documental concluída, execução operacional pendente.
- **Origem:** issues [0015](../issues/0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md), [0023](../issues/closed/0023-f402-cancelled-by-input-drift-and-reboot.md), [0024](../issues/closed/0024-tui-route-tests-missing-plugin-lifecycle.md) e [0025](../issues/closed/0025-file-lock-pid-recycle-false-live-owner.md).
- **Responsáveis:** agente prepara/reconcilia evidências; operador coordena a janela de boot e fornece o aceite humano TUI.
- **Escopo:** pendências das issues que estavam fora de `issues/closed/`. Os registros já arquivados continuam históricos, com seus encaminhamentos vigentes.
- **Ambiente de execução:** instalação local existente. Provisionamento, deploy e testes do agente em VPS estão excluídos das etapas, dependências e critérios de conclusão deste plano.
- **Substitui:** acompanhamento residual do [plano 0015](./closed/POSITRONIC_ISSUE_0015_BROKER_BOOT_AND_MCP_LIFECYCLE_PLAN.md) e etapa 6 do [plano 0023](./closed/POSITRONIC_ISSUE_0023_PROOF_LIFECYCLE_PLAN.md). Preserva suas implementações e evidências.

## 1. Análise e destino das atividades

Os quatro documentos misturavam incidentes, propostas anteriores à correção,
resultados entregues e aceites ainda abertos. Três issues já registram resolução.
Um único plano é suficiente para a sequência restante; criar uma segunda
trilha de implementação repetiria trabalho concluído.

| Origem / atividade | Relação identificada | Destino e estado em 25/10 |
| --- | --- | --- |
| 0015 I15.0–I15.3: ownership, cleanup, recuperação e fixtures MCP | Base compartilhada pelas verificações de boot e TUI | Entregue segundo o [relatório 0015](../reports/POSITRONIC_ISSUE_0015_2026-10-20.md); reusar, sem implementar novamente |
| 0015 I15.4/I15.6 e checklist: boot nativo sem login, com MCP | Mesmo aceite repetido na etapa 6 da 0023 | Uma execução e um recibo em N3; antecedidos por N1/N2 |
| 0015 I15.3/I15.6 e 0023 etapa 6: percurso humano W.b | Redundância de acompanhamento e conflito entre relatórios | Reconciliar em N1; executar em N4 somente os critérios humanos que continuarem sem comprovação |
| 0015 I15.5: Compose e core OCI | Complementar, mas não demonstra invocação MCP nativa | Evidência histórica preservada; instalação/distribuição em F5.0 e executor MCP OCI em F6.0 |
| 0023 etapas 1–5: auditoria P1–P7, estados, bundle selado, upgrade e devolução | Pré-requisito de exclusividade; já concluído | Arquivar plano e issue; [relatório 0023](../reports/POSITRONIC_ISSUE_0023_2026-10-22.md) e ADR 0048 são a base de N2 |
| 0024: fixture compartilhada de `TuiPluginApi.lifecycle` e sete arquivos de rota | Correção de testes complementar ao aceite TUI; não é o aceite humano | Resolvida; arquivar issue e reusar sua cobertura se houver mudança nos testes/rotas |
| 0025: identidade `boot`/`start` de FileLock e installer, regressões, build e instalação | Corrige um bloqueador de boot da mesma autoridade da 0015 | Resolvida e implantada segundo o [relatório 0025](../reports/POSITRONIC_ISSUE_0025_2026-10-23.md); conferir release em N2 e comportamento no boot em N3 |
| 0025: diagnóstico de lock órfão em `doctor` | Complementar à operação; já pertence a F5.F5 | Encaminhamento explícito a [F5.F5](./POSITRONIC_F5_0_EXECUTION_PLAN.md#f5f5--operações-doctor-backuprestore-audit); não bloqueia a resolução da 0025 nem exige outra implementação neste plano |

### Conflito de evidências W.b

O [runbook, §12](./closed/POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md#12-fechamento-do-runbook-2026-10-20-atualizado-2026-10-21-utc)
e o [smoke F3.0.1, §4](../reports/POSITRONIC_F3_MCP_SMOKE_2026-10-20.md#4-critério-de-aceite-f301)
declaram aprovação W.b em 4/4 após a remediação de `notes`. Entretanto,
o [relatório 0017, limites restantes](../reports/POSITRONIC_ISSUE_0017_2026-10-20.md#limites-restantes)
descreve a quarta chamada como probe gerenciada direta e ressalva que ela
não concede aceite humano TUI. Os registros 0015 e 0023 continuam tratando
W.b como pendente. Além disso, o smoke conserva trechos antigos de 3/4.

Esta revisão constata o conflito, sem escolher um aceite por contagem de
documentos. N1 deve vincular cada critério à evidência e à modalidade de
execução. Uma chamada direta bem-sucedida comprova MCP, mas não demonstra
por si só o percurso humano. Preservar as dispensas D1–D6 e seu alcance
histórico; install/delete cancelados por D1 não viram tarefas na HOME real.

## 2. Dependências e limites

Sequência: **N1 reconciliar evidências → N2 preparar baseline → N3 observar
boot nativo → N4 completar aceite humano, se necessário → N5 encerrar**.
N1 pode reconhecer evidência humana suficiente e dispensar repetição em N4;
isso não dispensa o boot nativo com MCP de N3.

Valem [ADR 0003](../decisions/0003-server-mode.md),
[ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md),
[ADR 0046](../decisions/0046-mcp-execution-ownership.md),
[ADR 0048](../decisions/0048-proof-lifecycle.md) e
[ADR 0051](../decisions/0051-file-lock-process-identity.md).
`opencode serve` permanece a única autoridade da HOME; identidade de processo
e domínio de exclusão continuam compartilhados entre FileLock e consumidores.

F4.0/G-4.0-B permanece aceito historicamente. Não repetir P1–P7, reabrir a
tentativa encerrada, criar novo baseline OCI ou migrar HOME para executar este
plano. A retirada da ponte e o executor MCP OCI mantêm os gates de F6.0.
O installer, doctor e G-R7/G-R15 continuam em F5.0. As pendências de indicador
visual de projeto e de outras capabilities conservam seus planos próprios.

Esta consolidação autoriza organização documental. Reboot, pausa de workloads,
troca de autoridade, instalação e mutações MCP reais dependem da autorização
operacional aplicável à execução, conforme ADR 0046. Nenhuma delas foi realizada
durante a reorganização.

## 3. Etapas de execução

### N1 — Reconciliar evidências antes de repetir trabalho

- [ ] Produzir matriz por critério W.b: revisão de allowlist, configuração,
      transições Global ↔ Local, chamadas seguras dos quatro servidores,
      attach e preservação do estado final. Registrar UTC, release, contexto,
      modalidade (fixture/probe/TUI humana), dispensa e fonte.
- [ ] Conferir os recibos citados no runbook/smoke e no relatório 0017;
      quando houver atestado humano, associá-lo ao critério correspondente.
      Recibo inacessível fica como evidência não verificada nesta revisão.
- [ ] Publicar adendo sanitizado reconciliando as afirmações 3/4 e 4/4;
      atualizar o estado corrente da 0015 e as referências pertinentes, sem
      apagar a cronologia nem converter probe em evidência humana.
- [ ] Definir a lista mínima de lacunas para N4. Se a evidência já satisfizer
      W.b nos limites autorizados, registrar o aceite e não repetir o percurso.

**Saída:** W.b aprovado com fontes conciliadas, ou critérios remanescentes
enumerados. Boot com MCP continua separado e pendente de N3.

### N2 — Preparar o aceite sobre a instalação realmente usada

- [ ] Ler `~/.config/positronic/native.json` e a configuração do serviço;
      identificar HOME, projetos, config OpenCode, porta, release/hash,
      Engine/contexto e opt-in Journal, sem publicar credenciais.
- [ ] Conferir a presença das correções 0023/0025 na instalação e nos registros
      pertinentes. O relatório de 23/10 é referência histórica; não presumir
      que checkout ou release instalada continuam idênticos.
- [ ] Registrar baseline de health autenticado, sessões ativas, contexto do
      attach, ownership `boot`/`start`, inventário/revisões MCP, containers
      próprios e alheios. Os seis MCPs do último relatório são referência,
      não quantidade a impor ao inventário atual.
- [ ] Conferir ausência de autoridade OCI concorrente e a tentativa F4.0
      encerrada, sem alterar o ponteiro ou exigir que o gate OCI passe no nativo.
- [ ] Conferir boot habilitado/linger, limites de retry e o follow-up
      `RestartPreventExitStatus=78` registrado na 0017. Distinguir dependência
      temporariamente indisponível de configuração inválida; se houver lacuna
      de readiness, tratá-la antes da janela, com correção e prova isoladas.
- [ ] Preparar observação antes do login gráfico, destino privado dos recibos,
      rollback da instalação vigente e janela coordenada sem sessões em trabalho.

**Saída:** baseline revisável e método de coleta capaz de distinguir start
automático de start manual. Configuração enabled/linger sozinha não é aceite.

### N3 — Validar boot nativo com MCP

- [ ] Na janela autorizada, observar reboot real sem start manual nem login
      gráfico prévio à observação; correlacionar boot ID, timestamps e InvocationID.
- [ ] Comprovar uma autoridade na HOME/endpoint configurados, release esperada,
      health autenticado e lock com identidade coerente; registrar eventual
      recuperação automática de lock, sem produzir lock órfão no estado real.
- [ ] Comprovar handshake, `tools/list` e chamada permitida segura no runtime
      nativo, com gates de rede, mounts, contexto e allowlist vigentes. Confrontar
      conectividade com o baseline de N2 e documentar qualquer divergência.
- [ ] Conferir ownership por CID/labels e identidade do dono, ausência de sobras
      atribuíveis ao ensaio e preservação de containers/estado de outros donos.

**Saída:** recibo de boot nativo com MCP. Health OCI, restart manual e regressão
sintética da 0025 não substituem este resultado. Falha mantém o aceite aberto.

### N4 — Completar somente a evidência humana faltante

- [ ] Se N1 identificou lacunas, operador executa os critérios faltantes em
      TUI recém-aberta por attach à autoridade conferida; registrar release,
      contexto, revisão da allowlist e resultados por servidor.
- [ ] Reusar o roteiro W.b com seus desvios históricos explicitados. Não
      reinstalar/deletar os MCPs de produção como pré-condição. Novo ensaio
      com mutações diferentes exige escopo operacional próprio.
- [ ] Conferir que fechar/reabrir a TUI conserva o serviço, e anexar o atestado
      humano ou referenciar o já validado em N1. Registrar os limites das provas
      históricas e da release atual sem ampliar o aceite por inferência.

**Saída:** critérios humanos comprovados ou pendência precisa, sem repetir
fixtures já aceitas para tentar suprir evidência de interação humana.

### N5 — Encerrar a issue e preservar encaminhamentos

- [ ] Publicar relatório sanitizado com baseline, matriz N1, recibo N3,
      evidência N4 quando aplicável, versões/hashes e limitações.
- [ ] Atualizar a 0015 e o índice de issues. Arquivá-la em `issues/closed/`
      somente após boot e critérios humanos comprovados; corrigir referências.
- [ ] Atualizar F5.0 com a evidência MCP aplicável, mantendo fixture CI,
      installer, G-R7/G-R15 e demais gates com seus critérios próprios.
- [ ] Preservar diagnóstico de lock órfão como trabalho de F5.F5 e executor
      OCI como trabalho de F6.0. Concluir/arquivar este plano ao final do aceite.

## 4. Verificação e rollback

Esta alteração é documental: conferir links locais novos/movidos e
`git diff --check`. Não exige rebuild, catálogo regenerado ou testes de runtime.

Na execução futura, reusar os recibos existentes. Se houver correção de código,
rodar somente os checks pertinentes à área alterada, a partir do package:

| Área alterada | Diretório | Verificação existente |
| --- | --- | --- |
| FileLock | `packages/platform` | `bun test test/file-lock.test.ts` e `bun typecheck` |
| Installer/attach | `positronic` | `python3 tests/native-lock-test.py` e `python3 tests/native-attach-test.py` |
| Prova/autoridade | `positronic` | `python3 tests/core-proof-test.py` |
| Fixture de plugin TUI | `packages/tui` | `bun test test/feature-plugins/positronic/plugin-api-fixtures.test.ts` e `bun typecheck` |

Fontes incorporadas exigem fluxo auditado `positronic-fork.py`, ADR da família
e catálogo. Alterações públicas de Protocol/HttpApi exigem geração em
`packages/client`. Mudança nativa só chega à instalação por build novo com o
Bun fixado pelo script (atualmente 1.4.2), diretório único fora do checkout,
installer e reinício conforme o [AGENTS.md da raiz](../../../AGENTS.md).

Interromper o aceite em caso de dupla autoridade, ownership ambíguo, perda de
conectividade ou alteração inesperada de configuração/dados. Preservar recibos;
restaurar a release/configuração anterior pelo backup do installer quando
necessário, com writers parados e compatibilidade conferida. Não apagar locks
desconhecidos, containers por imagem/prefixo ou volumes como recuperação.

## 5. Critério de conclusão e histórico

O plano termina quando N1–N5 têm evidência suficiente: contradição W.b
resolvida, boot nativo com MCP comprovado, critérios humanos atendidos e
issue 0015 encerrada com referências consistentes. Arquivar 0023/0024/0025
registra resoluções anteriores; não concede estes aceites pendentes.

| Data | Alteração |
| --- | --- |
| 2026-10-25 | Consolidação documental; redundâncias e conflito W.b identificados, sequência N1–N5 definida, encaminhamentos F5/F6 preservados. Sem execução operacional ou novo aceite. |
| 2026-10-25 | Escopo de curto/médio prazo explicitamente local, sem atividades ou aceites de deploy/testes do agente em VPS. |
