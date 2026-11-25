# Issue 0023 — Análise e plano para o ciclo de vida da prova F4.0.2

> **Arquivado em 2026-10-25:** etapas 1–5 concluídas em 22/10 e issue resolvida.
> A etapa 6 passa ao [plano consolidado de aceite nativo/MCP](./POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md),
> incluindo reconciliação da evidência W.b antes de qualquer repetição.
> O conteúdo abaixo preserva o plano e a execução históricos; não há nova
> prova F4.0 autorizada ou necessária por esta consolidação.

- Data: 2026-10-22.
- Estado: aprovado e executado em 2026-10-22; issue 0023 resolvida. Etapa 6 mantém os aceites separados da issue 0015, pendentes de janela/atuação humana.
- Origem: [issue 0023](../../issues/closed/0023-f402-cancelled-by-input-drift-and-reboot.md).
- Fases: manutenção da prova F4.0; disponibilidade MCP permanece na issue 0015.

## Diagnóstico

A divergência de input existe, mas a incompatibilidade estrutural descrita
na issue não é sustentada pelo código. O problema a corrigir é o ciclo de
vida da prova, sua dependência do checkout mutável e a ambiguidade entre
validade histórica, possibilidade de retomar uma execução e disponibilidade
operacional atual.

Leitura realizada: instruções do monorepo, plano F4.0, dependências e contrato
de boot F5.0, ADR 0046, issue 0015, helper, unit, runbook, testes existentes,
histórico Git e campos selecionados dos recibos privados. Nenhum teste ou
comando de operação foi executado. Archives não foram reextraídos nem seus
hashes recalculados nesta análise; sua integridade atual exige auditoria própria.

### Constatações verificadas

| Tema | Evidência e interpretação |
| --- | --- |
| Divergência | Dos sete inputs de `prepared.json`, somente `positronic-core-proof.py` diverge do disco. Seu hash selado corresponde exatamente ao arquivo no pai de `a2a8ad3652`; o disco corresponde ao arquivo nesse commit. |
| Cronologia | `prepared.json.at`: `2026-10-21T22:05:44Z`; `post-boot.json.at`: `2026-10-21T22:42:14Z`; `p7.json.at`: `2026-10-22T00:32:21Z`; commit `a2a8ad3652`: `2026-10-22T00:55:38Z` (`21:55:38-03:00` em 21/10). A diferença entre preparação e commit é aproximadamente 2h50. |
| Mudança posterior | O diff de `a2a8ad3652` altera `build_upgrade()` para corrigir umask/modos. Commitar, por si só, não altera os bytes do arquivo; a mudança de conteúdo posterior ao selo explica a divergência. |
| Recibo mutável | `upgrade()` reescreve imagem, commit, backup e hash do env em `prepared.json`, preservando o campo `at`. Esse horário não representa a última atualização. O campo `commit` representa a imagem, sem identificar separadamente a versão do helper. |
| Prova histórica | Existem recibos de P5/P6 e P7; P7 registra `state.passed: true`, health final positivo e backup/restore aceitos. O relatório registra confirmação humana de poweroff. Esses registros precedem a alteração do helper. |
| Hold atual | Marcador e drop-in ausentes, link de habilitação nativo presente e unit core ausente em `/etc/systemd/system`. Isso confirma a saída da topologia da prova; não comprova sozinho health atual do nativo. |
| Gate | `gate()` exige hold da ponte nativa, mas termina com `exclusive(allow_core=True)`. A autoridade OCI é permitida. O gate não exige ausência de toda autoridade. |
| Boot OCI | A unit core chama preflight, Compose e ready; `post_boot()` observa boot/InvocationID/readiness antes de realizar start manual. O desenho prevê o core ativo com o nativo bloqueado. |
| Retorno nativo | `resume_native()` e a seção Recuperação do runbook já preveem core parado/desabilitado, exclusividade e retomada nativa. Falta registrar o encerramento da prova e impedir seu uso posterior como tentativa ativa. |
| Reinício | O reboot posterior relatado na issue não fornece aceite de poweroff coordenado e pode impedir continuação dos checkpoints. Não demonstra corrupção dos archives nem invalida retroativamente uma prova já concluída. |

### Correções necessárias na issue

1. Normalizar timestamps para UTC e remover o cálculo de “49 minutos depois”.
2. Substituir a tese de gate incompatível pelo diagnóstico de transição e
   encerramento insuficientemente modelados.
3. Corrigir a orientação sobre `f402-active.json`: removê-lo faz `previous`
   virar `None`, criando outro diretório e outro baseline. Não reutiliza o
   baseline anterior. Remoção manual também perde a referência operacional.
4. Distinguir backup histórico válido de backup adequado para uma nova operação
   sobre o estado atual. Escritas posteriores exigem novo corte para nova prova.
