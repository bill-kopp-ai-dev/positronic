# Issue 0025 — identidade de processo nos locks

Data: 2026-10-23. Contrato: [ADR 0051](../decisions/0051-file-lock-process-identity.md).

## Correção

FileLock publica boot_id e ticks de início do processo e recupera donos
comprovadamente substituídos por reboot ou reciclagem de PID. Todos os
consumidores recebem a correção pelo mesmo reexport e domínio de exclusão.
Installer nativo usa a mesma regra, inclusive bloqueio de diretório sem owner
legível. Não remove locks por conta própria.

Preservada compatibilidade: registro legado com PID vivo continua bloqueado;
PID local comprovadamente morto (ESRCH) continua recuperável. A redação inicial
da issue sobre legados era ambígua com o aceite do teste de dono morto:
a ADR explicita essa distinção. Host remoto, JSON inválido e identidade parcial
ou malformada não autorizam recuperação por identidade. Não há migração de HOME.

## Validação

- `packages/platform`: `bun test`, 9 testes, zero falhas; inclui exclusão
  entre processos, morte por SIGKILL, boot anterior com PID vivo, mesmo boot
  com start divergente, dono real vivo, legado vivo, remoto e inválidos.
- `packages/positronic-memory-graphify`: `bun test`, 40 testes, zero falhas.
- `packages/positronic-global-agent`: `bun test`, 42 testes, zero falhas;
  preservado o caso legado com PID morto.
- `bun typecheck` em Core, Platform e OpenCode: exit zero.
- `python3 positronic/tests/native-lock-test.py`: matriz com identidade real
  de /proc, PID vivo, PID morto, legado, remoto e registros inválidos passou.
- `python3 positronic/tests/native-attach-test.py`: 8 testes passaram.
- Catálogo regenerado via `positronic-fork.py catalog`; `verify` aprovou
  os 26 patches e as fronteiras de dependência.
- Smoke da release compilada em HOME temporária: owner sintético de boot
  anterior com PID do processo de teste ainda vivo foi recuperado; health
  respondeu; novo owner publicou boot/start; SIGTERM liberou o lock.

## Release

Build único: `/tmp/positronic-native-issue25-20261023-a`, Bun 1.4.2 conferido.
Versão: `0.1.0-native.bd995793dd91.dirty.f761aa703550`.
SHA-256: `739367e0fdedbcfd4f3f0e0291dfbccafbacf803af0f9ef1b41520d2a01d2ee4`.
`build-record.json` e `release/build.json` revisados, hashes de FileLock,
installer e binário conferidos. Dirty é explícito: build inclui as alterações
locais desta correção, sem commit automático.

O build emitiu avisos de assets skill-creator/project-bootstrap ausentes em
`/$bunfs/assets`; o fallback informado pelo build é o template determinístico.
Não houve erro de compilação ou de inicialização no smoke.

Baseline antes de instalar: serviço ativo, NRestarts=0, health 200,
`/session/status` vazio; agentmail, khan-calendar, deep-research, notes,
weather e osm conectados. Preservar HOME, projetos, config, Engine/contexto
e opt-in Journal. Nenhum reboot real faz parte desta validação; a regressão
é reproduzida por owner sintético, sem interromper o host.

## Implantação concluída

Installer executado após parar a autoridade e confirmar ausência de sessões
ativas. Release instalada em
`/home/bill/.local/share/positronic/native/739367e0fdedbcfd`.
Backup do installer:
`/home/bill/.local/state/positronic/backups/issue-0015-20261023T195052Z-bc68e9`.
A release anterior `2ae2d0143b2501d4` permanece disponível para rollback.
Não foram usados `--enable` ou `--linger`.

Verificações após start:

- `positronic --version` igual à candidata acima.
- ActiveState=active, SubState=running, Result=success, NRestarts=0.
- Health autenticado saudável e na versão esperada.
- Os seis MCPs do baseline continuam connected.
- HOME, projetos, opencodeConfig, environment/Journal, passwordFile,
  dockerContext e engine comparados com o baseline e preservados.
- `serve.lock/owner.json` contém boot atual e start numérico.
- Nova execução de `positronic` em PTY renderizou a TUI por dez segundos,
  sem `Unable to connect` ou TypeError e sem envio de prompt; somente esse
  processo de teste foi encerrado. TUIs antigas do operador não foram fechadas.

O lock órfão preservado na remediação original não foi alterado.
