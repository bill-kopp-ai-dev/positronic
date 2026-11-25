# P6 — recuperação do controlador de atualização

> **Revisão 2026-11-17 — [ADR 0057](../../positronic/docs/decisions/0057-native-agent-runtime.md):** Runbook legado válido exclusivamente para uma instalação Docker P6 identificada e ainda existente. Não é procedimento de atualização ou rollback nativo; o procedimento nativo deverá ser qualificado em F5. Não executar ações mutantes sem autorização operacional aplicável.


Este procedimento se aplica ao controlador P6 versionado de uma instalação Docker identificada. A situação de instalação deve ser verificada no ambiente afetado. Use apenas a configuração e os artefatos da instalação afetada. Os
comandos abaixo são para o operador host. O início do controlador, a
restauração e a reconciliação indicados explicitamente alteram o estado do
deployment; os comandos de diagnóstico são de leitura.

## Identificar e preservar

1. Localize a unit do controlador e sua configuração privada, sem imprimir
   credenciais: `systemctl --user cat positronic-update-controller.service`.
   Use o caminho de `POSITRONIC_UPDATE_CONTROLLER_CONFIG` dessa unit como
   `CONFIG`; não use a configuração de outra instalação.
2. Inspecione somente os campos necessários: `jq '{ledgerDirectory,
   barrierDirectory, snapshotDirectory, composeFile, projectDirectory, docker,
   socket, target, targetUnit, controllerUnit, services, releaseServices,
   restoreTargets}' "$CONFIG"`. O inventário contém caminhos privados; mantenha
   a saída privada. Identifique o Engine pelo socket configurado, não pelo
   contexto Docker padrão.
3. Leia `ledger.json` no `ledgerDirectory`, `intents.jsonl` se existir e
   `barrier.json` no `barrierDirectory`. Não interprete registro ausente,
   ilegível, parcial ou divergente como autorização para repetir um efeito.
   Correlacione `active`, ID, transições, intenções e ID da barreira; um pedido
   em `awaiting-barrier` pode ter barreira instalada antes de `admitted`.
   `finalizing-*` pode já ter liberado a barreira antes da transição terminal.
4. Preserve cópias privadas do ledger, intenções, barreira e configuração e
   identifique o snapshot e build record vinculados ao pedido. Não copie
   valores de credenciais para diagnóstico. Preserve os dados atuais da sessão;
   não restaure um backup de estado sobre entradas admitidas posteriormente.
5. Consulte `systemctl --user status <controllerUnit> <targetUnit>` e
   `journalctl --user -u <controllerUnit> -b`. Observe o Compose efetivo e os
   containers no socket e projeto configurados; compare image IDs imutáveis,
   saúde e serviços com a candidata e o snapshot. Para `executor`, compare
   também o hash do executável instalado, os bytes retidos e o processo efetivo
   da unit. Confirme units, drop-ins, arquivos e configuração efetiva contra o
   inventário do snapshot. Uma tag, PID ou unit ativa isoladamente não prova
   identidade ou saúde. Verifique ownership e leases ativos; nunca infira drain
   de PID de outro namespace ou apague locks por timeout.

## Decidir conforme o estado

| Estado | Ação suportada |
| --- | --- |
| `awaiting-barrier`, `admitted`, `releasing`, `drained`, `switching`, `verifying`, `rolling-back` | Após corrigir indisponibilidade da unit e confirmar configuração, registros e ownership, retome o mesmo controlador e pedido. Ele valida autorização e observa efeitos; não submeta outro pedido nem reenvie troca/restauração. Em `admitted`/`releasing`, aguarde a liberação da solicitante e dos leases. `drained` com intenção de troca já gravada exige recuperação manual. |
| `finalizing-success`, `finalizing-rollback`, `finalizing-cancellation` | Corrija a causa da falha de liberação e retome o controlador; a liberação é idempotente e vinculada ao pedido. Não remova `barrier.json` manualmente. |
| `needs-manual-recovery` | Use o procedimento explícito abaixo, após inspecionar as intenções e o estado efetivo. O controller normal não executa efeitos neste estado. |
| `succeeded`, `rolled-back`, `cancelled` | Confira o estado real, a ausência de pedido ativo e a barreira; divergência ou corrupção exige investigação, não edição de registros. |

