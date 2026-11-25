# F3.A — Dockerização local

> **Registro histórico arquivado.** Este relatório documenta a entrega local F3.A do agente em container.
> A [ADR 0057](../../decisions/0057-native-agent-runtime.md) define o agente nativo
> como alvo; os resultados abaixo não qualificam a futura release nativa. O
> deployment Docker existente mantém seus próprios procedimentos até o corte.

Data: 2026-10-19. Escopo: [F3.A](../../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f3a--dockerização).
Preparação: [F3.P](.././POSITRONIC_F3_BASELINE_2026-10-19.md).

## Estado da execução

**F3.A concluída localmente.** A candidata abaixo foi construída com os
dois worktrees limpos e o gitlink alinhado. Os commits de fechamento posteriores
atualizam somente documentação/evidências; a revisão que produziu a imagem
permanece explicitamente identificada. F3.8 revalida a origem após seu refactor.

| Identificador | Valor |
|---|---|
| Imagem local | `positronic:dev-07c54d5e6c7f` |
| Image ID (`docker image inspect`) | `sha256:143319f8e60ad8c55d4d045d4aef8667870bebbe801ba346f38351e2175f478a` |
| Superprojeto construído | `07c54d5e6c7f5f8b9008a758059904618c37292f` |
| Gitlink / HEAD efetivo do fork | `ea8fc8280a7c5501c131e8ca4683a88196b926e2` |
| Base upstream registrada | `3dd1b3053979971d8eb03ef37b29de07b892d95c` |
| SHA-256 delta base→fork | `b4cf412896c409ce5d52b6110c2a6d37eda34b03e9e17c6a242866615b575e70` |
| Versão / contrato | `0.1.0-dev.07c54d5e6c7f` / `pblabs-agent-runtime-v0.1` |
| Bun / plataforma | `1.3.14` / `linux/amd64` |
| Fontes de entrada | 7.370 arquivos com SHA-256, `dirty: false` |
| Lock do fork | SHA-256 `2139ed0df09a7e9cbcfb2190f87de5790c2537c4ae03fffb2e3db54ba5213ec2`, preservado |

Resumo verificável em [acceptance.json](.././f3a-2026-10-19/acceptance.json);
registro integral com comando/argumentos/pins/inputs em
[build-record.json.gz](.././f3a-2026-10-19/build-record.json.gz).
O image ID é local; não é publicação/digest homologado de registry.

## Implementação

- `positronic/Dockerfile` multi-stage e ignore por whitelist; Bun 1.3.14 e
  bases amd64 por digest; pacotes Debian por snapshot assinado e catálogo
  models.dev versionado/checksum; lock congelado sem alteração.
- Runtime independente do checkout, USER 10001:10001, shell/Git/ripgrep/CA,
  auditoria ELF de FFF/OpenTUI/watcher/bun-pty e do helper libc/libcrypto.
- Launcher `run`/`server`/`version`, default serviço autenticado, `execve`,
  paths/XDG/TMPDIR no HOME persistente, probe limitado GET `/global/health`.
- Seed exclusivo por dirfds/O_NOFOLLOW/linkat, SHA-256/fsync, modos 0700/0600,
  preservação de personalizações e recusa de symlinks/corridas/tipos inseguros.
- Config global efetiva, JSONC corrigido, assets/espelhos/scaffold empacotados;
  leitura estrita na imagem, sem substituir config inválida ou alternativa.
- Upgrades automáticos, CLI e HTTP bloqueados pelo canal compilado;
  SIGTERM fecha listener/instâncias. Cinco providers recebem secrets por
  mapeamentos explícitos; nenhum valor em argv/imagem/logs públicos.
- Scripts de build/procedência e smokes Docker/TUI/nativos versionados.
  O wrapper de typecheck também verifica o package OCI fora do fork.

Uso, dependências, entrypoints, paths, secrets e limites estão em
[docker-runtime.md](../../../../docs/guides/docker-runtime.md).

## Validação da candidata final

Os builds de trabalho guardaram diffs/hashes em `/tmp/positronic-f3a/`.
Todos os drivers foram repetidos na candidata limpa final, sem checkout
montado, com secrets sintéticos e sem rede externa nos containers.

| Verificação | Resultado |
|---|---|
| Docker integrado final | 20 grupos passaram: labels/version, healthy/unhealthy autenticados, UID, read-only/cap-drop, upgrades offline, exit codes, PTY, scaffold/Git, skills/commands, config, symlinks/overrides/assets/secrets, persistência/SIGTERM/integridade SQLite e probe adversarial |
| TUI real `docker run -it` | Home + `/agent-harness` + conteúdo `Positronic Global Rules`; saída 0, sem inferência |
| Artefato extraído, execução nativa | Graphify e SQLite leem global XDG efetivo; recall e Dream false; HOMEs distintos, sem migração |
| Seed C | Nove testes: personalização, concorrência, symlinks/dangling/ancestral, troca concorrente de ancestral, interrupção/retomada, tipo especial/modos e override/traversal |
| CLI/HTTP/serve do fork | Seis testes passaram |
| Skills/assets do fork | 18 testes passaram |
| Memory nativa do fork | 12 testes passaram sob umask 077, cobrindo Graphify/SQLite, CAS, restart, leases, corrupção e isolamento |
| Typecheck | Package OCI + 13 tarefas focadas passaram |