5. Distinguir gate operacional Python de G-4.0-B, que é aceite documentado de
   P1–P7. Falhar no primeiro hoje não revoga automaticamente o segundo.
6. Preservar a ressalva da issue 0015: boot saudável do core OCI não comprova
   invocação MCP. A ADR 0046 e F4.0 deixam esse runtime OCI para F6.0.

## Decisão recomendada

Preservar F4.0.2/G-4.0-B como aceite histórico, sujeito à auditoria dos recibos;
registrar que a topologia local foi desmobilizada e a execução não está apta a
retomada. Corrigir o helper para futuras provas. Validar o boot nativo com MCP
e o percurso humano W.b no escopo da issue 0015.

Repetir F4.0.2 apenas se a auditoria identificar lacuna nos critérios originais,
integridade comprometida ou necessidade explícita de homologar uma nova
topologia/versão. Nesse caso, usar nova tentativa, novo baseline e novo backup.

## Etapas de execução

### 1. Auditar e reconciliar o registro

- Inventariar os recibos privados, timestamps UTC, IDs de imagem, hashes de
  inputs e revisões do helper, sem publicar dados privados.
- Conferir a cadeia P1–P7, correlação de boot/InvocationID e atestado humano de
  poweroff; recalcular hashes dos archives e conferir seus recibos de restore.
- Registrar relatório sanitizado distinguindo aceite histórico, topologia atual
  e pendências. Atualizar issue 0023, plano F4.0 e relatório com um adendo datado;
  preservar o histórico anterior.
- Se houver falha material, marcar somente os critérios sem evidência como
  pendentes e indicar sua consequência sobre G-4.0-B e dependentes F5.0.

Saída: destino da tentativa fundamentado em evidências, sem novo corte nem
pausa de writers como consequência da auditoria.

### 2. Modelar estados e encerramento

- Documentar a transição entre preparação incompleta, preparada, prova em
  execução, concluída, cancelada e retorno ao nativo. Distinguir resultado da
  prova de autoridade operacional escolhida.
- Adicionar ações explícitas de conclusão/cancelamento e consulta de status.
  Registrar motivo, horário, tentativa, último checkpoint e destino da autoridade.
- Preservar `prepared.json`, checkpoints e backups históricos. Manter histórico
  do ponteiro e atualizar `f402-active.json` atomicamente; uma tentativa nova
  recebe diretório e baseline próprios.
- Recusar setup/preflight/upgrade de tentativa encerrada com diagnóstico que
  indique a ação adequada. `resume-prepare` continua exclusivo de captura
  incompleta e revalidável.
- Impedir encerramento de uma prova ainda usada por uma unit/container ativo.
  Verificar tanto systemd quanto Docker; ausência da unit não prova ausência
  do container, nem impede retorno por restart policy.
- Separar validação de segurança da autoridade OCI de validação de avanço da
  prova, caso se permita manter OCI como autoridade após conclusão. Não tornar
  o preflight permissivo por existir um recibo de conclusão.

Saída: nenhuma necessidade de apagar ponteiro ou editar pins manualmente para
iniciar outra tentativa; nenhuma transição admite dois writers.

### 3. Fixar a versão realmente executada

- Preparar um bundle privado a partir de commit explícito e limpo, com os
  arquivos usados pela prova e pela unit. Registrar commit do helper separado
  dos commits/IDs das imagens inicial e de upgrade.
- Executar helper, observador, snapshot, pause/resume, Compose e unit a partir
  desse bundle, sem depender de arquivos que possam mudar no checkout ativo.
  O helper `host-pause.py`, importado/executado pela prova, precisa participar
  do manifesto; atualmente não integra os sete hashes.
- Conferir os bytes executados contra os hashes do manifesto e os blobs da
  revisão escolhida. Apenas registrar o hash do Git sem conferir os bytes do
  arquivo executado não resolve o problema.
- Tratar env e configuração específica do host em manifesto próprio. Preservar
  segredos privados. Upgrade deve gerar recibo de transição com configuração
  anterior/posterior, sem sobrescrever a preparação original.
- Garantir que paths resolvidos no bundle não escapem para o checkout mutável;
  adaptar a resolução de `REPO` e os comandos da unit de forma coerente.
- Alteração em qualquer input selado bloqueia avanço; correção do helper exige
  nova tentativa quando a cadeia existente não pode ser mantida.

Saída: mudar de branch ou editar o checkout de desenvolvimento não altera a
prova em andamento; modificar o bundle selado é detectado.

### 4. Tornar a devolução de autoridade verificável

- Reusar `resume_native()` e o procedimento existente, conferindo previamente
  compatibilidade entre estado pós-prova e binário nativo.
- Parar/desabilitar o core e confirmar container parado, ausência de writers
  e impossibilidade de retorno automático concorrente antes de remover o hold.
- Restaurar somente os serviços/containers previstos no baseline da tentativa;
  registrar identidade, estado anterior/posterior e falhas parciais.
