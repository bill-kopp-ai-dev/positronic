# F3.A — Dockerização local

Data: 2026-10-19. Escopo: [F3.A](../plans/POSITRONIC_F3_EXECUTION_PLAN.md#f3a--dockerização).
Preparação: [F3.P](./POSITRONIC_F3_BASELINE_2026-10-19.md).

## Estado da execução

Implementação e smokes de trabalho concluídos. O registro final da candidata
limpa e seus anexos serão acrescentados após fixar as fontes em commits
locais, conforme o contrato de procedência de F3.A.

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
[docker-runtime.md](../docker-runtime.md).

## Validação de trabalho

Os builds provisórios registraram diffs/hashes em `/tmp/positronic-f3a/`.
A imagem de trabalho `positronic:dev-da2629ec38ca-dirty-175d5d253c3a` passou:

| Verificação | Resultado |
|---|---|
| Docker integrado (`smoke-06`) | 20 grupos passaram: labels/version, healthy/unhealthy autenticados, UID, read-only/cap-drop, upgrades offline, exit codes, PTY, scaffold/Git, skills/commands, config, symlinks/overrides/assets/secrets, persistência/SIGTERM/integridade SQLite e probe adversarial |
| TUI real `docker run -it` | Home + `/agent-harness` + conteúdo `Positronic Global Rules`; saída 0, sem inferência |
| Artefato extraído, execução nativa | Graphify e SQLite leem global XDG efetivo; recall e Dream false; HOMEs distintos, sem migração |
| Seed C | Nove testes: personalização, concorrência, symlinks/dangling/ancestral, troca concorrente de ancestral, interrupção/retomada, tipo especial/modos e override/traversal |
| CLI/HTTP/serve do fork | Seis testes passaram |
| Skills/assets do fork | 18 testes passaram |
| Memory nativa do fork | 12 testes passaram sob umask 077, cobrindo Graphify/SQLite, CAS, restart, leases, corrupção e isolamento |
| Typecheck | Package OCI + 13 tarefas focadas passaram |

Os resultados finais usarão a revisão limpa registrada nos anexos; as
contagens acima não são somadas entre tentativas.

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
