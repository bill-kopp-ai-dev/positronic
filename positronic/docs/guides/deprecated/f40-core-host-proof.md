# F4.0.2 — Prova persistente e encerramento da tentativa

> **Arquivo histórico.** Este procedimento descreve uma prova específica de
> 2026 para o agente em container, não o processo de instalação ou migração
> nativa definido pela [ADR 0057](../../decisions/0057-native-agent-runtime.md).
> Os comandos e requisitos abaixo pertencem à prova histórica e não autorizam
> iniciar uma nova tentativa, alterar a implantação atual ou migrar HOME.

Revisão 2026-10-22: [ADR 0048](../../decisions/0048-proof-lifecycle.md),
[issue 0023](../../issues/closed/0023-f402-cancelled-by-input-drift-and-reboot.md).
Este é o harness local F4.0, não o installer F5.0. Não migra HOME e não
executa poweroff. Os comandos Python rodam como Bill; somente controle e
instalação da unit de sistema usam sudo.

## Estado histórico e nova tentativa

A tentativa `proof-20261021T213615359124Z` concluiu P1–P7. A auditoria está no
[relatório 0023](../../reports/POSITRONIC_ISSUE_0023_2026-10-22.md). Sua classificação
histórica não autoriza retomar o corte após escritas nativas. Não apagar
`f402-active.json`, editar pins ou usar `resume-prepare` para resselar código.

```bash
python3 positronic/scripts/positronic-core-proof.py status
python3 positronic/scripts/positronic-core-proof.py status --attempt /home/bill/.local/share/positronic/f40/proof-20261021T213615359124Z
```

`status` informa o estado registrado, não substitui health atual. Estados:
`sealed` → `preparing` → `prepared` → `running` → `completed` ou `cancelled`.
Um `p7.json` ainda não é encerramento. `complete` exige auditoria e atestado
humano; `cancel` registra interrupção sem conceder aceite. `closed.json` é
terminal. Se o processo morrer depois desse recibo e antes do ponteiro,
repetir o mesmo encerramento com `--attempt` reconcilia apenas o ponteiro.
Há lock entre operações e histórico privado de cada substituição do ponteiro.

## 1. Selar código antes de pausar writers

Usar checkout limpo, commit explícito e igual ao HEAD. Antes de abrir a janela,
revisar o env privado `~/.local/share/positronic/f40/compose.env`: imagem local
por ID imutável, UID/GID 1000, estado existente, process HOME separado, secret
privado, projeto cevap-unesp RO e porta loopback 14096. Docker Engine e
`docker.service` precisam estar habilitados/ativos por decisão do operador.

```bash
python3 positronic/scripts/positronic-core-proof.py seal --commit <SHA-completo>
```

`seal` não pausa writers. Recusa outra tentativa aberta, hold remanescente,
unit OCI habilitada/ativa ou container Compose residual. Cria diretório novo,
bundle dos blobs Git e cópia do env. Os bytes do checkout e do bundle são
conferidos contra os blobs; o manifesto inclui pause/resume. Helper e imagem
têm revisões distintas. Usar o path devolvido nos comandos seguintes:

```bash
PROOF=/home/bill/.local/share/positronic/f40/proof-<timestamp>
PROOF_HELPER="$PROOF/bundle/positronic/scripts/positronic-core-proof.py"
python3 "$PROOF_HELPER" prepare
```

A partir daqui, executar o helper do bundle. Mudar o checkout não altera a
prova; modificar o bundle, manifesto ou env bloqueia avanço. A unit usa
exclusivamente bundle e env da tentativa. Nunca instalar a unit de um checkout
novo para tentar continuar um corte antigo.

