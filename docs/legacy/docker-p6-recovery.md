# P6 update controller recovery

> **Scope:** This legacy runbook applies exclusively to an identified, existing P6 Docker installation. It is not a native update or rollback procedure; native installation and recovery use separate procedures. Do not perform state-changing actions without applicable operational authorization.

This procedure applies to the versioned P6 controller of an identified Docker installation. Verify the installation status in the affected environment. Use only that installation's configuration and artifacts. The commands below are for the host operator. Starting the controller and the explicitly described restore and reconciliation operations change deployment state; diagnostic commands are read-only.

<a id="identificar-e-preservar"></a>
## Identify and preserve

1. Locate the controller unit and its private configuration without printing credentials: `systemctl --user cat positronic-update-controller.service`. Use that unit's `POSITRONIC_UPDATE_CONTROLLER_CONFIG` path as `CONFIG`; do not use another installation's configuration.
2. Inspect only the required fields: `jq '{ledgerDirectory, barrierDirectory, snapshotDirectory, composeFile, projectDirectory, docker, socket, target, targetUnit, controllerUnit, services, releaseServices, restoreTargets}' "$CONFIG"`. The inventory contains private paths; keep the output private. Identify the Engine by the configured socket, not the default Docker context.
3. Read `ledger.json` in `ledgerDirectory`, `intents.jsonl` if present, and `barrier.json` in `barrierDirectory`. Do not interpret a missing, unreadable, partial or inconsistent record as authorization to repeat an effect. Correlate `active`, ID, transitions, intents and barrier ID; a request in `awaiting-barrier` may have installed the barrier before `admitted`. `finalizing-*` may already have released the barrier before the terminal transition.
4. Preserve private copies of the ledger, intents, barrier and configuration, and identify the snapshot and build record linked to the request. Do not copy credential values for diagnosis. Preserve current session data; do not restore a state backup over inputs admitted later.
5. Consult `systemctl --user status <controllerUnit> <targetUnit>` and `journalctl --user -u <controllerUnit> -b`. Inspect the effective Compose configuration and containers on the configured socket and project; compare immutable image IDs, health and services with the candidate and snapshot. For `executor`, also compare the installed executable hash, retained bytes and effective unit process. Verify units, drop-ins, files and effective configuration against the snapshot inventory. A tag, PID or active unit alone does not prove identity or health. Check ownership and active leases; never infer drain from a PID in another namespace or delete locks because of a timeout.

<a id="decidir-conforme-o-estado"></a>
## Decide according to state

| State | Supported action |
| --- | --- |
| `awaiting-barrier`, `admitted`, `releasing`, `drained`, `switching`, `verifying`, `rolling-back` | After correcting unit unavailability and confirming configuration, records and ownership, resume the same controller and request. It validates authorization and observes effects; do not submit another request or resend a switch or restore. In `admitted`/`releasing`, wait for the requester and leases to release. `drained` with an already recorded switch intent requires manual recovery. |
| `finalizing-success`, `finalizing-rollback`, `finalizing-cancellation` | Correct the cause of the release failure and resume the controller; release is idempotent and bound to the request. Do not remove `barrier.json` manually. |
| `needs-manual-recovery` | Use the explicit procedure below after inspecting intents and effective state. The normal controller does not perform effects in this state. |
| `succeeded`, `rolled-back`, `cancelled` | Check actual state, absence of an active request and the barrier; divergence or corruption requires investigation, not editing records. |

To resume **only** a supported state after the investigation above, use `systemctl --user start <controllerUnit>` and recheck status, ledger, intents and barrier. The service uses a non-blocking lock; if another instance is active, do not start a second authority by another route. Do not bypass authorization, inventory, Engine or snapshot validation errors. Keep the barrier closed if there is ambiguity or a restore failure.

<a id="restaurar-e-reconciliar-um-pedido-em-recuperação-manual"></a>
## Restore and reconcile a request in manual recovery

Use the same Bun and helper specified in the unit's `ExecStart`, with the installation's user and `CONFIG`. Set `BUN`, `HELPER` and `REQUEST_ID` to those values and the inspected active ID. The commands do not accept deployment paths or operations from the request; they use only the configured host inventory.

1. If neither a `restore` nor a `manual-restore` intent exists, and inspection confirms restoration is necessary and safe, run:

   ```sh
   POSITRONIC_UPDATE_CONTROLLER_CONFIG="$CONFIG" "$BUN" "$HELPER" --manual-restore "$REQUEST_ID"
   ```

   The command validates the original authorization, barrier, drain, snapshot, retained image and inventory; it records `manual-restore` before the effect. It does not release the barrier or complete the request. A failure or lost response makes the effect uncertain: do not repeat the command. If a restore intent already exists, the action is refused; inspect the state, complete restoration through intervention appropriate to the inventory, and confirm the artifacts before proceeding. Do not blindly resend an uncertain restore.
2. With the previous release restored and active, run:

   ```sh
   POSITRONIC_UPDATE_CONTROLLER_CONFIG="$CONFIG" "$BUN" "$HELPER" --manual-reconcile "$REQUEST_ID"
   ```

   Under the controller lock, the operation checks authorization, barrier ID, absence of leases, snapshot and retained image, files and permissions, systemd/Compose fingerprint, running identity and health. It records `manual-reconcile`, writes `finalizing-rollback`, releases the barrier and records `rolled-back`. Divergence or error maintains exclusion. If release fails after recording `finalizing-rollback`, resume the normal controller as in the table above.
3. Check terminal state, absence of an active request, the open barrier, identity and health; record the incident without credentials. Resume pending inputs through their normal mechanisms. If you cannot establish the facts, maintain the barrier and preserve evidence for investigation.

Do not edit the ledger, intents or barrier, delete locks, repeat an uncertain intent or perform global cleanup to unblock the system. Validate the snapshot's identity and inventory before any restore; the mere presence of files does not prove integrity.

<a id="limite-da-prova"></a>
## Evidence limits

Controller, ledger and barrier tests exercise finalization restart, ambiguous requests, restore failure, conflicts, corruption and leases. The integrated fixture exercises explicit restoration and exit from `needs-manual-recovery` through barrier release using temporary systemd and Engine instances. A restore already started with an uncertain result still requires inspection and intervention according to actual state; the helper does not automatically repeat it.
