# Estratégia de repositório — público vs pessoal

> Documento de governança da separação entre o repositório **pessoal**
> (work-in-progress) e o repositório **público da organização**
> (release). Enquanto a clonagem não acontecer, **nada muda** no fluxo
> atual: o desenvolvimento segue no repo pessoal.

- **Status:** estratégia registrada; clonagem **diferida** para entre F3.A
  e F5.F2.
- **Origem da decisão:** decisão **D5** do plano de execução F3
  ([POSITRONIC_F3_EXECUTION_PLAN.md](plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md)).
- **Última atualização:** 2026-10-19.

## 1. Identidade

| Campo | Repositório pessoal | Repositório público |
|---|---|---|
| URL atual | <https://github.com/bill-kopp-ai-dev/alternative-positronic> | (a criar) <https://github.com/p-bean-labs/positronic> |
| Propósito | WIP do operador, branches experimentais, force-push permitido, preserva histórico C01–C23 | Release, p.ex.: F5.0 e F6.0. Privacidade do ledger não muda; apenas o **release** sai daqui. |
| Branch principal | `main` | `main` (com proteção obrigatória) |
| Force-push em `main` | Permitido pelo operador | **Vedado** por branch protection |
| Privacidade inicial | (já privado/público, irrelevante para a decisão) | **Privado** até o primeiro `git tag vX.Y.Z` em F5.F1 |
| Fontes F3.8 | Monorepo, base upstream/patches por SHA | Mesmo commit do monorepo que F3.8 homologar |
| Relatórios C01–C23 | Sim, no `positronic/docs/reports/` | Não; ficam **só** no repo pessoal |

## 2. Por que **clonar**, não **mover**, **não fork**, **não mirror**

| Operação | Problema |
|---|---|
| `git push --mirror` para o repo da org | Apaga issues/PRs do repo pessoal e libera secrets antigos |
| GitHub `repo transfer` | Acopla o repo pessoal à org, perde controle granular e quebra o slug alvo (`p-bean-labs/positronic` precisa ser **novo**, não transferido) |
| GitHub `fork` (pessoal → org) | Mantém o histórico do fork mas **não** permite reescrever `gitlink`, alterar `.gitignore` ou podar `positronic/docs/reports/C01–C23` |
| `git clone --no-local` + `git push` (Recomendado) | Cria o repo novo limpo a partir de um commit congelado, com a origem monorepo que F3.8 homologar; permite reescrever o `.gitignore` do release sem mexer no WIP |

## 3. Quando clonar

A clonagem é **ação do operador**, não automatizada. Sequência:

1. F3.P concluir todas as pendências P0–P3.
2. F3.A produzir a **primeira imagem OCI candidata local** homologada:
   - typecheck: 13/13 pacotes ok.
   - smoke mínimo (seed, healthcheck, entrypoint `run`).
   - Commit do superprojeto travado e identificado por SHA.
3. **Checkpoint operacional**: o operador decide se a candidata está madura
   o suficiente para virar o commit-base do release. Se sim, segue-se;
   senão, F3.A continua.
4. Operador executa manualmente a clonagem (receita abaixo) **antes** de
   qualquer push em registry público, **antes** de F5.F2.
5. Após a clonagem, o repo pessoal passa para **read-only** via
   `Archive this repository` (Settings → Danger zone). Não deletar.

## 4. Receita de clonagem (referência; **não executar agora**)

Pré-requisitos do operador:

- [ ] Membro da org `p-bean-labs` com permissão para criar repositórios.
- [ ] PAT pessoal GitHub com escopo `repo` (criar o `p-bean-labs/positronic`,
      fazer `git push` inicial). Esse PAT é do **GitHub**, não do Docker
      Hub — não confundir com `positronic-release-f4` do registry.
- [ ] Diretório local temporário (ex.: `~/tmp/positronic-release-seed`)
      com pelo menos o dobro do tamanho do `.git` do repo pessoal.
- [ ] Confirmação de que o commit-base candidato está imutável na história
      do repo pessoal (force-push fica **vedado** no WIP a partir de agora).

Sequência de comandos (referência):

```bash
# 1. Definir o commit-base a clonar (exemplo; usar o SHA real de F3.A)
BASE=<sha1-do-commit-candidato-F3A>

# 2. Clonar somente o commit-base, sem histórico completo do WIP
git clone --no-local --branch main --no-tags \
    --depth $(git rev-list --count origin/main ^$BASE) \
    https://github.com/bill-kopp-ai-dev/alternative-positronic.git \
    ~/tmp/positronic-release-seed

# 3. Resetar o repo novo ao commit-base
cd ~/tmp/positronic-release-seed
git reset --hard $BASE

# 4. Apontar para o remote novo
git remote add release https://github.com/p-bean-labs/positronic.git

# 5. Push inicial (vai requerer PAT GitHub do operador com escopo repo)
git push -u release main

# 6. Configurar branch protection no GitHub:
#    - Require linear history
#    - Require status checks: positronic-typecheck.sh (hook pre-push já
#      existe em .githooks/, falta habilitar Actions no repo novo)
#    - Restrict who can push (apenas o operador)
```

> Os relatórios C01–C23 em `positronic/docs/reports/` **ficam no repo
> pessoal**. Antes do push inicial, o operador pode opcionalmente podar
> via `git filter-repo --path positronic/docs/reports --invert-paths` para
> não levar histórico de auditoria para o release. **Recomendo manter
> no WIP** e remover via `git rm` antes do push; a escolha é do operador.

## 5. Após a clonagem

- O repo `p-bean-labs/positronic` permanece **privado** até o primeiro
  `git tag vX.Y.Z` em F5.F1. O `git tag` marca a transição para público.
- O hook `pre-push` (já existente em `.githooks/pre-push` do superprojeto)
  precisa virar GitHub Action check no repo da org, referenciado pela
  branch protection.
- O repo pessoal vira **read-only** (Archive). Issues/PRs antigos ficam
  preservados como evidência.

## 6. Não confundir

| Identificador | Onde vive | Quem opera |
|---|---|---|
| `pbeanlabs/positronic` (imagens Docker) | Docker Hub, registry `docker.io/pbeanlabs/positronic` | F5.F2 |
| `p-bean-labs/positronic` (repositório GitHub) | GitHub, org `p-bean-labs` | F5.F1 e F5.F2 |
| `bill-kopp-ai-dev/alternative-positronic` (WIP) | GitHub, owner pessoal | F3 e indefinidamente |

Os três compartilham a raiz `pbeanlabs`/`p-bean-labs` por **convenção**,
mas são identificadores independentes. Nenhum dos três herda permissão
do outro.

## 7. Pendências e histórico

- 2026-10-19: criação deste documento e da decisão D5 no plano F3. Slug
  `positronic` na org confirmado pelo operador; privacidade inicial
  **privada** até o primeiro tag em F5.F1. Clone ainda **não** executado.

## 8. Referências

- [POSITRONIC_F3_EXECUTION_PLAN.md](plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md) — decisão D5.
- [POSITRONIC_F5_0_EXECUTION_PLAN.md](./plans/POSITRONIC_F5_0_EXECUTION_PLAN.md) — gates F5.F1 e F5.F2 onde a clonagem e o primeiro release se materializam.
- [positronic/docs/registry-namespace.md](./registry-namespace.md) — guarda-chuva do `pbeanlabs/positronic` no Docker Hub; **independente** deste documento.