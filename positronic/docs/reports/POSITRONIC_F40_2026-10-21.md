# F4.0.2 — Prova do core persistente com boot

- **Data de início:** 2026-10-21.
- **Estado:** F4.0.2 concluída; P1–P7 passaram. G-4.0-B aprovado em 2026-10-21.
- **Plano:** [F4.0.2](../plans/closed/POSITRONIC_F4_0_EXECUTION_PLAN.md#f402--prova-do-agente-em-container-persistente-com-boot) (arquivado em 22/10/2026).
- **Roteiro:** [comandos, evidências e recuperação](../guides/f40-core-host-proof.md).

## Entrega local

[Unit de sistema](../../systemd/positronic-core.service) com `oneshot`,
`RemainAfterExit`, `Restart=no`, dependência de `docker.service`, binds em
`RequiresMountsFor`, Engine local e Compose/env/projeto fixos. Setup renderiza
o path deste checkout; start espera health e stop conserva volumes.
Habilitação das units continua sendo comando explícito do operador.

[Helper da prova](../../scripts/positronic-core-proof.py) prepara outro corte,
pausa writers previamente autorizados, captura estado/HOME, verifica restore
e SQLite e testa a imagem sobre cópia sem rede antes de liberar o estado real.
Exige exclusividade, hold nativo, Engine e inputs fixados. Inclui verificação
autenticada/UID/GID, ciclos pela unit, observação inicial do boot, upgrade de
segunda candidata limpa e retomada nativa após desabilitar o core.

[Comparação offline](../../scripts/positronic-core-state.ts) registra alterações
e preservação de payloads/identidade/ownership/modos/symlinks. Rejeita remoções
e alterações fora dos domínios operacionais esperados; manifests e diffs ficam
privados. Não consulta Memory em runtime nem reivindica seu aceite Docker.

## Verificação local

- Sete testes Python: mapeamento/imagem, settings duplicados, exit codes
  69/73/78, Engine fixo, mounts sobrepostos e receipts de boot inválidos.
- Verificador de restore no host: owners/modos/paths/bytes/hash do archive e
  SQLite em URI read-only. A primeira revalidação via bind Docker apresentou
  UID overflow `65534` somente dentro do namespace auxiliar; `lstat` no host
  confirma UID/GID iguais (`65532:1000`) na origem e na cópia. A revalidação
  passou a comparar pelo host para preservar a identidade observada no host.
  A execução parou ao classificar um symlink para arquivo e não gravou um
  resultado integral da revalidação. O verificador foi corrigido e seu teste
  agora cobre esse caso. Na retomada seguinte, SQLite read-only havia deixado
  sidecars na restauração validada e um arquivo de runtime havia sido tocado
  durante a abertura do banco, causando 12 diferenças na comparação tardia.
  `resume-prepare` agora reextrai cada archive para uma cópia privada limpa,
  compara bytes e metadados antes de abrir bancos e reutiliza o recibo SQLite
  da captura, associado ao hash idêntico do archive. A nova execução do host
  ainda está pendente.
- Três testes Bun com filesystem real temporário: hashes, metadata, symlinks,
  exclusões de cache/tmp, alterações permitidas e perda/re-semeadura indevida.
  Executados no Bun disponível no host (`1.4.2`); a prova de cópia ainda precisa
  exercitar o Bun `1.3.14` da imagem fixada.
- `systemd-analyze verify` da unit renderizada: exit 0.
- `bun run check:arch`: 26 patches, fronteiras e cobertura ADR/test verificadas.
- Primeira execução de `prepare` no terminal: corte, dois archives, restores,
  checks SQLite e fixture healthy passaram. A comparação marcou três arquivos
  de lock em `runtime/state/opencode/locks/` removidos durante shutdown como
  inesperados; o estado real permaneceu intocado. O comparador agora permite
  essa remoção transitória específica, preserva a lista completa do delta e
  continua bloqueando perda de outros arquivos. Os testes cobrem lock efêmero
  versus remoção de banco durável.

## Execução no host

Em 2026-10-21, `resume-prepare` concluiu usando o corte e os archives existentes.
Uma extração limpa de cada archive passou pela comparação no host; o recibo
SQLite da captura passou e corresponde ao hash do archive. A fixture candidata
permaneceu healthy e a comparação do estado real não encontrou delta bloqueante.
Uma primeira retomada após essa validação encontrou um campo `engineId` ausente
no baseline ao gravar o recibo final; o salvamento foi corrigido para usar o ID
do Engine já verificado, e a segunda retomada concluiu. O fluxo agora reutiliza
recibos limpos válidos em novas retomadas.
A unit nativa ficou `inactive/disabled` sob o hold; os seis containers autorizados
estão parados. `setup` instalou a unit e ela foi habilitada. A primeira subida
passou o preflight e iniciou o container healthy, mas `ExecStartPost` falhou:
`docker top -eo uid,gid,comm` omitia o PID exigido pelo Docker. O container foi
parado. A comparação após essa curta execução passou, com zero alterações
inesperadas no estado e nenhum delta no HOME. O probe agora inclui
`pid,uid,gid,comm`; o novo hash foi registrado em `prepared.json` junto ao
recibo privado `runtime-fix-review.json`, e a unit foi reiniciada com `ready`
aprovado. `before-boot` então revelou outro bug no gate: `docker ps -q`
devolvia IDs abreviados, incompatíveis com IDs completos do Compose. A
enumeração agora usa `--no-trunc`; estado/HOME foram observados, o pin foi
atualizado com `runtime-fix-review-2.json` e `preflight` passou com o core
ativo. `before-boot` passou P1–P4. P1/P2 provaram health autenticado, rejeição
sem autenticação, UID/GID 1000:1000, versão fixada, mounts aprovados e ausência
do socket Docker. P3 passou com payloads duráveis preservados, zero deltas
inesperados e alterações limitadas a runtime/logs/heartbeats/schedules e locks
transitórios; o HOME não mudou. P4 stop/start também passou, sem deltas
inesperados e com HOME inalterado. Unit está `active (exited)` e container
healthy. Depois, o operador confirmou poweroff completo seguido de religamento
físico. O observador registrou novo boot, ativação da unit antes de
`multi-user.target`, container healthy/autenticado e nenhuma inicialização pelo
próprio observador. P5 passou. P6 passou com zero adições, zero remoções,
zero diferenças inesperadas e preservação de identity, journals,
journal-state, memory, MCP, global-skills, policy, state, agents e goals. As
sete mudanças aceitas foram em heartbeats, logs, WAL/SHM, dispatcher e
schedules. Evidências privadas: `p5-observed.json`, `p6-summary.json` e
`post-boot.json` dentro de `~/.local/share/positronic/f40/proof-20261021T213615359124Z`.

| Prova | Resultado | Evidência real |
|---|---|---|
| Backup/restore/fixture isolada | Preparação concluída; restore limpo verificado e fixture preservada | `prepared.json` e `backup-*/resume-validation-*` privados |
| Unit instalada/habilitada | Ativa; `ready` passou. Dois bugs nos probes foram corrigidos e fixados; P1–P4 concluídos | `service-ready.json`, `before-boot.json`, `runtime-fix-review*.json` privados |
| P1 — serviço healthy | Passou | `service-ready.json` + `p1-p2.json` privados |
| P2 — autenticação/versão/UID/GID | Passou | `p1-p2.json` privado |
| P3 — estado real preservado | Passou; sem perda inesperada, mudanças em runtime/logs/heartbeats/schedules/locks | `p3-summary.json` e diff privado |
| P4 — stop/start | Passou; sem deltas inesperados e HOME inalterado | `p4-summary.json` e diff privado |
| P5 — poweroff + boot automático | Passou; poweroff físico confirmado pelo operador; unit iniciou o core healthy antes da observação | `p5-observed.json` + `post-boot.json` privados |
| P6 — persistência após boot | Passou; zero deltas inesperados; payloads duráveis preservados | `p6-summary.json`, `p6/diff.json` e `post-boot.json` privados |
| P7 — upgrade | Passou; backup/restore verificados, estado durável preservado, core healthy na nova imagem, imagem anterior retida | `upgrade/candidate.json`, `upgrade/{state,process-home}/accepted.json`, `p7-summary.json`, `p7.json` privados |

A imagem ativa após P7 é `sha256:2a85d512b0d8fd848fa2edb3a009b45b2ed0c04a9c08ca2ac116c0f21495b55b`,
versão `0.1.0-dev.f699f311d224`, commit limpo
`f699f311d224dd2ad7cccf8a6c1191cf196d2888`. O core final ficou healthy e
autenticado, rejeitou health sem autenticação, manteve UID/GID 1000:1000,
mounts aprovados e `docker.sock` ausente. P7 comparou o estado depois do
upgrade com o backup: zero adições, zero remoções, zero diferenças
inesperadas e cinco mudanças operacionais em log, SQLite/WAL/SHM e schedules;
identity, journals, journal-state, memory, MCP, global-skills, policy, state,
agents e goals foram preservados. O HOME do processo não teve delta. A imagem
anterior `sha256:86a81e1f1ac5ff632ea0cf23ad70793d3cfdcd789211c16afd235c5edd21a8f0`
foi mantida no Engine. Backup e recovery estão em
`~/.local/share/positronic/f40/proof-20261021T213615359124Z/upgrade/`;
`previous-compose.env` e `candidate.json` preservam os IDs/configuração. O
procedimento de recuperação está documentado em
[`f40-core-host-proof.md`](../guides/f40-core-host-proof.md#recuperação).
Evidência da proveniência da candidata: `upgrade-build-modefix/build-record.json`
no diretório privado da prova.

O helper `build-upgrade` original gerou `entrypoint.ts` como `0600`, pois a
prova usa `umask 077` e o build propagou os modos do worktree. Essa imagem foi
rejeitada antes de iniciar o uso. A candidata aprovada foi reconstruída em
worktree temporário com modos alinhados ao índice Git; o entrypoint foi
confirmado `0644`. A aprovação final do P7 foi executada pelo operador em
terminal interativo para autenticar `sudo`. Depois de fechar a evidência,
`build-upgrade` foi corrigido para reduzir a umask somente durante a criação do
worktree/build e restaurar a umask privada ao terminar; o runtime e a prova P7
não foram alterados por essa correção.

## Adendo — 2026-10-22: aceite histórico e topologia atual

A [auditoria da issue 0023](./POSITRONIC_ISSUE_0023_2026-10-22.md) confirmou
a cadeia de boot/checkpoints e recalculou os quatro archives, todos iguais
aos hashes dos recibos de captura/restore. Não houve nova extração. A
confirmação humana de poweroff registrada acima continua sendo o atestado de
P5; um boot ID novo não substitui essa confirmação. P7 ocorreu em
2026-10-22 00:32:21 UTC (21/10 local), antes da alteração pós-prova do helper.

P1–P7/G-4.0-B permanecem aceitos historicamente. Após devolução ao nativo e
escritas posteriores, o corte antigo não é retomável. O novo fluxo registra
encerramento terminal e mantém os artefatos, com reconciliação observacional
do host já devolvido. Não é necessário repetir a prova para sanar o ponteiro.

Os comandos e pins descritos no corpo deste relatório documentam a execução
de 21/10; não são instrução para editar recibos atuais. O [runbook revisado](../guides/f40-core-host-proof.md)
e a [ADR 0048](../decisions/0048-proof-lifecycle.md) exigem bundle por commit,
preparação imutável e handoff explícito nas próximas tentativas. Isso não
concede boot MCP/W.b da issue 0015 nem gates do installer F5.0.