- Verificar health autenticado e configuração de boot do nativo. Reconciliar
  baselines globais legados do helper com o baseline específico da tentativa;
  o arquivo global antigo não pode substituir silenciosamente o baseline novo.
- Gravar recibo de devolução e encerrar a tentativa. Se o host já foi devolvido,
  reconciliar por observação e evidência sem repetir stop/start desnecessários.

Saída: prova encerrada e autoridade operacional identificada, sem exigir hold
nativo após uma devolução validada nem reaplicar o gate OCI ao estado nativo.

### 5. Validar correções e concluir documentação

- Ampliar os testes existentes em `positronic/tests/core-proof-test.py` para
  transições, tentativa encerrada, recuperação parcial, ponteiro e manifestos.
- Cobrir alteração no checkout versus alteração no bundle, dependência
  pause/resume, recibos de upgrade e proibição de writers concorrentes.
- Exercitar em fixture isolada preparação, interrupção, conclusão, cancelamento
  e devolução, incluindo unit ausente com container ainda existente.
- Executar testes a partir de `positronic/`, com diretórios temporários; conferir
  unit renderizada. Não executar testes da raiz do monorepo.
- Atualizar runbook e referências F4.0/F5.0/0015 conforme o resultado. Registrar
  a decisão de ciclo de vida na família ADR apropriada. Se a implementação
  alterar fontes incorporadas, usar `positronic-fork.py`, regenerar catálogo
  e cumprir a exigência de ADR da família correspondente.

Saída: correção revisável com evidência isolada antes de operar o estado real.

### 6. Fechar os aceites operacionais remanescentes

- Issue 0015: programar janela explícita e observar autoridade nativa com MCP
  após boot sem login gráfico e sem start manual; registrar health, contexto,
  ownership e calls conforme gates vigentes. Depois obter evidência humana W.b.
- Se for necessária outra F4.0.2: fixar código e bundle antes do corte, obter
  baseline atual, verificar espaço, pausar writers, capturar e restaurar backup
  isoladamente, executar P1–P7 e encerrar/devolver autoridade pelo novo fluxo.
- Poweroff, mudança da autoridade de boot e pausa dos workloads do operador
  exigem a janela e decisão operacional previstas na ADR 0046 e no plano F4.0.

## Execução — 2026-10-22

Etapas 1–5 implementadas; ver [relatório](../../reports/POSITRONIC_ISSUE_0023_2026-10-22.md)
e [ADR 0048](../../decisions/0048-proof-lifecycle.md). A auditoria não encontrou
lacuna material que exija repetir P1–P7. A tentativa histórica foi concluída
em 2026-10-22 15:19:36 UTC, com autoridade nativa reconciliada por observação,
ponteiro idle e 15 recibos originais idênticos por hash. O bundle novo somente será criado para
outra prova, a partir de commit explícito limpo.

A etapa 6 continua como aceite independente da issue 0015: boot com MCP e
W.b precisam de janela/atuação do operador. Não foram executados poweroff,
pausa ou troca de autoridade nesta correção. Não há novo aceite F3/F5/F6.

## Critérios de conclusão da issue 0023

- [x] Diagnóstico e cronologia corrigidos, com evidências e limites declarados.
- [x] Tentativa histórica auditada e classificada sem apagar seus artefatos.
- [x] Helper possui encerramento, status e criação de tentativa nova explícitos.
- [x] Inputs executados têm proveniência verificável e independem do checkout mutável.
- [x] Upgrade preserva a preparação original e registra sua própria transição.
- [x] Devolução preserva exclusividade e registra autoridade/boot esperados.
- [x] Testes e fixture isolada cobrem falhas e transições relevantes.
- [x] Issue 0015 mantém boot com MCP e W.b como pendências próprias, sem equivalência com health OCI.
- [x] Plano, relatório e runbook refletem o resultado auditado e o ciclo operacional.

O fechamento da 0023 não concede automaticamente o aceite da 0015, do
installer F5.0 ou do executor MCP F6.0.

## Referências

- [Helper da prova](../../../scripts/positronic-core-proof.py): `gate`, `prepare`, `resume_prepare`, `post_boot`, `resume_native`, `upgrade`.
- [Unit de sistema](../../../systemd/positronic-core.service).
- [Plano F4.0 (arquivado em 22/10/2026)](POSITRONIC_F4_0_EXECUTION_PLAN.md).
- [Plano F5.0](../deprecated/04-POSITRONIC_F5_0_EXECUTION_PLAN.md).
- [Relatório histórico](../../reports/POSITRONIC_F40_2026-10-21.md).
- [Runbook e recuperação](../../guides/deprecated/f40-core-host-proof.md).
- [ADR 0046](../../decisions/0046-mcp-execution-ownership.md).
- [Issue 0015](../../issues/closed/0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md).