`prepare` registra baseline específico da tentativa e verifica o nativo atual,
para os seis containers Percival autorizados, pausa a ponte e confere
exclusividade de processos e mounts RW. O baseline global legado não é
reutilizado. Captura estado e process HOME separadamente, verifica estabilidade,
hash, restore isolado, bytes/estrutura/owners/modos/symlinks e SQLite.
Descendentes de `runtime/tmp` e `runtime/cache` são excluídos. A candidata roda
sobre outra extração, sem rede/socket Docker, com secret sintético, raiz RO,
UID/GID aprovados e projeto RO. Falhas não retomam writers automaticamente.
São necessários pelo menos 24 GiB livres.

Archives e recibos são privados. `prepared.json` é a preparação original e
permanece imutável. Se a captura completa/fixture healthy foi interrompida
antes do aceite, `resume-prepare` revalida uma extração limpa, fixture e origem;
reutiliza o check SQLite associado ao mesmo archive. Captura incompleta ou
ambígua exige diagnóstico e cancelamento/devolução antes de tentativa nova.

## 2. Unit, P1–P4 e janela

```bash
python3 "$PROOF_HELPER" setup
sudo systemctl enable --now positronic-core.service
python3 "$PROOF_HELPER" before-boot
```

`setup` renderiza e valida a unit, instala e recarrega systemd; não habilita.
Unit preexistente diferente é preservada. A unit é oneshot/RemainAfterExit,
Requires/After Docker, Before multi-user.target, Engine local fixado. O preflight
exige hold do nativo, restore/fixture, inputs e exclusividade; **permite o core
OCI ativo**. Readiness aguarda healthy por até 180 segundos e verifica health
autenticado, recusa sem senha, versão, processo UID/GID, hardening e mounts.
Preserva exit codes 69/73/78. O core não recebe socket Docker.

`before-boot` registra P1/P2 e compara estado/HOME offline antes/depois do
stop/start da unit (P3/P4). Só alterações operacionais inventariadas são
aceitas; perda de payload durável bloqueia avanço. Deixa core ativo.

Poweroff requer janela explícita com o operador. Depois de revisar P1–P4,
o operador executa `sudo systemctl poweroff` e religa fisicamente. Antes de
qualquer start/Compose manual:

```bash
python3 "$PROOF_HELPER" post-boot
```

O observador exige boot novo, unit enabled/active, InvocationID correspondente,
ativação anterior a multi-user.target e mesmo container/start do readiness.
Salva a observação antes de parar/comparar P6 offline e retomar pela unit.
Boot ID novo não distingue reboot de poweroff; registrar atestado humano de
poweroff/religamento e ausência de start manual no relatório da tentativa.

## 3. Segunda imagem e P7

```bash
python3 "$PROOF_HELPER" build-upgrade --source-repository /home/bill/Projects/alternative-positronic --commit <SHA-da-segunda-imagem>
python3 "$PROOF_HELPER" upgrade
```

O build usa worktree isolado do commit explícito; não inclui alterações locais.
P7 exige P5/P6, outra imagem limpa por ID e proveniência coerente. Para o core,
captura backup/restore novo, testa a segunda imagem sobre cópia e confere que
estado/HOME reais não mudaram. Guarda `upgrade/previous-compose.env` e os dois
IDs. Altera somente o env da tentativa e grava `upgrade-transition.json`, com
preparação anterior/posterior e hash da preparação original. Não reescreve
`prepared.json`. O gate aplica a transição validada e preserva inputs executáveis.

Inicia pela unit, verifica health, para/compara offline e retoma. `p7.json`
registra o resultado. Não há pull, prune, remoção de volumes ou rollback de dados.

## 4. Devolver autoridade e encerrar

Antes da devolução, revisar compatibilidade do estado pós-prova com o binário
nativo do baseline da tentativa (config, seed e schema; health não prova essa
compatibilidade). Criar recibo privado com os campos abaixo, usando os hashes
reais de `native-baseline.json` e registrando a revisão em `reason`:

