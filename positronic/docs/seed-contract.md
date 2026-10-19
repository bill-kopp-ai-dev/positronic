# Contrato do seed exclusivo — F3.P / C03–C07

Desenho de 2026-10-19. Implementação Linux da imagem e evidências em
[runtime OCI](./docker-runtime.md) e [relatório F3.A](./reports/POSITRONIC_F3_DOCKER_2026-10-19.md).
A imagem usa `runtime/seed.c`, inclusive para `seedSkill`. O launcher
`positronic-dev.sh` e o fallback do helper em execução de fontes continuam
fora desta homologação; não são evidência de aceite.

## Destinos e precedência

Resolver HOME, `POSITRONIC_HOME` e `POSITRONIC_PROJECTS` antes de qualquer
import do runtime; overrides absolutos exigem mounts e ownership próprios.
Preservar os defaults do plano: HOME `/home/positronic`, raiz
`$HOME/.positronic`, projetos `$HOME/Projects/<nome>`. Preservar editor e
`POSITRONIC_EDITOR_XDG_*`; definir os XDG do processo e TMPDIR sob
`$POSITRONIC_HOME/runtime/{data,config,state,cache,tmp}`.

O manifesto versionado do artefato deve enumerar origem, destino e SHA-256:

| Origem no produto imutável | Destino relativo à raiz Positronic |
|---|---|
| `identity/AGENTS.md` | `AGENTS.md` |
| `identity/SOUL.md`, `identity/USER.md` | `identity/SOUL.md`, `identity/USER.md` |
| Template policy permissiva | `policy.json` |
| Conjunto manifesto `global-skills/*/SKILL.md` | `global-skills/*/SKILL.md` |
| Config global revisada | `runtime/config/opencode/opencode.jsonc` |

Criar também `identity/versions/`, `journals/global/` e raízes runtime.
Não fabricar ACL, índice, Memory, outbox, notas ou `JOURNAL.md`. Não
habilitar OKF, MCP, Heartbeat, Dream, recall ou manutenção. Projetos usam o
scaffold existente e `POSITRONIC_PROJECT_TEMPLATES_DIR`, sem duplicação.

## Algoritmo de publicação a implementar

1. Preflight completo dos assets e do manifesto antes de criar destinos.
   Origem ausente/divergente falha; sem fallback vazio. Canonicalizar e
   validar paths absolutos sem `..`; examinar cada ancestral desde `/`,
   inclusive HOME/overrides. Recusar symlinks, inclusive dangling, e
   ancestrais que não sejam diretórios. Nada é redirecionado via `realpath`.
2. Percorrer diretórios por descritores, com `openat` equivalente,
   `O_DIRECTORY|O_NOFOLLOW`, `fstat` e criação relativa `mkdirat` 0700.
   Reabrir/validar após EEXIST. A implementação Linux deve manter os
   descritores dos pais até o commit; sequências `lstat` + escrita por path
   absoluto não bastam diante de substituição concorrente de ancestral.
   Binding/helper desses syscalls é parte da implementação F3.A, com
   decisão de dependência explícita se for necessária.
3. Pais privados novos pertencem ao UID/GID efetivo, com 0700. Em pais
   existentes, validar dono e ausência de escrita por terceiros antes de
   semear. Pais compartilhados como `/home` só são atravessados; `/tmp`
   só é admissível para fixtures sob raiz privada previamente fixada.
   Falha de ownership/modo exige diagnóstico e preparação pelo operador;
   não executar chmod/chown recursivo ou corretivo no estado existente.
4. Para arquivo ausente, criar temporário imprevisível no mesmo diretório
   por `O_CREAT|O_EXCL|O_NOFOLLOW`, modo 0600; escrever bytes completos,
   conferir hash e `fsync`. Publicar por link exclusivo relativo ao
   descritor do pai (`linkat`, sem substituir destino), retirar somente
   o temporário próprio e sincronizar o diretório. `rename` comum
   sobrescreve; `O_EXCL` diretamente no destino expõe conteúdo parcial.
5. EEXIST no destino: validar sem seguir links. Arquivo regular seguro
   preexistente é personalização preservada, inclusive bytes, modo e dono;
   não exigir igualdade com o template. Symlink/diretório/tipo especial
   ou permissão incompatível falha, preservando o objeto. Não corrigir
   silenciosamente. Preexistência de config nunca permite sobrescrita.
6. Dois seeds cooperantes podem concorrer: apenas um publica cada arquivo;
   o outro observa o arquivo completo. Não usar lock persistente como
   substituto da publicação exclusiva. Alteração de identidade do ancestral
   observado, erro de I/O ou estado inseguro aborta antes de iniciar runtime.
7. Atomicidade é por arquivo, sem alegar transação entre todos os arquivos.
   Em interrupção, arquivos completos publicados ficam; nova execução
   completa ausentes. Limpeza remove apenas temporários comprovadamente
   próprios, nunca arquivos arbitrários encontrados no HOME. Seed incompleto
   impede o start com diagnóstico discriminável e sem payloads privados.

`version --json` e healthcheck nunca chamam seed. HOME legado ou estado
incompatível é preservado e diagnosticado, sujeito a G2; sem migração.

## Regressão exigida em F3.A

| Fixture temporária | Evidência exigida |
|---|---|
| HOME vazio, reexecução, override absoluto | Manifesto completo, modos 0700/0600, UID/GID; bytes personalizados preservados |
| Duas execuções e interrupção antes/depois da publicação | Nenhum arquivo parcial/substituído; retomada completa ausentes |
| Symlink na folha, dangling e cada ancestral | Recusa, alvo externo sem alteração, inclusive corrida de troca do ancestral |
| Arquivo/diretório inesperado; parent inseguro | Falha clara, preservação de bytes/modos/ownership |
| Origem ausente/corrompida e falhas de escrita | Falha antes do runtime, sem instruções vazias |
| Produto sem checkout | Identidade/config/skills/assets lidos do artefato, scaffold e discovery reais |

Memory global lê config XDG, não apenas `OPENCODE_CONFIG`:
[auditoria do exemplo](./reports/POSITRONIC_OPENCODE_EXAMPLE_AUDIT_2026-10-19.md).