SIGTERM encerrou o servidor com status 0 em **0,387 s**, incluindo uma
instância com PTY ativo. Após recriar o container, `SOUL.md` manteve bytes,
modo 0400, UID/GID, inode e mtime; projeto/commit e arquivo da shell
persistiram. `PRAGMA quick_check` retornou `ok` para
`runtime/data/opencode/opencode-positronic-oci.db`. O seed conferiu os
14 destinos do manifesto desta revisão em 0600, UID/GID 10001:10001;
Journal permaneceu vazio. Contagens não são somadas entre tentativas.

### Evidências versionadas

- [Build bruto](.././f3a-2026-10-19/build.log.gz), [inspect OCI](.././f3a-2026-10-19/image-inspect.json),
  [version JSON](.././f3a-2026-10-19/version.json), [manifesto de assets](.././f3a-2026-10-19/assets.json).
- [20 grupos Docker](.././f3a-2026-10-19/smoke.json), [diff do filesystem](.././f3a-2026-10-19/docker-diff.txt),
  [log do servidor](.././f3a-2026-10-19/server.txt). O diff contém só os mountpoints
  injetados pelo Docker para init/secrets; nenhuma escrita do produto fora do HOME.
- [TUI](.././f3a-2026-10-19/tui.json) e [transcript PTY](.././f3a-2026-10-19/tui.ansi.gz);
  [config global em processos nativos](.././f3a-2026-10-19/native-config.json).
- [Seed C](.././f3a-2026-10-19/seed-tests.txt), [CLI/HTTP/serve](.././f3a-2026-10-19/cli-tests.txt),
  [skills](.././f3a-2026-10-19/skill-tests.txt), [Memory nativa](.././f3a-2026-10-19/memory-tests.txt),
  [typecheck](.././f3a-2026-10-19/typecheck.txt), [capabilities](.././f3a-2026-10-19/capabilities-check.txt).
- [Auditoria nativa](.././f3a-2026-10-19/native-audit.json), [ldd runtime](.././f3a-2026-10-19/ldd-runtime.txt),
  [metafile](.././f3a-2026-10-19/metafile.json.gz), listas e índices Debian no mesmo diretório.
- [SHA256SUMS](.././f3a-2026-10-19/SHA256SUMS) cobre todos os anexos.

Os nove testes C cobrem interrupção antes e depois da publicação e symlink
em cada nível privado HOME/raiz/identity. A conferência de ancestrais também
acontece no caminho que preserva arquivo existente. Os quatro objetos nativos
selecionados pelo metafile passaram em ELF amd64 e `ldd` contra o runtime,
sem SONAME ausente; bibliotecas de auditoria não são copiadas para a imagem.
Não houve warning crítico no build final.

## Achados durante a execução

1. Bun 1.3.14 recusou o build com code splitting por colisão de paths de
   chunks. Incluir nome no chunk e desativar tree shaking não resolveu.
   A variante OCI desativa splitting; workers, PTY e TUI foram exercitados.
   O Bun normativo foi mantido.
2. O parser do Bun 1.3.14 rejeitou `preload = []` no bunfig do Workshop.
   O arquivo agora declara `root = "./test"`, sem preload, permitindo a
   regressão com a versão fixada.
3. Dois testes de cópia de geração Memory falharam com a umask 022 do shell
   de desenvolvimento por permissões não privadas. A suíte nativa passou
   com umask 077, igual ao launcher candidato. Não se alterou a política de
   durabilidade; invocação direta de fontes deve preservar esse requisito.
4. O sandbox remapeia ownership de ancestrais e não representa o UID real
   para os testes adversariais C. Esses testes foram executados fora dele,
   sem alterar arquivos do operador. Os smokes core usam o usuário real
   10001:10001 dentro do container.
5. A revisão do wrapper passou a recusar arquivos globais alternativos antes
   de semear o JSONC default. Isso evita alterar silenciosamente a precedência
   de uma configuração preexistente; consolidação é ação explícita do operador.

## Limites preservados

Este é aceite local F3.A, anterior ao monorepo F3.8. Não constitui aceite
F3.0, G2, G-R7/G-R15 ou publicação F4. C08/C09/C10/C11 permanecem obrigatórios
nos seus gates. O HOME real não foi montado/modificado; só fixtures novas.
Memory com volume Docker continua diferida pela ADR 0022. Os backends foram
exercitados em processos nativos, sem provider real ou inferência. MCP no
core aguarda F5; nenhum socket/API do Docker foi montado no agente.
Sem promessa de imagem bit a bit: procedência e inputs estão fixados e o
image ID efetivo é registrado. A distribuição não inclui Web UI embutida
ou toolchains externos de projetos; shell/Git/PTY foram homologados.