```json
{
  "attempt": "/home/bill/.local/share/positronic/f40/proof-<timestamp>",
  "compatible": true,
  "reason": "Referência da revisão de config, seed, schema e deltas",
  "binarySha256": "<hash do baseline>",
  "nativeConfigSha256": "<hash do baseline>"
}
```

Com a devolução decidida, parar/desabilitar a unit. Confirmar parada também
pelo Compose e remover **somente o container agent parado**, conservando volumes,
backups, imagens e demais workloads. Ausência da unit não prova ausência do
container; restart policy pode atuar independentemente dela.

```bash
sudo systemctl disable --now positronic-core.service
/usr/bin/docker --host unix:///var/run/docker.sock compose --project-name positronic-core --env-file "$PROOF/compose.env" -f "$PROOF/bundle/positronic/compose/core.compose.yml" -f "$PROOF/bundle/positronic/compose/core.host-test.override.yml" stop agent
/usr/bin/docker --host unix:///var/run/docker.sock compose --project-name positronic-core --env-file "$PROOF/compose.env" -f "$PROOF/bundle/positronic/compose/core.compose.yml" -f "$PROOF/bundle/positronic/compose/core.host-test.override.yml" rm -f agent
python3 "$PROOF_HELPER" resume-native --compatibility "$PROOF/native-compatibility.json"
python3 "$PROOF_HELPER" complete --reason "P1–P7 aceitos e autoridade devolvida" --authority native --attestation /caminho/relatorio-com-atestado.md
```

Se a unit já não existir, observar seu estado e usar o Compose selado para
parar/remover o agent. Não instalar outra unit para cumprir essa etapa.
`resume-native` exige exclusividade e config/binário do baseline; restaura
somente serviços/containers previstos, registra progresso e verifica health
nativo autenticado, binário/UID do MainPID, Engine, enabled/linger e estados por
ID/policy. Falhas parciais conservam os recibos; não reiniciar para fabricar um
resultado. Se o host **já foi devolvido**, `complete --authority native` observa
e reconcilia esse estado, sem repetir stop/start ou compatibilidade retroativa.

`complete` audita archives/recibos, boot/InvocationID e P1–P7; exige o arquivo
com o atestado humano. Grava `closed.json` e retira a tentativa do ponteiro
ativo, preservando seu histórico. O arquivo do atestado deve referir esta
prova; sua veracidade é responsabilidade do operador, não inferência do helper.

Para interromper antes de concluir P1–P7, usar `cancel --reason ... --authority
native` após devolução. Alternativamente, `cancel --authority none` exige hold,
boot nativo bloqueado e nenhum writer; não concede aceite. A devolução posterior
continua possível pelo bundle preservado:

```bash
python3 "$PROOF_HELPER" resume-native --attempt "$PROOF" --compatibility "$PROOF/native-compatibility.json"
```

Essa recuperação não reabre a prova nem altera seu resultado terminal. Revisa
compatibilidade e exclusividade mesmo se houver env OCI parcial; não usa esse
env para iniciar OCI. Novo `seal` exige hold anterior resolvido e baseline novo.
Este harness não mantém OCI como autoridade depois de encerrar a tentativa.

## Falhas e registro

`last-command-error.json` mantém diagnósticos privados. Não publicar config,
secrets, archives, manifests ou diffs sem revisão. Falha entre alteração do env
e transição bloqueia avanço; não editar pins nem sobrescrever a preparação para
contorná-la. Preservar o corte pós-falha, diagnosticar e devolver/cancelar com
compatibilidade revisada. Recuperação de dados exige restore isolado e revisão
dos deltas; trocar imagem não desfaz escritas.

Publicar somente resumos sanitizados: IDs/versões/commits, UTC, resultados,
recibos de boot/restore/handoff e atestado humano. Aceite histórico G-4.0-B não
é health atual e não concede boot MCP/W.b da issue 0015, installer F5.0 ou
executor OCI F6.0. Não repetir poweroff apenas para sanar o ponteiro antigo.