Para retomar **somente** um estado suportado, após a investigação acima, use
`systemctl --user start <controllerUnit>` e consulte novamente status, ledger,
intenções e barreira. O serviço possui lock não bloqueante; se outra instância
estiver ativa, não inicie uma segunda autoridade por outro caminho. Se houver
erro de autorização, inventário, Engine ou snapshot, não contorne a validação.
Em caso de ambiguidade ou falha de restauração mantenha a barreira fechada.

## Restaurar e reconciliar um pedido em recuperação manual

Use o mesmo Bun e helper indicados em `ExecStart` na unit, com o mesmo usuário e
`CONFIG` da instalação. Defina `BUN`, `HELPER` e `REQUEST_ID` com esses valores
e o ID ativo inspecionado. Os comandos não aceitam caminhos ou operações de
deployment vindos do pedido; usam somente o inventário host configurado.

1. Se não existe intenção `restore` nem `manual-restore`, e a inspeção confirma
   que a restauração é necessária e segura, execute:

   ```sh
   POSITRONIC_UPDATE_CONTROLLER_CONFIG="$CONFIG" "$BUN" "$HELPER" --manual-restore "$REQUEST_ID"
   ```

   O comando valida a autorização original, barreira, drain, snapshot, imagem
   retida e inventário; registra `manual-restore` antes do efeito. Ele não libera
   a barreira nem conclui o pedido. Uma falha ou perda da resposta torna o efeito
   incerto: não repita o comando. Se já houver intenção de restauração, a ação é
   recusada; inspecione o estado, conclua a restauração por intervenção adequada
   ao inventário e confirme os artefatos antes de prosseguir. Não reenvie uma
   restauração incerta às cegas.
2. Com a release anterior restaurada e ativa, execute:

   ```sh
   POSITRONIC_UPDATE_CONTROLLER_CONFIG="$CONFIG" "$BUN" "$HELPER" --manual-reconcile "$REQUEST_ID"
   ```

   Sob o lock do controlador, a operação verifica a autorização, o ID da barreira,
   ausência de leases, snapshot e imagem retida, arquivos e permissões, fingerprint
   systemd/Compose, identidade executada e saúde. Ela registra `manual-reconcile`,
   grava `finalizing-rollback`, libera a barreira e registra `rolled-back`.
   Divergência ou erro mantém a exclusão. Se a liberação falhar após gravar
   `finalizing-rollback`, retome o controlador normal como na tabela acima.
3. Confira o estado terminal, a ausência de pedido ativo, a barreira aberta,
   identidade e saúde; registre o incidente sem credenciais. Retome entradas
   pendentes por seus mecanismos normais. Se não puder estabelecer os fatos,
   mantenha a barreira e preserve as evidências para investigação.

Não edite ledger, intents ou barreira, não apague locks, não repita uma intenção
incerta e não faça cleanup global para desbloquear. O snapshot deve ser validado
por identidade e inventário antes de qualquer restauração; a simples presença
dos arquivos não prova integridade. O contrato geral de rollback está no
[plano pai](../../positronic/docs/plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md#8-rollback-e-condições-de-interrupção).

## Limite da prova

Os testes de controller, ledger e barreira exercitam reinício de finalização,
pedido ambíguo, falha de restauração, conflitos, corrupção e leases. A fixture
integrada exercita a restauração explícita e a saída de `needs-manual-recovery`
até a liberação da barreira em systemd/Engine temporários. Uma restauração já
iniciada com resultado incerto continua exigindo inspeção e intervenção conforme
o estado real; o helper não a repete automaticamente. Resultados estão no
[plano P6](../../positronic/docs/plans/closed/POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md#13-status-e-histórico).
