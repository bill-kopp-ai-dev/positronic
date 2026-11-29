# Guia de Testes do `<positronic>`

> **Classificação:** este guia reúne procedimentos de desenvolvimento para checkout editável (seções iniciais e ciclo de ajuste), roteiros de regressão por feature e fixtures específicas (seções Projects até Memory Navigator, MCP e issues), além de registros históricos com datas e versões. Os cenários são referências para selecionar verificações, não prova do checkout ou instalação atuais. Para setup e checks vigentes use [CONTRIBUTING.md](CONTRIBUTING.md); para release e recuperação identifique o ambiente e siga os [guias nativo ou OCI](positronic/docs/README.md#operar-e-recuperar). Não substitua launcher ou HOME de uma instalação existente ao usar o roteiro histórico.

O roteiro original descreve uma máquina Omarchy Linux de testes sem OpenCode instalado, executando o checkout editável. Mudanças no processo de servidor exigem reiniciá-lo; uma TUI aberta também mantém o código carregado até ser reiniciada. As seções abaixo incluem instruções históricas de instalação e não identificam o deployment atual.

> Este guia cobre o checkout editável. Para builds nativos, serviço systemd e
> attach ao broker, consulte [positronic/AGENTS.md](positronic/AGENTS.md). Em uma instalação nativa,
> preserve o launcher instalado ao seguir apenas as instruções de testes.

Smokes de attach/MCP devem usar HOME e contexto exclusivos, registrar seu
manifesto e descartar explicitamente a instância após a saída da TUI.
Fechar a TUI conserva a instância do broker. O
[smoke da issue 0016](positronic/tests/native-attach-smoke.py) verifica zero
containers e registros por contexto sem afetar o contexto persistente.

## Verificações vigentes

Use o Bun 1.4.2 e execute testes a partir do pacote afetado. Para alterações na referência pública, rode `bun run docs:capabilities:check` na raiz. As [notas da versão 0.1.1](docs/reference/realease/0.1.1.md) registram o que a revisão verificou e o que ainda depende de qualificação do artefato público.

## Roteiro histórico do checkout editável

### O que sera instalado

- O repositorio em `~/Projects/alternative-positronic`.
- Um comando global de usuario: `positronic`.
- Estado Positronic isolado em `~/.positronic` (padrao dev e prod).
- Configuracao, sessoes, cache e logs upstream isolados em
  `~/.positronic/runtime`.

Nada e instalado em `/usr` e nenhum comando requer `sudo`.

## Localizacao recomendada

No Omarchy, mantenha o checkout editavel em:

```text
~/Projects/alternative-positronic
```

`~/Projects` e um diretorio de trabalho do usuario, adequado para repositorios
Git que serao modificados e atualizados. Ele mantem o codigo separado dos
diretorios XDG usados pelo sistema: `~/.config` para configuracao,
`~/.local/share` para dados duraveis e `~/.cache` para dados descartaveis.

O guia e o lancador usam esse caminho como padrao. Para instalar em outro
diretorio, defina `POSITRONIC_REPO` com o caminho absoluto do checkout antes
de executar `positronic`.

## Pre-requisitos

Instale Git e Bun 1.4.2. Checkout, CI, imagem OCI, controlador de update e
release nativa usam essa mesma versão. Docker é
opcional para desenvolvimento e necessário para os smokes MCP/OCI.

Confirme o Bun antes de continuar:

```bash
bun --version
```

## Instalar o checkout editavel

```bash
git clone git@github.com:bill-kopp-ai-dev/alternative-positronic.git \
  "$HOME/Projects/alternative-positronic"

cd "$HOME/Projects/alternative-positronic"
./positronic/scripts/positronic-setup-fork.sh

bun --cwd packages/tui typecheck
bun --cwd packages/opencode typecheck
```

O clone contém o runtime, as capabilities e os workspaces upstream em
`packages/`, com um único lockfile e histórico Git. Não há submódulo.

Para validar uma mudança do OpenCode, use um checkout isolado para o
cherry-pick ou porte e execute as regressões dos contratos afetados.
Mudanças de sessão ou persistência pedem fixtures com estado representativo.
[Estratégia de atualização e escopo do ensaio](./positronic/docs/decisions/0001-fork-strategy.md#incorporação-de-uma-mudança)

## Criar o comando `positronic`

Crie o diretorio de binarios do usuario, caso necessario:

```bash
mkdir -p "$HOME/.local/bin"
```

Crie `~/.local/bin/positronic` com o seguinte conteudo:

```bash
#!/usr/bin/env bash
set -euo pipefail

repo="${POSITRONIC_REPO:-$HOME/Projects/alternative-positronic}"
exec bash "$repo/positronic/scripts/positronic-dev.sh" "$@"
```

Marque o lancador como executavel:

```bash
chmod +x "$HOME/.local/bin/positronic"
```

Garanta que `~/.local/bin` esta no `PATH` do shell. Em uma nova sessao de
terminal, confirme:

```bash
command -v positronic
positronic --version
```

O segundo comando deve imprimir `local`, indicando que o codigo-fonte do
checkout, e nao um binario instalado, sera executado.

## Persistencia global e por projeto

O lancador versionado usa `POSITRONIC_HOME=${POSITRONIC_HOME:-$HOME/.positronic}`.
Na maquina de Bill isso resulta em `/home/bill/.positronic`; em prod,
`$HOME/.positronic` no home do usuario alvo, nunca `~/home/.positronic`.
Overrides absolutos continuam suportados.

Na primeira execução sem `$POSITRONIC_HOME/policy.json`, o lançador copia o
template permissivo dos projetos para essa política global, com modo privado
e sem substituir um arquivo existente. `permission`/`trust_default` na config
OpenCode não substituem essa política. Sem ela, Journal pode retornar
`Journal resource unavailable for this principal` porque a decisão efetiva
é `ask` e a leitura HTTP não tem um canal para confirmar essa permissão.
O gate `POSITRONIC_JOURNAL_OKF=1` é independente dessa autorização e continua
opt-in, conforme a ADR 0023.

Em 2026-10-15, o operador autorizou esse opt-in para o global vazio em
`/home/bill/.positronic`: o wrapper local `~/.local/bin/positronic` o exporta
para esse HOME nas próximas execuções. Reinicie a TUI para carregar a mudança.
Posteriormente, o operador autorizou consolidar as 117 entradas dos quatro
journals legados no global e remover os arquivos antigos sem backups neste
HOME de testes. A conversão foi executada, com proveniência de projeto e
manifesto privado preservados; veja o [registro da migração](positronic/docs/reports/POSITRONIC_JOURNAL_GLOBAL_IMPORT_2026-10-15.md).
Os dois aceites estão registrados na ADR 0023. O lançador versionado mantém
o default desativado para instalações sem opt-in.

```text
~/.positronic/
  AGENTS.md                         # instrucoes globais opcionais
  identity/SOUL.md                  # identidade opcional
  identity/USER.md                  # preferencias opcionais
  identity/versions/                # revisoes de SOUL via API
  journals/global/notes/<noteId>.md # notas globais OKF
  journals/global/index.md          # índice derivado
  journals/global/_archive/         # notas arquivadas, se houver
  journals/<projectKey>/notes/      # bundles separados por projeto, se usados
  journal-state/global/state.json   # identidade, revisões aceitas e ACL
  journal-state/global/state.sqlite # índice reconstruível do global
  journal-state/global/import-manifest.json # correspondência da migração local
  state.json                       # projeto ativo
  runtime/                         # dados e configuracao upstream isolados
~/Projects/<nome>/.positronic/      # capsula e indice SQLite do projeto
```

Sequencia por turno (prompt legado e System Context V2):

1. Restaurar o projeto ativo de `state.json`.
2. Reler AGENTS, SOUL e USER globais, independentemente do projeto.
3. Sem projeto ativo, ler somente o final de `journals/global/JOURNAL.md`.
   Com um projeto ativo, ler somente seu journal e a capsula `PROJECT.md`.
4. Escapar XML e limitar AGENTS/capsula a aproximadamente 8000 caracteres,
   SOUL/USER a aproximadamente 6000 e o journal aos ultimos 8 KiB.
5. Entregar o payload ao contexto; V2 publica a diferenca quando ele muda.

Arquivos ausentes nao sao inventados nem preenchidos automaticamente.
No contrato OKF atual, conteúdo do journal exige escrita por agente autorizado;
use `/journal-add` para solicitar uma nota e `/journal-navigator` para leitura
e manutenção. Não edite notas manualmente como procedimento de validação.
Tokens, logs, snapshots de SOUL e journals de outros projetos não são
carregados no prompt.
AGENTS do repositorio segue a descoberta upstream pelo diretorio de trabalho,
independente do projeto ativo no registry. `positronic` sem argumentos abre
no HOME, evitando assumir o checkout do runtime como diretorio de trabalho;
para flags TUI, explicite o diretorio, por exemplo `positronic "$HOME" --continue`.

**Validar:** use arquivos com marcadores distintos para o global e dois
projetos. Abra, troque e feche projetos; confira que apenas o journal do
escopo atual e incluido. Edite AGENTS/USER para conferir hot reload; para
journal OKF, solicite escrita pelo agente e confira a leitura autorizada.
Os testes automatizados fazem isso em HOME temporario, inclusive via V2.

O antigo `~/.local/share/positronic` nao e apagado nem migrado automaticamente.
Sessoes/configuracoes antigas permanecem ali; a nova raiz inicia separada.
Para voltar ao estado anterior use
`POSITRONIC_HOME="$HOME/.local/share/positronic" positronic`.
Migrar bancos requer parar os processos e validar a copia separadamente.

## Executar e configurar

Depois da configuracao inicial, basta abrir um terminal no projeto desejado e
executar:

```bash
positronic
```

Na primeira execucao, conecte um provider pela TUI com `/connect`. As
credenciais ficam no runtime isolado do Positronic. Para sair, use `Ctrl+C`.

A TUI local abre sem senha ou token, inclusive quando existem tokens de acesso
remoto. Seu canal interno usa o contexto do operador local; `--port`,
`--hostname` ou mDNS podem abrir um listener, mas a TUI continua usando esse
canal. A autenticação configurada continua exigida para clientes HTTP remotos
e `positronic attach`.

As rotas Positronic podem ser abertas pelo palette ou pelos atalhos
`Ctrl+Shift+P/J/G/S/M/K/E/A`. O slash `/projects-navigator` (canônico
da TUI) está disponível e convive com o keybind/palette. Em
2026-09-23 o registro duplicado em `command/index.ts`
(`commands[Positronic.PROJECTS_NAVIGATOR]` + template
`projects-navigator.txt`, descrito como "list projects (alias for
/projects-list)") foi removido por ser uma duplicata confusa — o
`slashName: "projects-navigator"` no TUI plugin é agora a **única**
fonte da entrada de slash, e dispara o command de palette
diretamente.

## Editar e testar mudancas

Edite os arquivos do monorepo. Para carregar uma alteração no checkout
editável, reinicie a TUI e o servidor se ele estiver em um processo separado.
Execute os checks relevantes nos pacotes afetados:

```bash
cd "$HOME/Projects/alternative-positronic"
bun --cwd packages/tui typecheck
bun --cwd packages/opencode typecheck
```

Execute os testes do diretório do pacote afetado:

```bash
cd "$HOME/Projects/alternative-positronic"
bun --cwd packages/tui test
```

## Atualizar sem perder trabalho

Verifique e registre suas mudanças antes de atualizar o checkout. Após trazer
os commits, sincronize as dependências com o lockfile da raiz usando Bun 1.4.2:

```bash
cd "$HOME/Projects/alternative-positronic"
git status --short
git pull --ff-only
bun install --frozen-lockfile --ignore-scripts

bun --cwd packages/tui typecheck
bun --cwd packages/opencode typecheck
```

O runtime não usa submódulo após F3.8. No layout histórico, `git submodule update --remote` podia adiantar
o runtime para uma revisao que ainda nao foi integrada no repositorio raiz.

## Limites do roteiro editável

- Nao execute duas TUIs no mesmo projeto durante um teste.
- A ativacao de MCPs e a aprovacao de skills exigem reiniciar a instancia para
  renovar caches.
- Memory Navigator lê status e grafo do servidor autenticado via HTTP; smokes
  loopback com processos/HOMEs separados não comprovam conectividade cross-host.
- Este roteiro inicia a TUI no terminal. Para uma instalação gerenciada por
  systemd, use o [procedimento da release nativa](AGENTS.md#native-release-build-and-installation).

## Roteiro de Teste por Feature

Todas as rotas abaixo podem ser abertas pelo slash command indicado ou pelo
atalho correspondente. Os paineis fecham com `q` ou `Esc`. O Memory Navigator
permite operações confirmadas de grafo e o toggle Dream; os demais painéis
continuam usando seus fluxos específicos.

Para cada achado, registre o comando executado, o projeto e sessao usados, o
resultado esperado, o resultado observado e qualquer arquivo de estado criado
ou alterado. Isso permite reproduzir o problema sem depender da TUI.

### Projects

**Objetivo:** registrar e selecionar projetos-capsula em
`$POSITRONIC_PROJECTS/Projects/<nome>`. Cada capsula tem uma pasta
`.positronic` com configuracao, politica e instrucoes do projeto.

**Diretorio padrao (dev e prod):** `$HOME/Projects/<nome>`. Nesta maquina,
`positronic projects create demo` cria `/home/bill/Projects/demo`, com
`project.json`, `PROJECT.md` e `policy.json` dentro de `.positronic/`.
Nao cria `/home/bill/Projects/Projects/demo`.

`resolvePositronicPaths()` usa `$HOME` quando `POSITRONIC_PROJECTS` esta
ausente; `projectsRoot()` acrescenta `Projects` e `create()` acrescenta o
nome. O lancador dev ja exporta `POSITRONIC_PROJECTS=$HOME`, com o mesmo
resultado. O runtime usado pela futura distribuicao tem esse mesmo padrao,https://agencia.fapesp.br/fapesp-anuncia-cinco-novos-cepids/59228
independente do cwd, de `POSITRONIC_HOME` e do estado XDG.

Um override explicito continua apontando para o **pai** de `Projects/`.
Por exemplo, `POSITRONIC_PROJECTS=/srv/work` resulta em `/srv/work/Projects`.
Para usar o padrao, remova overrides antigos ou configure
`POSITRONIC_PROJECTS="$HOME"`. O instalador F3 deve preservar essa regra
usando o HOME do usuario alvo.

**Projetos reais existentes:** `create` recusa qualquer pasta ja existente,
sem sobrescrever arquivos ou importar um repositorio automaticamente.
Diretorios sem capsula valida aparecem como problemas na descoberta do
registry; nao sao projetos Positronic validos apenas por estarem em `~/Projects`.
Projetos antigos em `~/Projects/Projects` nao sao movidos: para continuar
usando esse registry, mantenha `POSITRONIC_PROJECTS="$HOME/Projects"`.
Mover pastas muda o `projectKey`, portanto exige planejamento separado.

**Estado atual (2026-09-22):** a TUI entrega split-pane persistente
(lista + tabs + tree + footer contextual) com todas as acoes da v1
(implementadas nos epicos 3-10 do plano
`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`, status **stable**):
abrir/fechar com confirmacao inline `[Y/n]`, filtro, sub-tabs
PROJECT.md / policy.json / journal, arvore de arquivos do
`projectRoot` com gitignore + hard excludes, edicao via `$EDITOR`
com trust gate (`actionFor(trust, sensitive)` em `projects/trust.ts`),
estados loading/error reutilizados. Os endpoints HTTP
`experimental.positronic.projects.{tree,file}` foram entregues em v1
junto com a TUI. O smoke manual v1 esta detalhado na secao
"split-pane, acoes e arvore" abaixo.

#### TUI de projetos: entrada e smoke

`Ctrl+Shift+P` (ou o comando de palette `Positronic: Open Projects
Navigator`, ou o slash `/projects-navigator`) abre a rota interna
`projects`. O nome da rota e deliberadamente curto para preservar
todos os `api.route.navigate("projects", ...)` ja existentes;
`projects-navigator` e o `slashName` e o nome publico do comando de
palette, e **e tambem a unica entrada de slash** com esse nome —
em 2026-09-23 o registro duplicado em `command/index.ts`
(`commands[Positronic.PROJECTS_NAVIGATOR]`) foi removido, entao
hoje slash, keybind e palette sao tres frentes do mesmo dispatch
do TUI plugin.

No prompt, o slash `/projects-navigator` (canônico da TUI) esta
disponivel e e exibido como "Open Projects Navigator" no
autocomplete. Ele dispara `keymap.dispatchCommand("positronic.projects-navigator.open")`
imediatamente — nao passa por prompt template. O que morreu em
2026-09-23 foi o alias obsoleto `/projects-navigator` (de "list
projects (alias for /projects-list)"); essa entrada nao deve mais
aparecer no autocomplete. Essa e a precedencia registrada: use
slash/keybind/palette indistintamente — todos abrem a TUI. `/projects`
permanece o alias deprecado de `/project-open <name>` e
`/projects-list` continua sendo a listagem canonica pelo agente.

Smoke manual:

1. Inicie `positronic` e pressione `Ctrl+Shift+P`; confirme o titulo
   `Positronic Projects` e os paineis Projects/detalhe.
2. Pressione `q`; a rota deve voltar a origem. Em modo futuro modal, o
   navegador decide se `q` volta/cancela ou fecha a rota.
3. Envie `/projects-navigator` e confirme que **a TUI abre
   diretamente** (a unica entrada do slash dispara
   `positronic.projects-navigator.open`); nao deve haver prompt
   intermediario, nem mensagem do agente pedindo para usar o keybind.
4. Envie `/projects <name>` e confirme que o fluxo continua sendo
   `/project-open <name>`.

#### TUI de projetos: split-pane, acoes e arvore (v1, 2026-09-22)

Desde 2026-09-22 a rota `projects` entrega o split-pane completo previsto
no plano
[`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](./positronic/docs/plans/closed/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)
(epicos 3-10 marcados done; plan agora em status **stable**). O codigo
vive em
`packages/tui/src/feature-plugins/positronic/projects/`,
documentado em
[`projects/README.md`](./packages/tui/src/feature-plugins/positronic/projects/README.md).
Os endpoints HTTP ficam em
`experimental.positronic.projects.{tree,file}` e o walker em
`packages/positronic-projects/src/tree.ts`.

Keymap por modo (resumo; tabela completa no README da TUI):

- `browse`: `↑`/`↓` move, `enter` open, `/` filter, `c` close (com
  `[Y/n]` inline), `n` dica para `/project-create`, `r` refetch,
  `?` ajuda contextual, `q` sair.
- `confirm-close` / `confirm-edit`: `y` confirma, `n`/`esc` cancela.
- `tabs`: `1`/`2`/`3` alterna `PROJECT.md`/`policy.json`/`journal`,
  `e` edita o arquivo ativo via `$EDITOR`, `h` volta para `tree`.
- `tree`: `↑`/`↓` move, `enter` expand/abre arquivo, `l` expande,
  `h` colapsa, `e` edita (gateado por `actionFor(trust, sensitive)`),
  `R` refresh, `H` hidden, `I` gitignored, `esc`/`q` volta.
- `edit-structured` / `edit-arbitrary`: `ctrl+c` cancela o
  `$EDITOR` em voo.

Smoke manual v1:

1. `Ctrl+Shift+P` → confirma o titulo `Positronic Projects` e a lista
   no painel esquerdo com os projetos do registry.
2. Selecione um projeto, pressione `enter` → o painel direito
   alterna para o modo `tabs` (PROJECT.md ativo).
3. Pressione `1`/`2`/`3` para alternar entre PROJECT.md, policy.json
   e journal; o rodape mostra o keymap contextual do modo.
4. Com `EDITOR=vim` configurado, pressione `e` em `PROJECT.md` →
   confirme que o editor abre num tmp file, edite algo, salve e
   saia com `:wq`; a TUI volta, refaz o refetch e mostra a
   alteracao.
5. Repita com `EDITOR=nano` em `policy.json`; valide que o JSON
   formatado e preservado e que o servidor aceita o payload.
6. Com `EDITOR=` (vazio), pressione `e`; a TUI mostra
   `no $EDITOR configured; set EDITOR=vim` em vermelho no rodape
   sem travar.
7. Com `EDITOR=cat` (no-op exit 0), pressione `e` em um arquivo
   qualquer; o arquivo nao muda (cat le e sai), a TUI refaz o
   refetch e mantem o estado.
8. Com `EDITOR=false`, pressione `e`; a TUI mostra
   `editor exited 1` em vermelho; nenhuma alteracao e persistida.
9. Com `EDITOR="code --wait"`, confirme que o argumento apos o
   binario e preservado (helper `openEditor` faz
   `parts = editor.split(" ")`).
10. Crie um projeto com `trust: minimal` e abra um arquivo
    sensitive (ex.: `.env`); o footer mostra
    `e edit (blocked by trust)` em `error` color; pressionar `e`
    mostra `editing .env is blocked by trust` como hint sem abrir
    o editor.
11. Em `trust: default`, abra um arquivo sensitive; o footer mostra
    `e edit (y confirm, sensitive)` em `warning` color; pressione
    `e` → prompt `Edit .env? (sense) [Y/n]` no painel direito.
12. Acesse `/experimental/positronic/projects/<key>/file?path=.env`
    com `curl` (autenticado) e confirme que o servidor recusa
    paths absolutos/`..`/NUL e devolve 404 em projeto desconhecido.
13. Force um conflito de mtime (edite o arquivo com a TUI
    travada enquanto outro processo modifica) e confirme que a
    TUI mostra `the file changed on disk` com opcoes
    `reload / keep my draft / cancel`.
14. Smoke dos endpoints novos: `curl` para
    `/experimental/positronic/projects/<key>/tree?depth=3&includeHidden=false&includeIgnored=false&maxNodes=1000`
    e confirme que a resposta contem `nodes`, `truncated` e
    `projectRoot` no shape documentado em
    `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`.

**Como usar:** use `Ctrl+Shift+P` para inspecionar o registry. Use
`/project-open <name>` (alias `/projects <name>`) para definir o projeto
ativo. Use a CLI (subcomandos abaixo) para criar uma capsula antes de trabalhar
nela e para definir qual projeto esta ativo via headless.

**Slash commands** (TUI) estao documentados em
[Slash commands de `projects`](#slash-commands-de-projects) mais abaixo.
Os nomes canonicos sao `/project-open`, `/projects-list`, `/project-close`,
`/project-create`, `/project-clone` (aliases deprecated listados na
tabela daquela secao).

**Subcomandos CLI:**

```text
positronic projects list [--format table|json]
positronic projects info <nome>
positronic projects create <nome> [--display-name <nome>] [--trust full|minimal|default]
positronic projects open <nome>
positronic projects close <nome>
```

**Comportamento esperado (sequencia programatica):**

Todos os subcomandos abaixo invocam o service Effect `Projects.Service`
declarado em `packages/positronic-projects/src/registry.ts`. O handler
yargs instancia o servico via `Layer.succeed(Service, make(paths))`,
chama `Projects.Service.restore()` antes de qualquer leitura ou escrita
para rehidratar o active set a partir de `$POSITRONIC_HOME/state.json`,
e entao executa a operacao solicitada. Erros tipados (`RegistryError`,
`FSUtil.Error`, `CapsuleError`) sao convertidos em `CliError` e
exibidos verbatim no stderr; saidas bem-sucedidas passam pelo
formatador `formatTable` no CLI, ou sao emitidas em JSON cru quando
`--format json` e passado.

### `projects create [<nome>] [--display-name ...] [--trust full|minimal|default] [--skip-bootstrap | --bootstrap-only] [--skip-git | --git-commit] [--git-author-name ...] [--git-author-email ...] [--git-branch ...]`

CLI (Fase A deterministica, com Fase B opcional via skill):

1. Yargs parseia o posicional `<nome>` (opcional na CLI; `--bootstrap-only`
   o torna obrigatoriamente ausente, e a `.check()` no yargs falha com
   mensagem clara quando ambos os estados sao violados) e os opcionais
   `--display-name`, `--trust` (default `full`), `--skip-bootstrap` e
   `--bootstrap-only` (mutuamente exclusivos via `.check()`).
   > **Caveat do yargs**: `--no-bootstrap` e tratado pelo yargs como
   > negacao de `--bootstrap` (flag implicita), entao o flag publico foi
   > renomeado para `--skip-bootstrap` para nao ser engolido em silencio.
   > Ver `POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md` item 6.
2. Se `--bootstrap-only` foi passado, CLI imprime a dica para o
   operador abrir `/project-create` no agente (sem argumentos — a
   skill fara a primeira pergunta). Nenhum arquivo e criado; nenhuma
   skill e invocada pela CLI.
3. Handler monta o `CreateInput` e chama
   `Projects.Service.create({ name, displayName?, trust })`.
4. `RegistryImpl.create`:
   a. Resolve `canonical = resolve($POSITRONIC_PROJECTS/Projects, name)`.
      Sem override: `resolve($HOME, "Projects", name)`, resultando em
      `/home/bill/Projects/<nome>` nesta maquina.
   b. Chama `Paths.isDirectChild(projectsRoot, canonical)`; falha com
      `RegistryError({ reason: "outside-root" })` se o caminho
      escapar de `Projects/` ou nao for filho direto.
   c. `FSUtil.existsSafe(canonical)`; se ja existir, falha com
      `RegistryError({ reason: "already-exists" })`.
   d. `FSUtil.ensureDir(canonical)` cria o diretorio raiz do projeto
      com mode `0o700`.
   e. `Capsule.createCapsule`:
      - Resolve `templatesDir = projectTemplatesDir()`. Procura em
        `POSITRONIC_PROJECT_TEMPLATES_DIR` (se setado, absoluto) e
        depois nos candidatos `import.meta.dir`-relativos a
        `positronic/share/templates/project/` no repo. Se nenhum
        existir (ex.: checkout slim do fork), cai no fallback de
        literais hard-coded.
      - Para cada arquivo da capsula, a precedencia e:
        **caller option > template versionado > literal hard-coded**.
      - `FSUtil.ensureDir(<root>/.positronic)`.
      - Carrega `templatesDir/PROJECT.md`, aplica substituicao
        `{{name}}`/`{{displayName}}`/`{{projectRoot}}`, e escreve
        `<root>/.positronic/PROJECT.md` com mode `0o600`. O template
        declara `Standing permissions (PERMISSIVE defaults)`:
        `trust: full`, `default: allow`, `rules: []`. Caller
        `instructions` (via `CreateOptions`) sobrescreve o template.
      - Carrega `templatesDir/policy.json`, valida via
        `Schema.fromJsonString(ProjectPolicy)`. Se invalido, fallback
        silencioso para o default `{ trust: "full", default: "allow",
        rules: [] }`. Caller `policy` (via `CreateOptions`) sobrescreve
        o template. Escreve `<root>/.positronic/policy.json` com mode
        `0o600`.
      - Carrega `templatesDir/project.json`, extrai apenas o campo
        opcional `description` (parse lenient para nao exigir
        `displayName`/`createdAt` no template). Caller `displayName`
        sobrescreve. Escreve `<root>/.positronic/project.json` com mode
        `0o600`.
      - O `displayName` efetivo e o do caller, ou `basename(projectRoot)`
        quando ausente. O `createdAt` e `Date.now()` (ou `options.now()`
        em testes).
   f. `Git.initGit({ projectRoot: canonical, options: input.git })`
      (novo passo na Fase A — ver
      `POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md`):
      - **Fail-open**: `initGit` e `Effect<_, never, FSUtil.Service>`
        e nunca aborta a Fase A. Se `git` nao estiver em `PATH`,
        `git init` retornar non-zero, ou a escrita de `.gitignore`
        falhar, a capsula ja esta em disco; o resultado
        `{ initialized, committed, reason? }` e apenas registrado
        para o passo `summaryFor`.
      - Quando `input.git === undefined`, defaults sao:
        `enabled: true`, `commitInitial: false`, `authorName:
        "Positronic"`, `authorEmail: "positronic@local"`,
        `branch: "main"`, `gitignore` carregado de
        `positronic/share/templates/project/.gitignore` (fallback
        hard-coded identico a `DEFAULT_GITIGNORE` em `git.ts`).
      - CLI flags `--skip-git` e `--git-commit` mapeiam
        respectivamente para `git.enabled = false` e
        `git.commitInitial = true`. `--skip-git --git-commit`
        aborta com mutex error (yargs `.check()`).
      - `--git-author-name` / `--git-author-email` /
        `--git-branch` sobrescrevem os defaults; valores vazios
        sao rejeitados. Identidade e branch sao passados via
        `git -c user.name=... -c user.email=...` apenas para o
        `git init` e o eventual `git commit`; o `~/.gitconfig` do
        operador nao e tocado.
      - `git init` cria `.git/` com `init.defaultBranch=<branch>`
        e `user.{name,email}` injetados no mesmo call (subprocess
        `spawnSync("git", [...])`). O `.gitignore` e escrito
        apenas se nao existir (nao sobrescreve arquivo editado
        pelo operador).
      - Quando `commitInitial: true`: `git add -A` + `git commit
        -m "chore(positronic): bootstrap project <name>"
        --no-verify`, novamente com `-c user.{name,email}`
        injetados. `--no-verify` desliga apenas o hook
        `pre-commit` (e `pre-commit-msg`); os hooks `commit-msg`,
        `post-commit`, `pre-push` etc. continuam rodando. Isso
        basta para o cenario do bootstrap (o operador costuma
        colocar formatadores/lints no `pre-commit`); decisao
        registrada no plano de git init. Se nao houver nada
        staged, o commit e pulado e `committed: true` (no-op
        success).
   g. `RegistryImpl.summaryFor(canonical)` rele a capsule para
      montar o `ProjectSummary` retornado. Inclui o campo
      `git: boolean` (presenca de `<root>/.git/`) que a CLI imprime
      na linha `git: initialized` / `git: not initialized`.
5. CLI imprime `created project <name>` e o path absoluto. A menos que
   `--skip-bootstrap` tenha sido passado, imprime tambem a dica para o
   operador abrir `/project-open <name>` no agente — a Fase B nao acontece
   na CLI (headless). A Fase B ocorre no turno do agente, conduzida
   pela skill global `project-bootstrap`.

Slash command `/project-create $ARGUMENTS` (Fase A + Fase B no mesmo
turno do agente):

1. O operador digita `/project-create <name>` (com flags opcionais) ou
   apenas `/project-create` (sem argumentos).
2. `command/index.ts` resolve `template = PROMPT_POSITRONIC_PROJECT_CREATE
   + SKILL_PROJECT_BOOTSTRAP_CONTENT`. O agente recebe o template e a
   skill juntos.
3. Se `<name>` foi fornecido, a Fase A (chamada para
   `experimental.positronic.project.create`) e executada imediatamente
   com os argumentos parseados; em caso de erro, a skill nao e
   iniciada.
4. Se `<name>` nao foi fornecido, a Fase A e adiada ate a skill
   capturar o nome via pergunta "Qual e o nome do projeto?".
5. A skill `project-bootstrap` assume a Fase B:
   - Chama `experimental.positronic.project.info` para detectar
     capsulas ja configuradas (`description`/`displayName` populados
     ou secoes `## Stack`/`## Verify`/`## Conventions` em `PROJECT.md`).
     Se ja configurada, pergunta "reconfigurar? (s/n)" antes de
     continuar.
   - Faz uma pergunta por turno, em ordem:
     `display name -> description -> trust -> stack -> verify ->
      lint/format -> MCPs do projeto -> Local Skills`.
   - Persiste cada resposta via capability dedicada
     (`updateInstructions`, `updatePolicy`,
     `experimental.positronic.mcp.set`,
     `experimental.positronic.skill.workshop.propose scope: project`).
     Nunca escreve diretamente em `<projectRoot>/.positronic/*` via
     `write` cru, e nunca invoca `/goal`, `/schedule`, `/journal` ou
     `/memory-navigator`.
   - Ao final, faz verificacao: `info` retorna valores novos; secoes
     esperadas em `PROJECT.md`; proposals de local skills visiveis em
     `/skill-workshop`.
6. Apos a Fase B, o agente sugere `/project-open <name>` ou `/journal <name>`
   ao operador.

**Origem dos templates de capsula**: `positronic/share/templates/project/`
no repositorio, versionado junto ao codigo. Os templates foram
introduzidos pelo item 5 do `POSITRONIC_CAPABILITY_PROJECTS_PLAN.md`
(`F3.1.scaffold-project`); o instalador nao precisa copiá-los porque
o binario resolve o path a partir de `import.meta.dir` em runtime.
Forks ou instalacoes customizadas podem sobrescrever via
`POSITRONIC_PROJECT_TEMPLATES_DIR=/path/to/templates`.

**Origem da skill `project-bootstrap`**: asset embarcado em
`packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md`
(mirror do template versionado em
`positronic/share/templates/global-skills/project-bootstrap/SKILL.md`).
Quando o instalador da F3.1 for estendido (item 6 do
`POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md`), o template
versionado e copiado para `$POSITRONIC_HOME/global-skills/`.

### `projects clone <url> [--name <slug>] [--display-name ...] [--trust full|minimal|default] [--skip-bootstrap] [--skip-git | --git-commit] [--git-author-name ...] [--git-author-email ...] [--git-branch ...] [--recurse-submodules] [--skip-analyze]`

> Clone a remote git repository into a fresh Positronic project.
> Fase A (deterministic, runs in the CLI/slash turn) does the
> `git clone`, scaffolds `.positronic/` on top of the cloned tree
> (never overwrites an upstream `.gitignore`), and optionally adds a
> `chore(positronic): bootstrap project <name>` commit on top of
> upstream HEAD. Fase B (interactive, slash-only) hands off to the
> `project-bootstrap` skill with questions 1, 2, 3, 5, and 6
> pre-filled from the cloned tree (skill confirms before
> persisting). See
> `POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md` for the design.

CLI `projects clone <url>`:

1. Builder exige o positional `<url>` via `.check()` (URL schemes
   reconhecidas: `https?://`, `ssh://`, `git://`, `file://` (so
   testes), `git@host:owner/repo.git`). Sem URL -> erro com hint
   para abrir `/project-clone` no agente (fluxo interativo).
   Aceita `--name <slug>` para sobrescrever o segmento derivado da
   URL (validado contra `^[a-z0-9][a-z0-9-]{0,62}$`), `--display-name`,
   `--trust` (default `full`), `--skip-bootstrap`,
   `--recurse-submodules`, `--skip-analyze`. Os opcionais de git
   sao `--git-commit` (default off), `--git-author-name`,
   `--git-author-email`, `--git-branch`. `--skip-git` e
   `--git-commit` sao mutuamente exclusivos via `.check()`. Strings
   vazias em `--git-author-name`/`--git-author-email`/`--git-branch`
   sao rejeitadas (mesmo caveat que F3.2).
   > **Caveat do yargs**: `--no-X` e tratado como negacao de
   > `--X`. Usamos `--skip-bootstrap`, `--skip-git`, `--skip-analyze`
   > para que os opt-outs nao sejam engolidos em silencio.
2. Handler monta o `CloneInput` e chama
   `Projects.Service.clone({ url, name?, displayName?, trust, git?,
   analyze?, skipBootstrap? })`.
3. `RegistryImpl.clone`:
   a. `validateCloneInput` (em `clone.ts`) parseia o input via
      `Schema.decodeUnknownOption(CloneInput)`; URL ruim ou slug
      invalido -> `CloneError({ reason: "invalid-url" })`. Clone
      e **fail-closed**: o erro sobe para a CLI sem mutar
      `$POSITRONIC_PROJECTS/Projects/`.
   b. `deriveProjectNameFromUrl(url)` extrai o slug da URL
      (`https://github.com/anomalyco/opencode.git` -> `opencode`;
      `ssh://git@gitlab/.../MyRepo` -> `myrepo`; `git@host:x/y.git`
      -> `y`; com kebab-case + lowercase + shape
      `^[a-z0-9][a-z0-9-]{0,62}$`). O caller pode sobrescrever via
      `--name`.
   c. `Paths.isDirectChild(projectsRoot, canonical)`; falha com
      `RegistryError({ reason: "outside-root" })` se escapar de
      `Projects/`.
   d. `FSUtil.existsSafe(canonical)`; se ja existir (incluindo
      `.positronic/` pre-existente), falha com
      `RegistryError({ reason: "already-exists" })` e o conteudo
      existente e preservado (clone nao toca diretorios pre-existentes).
   e. `Clone.cloneRepo({ url, target, recurseSubmodules?, branch? })`:
      - monta os args (`git clone [--recurse-submodules]
        [--branch X --single-branch] <url> <target>`),
      - executa via `spawnSync` em `process.cwd()`,
      - em falha: `FSUtil.remove(target, { recursive, force })`
        para limpar o diretorio parcial + `CloneError({ reason:
        "clone-failed" | "git-missing" })` propagado de volta.
      - se `--branch X` foi passada e o checkout resultante nao
        casou, emite `CloneError({ reason: "checkout-failed" })`.
   f. `Capsule.createCapsule` scaffolded sobre a arvore clonada
      (mesma precedencia caller option > template versionado >
      literal hard-coded do F3.1; `mode 0o700` no diretorio,
      `0o600` nos arquivos). Falha aqui ja nao desfaz o clone —
      fica a arvore clonada + capsule parcial para diagnostico.
   g. Se `git.enabled !== false`, `Git.writeGitignore` e chamado:
      o helper e fail-open e so escreve quando `<target>/.gitignore`
      nao existir (preserva o `.gitignore` do upstream quando
      presente).
   h. Se `git.enabled !== false && git.commitInitial === true`,
      `Git.commitBootstrap` adiciona o commit opcional com os
      mesmos `-q` defaults de F3.2 (`Positronic <positronic@local>`)
      ou os overrides `--git-author-name`/`--git-author-email`.
      Fail-open: erro no `git add`/`git commit` nao aborta o clone
      (um warning aparece no stderr; `ProjectSummary.git: true`
      continua valido).
   i. `RegistryImpl.summaryFor(canonical)` retorna o
      `ProjectSummary`. O campo `git: boolean` reflete a presenca
      do `.git/` criado pelo clone (sempre `true` apos `cloneRepo`
      bem-sucedido).
4. CLI imprime `cloned project <name>`, o path absoluto e a linha
   `git: initialized`. A menos que `--skip-bootstrap` tenha sido
   passado, imprime tambem a dica para o operador abrir
   `/project-open <name>` no agente — a Fase B nao acontece na CLI
   (headless).

Slash command `/project-clone $ARGUMENTS`:

1. O operador digita `/project-clone <url>` (com flags opcionais)
   ou apenas `/project-clone` (sem argumentos). O agente recebe o
   template `PROMPT_POSITRONIC_PROJECT_CLONE +
   SKILL_PROJECT_BOOTSTRAP_CONTENT`.
2. **Quando `<url>` esta ausente**, o agente segue o padrao de
   "uma pergunta por turno" da skill `project-bootstrap` e pergunta
   interativamente pelo URL. Nenhum arquivo e criado ate o operador
   responder.
3. **Quando `<url>` esta presente**, a Fase A e executada
   imediatamente (mesmo handler da CLI). Em caso de erro
   (`CloneError` ou `RegistryError`), o agente surfaceia a mensagem
   e para — a Fase B nao comeca.
4. Em sucesso, o agente ecoa o `ProjectSummary` retornado mais os
   campos da analise (`defaultBranch`, `headCommit` short SHA,
   `inferredStack[]`, `inferredVerify[]`, `hasGitignore`,
   `hasReadme`, `hasLicense`) — vem da capability
   `experimental.positronic.project.clone.analyze`.
5. A menos que `--skip-bootstrap` tenha sido passado, o agente
   passa o bastão para a skill `project-bootstrap` (Fase B). A
   skill detecta que a capsule veio de `/project-clone` e:
   - Pula a pergunta 1 (o nome ja foi definido pelo clone).
   - Pre-popula as perguntas 2/3 (display name + description) do
     README / `package.json` quando `hasReadme: true` ou o caller
     nao respondeu; **sempre confirma com o operador** antes de
     persistir.
   - Pre-popula as perguntas 5/6 (stack + verify) do
     `clone.analyze` (heuristicas para `package.json`/`bun.lock*`/
     `pnpm-lock.yaml`/`yarn.lock`/`go.mod`/`Cargo.toml`/
     `pyproject.toml`/`setup.py`/`Gemfile`/`mix.exs`/
     `build.gradle*`/`pom.xml`; `Makefile`/`tox.ini`/`noxfile.py`
     para verify). **Sempre confirma.**
   - Roda as perguntas 4 (trust), 7 (lint/format), 8 (MCPs), 9
     (local skills) e 10 (git state) normalmente.
   - Mesmo contrato da Fase B do `/project-create`: nunca escreve
     em `<projectRoot>/.positronic/*` direto via `write`; nunca
     invoca `/goal`, `/schedule`, `/journal`, `/memory-navigator` deste
     contexto.
6. Apos a Fase B, o agente sugere `/project-open <name>` ou
   `/journal <name>`.

Plano de teste (curl de um repo local, sem rede):

```
# Em /tmp, levantar um "remote" falso:
tmp=$(mktemp -d)
git -C "$tmp" init -q --initial-branch=main
git -C "$tmp" config user.email "f@local"
git -C "$tmp" config user.name "F"
echo "# Demo" > "$tmp/README.md"
echo "node_modules/" > "$tmp/.gitignore"
git -C "$tmp" add -A
git -C "$tmp" commit -qm "init"
remote="$tmp"

# 1) clone happy path
HOME=/tmp/clone-smoke bun ... opencode projects clone "file://$remote"
# Esperado: .git/ + .positronic/ em /tmp/clone-smoke/Projects/...
# Esperado: .gitignore preservado (era "node_modules/\n" do upstream).

# 2) clone com --skip-git
HOME=/tmp/clone-smoke bun ... opencode projects clone "file://$remote" \
  --name=demo-skipgit --skip-git
# Esperado: .gitignore preservado E nenhum commit bootstrap no log.

# 3) clone com --git-commit + author override
HOME=/tmp/clone-smoke bun ... opencode projects clone "file://$remote" \
  --name=demo-commit --git-commit --git-author-name="Smoke" \
  --git-author-email="smoke@local"
# Esperado: git log mostra 2 entradas; a de cima e
#   "chore(positronic): bootstrap project demo-commit" por Smoke <smoke@local>.

# 4) URL invalida
HOME=/tmp/clone-smoke bun ... opencode projects clone "not a url"
# Esperado: "Error: not a recognised git URL: ..." exit != 0.

# 5) target pre-existente (criar antes com marker)
mkdir -p /tmp/clone-smoke/Projects/existing
echo "marker" > /tmp/clone-smoke/Projects/existing/marker.txt
HOME=/tmp/clone-smoke bun ... opencode projects clone "file://$remote" \
  --name=existing
# Esperado: "Error: project already exists: ..."; marker.txt preservado.

# 6) mutex --skip-git --git-commit
HOME=/tmp/clone-smoke bun ... opencode projects clone "file://$remote" \
  --skip-git --git-commit
# Esperado: "Error: --skip-git and --git-commit are mutually exclusive".

rm -rf /tmp/clone-smoke "$tmp"
```

### `projects open <nome>`

1. Handler chama `Projects.Service.open(args.name)` (sem `restore()`
   previo - `open` ja regrava o estado).
2. `RegistryImpl.open`:
   a. `resolveKey(name)` resolve o identificador de entrada:
      - `"global"` -> `RegistryError({ reason: "not-found" })`.
      - Caminho absoluto (`/...`): `realpath` precisa cair dentro
        de `Projects/` via `isDirectChild`; senao, `outside-root`.
        O caminho precisa existir e ser diretorio real (nao
        symlink), validado por `assertProjectDirectory`
        (`lstat` + `realpath`).
      - 43 chars `[A-Za-z0-9_-]` (base64url sha256): faz `list()`
        e busca o item cuja `projectKey` bate.
      - Caso geral: trata como nome de pasta, faz
        `resolve(Projects/<name>)` + `existsSafe` +
        `assertProjectDirectory`; se nao existir como pasta,
        faz fallback para `list()` e busca por `name`.
   b. `summaryFor(resolved)` chama `Capsule.readCapsule`, que:
      - Le `<root>/.positronic/project.json`, `PROJECT.md` e
        `policy.json` via `FSUtil.readFileStringSafe`.
      - Decodifica `project.json` e `policy.json` com
        `Schema.fromJsonString` (falha -> `CapsuleError`
        `invalid-config`/`invalid-policy`).
      - `PROJECT.md` ausente cai no template padrao.
   c. `openedProjects.clear()` e
      `openedProjects.set(resolved, { ...summary, open: true })`.
   d. `persistActiveProject(resolved)` chama
      `State.writeActiveState({ home, state: { schemaVersion: 1,
      activeProjectPath: resolved } })`, que faz:
      - `mkdir($POSITRONIC_HOME, { recursive: true, mode: 0o700 })`.
      - Escreve `$POSITRONIC_HOME/state.json.<uuid>.tmp` com o JSON
        serializado, mode `0o600`.
      - `rename(tmp, state.json)` - gravacao atomica.
3. CLI imprime `opened <name>` (com destaque `TEXT_SUCCESS_BOLD`).

### `projects close <nome>`

1. Handler chama `restore()` (para garantir que o set em memoria
   reflete o arquivo) e depois `Projects.Service.close(args.name)`.
2. `RegistryImpl.close`:
   a. `resolveKey(name)` mesmo fluxo de `open`.
   b. `openedProjects.delete(resolved)`; retorna `true` se a chave
      estava presente, `false` caso contrario.
   c. Se removeu, `persistActiveProject(undefined)` regrava
      `$POSITRONIC_HOME/state.json` com `activeProjectPath`
      omitido (mesmo pipeline atomico).
3. CLI imprime `closed <name>` quando removeu, ou
   `project was not open` quando nao estava ativo.

### `projects list [--format table|json]`

1. Handler chama `restore()` e depois `Projects.Service.list()`.
2. `RegistryImpl.restore()`:
   a. `readActiveState($POSITRONIC_HOME)` le
      `$POSITRONIC_HOME/state.json`; ausente, malformado ou
      schemaVersion invalido cai em `{}` (sem
      `activeProjectPath`).
   b. Sem path persistido: retorna `opened()` em memoria
      (vazio nesta altura).
   c. Com path persistido:
      - `isDirectChild(Projects, persisted)`; se escapar,
        regrava `state.json` sem o path e retorna `[]`
        (auto-curativo).
      - `existsSafe(persisted)`; se sumiu, regrava sem o
        path e retorna `[]`.
      - `summaryFor(persisted)` (catch vira `undefined`); se
        a capsule esta corrompida, regrava sem o path e
        retorna `[]`.
      - Caso ok: `openedProjects.clear()`,
        `openedProjects.set(persisted, restored)` e retorna
        `[restored]`.
3. `RegistryImpl.list()`:
   a. `existsSafe(Projects)`; ausente retorna `[]`.
   b. `readDirectoryEntries(Projects)`.
   c. Para cada entrada que seja diretorio (pulando arquivos
      e symlinks):
      - `summaryFor(<root>)`; em caso de erro, captura a
        mensagem e produz
        `ProjectListItem { issue: <mensagem>, projectRoot }`
        em vez de falhar o batch inteiro.
   d. Ordena por `projectRoot` (locale-aware) e retorna.
4. CLI:
   - Sem summaries validos: `no projects found under
     $POSITRONIC_PROJECTS/Projects`.
   - `--format json`: `console.log(JSON.stringify(items, null, 2))`
     com o array completo (summaries + items com `issue`).
   - Default `table`: `console.log(formatTable(summaries))` e,
     se ha itens com `issue`, imprime uma lista adicional
     `N project(s) failed to load:` + `  <path>: <issue>`.

### `projects info <nome> [--format table|json]`

1. Handler chama `restore()` e depois `Projects.Service.info(name)`.
2. `RegistryImpl.info`:
   a. `resolveKey(name)` mesmo fluxo de `open`.
   b. `summaryFor(resolved)` chama `Capsule.readCapsule` (le os
      3 arquivos, decodifica com `Schema.fromJsonString`,
      `PROJECT.md` ausente cai no template).
   c. Retorna `{ ...summary, open: openedProjects.has(resolved) }`,
      sem mutar `openedProjects`.
3. CLI imprime o summary formatado (texto simples) ou o JSON cru.

### Slash commands de `projects`

Os slash commands nao tem handler dedicado em `RegistryImpl`; eles sao
interpretados pelo agente a partir do template. Os nomes canonicos sao:

| Slash canonico                  | Aliases deprecated                  | O que faz                                               |
|---------------------------------|--------------------------------------|---------------------------------------------------------|
| `/project-open <name>`          | `/projects <name>`                   | switch active project (`info` + `open`)                 |
| `/projects-list`                | — | listar todos os projetos registrados                    |
| `/projects-navigator`           | — | canonical slash para abrir a **TUI** Projects Navigator |
| `/project-close [name]`         | —                                    | desativa o projeto ativo (ou o nomeado)                 |
| `/project-create <name>`        | —                                    | cria uma capsula nova + Fase B do bootstrap             |
| `/project-clone <url> [--opt]` | *(ate 2026-09-23: `/projects-clone`)*| clona um repositorio remoto numa capsula                |

> Os aliases estao registrados para nao quebrar o autocomplete de quem ja
> aprendeu o nome antigo; os templates carregam um preamble avisando que
> o nome canonico mudou.

#### `/project-open <name>` (canonico; alias `/projects <name>`)

1. Substituicao do template: `/project-open <name>` recebe `$ARGUMENTS`
   com o nome (ou chave, ou path absoluto) que o operador digitou apos
   o slash. Alias `/projects <name>` usa o mesmo template.
2. O template `project-open.txt` (ou `projects.txt` no alias) instrui o
   agente a chamar `experimental.positronic.project.info` para buscar
   o summary e depois `experimental.positronic.project.open` para
   marcar a capsula como ativa.
3. Em sucesso, o agente renderiza o `ProjectSummary` (nome, display,
   trust, path, existencia do journal) e sugere `/journal`, `/goal`,
   `/schedule`.

#### `/projects-list` (canônico)

1. Substituicao do template: o slash nao aceita argumentos; o template
   `projects-list.txt` instrui o agente a listar via
   `experimental.positronic.project.list`.
2. Sequencia equivalente ao CLI
   `positronic projects list [--format table|json]`:
   a. `Projects.Service.restore()` rehidrata o active set.
   b. `Projects.Service.list()` faz `readDirectoryEntries(Projects)`
      e monta o array de `ProjectListItem` (summaries + items com
      `issue`).
   c. O agente renderiza como tabela markdown (mesmas colunas:
      `name`, `displayName`, `trust`, `opened`, `created`) e
      adiciona, abaixo, as sugestoes
      `/project-open <name>`, `/project-create <name>`,
      `/journal <name>`, `/project-clone <url>`.

#### `/project-open` (sem argumentos) - GAP documentado

O template `project-open.txt` documenta apenas o caso
`/project-open <name>`. Quando o operador digita `/project-open` sem
argumentos, **nao existe handler canonico**; o agente precisa
interpretar.

Comportamento esperado (a ser formalizado no item 5 do
[POSITRONIC_CAPABILITY_PROJECTS_PLAN.md](./positronic/docs/plans/closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md)):

1. Substituicao do template: `$ARGUMENTS` fica vazio.
2. Sem nome para resolver, o agente deve tratar como pedido para
   **mostrar o projeto atualmente ativo** em vez de tentar
   `resolveKey("")`.
3. Sequencia programatica:
   a. `Projects.Service.restore()` rehidrata o active set a partir
      de `$POSITRONIC_HOME/state.json` (ja descrito acima).
   b. `Projects.Service.opened()` retorna
      `Array.from(openedProjects.values())` sem chamar FS.
   c. Se o array tem 1 elemento: o agente renderiza o
      `ProjectSummary` (nome, display, trust, path, journal
      existente) e sugere `/project-close` ou `/project-open <outro>`.
   d. Se o array esta vazio: o agente responde "no active project",
      sugere `/projects-list` para listar e `/project-create <name>`
      para criar.
4. Nao tenta chamar `resolveKey("")` ou `info("")` - isso produziria
   `RegistryError({ reason: "not-found" })` e poluiria a experiencia
   do operador.
5. Nao inicia goal/journal automaticamente - o operador decide via
   `/journal`, `/goal` ou `/schedule`.

> O mesmo GAP existe no alias `/projects` (sem argumentos) — o template
> compartilhado nao trata `$ARGUMENTS` vazio, entao o agente precisa
> aplicar o mesmo protocolo acima.

### Persistencia entre sessoes e auto-curativo

- Toda chamada a `open` ou `close` regrava
  `$POSITRONIC_HOME/state.json` atomicamente (`.tmp.<uuid>` +
  `rename`, mode `0o600`).
- Cada nova invocacao do CLI chama `restore()` antes de qualquer
  leitura, validando `schemaVersion`, `isDirectChild(Projects,
  persisted)`, existencia do path e integridade da capsule. Em
  qualquer falha, o active set e zerado e o arquivo reescrito
  sem `activeProjectPath` (auto-curativo).
- O registry positronic nao consulta `OPENCODE_PROJECT`: o active
  set e independente do upstream `Project.Service` e coexiste
  com ele. Reconciliacao esta planejada em
  `positronic/docs/plans/closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md`
  item 3.

### Slash commands espelhados

Os slash commands `/projects`, `/project <nome>`,
`/project-close <nome>` e `/project-create <nome>` definidos em
`packages/opencode/src/command/template/positronic/` instruem o
agente a invocar as mesmas capabilities
(`experimental.positronic.project.{list,info,open,close,create}`)
descritas no TSDoc de `RegistryImpl`. A unica diferenca em relacao
ao CLI e que o efeito e executado dentro do runtime do agente, e a
formatacao final fica a cargo dele, nao do `formatTable`.

**Validar:**

- Sem override, confirme o path absoluto retornado por `projects create`:
  `$HOME/Projects/<nome>`, sem um segundo `Projects`. Os testes automatizados
  usam HOME temporario para nao criar projetos de teste junto dos reais.
- Repita com `POSITRONIC_PROJECTS="$HOME"` (lancador dev); o path deve ser
  identico. Com outro pai explicito, o override deve continuar funcionando.
- Tente criar sobre uma pasta existente; espere `already-exists` e confira
  que nenhum arquivo foi sobrescrito nem uma capsula adicionada.
- Crie um projeto com cada nivel de `trust` e confira `.positronic/project.json`,
  `PROJECT.md` e `policy.json`.
- Tente criar nomes ou caminhos que escapem do registry, como `../fora`; a
  operacao deve falhar.
- Abra, feche e reabra um projeto; confirme a marca `*` na TUI e na CLI.
- Introduza uma capsula invalida de proposito e confirme que a listagem relata
  o problema sem interromper os demais projetos.

### Journal

O contrato atual usa notas OKF em
`$POSITRONIC_HOME/journals/global/` ou `journals/<projectKey>/`; o legado
`JOURNAL.md` exige conversão manual. A ativação OKF e os gates de HOME real
seguem o [plano Journal](positronic/docs/plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md).
Use HOME temporário e dados de fixture para validar a implementação.

Abra `/journal-navigator` (alias `/journal`). `t`
seleciona o alvo; `1..4` filtram Active/Cold/Protected/Pending Review, `5`
abre arquivo; `/` busca no servidor, `n`/`b` paginam. `Enter`/Tab abre detalhe,
`[` mostra conteúdo, `]` ciclo/revisões/auditoria, `o` documento OKF.

Valide manutenção com `c`/`a` (esfriar/reativar), `r`/`R` (sinalizar/resolver),
`p`/`P` (proteger/desproteger), `X` (arquivo), `U` (restore no histórico).
As ações exigem revisão atual e motivo; proteção/arquivo/restore exigem
confirmação digitada. Confira nota protegida ainda revisável, CAS concorrente
visível e seleção/projeto alterado cancelando confirmação. Em resposta perdida,
F5 consulta o mesmo requestId; sync pending não autoriza repetir a ação.

`s` mostra uso, quotas, contagens sobrepostas, cobertura parcial e candidatos;
F5 atualiza e reautoriza. Revogue grants e confirme que a atualização retira
notas/métricas recusadas. Conteúdo não é editável; solicitações de escrita vão
por `/journal-add` ao agente. Não há purge/editor ou compactação textual na TUI.

O [relatório J-19–J-21](positronic/docs/reports/POSITRONIC_JOURNAL_J19_J21_EXECUTION_2026-10-15.md)
registra renderer 60x20, 80x24, 100x24, 120x36, 140x60, Unicode/notas longas,
corpus de 2000 itens, mouse/teclado e integração TCP autenticada com HOME
isolado. O [contrato de manutenção](positronic/docs/guides/JOURNAL_MAINTENANCE.md#journal-navigator)
contém o keymap completo e as restrições.

Para validar o transporte local completo, execute
`bun test test/cli/tui/worker.test.ts` em `packages/opencode`. O teste
usa estado temporário, tokens remotos ativos e os dois cenários de senha
remota; verifica a inicialização dos serviços por diretório, lista/busca com
`directory` na URL, leitura, histórico e manutenção com consulta pelo requestId.
Os parâmetros de roteamento são aceitos pelo HTTP e removidos antes da
validação dos filtros do Journal; parâmetros desconhecidos continuam recusados.

### Goal

**Objetivo:** manter um objetivo duravel, limitado por evidencia, para uma
sessao. Cada objetivo e armazenado em
`$POSITRONIC_HOME/goals/<sessionID>.json`.

**Estado atual:** o armazenamento, os estados `active`, `paused`, `blocked`,
`budget_limited` e `complete`, e a injecao de contexto no turno do provider
estao implementados. A TUI e somente leitura. A progressao automatica de uso
de tokens e turnos ainda nao esta conectada ao runtime, portanto esses
contadores podem permanecer em zero durante uma conversa normal.

**Como usar:** crie o objetivo para uma sessao existente. Abra `/goal` ou use
`Ctrl+Shift+G` a partir dessa sessao para visualizar objetivo, estado e
progresso. A rota aberta da Home informa que precisa de uma sessao.

**Subcomandos:**

```text
positronic goal create <projeto> --session <id> --objective <texto>
positronic goal status --session <id>
positronic goal pause --session <id> [--reason <motivo>]
positronic goal resume --session <id>
positronic goal clear --session <id>
```

**Comportamento esperado:**

1. `goal create` cria um objetivo ativo para a combinacao de projeto e sessao.
2. Uma segunda criacao nao terminal para a mesma sessao e recusada.
3. A proxima interacao do agente recebe o contexto do objetivo.
4. `pause` e `resume` alteram o ciclo de vida preservando o objetivo.
5. `clear` remove o arquivo duravel e a TUI passa a informar que nao ha goal.

**Validar:**

- Crie, pause, retome e limpe um objetivo; confira CLI, TUI e o arquivo JSON.
- Confirme a regra de um objetivo nao terminal por sessao.
- Abra `/goal` tanto de uma sessao quanto da Home.
- Execute alguns turnos e registre o estado atual dos contadores de progresso;
  qualquer atualizacao inesperada ou ausencia de injecao de contexto e um
  achado relevante.

### Schedule

**Objetivo:** persistir definicoes de agendamento legiveis em
`$POSITRONIC_HOME/schedules/*.md`, com metadados e historico SQLite. Os modos
suportados sao cron, intervalo e execucao unica.

**Estado atual:** criacao, calculo de proxima execucao, pausa, retomada,
exclusao e historico estao implementados. A TUI lista o estado. O dispatcher
ainda nao e inicializado pelo runtime, portanto esperar o horario nao executa
sessao, skill ou notificacao automaticamente.

**Como usar:** cadastre um agendamento e use `/schedule` ou `Ctrl+Shift+S`
para conferir sua definicao e a proxima ocorrencia. Trate o disparo real como
uma limitacao conhecida nesta rodada.

**Subcomandos:**

```text
positronic schedule add <nome> (--cron <expr>|--interval <segundos>|--once <data>) \
  --trigger <wake_session|run_skill|notify_only> --prompt <texto>
positronic schedule list
positronic schedule pause <nome>
positronic schedule resume <nome>
positronic schedule delete <nome>
positronic schedule history <schedule-id>
```

**Comportamento esperado:**

1. `schedule add` aceita exatamente uma forma de agendamento e persiste a
   definicao.
2. A CLI e `/schedule` exibem nome, habilitacao, tipo, trigger e proxima data.
3. `pause` desabilita o agendamento sem apagar definicao ou historico.
4. `resume` reabilita e recalcula a proxima ocorrencia.
5. `delete` remove a definicao; a passagem do tempo, por enquanto, nao dispara
   a acao configurada.

**Validar:**

- Crie exemplos cron, intervalo e unica execucao; teste entradas invalidas e
  mais de uma forma de agendamento na mesma chamada.
- Compare a proxima execucao calculada com o horario esperado.
- Pause, retome e exclua cada exemplo.
- Aguarde uma ocorrencia vencida e confirme que nenhuma sessao, skill ou
  notificacao e executada automaticamente no estado atual.
- Verifique que o historico fica vazio sem um dispatcher acionado externamente.

### MCP Docker

**Objetivo:** gerenciar instalações MCP Positronic por ID e revisão, com escopo
Global/Local e ciclo de vida por `opencode serve`. O catálogo Docker MCP é uma
superfície separada e não define o runtime gerenciado atual.

**Estado atual:** `/mcp` e `positronic mcp server` gerenciam instalações,
configurações, revisões e transições. Instalações novas começam desativadas.
`opencode serve` mantém a autoridade do runtime.

**Como usar:** use a TUI `/mcp` ou `positronic mcp server` e confira o ID e a
revisão antes de cada alteração. Configurações de projeto são lógicas; tokens
da instalação não isolam operadores humanos. Valores de ambiente não aparecem
em inspect ou previews. Veja [modelo de acesso](docs/concepts/security-and-trust.md).

**Subcomandos:**

```text
positronic mcp server list
positronic mcp server inspect <id>
positronic mcp server show <id> --project <path>
positronic mcp server configure <id> <revision> ...
```

**Comportamento esperado:**

1. O registry aceita somente imagens fixadas com `@sha256:`.
2. `activate` grava a ativacao em `<projeto>/.positronic/mcp.json`.
3. Depois de reiniciar, o runtime le a ativacao e disponibiliza o MCP ao
   projeto, sujeito a configuracoes upstream que tenham precedencia.
4. `pull`, `up`, `containers`, `logs` e `down` operam apenas containers sob
   ownership do broker.
5. `deactivate` seguido de reinicio remove o MCP da instancia.

**Validar:**

- Use um manifest valido e confirme a ativacao no arquivo da capsula.
- Tente manifest sem digest, com `secrets` ou `profiles`; todos devem ser
  recusados.
- Reinicie a TUI depois de ativar e confirme a disponibilidade no runtime MCP.
- Exercite pull, subida, logs com limite, listagem e parada do container.
- Desative, reinicie e confirme que o MCP deixa de estar disponivel.

### Skill Workshop

**Objetivo:** manter skills propostas por agentes em staging imutavel e exigir
aprovacao humana antes de publica-las globalmente ou em um projeto. A staging
impede que o conteudo seja editado depois de enviado, e o ato de aprovar
copia o material para o destino final somente apos a decisao do operador.

**Diretorio de staging (dev e prod):** `$POSITRONIC_HOME/agents/<agentID>/workshop/<proposalID>/`,
onde `proposalID` e um UUID v4 e `agentID` segue o regex
`^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$`. Cada proposta e uma pasta com `SKILL.md`
(o conteudo original, nao confiavel) e `proposal.json` com metadados
serializados por `Effect` (`schemaVersion: 1`, `id`, `agentID`, `name`,
`description?`, `scope`, `projectPath?`, `status`, `createdAt`, `decidedAt?`,
`decisionNote?`). A staging usa arquivos temporarios com sufixo `.tmp` e
`rename` atomico, modo `0o700` para diretorios e `0o600` para arquivos, e locks
baseados em diretorio (`.lock`, expiram apos 60s sem atualizacao) para evitar
condicoes de corrida entre `approve` concorrentes sobre o mesmo destino.

**Destinos de publicacao:** uma **Global Skill** grava em
`$POSITRONIC_HOME/global-skills/<name>/SKILL.md`; uma **Local Skill** grava em
`<projectPath>/.positronic/skills/<name>/SKILL.md`. O runtime cria
`global-skills/` com modo `0o700` durante o bootstrap e continua lendo o
legado `$POSITRONIC_HOME/skills/`, preferindo a raiz nova em caso de colisao.
O nome da skill segue o regex `^[a-z0-9][a-z0-9-]{0,62}$` e deve coincidir com
o `name` declarado no frontmatter YAML do `SKILL.md`.

**Estado atual:** listagem, inspecao, aprovacao e rejeicao por operador estao
implementadas. `/skill-workshop` e `Ctrl+Shift+K` exibem os metadados, com os
labels Global Skill e Local Skill. `/workshop` continua como alias deprecado.
Use `/skill-workshop:request [global|local] [nome]` para carregar a meta-skill
`skill-creator` na sessao atual e orientar o agente a criar uma proposta; o
Dream System tambem pode propor skills. A TUI nunca edita identidade do agente
nem o conteudo das propostas.

**Como usar:** use quando uma proposta de skill estiver staged. Inspecione o
conteudo antes de aprovar. Reinicie a instancia apos aprovar para renovar o
cache de discovery de skills.

**Subcomandos:**

```text
positronic skill-workshop list [--agent <id>] [--status <status>] [--format table|json]
positronic skill-workshop inspect <agent> <proposal>
positronic skill-workshop approve <agent> <proposal>
positronic skill-workshop reject <agent> <proposal> <motivo>
positronic workshop list  # alias deprecado
```

**Comportamento esperado (sequencia programatica):**

Todos os subcomandos acima invocam o service Effect `SkillWorkshop.Service`
declarado em
`packages/positronic-skill-workshop/src/service.ts`. Os handlers yargs em
`packages/opencode/src/cli/cmd/positronic-workshop.ts` obtem o servico via
`yield* SkillWorkshop.Service`, envolvem o efeito com `withCliError` para
converter `WorkshopError` em `CliError`; `list` mostra uma tabela humana por
padrao e preserva o JSON legado com `--format json`. O subcomando raiz
`skill-workshop` exige um subcomando via `demandCommand()`; `workshop` emite
um aviso de deprecacao. O layer
padrao e construido por `makeLayer(Paths.resolvePositronicPaths())`, que resolve
`$POSITRONIC_HOME` (com fallback para `Paths.resolvePositronicPaths()`) e
instancia `WorkshopStore` por tras de cada metodo.

### `skill-workshop list [--agent <id>] [--status <status>]`

**Descritivo:** lista os metadados das propostas staged, aprovadas ou rejeitadas,
opcionalmente filtradas por agente e/ou status, sem expor o conteudo do
`SKILL.md`. Serve para triagem rapida antes de inspecionar ou decidir uma
proposta, e nao altera estado.

1. Yargs parseia `--agent` e `--status` (`staged`, `approved` ou `rejected`).
2. Handler chama `workshop.list({ agentID?, status? })`.
3. `WorkshopStore.list`:
   a. Se `agentID` for informado, valida via `validateAgentID` e le apenas
      `$POSITRONIC_HOME/agents/<id>/workshop`; diretorios ausentes retornam
      `[]`.
   b. Caso contrario, enumera `agentIDs()` lendo `$POSITRONIC_HOME/agents/`
      e filtra por regex de `agentID`.
   c. Para cada agente, `listForAgent` coleta diretorios filhos cujo nome
      casa o regex UUID de `proposalID`, ordena alfabeticamente e carrega
      cada `Proposal` para derivar um `ProposalSummary` (metadados sem
      `content` nem `schemaVersion`).
   d. `filterProposals` aplica o filtro de status e ordena por
      `createdAt` decrescente e, em empate, por `id` crescente.
4. CLI mostra uma tabela com o label Global Skill ou Local Skill; `--format
   json` preserva o shape de metadados anterior.

### `skill-workshop inspect <agent> <proposal>`

**Descritivo:** le uma proposta staged e retorna o `Proposal` completo
(metadados + conteudo bruto do `SKILL.md`). E usado para revisar o material
nao confiavel antes de aprovar ou rejeitar, e tambem para diagnosticar
problemas de staging quando `list` mostra a proposta mas o conteudo parece
invalido. Nao altera estado.

1. Yargs exige os posicionais `<agent>` e `<proposal>` (UUID).
2. Handler chama `workshop.inspect({ agentID, proposalID })`.
3. `WorkshopStore.inspect` valida a referencia e chama `readProposal`:
   a. Le `proposal.json` e decodifica via `Schema.decodeUnknownEffect`
      para `ProposalMetadata`; falha com `WorkshopError({ reason:
      "corrupt-staging" })` em JSON invalido ou campos fora do schema.
   b. Confere que `metadata.id` e `metadata.agentID` batem com o caminho;
      divergencias viram `corrupt-staging`.
   c. Le `SKILL.md` em UTF-8; ausencia do arquivo resulta em `corrupt-staging`.
   d. `validateSkillContent` exige frontmatter YAML inicial, com exatamente
      uma chave `name` cujo valor slug bate com o `metadata.name`; caso
      contrario, `WorkshopError({ reason: "invalid-input" })`.
4. CLI imprime o `Proposal` completo (metadados + `content`) em JSON.

### `skill-workshop approve <agent> <proposal>`

**Descritivo:** publica atomicamente o `SKILL.md` da proposta staged no destino
final (`$POSITRONIC_HOME/global-skills/<name>/` ou `<projectPath>/.positronic/skills/<name>/`).
Recusa sobrescrever um destino existente com conteudo divergente; a aprovacao
com conteudo identico e idempotente. E o unico caminho que move uma proposta
de `staged` para `approved` e a torna discoverable apos reinicio.

1. Yargs exige os posicionais `<agent>` e `<proposal>`.
2. Handler chama `workshop.approve({ agentID, proposalID })`.
3. `WorkshopStore.approve`:
   a. Valida a referencia e abre `withProposalLock` sobre
      `<staging-dir>.lock` para serializar decisoes na mesma proposta.
   b. Recarrega a proposta; se `status !== "staged"`, retorna
      `WorkshopError({ reason: "invalid-transition" })`.
   c. Resolve o destino via `destinationFor`:
      - `scope === "global"` -> `$POSITRONIC_HOME/global-skills/<name>`
      - `scope === "project"` -> `<projectPath>/.positronic/skills/<name>`;
        `projectPath` ausente gera `corrupt-staging`.
   d. Abre `withSkillLock` sobre `<destino-parent>/.<destino>.lock`.
   e. Se o destino existir, le o `SKILL.md` atual; quando o conteudo
      divergir do conteudo da proposta, retorna
      `WorkshopError({ reason: "already-exists" })` e nao sobrescreve.
      Quando o conteudo for identico, a aprovacao e idempotente.
   f. Caso o destino nao exista, `publish` grava via arquivo temporario
      (sufixo `.tmp` + UUID) seguido de `rename` atomico para
      `<destino>/SKILL.md`.
   g. Escreve `proposal.json` com `status: "approved"`, `decidedAt` em ISO 8601
      e `decisionNote?` preservando o `note` opcional.
4. CLI imprime o `Proposal` aprovado em JSON.

### `skill-workshop reject <agent> <proposal> <motivo>`

**Descritivo:** descarta a publicacao de uma proposta staged, registrando o
motivo em `decisionNote` e mantendo o `SKILL.md` original intacto para
auditoria. Nao remove arquivos e nao impede uma nova `propose` com o mesmo
nome; serve para fechar o ciclo de decisao quando a skill nao deve seguir
para discovery.

1. Yargs exige os posicionais `<agent>`, `<proposal>` e `<reason>` (nao vazio
   apos `trim`).
2. Handler chama `workshop.reject({ agentID, proposalID, reason })`.
3. `WorkshopStore.reject` abre `withProposalLock`, recarrega a proposta e
   rejeita transicoes que nao partem de `staged` com
   `WorkshopError({ reason: "invalid-transition" })`.
4. Atualiza `proposal.json` com `status: "rejected"`, `decidedAt` e
   `decisionNote: reason`; o `SKILL.md` original permanece intacto para
   auditoria.
5. CLI imprime o `Proposal` rejeitado em JSON.

**Erros tipados:**

`WorkshopError` e um `Schema.TaggedErrorClass` com os reasons abaixo; cada um
aparece verbatim no stderr via `withCliError`:

- `already-exists`: destino de aprovacao ocupado por conteudo divergente ou
  malformado.
- `conflict`: lock ocupado por outra operacao ainda dentro da janela de 60s.
- `corrupt-staging`: `proposal.json` invalido, `SKILL.md` ausente ou metadados
  inconsistentes com o caminho.
- `invalid-input`: `agentID`/`proposalID`/`name` fora do regex, `scope`
  incompativel com `projectPath`, `reason`/`description`/`note` vazios apos
  `trim`, ou `SKILL.md` sem frontmatter valido.
- `invalid-transition`: operacao sobre proposta que nao esta `staged`.
- `io`: falha de `mkdir`, `readFile`, `rename`, `writeFile` ou `stat` que nao
  e ENOENT.
- `missing`: alvo nao encontrado; ignorado por `list`, `agentIDs` e `exists`
  para responder com `[]`/`false`.

**Validar:**

- Obtenha uma proposta pelo Dream ou por outro produtor suportado.
- Inspecione o conteudo e confirme que ele e tratado como dado nao confiavel.
- Aprove uma proposta global e uma de projeto; confira os arquivos publicados.
- Tente aprovar quando ja existir o mesmo destino; ele nao deve ser sobrescrito.
- Rejeite outra proposta, confira o motivo e confirme que ela continua
  inspecionavel.
- Reinicie e valide a discovery da skill aprovada.

### Gestão de Skills (F4)

**Objetivo:** estender o Skill Workshop com hierarquia de slash
`/skill-*`, grupo CLI `positronic skill …`, TUI robusta anexada à
rota `/skill-workshop` (abas `Staging` / `Global` / `Local`) e
proteção assimétrica `--i-understand-this-is-global` para mutações de
Global Skills. Aprovações de proposta continuam no fluxo do Skill
Workshop; gestão de skills instaladas usa as quatro capacidades
`experimental.positronic.skill.{list,show,edit,delete}` declaradas
em
[`packages/positronic-skill-workshop/src/manage.ts`](./packages/positronic-skill-workshop/src/manage.ts).
Decisão formal: [ADR 0018](./positronic/docs/decisions/0018-skill-management.md).

**Estado atual:** slash `/skill-list`, `/skill-show`, `/skill-create`,
`/skill-edit`, `/skill-delete` registrados em
`packages/opencode/src/command/index.ts` com templates `.txt` em
`packages/opencode/src/command/template/positronic/`. CLI
`positronic skill {list,show,create,edit,delete}` em
`packages/opencode/src/cli/cmd/positronic-skill.ts`. TUI robusta em
`packages/tui/src/feature-plugins/positronic/skills/` com três abas
(`Staging` / `Global` / `Local`), overlay `ConfirmGlobal` que exige a
frase exata da operação (ex. `delete global skill <name>`), overlay
`ConfirmReject` para o motivo de rejeição. HTTP expõe
`workshopInspect/Approve/Reject` e `skillList/Show/Edit/Delete`
em
`packages/opencode/src/server/routes/instance/httpapi/{groups,handlers}/positronic.ts`.
O guard de serviço `assertGlobalMutationAcknowledged` vive em
`packages/positronic-skill-workshop/src/protect.ts` e é o último
portão: nenhum ponto de entrada (slash, CLI, TUI, HTTP) consegue
aprovar mutação global sem confirmação.

**Hierarquia `/skill-*`:**

```text
/skill-list <global|local>           lista skills instaladas
/skill-show <global|local> <name>    mostra SKILL.md de uma skill
/skill-create <global|local> <name>  carrega meta-skill skill-creator
/skill-edit <global|local> <name>    edita Local direto, stage update Global
/skill-delete <global|local> <name>  deleta Local direto, stage delete Global
/skill-workshop                      abre TUI de três abas (canônico)
/skill-workshop:request              alias deprecado de /skill-create
```

**CLI paralelo (`positronic skill …`):**

```text
positronic skill list    --scope <global|local> [--project-path <path>] [--format table|json]
positronic skill show    <name> --scope <global|local> [--project-path <path>]
positronic skill create  <name> --scope <global|local> [--project-path <path>] --file <SKILL.md>
                                                 [--i-understand-this-is-global]
positronic skill edit    <name> --scope <global|local> [--project-path <path>] --file <SKILL.md>
                                                 [--expected-mtime <ms>] [--i-understand-this-is-global]
positronic skill delete  <name> --scope <global|local> [--project-path <path>]
                                                 [--i-understand-this-is-global]

# Aprovação de proposta (workflow Workshop) — flag obrigatória para Global:
positronic skill-workshop approve <agent> <proposal> [--note <text>] [--i-understand-this-is-global]
positronic skill-workshop reject  <agent> <proposal> --reason <text>
```

**Proteção `--i-understand-this-is-global`.** Toda mutação Global
(create/update/delete via proposta) exige acknowledgement explícito em
todos os pontos de entrada:

- **CLI** — flag `--i-understand-this-is-global` em `positronic
  skill-workshop approve`, `positronic skill create`, `positronic
  skill edit`, `positronic skill delete`. Sem a flag, o serviço
  retorna `WorkshopError({ reason: "forbidden-global-action" })`,
  mapeado para `exitCode: 4` e mensagem "Refusing global approval:
  pass --i-understand-this-is-global".
- **TUI** — overlay `ConfirmGlobal` exige digitar a frase exata:
  `create global skill <name>`, `update global skill <name>`, ou
  `delete global skill <name>` (case-sensitive). A confirmação é
  enviada como `acknowledgeGlobal: true` no payload HTTP.
- **HTTP** — campo `acknowledgeGlobal: true` no body de
  `POST /experimental/positronic/skill/{edit,delete}` ou
  `POST /experimental/positronic/workshop/:agentID/:proposalID/approve`.
  Sem o campo, o handler responde `403 Forbidden`.
- **Slash** — o agente cria a proposta; a confirmação é pedida na
  aprovação, nunca na criação.

**Como usar — listar skills instaladas:**

```text
# Slash:
/skill-list global
/skill-list local          # apenas quando há projeto ativo

# CLI:
positronic skill list --scope global
positronic skill list --scope local --project-path ~/Projects/alternative-positronic
```

Saída esperada: tabela com colunas `SCOPE`, `NAME`, `DESCRIPTION`,
`MODIFIED`. Em `local`, o service lê `<projectPath>/.positronic/skills/`;
em `global`, lê `$POSITRONIC_HOME/global-skills/` e o legado
`$POSITRONIC_HOME/skills/` (preferindo a raiz canônica). O diretório legado
é somente leitura: uma edição de skill encontrada apenas nele publica uma
cópia canônica em `global-skills/`; exclusão dessa skill é recusada até que
ela seja publicada na raiz canônica.

**Como usar — inspecionar SKILL.md:**

```text
# Slash:
/skill-show global release-notes

# CLI:
positronic skill show release-notes --scope global
positronic skill show project-guide --scope local --project-path ~/Projects/alternative-positronic
```

Saída esperada: JSON com `name`, `scope`, `path`, `description`,
`content` (SKILL.md completo), `size`, `mtime`.

**Como usar — editar Local Skill (direto):**

```text
# Slash (recomendado): edita Local Skills em lugar via $EDITOR, sem proposta.
# O slash carrega o SKILL.md atual, abre o editor e grava no retorno.
/skill-edit local project-guide

# CLI: edita diretamente, exige --expected-mtime para evitar conflitos silenciosos.
positronic skill edit project-guide --scope local \
  --project-path ~/Projects/alternative-positronic \
  --file ./SKILL.md --expected-mtime 1737609600000
```

Sem `--i-understand-this-is-global` (escopo `local`): sucesso. Com
escopo `global`: o serviço recusa e exige a flag.

**Como usar — stage de update Global:**

```text
# Slash:
/skill-edit global release-notes       # abre prompt para confirmar frase no TUI

# CLI: o `positronic skill edit` em scope global cria uma proposta e NÃO
# sobrescreve o destino. Skills canônicas usam `update`; uma skill lida
# somente do legado é publicada como cópia na raiz canônica (`create`).
# A aprovação é feita depois em /skill-workshop ou `positronic skill-workshop approve`.
positronic skill edit release-notes --scope global \
  --file ./SKILL.md --expected-mtime 0 --i-understand-this-is-global
positronic skill-workshop approve agent-1 <proposalID> --i-understand-this-is-global
```

**Como usar — deletar Local Skill (direto):**

```text
# Slash (operador confirma):
/skill-delete local project-guide

# CLI:
positronic skill delete project-guide --scope local \
  --project-path ~/Projects/alternative-positronic
```

**Como usar — stage de delete Global:**

```text
# Slash:
/skill-delete global release-notes    # abre ConfirmGlobal com frase

# CLI: cria proposta `delete`, exige confirmação na aprovação. Skills
# existentes somente no diretório legado são somente leitura e não podem
# ser apagadas por esse fluxo.
positronic skill delete release-notes --scope global --i-understand-this-is-global
positronic skill-workshop approve agent-1 <proposalID> --i-understand-this-is-global
```

**Como usar — TUI robusta (`Ctrl+Shift+K` ou `/skill-workshop`):**

A TUI abre com a aba `Staging` ativa. A navegação segue o keymap:

| Aba | Tecla | Ação |
|---|---|---|
| todas | `1` / `2` / `3` | alterna para `Staging` / `Global` / `Local` |
| `Staging` | `↑` / `↓` | move entre propostas |
| `Staging` | `enter` | aprova a proposta selecionada |
| `Staging` | `x` | abre prompt de rejeição (motivo obrigatório) |
| `Global` / `Local` | `enter` | abre `SKILL.md` no painel direito |
| `Global` | `e` | stage update (abre `ConfirmGlobal`) |
| `Global` | `d` | stage delete (abre `ConfirmGlobal`) |
| `Local` | `e` | edita in place (via $EDITOR) |
| `Local` | `d` | deleta in place (sem prompt extra) |
| `ConfirmGlobal` | `return` | confirma a frase exata (`create global skill <name>`, etc.) |
| `ConfirmGlobal` | `escape` | cancela |
| `ConfirmReject` | `return` | confirma a rejeição |
| `ConfirmReject` | `escape` | cancela |
| qualquer | `r` | refetch |
| qualquer | `/` | filter |
| qualquer | `q` | sai da rota |

**Validar (rotina F4):**

- **Listar:** `/skill-list global` retorna a tabela com todas as Global
  Skills instaladas; `/skill-list local` requer projeto ativo.
- **Inspecionar:** `/skill-show global <name>` mostra SKILL.md completo;
  confirme frontmatter (`name`, `description`) e corpo.
- **Criar:** `/skill-create global <name>` carrega a meta-skill
  `skill-creator`. Após o agente draft, a proposta aparece em
  `/skill-workshop` aba `Staging`.
- **Editar Local:** `/skill-edit local <name>` abre `$EDITOR`. Salvar
  com conteúdo válido persiste em
  `<projectPath>/.positronic/skills/<name>/SKILL.md`.
- **Editar Global:** `/skill-edit global <name>` stage update. Tente
  aprovar **sem** digitar a frase completa no overlay — confirme que
  é recusado. Com a frase completa, a proposta é publicada
  atomicamente.
- **Deletar Local:** `/skill-delete local <name>` remove em lugar.
  Tente listar de novo para confirmar.
- **Deletar Global:** `/skill-delete global <name>` stage delete; a
  aprovação exige `delete global skill <name>` exato.
- **Proteção via CLI:** rode `positronic skill-workshop approve
  <agent> <proposal>` sem `--i-understand-this-is-global` em uma
  proposta global; confirme que sai com código `4` e mensagem
  `forbidden-global-action`. Repita com a flag: sucesso.
- **TUI:** abra `/skill-workshop`, navegue pelas três abas com `1`,
  `2`, `3`. Na aba `Global`, selecione uma skill e tecle `e` para abrir
  o overlay de frase.

### Memory Navigator

**Objetivo:** operar o único grafo global do agente sem expor controles
técnicos. A entrada humana é `/memory-navigator`, também disponível em
`Ctrl+Shift+E` e na paleta. O storage pertence ao HOME do servidor. A seleção
`p` filtra origens autorizadas para leitura; não troca o alvo global das
operações. O cliente pode ter HOME vazio e não precisa descobrir um projeto.

**Como usar:** status, grafo, cobertura e proveniência vêm do servidor
autenticado. Abrir a rota é read-only e não chama LLM. O overview exibe no
máximo 15 nós/20 relações; cobertura autorizada, total filtrado e subgrafo
visível são contagens diferentes. Paginação, busca e filtro mostram apenas
evidências autorizadas. Em `i`, `Last checked: never` indica que Dream ainda não
registrou uma verificação, não que o grafo nunca foi acessado.

**Ações:** `p` filtrar origens, `/` buscar, `c` criar, `u` atualizar, `d`
deletar, `r` reconstruir manualmente preservando evidência humana, `Space`
alternar Dream; `j/k` ou setas selecionam nós. A tela abre em List; `v`
alterna List/Graph com centro no item selecionado. Enter/Tab abre inspeção;
Tab alterna Content/Sources/Technical. `i` mostra status e limites, `x` limpa
busca e filtros, `Shift+R` atualiza, `?` mostra ajuda organizada. Esc volta da
inspeção antes de fechar a rota. ↑↓ e PgUp/PgDn rolam os painéis de leitura.
O preview resume fontes e relações; IDs e revisões ficam em Technical.
As confirmações exibem fontes e budget, com duração legível e rolagem por
PgUp/PgDn. Delete/recreate exigem
confirmação global; o filtro visual não reduz o alvo. Operações duráveis podem
ser retomadas. A preferência Dream usa CAS e é única por HOME.

**Recuperacao de storage legado:** `Shift+A` arquiva os arquivos antigos e
atualiza o status sem reiniciar o servidor. Archive nao cria grafo. Apos a
recuperacao, pressione `c` e confirme para publicar o primeiro grafo; sem fontes
elegiveis, ele pode ser vazio. `r` solicita reconstrucao manual, mesmo sem
mudancas pendentes, exige `RECREATE GLOBAL MEMORY` e mantem a geracao anterior
legivel ate a publicacao. Os controles manuais devem estar visiveis em terminais
largos e estreitos. Validar incompatibilidade -> archive -> ausencia -> create
-> publicacao e conferir que archive sozinho nao dispara uma operacao de grafo.

**Validar automatizado:** execute os comandos nos diretórios indicados, nunca
rode a suite da raiz:

As capturas da refatoração visual e o resultado dos checks estão no
[relatório UX](positronic/docs/reports/POSITRONIC_MEMORY_NAVIGATOR_UX_EXECUTION_2026-10-13.md).

```bash
# cwd: packages/positronic-memory-graphify
bun test test/
# cwd: packages/positronic-memory-explorer
bun test test/
# cwd: packages/opencode
bun test test/memory-runtime.test.ts test/memory-clean-initialization.test.ts test/memory-global-storage.test.ts test/memory-global-operations.test.ts
bun test test/memory-graph-operations.test.ts test/memory-tools-v2.test.ts test/memory-recall.test.ts
bun test test/dream-runtime.test.ts test/dream-candidates.test.ts test/dream-analysis.test.ts test/dream-pipeline.test.ts
bun test test/server/httpapi-positronic-memory.test.ts test/cli/positronic-memory-cli.test.ts
POSITRONIC_MEMORY_TEST_BACKEND=sqlite bun test test/server/httpapi-positronic-memory.test.ts test/cli/positronic-memory-cli.test.ts
# cwd: packages/tui
bun test test/feature-plugins/positronic/memory-*.test.ts*
bun test
bun run typecheck
# cwd: alternative-positronic
./positronic/scripts/positronic-typecheck.sh
bun tests/integration/memory-dream-smoke/run.ts
bun tests/integration/memory-dream-smoke/run.ts --sqlite
```

As fixtures de inicialização geram grafos locais antigos e verificam que o
runtime global não os abre, importa ou altera. O smoke testa CLI/HTTP, restart
do servidor e Navigator em outro processo com HOME separado. Docker/volume
persistente será validado depois da primeira versão estável do agente. A suíte
ampla TUI pode reportar a falha preexistente de Schedule registrada no relatório
MG5; preserve essa falha no resultado e confira as suítes Memory focadas.

### Global Agent

**Objetivo:** fornecer contexto persistente por turno com identidade SOUL,
preferencias USER, metadados do projeto e instrucoes da capsula ativa. Tambem
fornece tokens bearer para acesso remoto experimental.

**Estado atual:** injecao de contexto por turno, snapshots atomicos da SOUL,
tokens com hash, rate limit e auditoria de metadados estao implementados.
`/agent` e `Ctrl+Shift+A` exibem identidade e tokens; a TUI nao edita
identidade nem tokens. O daemon continua sendo `opencode serve`.

**Como usar:** abra a rota para conferir a identidade que sera enviada ao
agente e o estado dos tokens. Edicoes de identidade exigem a rota HTTP
experimental; tokens sao gerenciados pela CLI.

**Subcomandos:**

```text
positronic token create [--label <nome>]
positronic token list
positronic token revoke <id>
```

**Comportamento esperado:**

1. A identidade em `$POSITRONIC_HOME/identity/SOUL.md` e USER, quando existir,
   e relida para cada turno do provider.
2. O contexto tambem inclui o projeto ativo e suas instrucoes em tamanho
   limitado.
3. `/agent` mostra SOUL, USER opcional e apenas metadados dos tokens.
4. `token create` exibe o segredo uma unica vez e armazena somente seu hash.
5. `token list` nunca revela o segredo; `token revoke` invalida uso posterior.

**Validar:**

- Altere a SOUL pela rota HTTP suportada e confirme que o turno seguinte usa a
  nova versao sem reiniciar o servidor.
- Confirme que a versao anterior foi salva em `identity/versions`.
- Teste escape de caracteres e o limite de tamanho da identidade.
- Abra e feche projetos para conferir que apenas a capsula ativa entra no
  contexto do agente.
- Crie, liste e revogue um token; confira que o segredo nao aparece em arquivo
  nem na TUI.
- Quando testar acesso bearer, registre rate limit e linhas de auditoria sem
  incluir o segredo do token em logs ou relatorios.

## Ciclo de Ajuste Apos Alteracoes de Codigo

Siga este ciclo sempre que uma correcao ou melhoria for aplicada ao
`<positronic>`. Mantenha cada alteracao pequena e ligada a um achado concreto;
nao misture refactors amplos com a correcao em validacao.

1. Registre o problema antes de editar: feature, comandos executados, projeto,
   sessao, resultado esperado, resultado observado e logs ou screenshots.
2. Confirme o escopo da mudanca no codigo e nos testes existentes antes de
   editar. Preserve alteracoes nao relacionadas que ja estejam no worktree.
3. Aplique a correcao e execute primeiro o typecheck do pacote afetado. Por
   exemplo, para uma rota TUI:

   ```bash
   cd "$HOME/Projects/alternative-positronic"
   bun --cwd packages/tui typecheck
   bun --cwd packages/opencode typecheck
   ```

4. Execute os testes a partir do diretório do pacote afetado. Por
   exemplo:

   ```bash
   cd "$HOME/Projects/alternative-positronic"
   bun --cwd packages/tui test
   ```

5. Encerre e reinicie `positronic`. A TUI de desenvolvimento nao recarrega
   alteracoes de codigo automaticamente; caches de MCPs e skills tambem exigem
   reinicio da instancia.
6. Repita o roteiro manual da feature neste guia, incluindo o caso que falhava
   e ao menos um caso de uso valido proximo. Compare o resultado com a
   sequencia de comportamento esperado.
7. Confirme que dados duraveis continuam consistentes: arquivos em
   `$POSITRONIC_HOME`, estado da capsula `.positronic` e, quando aplicavel,
   registros Docker, memoria ou tokens. Nunca inclua segredos, tokens ou
   conteudo sensivel em logs de teste.
8. Atualize o registro do achado com a revisao testada, comandos de validacao,
   evidencia do resultado e limitacoes que continuarem abertas.
9. Antes de iniciar outro ajuste ou atualizar o checkout, confira o worktree:

   ```bash
   cd "$HOME/Projects/alternative-positronic"
   git status --short
   git status --short
   ```

10. Faca commit somente quando a correcao e sua validacao estiverem completas.
    Mantenha commits separados por problema para que uma regressao possa ser
    localizada e revertida sem afetar outros ajustes.

## Smoke operacional MCP v2 do Percival (R9)

**Executado em:** 2026-10-17

**Plano:** [R9 — Percival Bench em sessão Positronic ativa](positronic/docs/plans/closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r9-smoke-e2e-mcp-dos-4-servidores-do-percival-bench-em-sessão-positronic-ativa--movido-para-f301)

**Revisões-base:** superprojeto `3676818e9`; submódulo `source/opencode` `5dd9fea3cb19e4b98112f29173cd1adf549c6fda` (o driver estava no worktree durante a execução).

O driver `tests/integration/mcp-local-image-smoke/percival-v2.ts`
carrega apenas os quatro servidores do registry v2 e lê suas configurações
locais. Rode-o a partir de `packages/positronic-mcp-docker`:

```bash
bun ../../tests/integration/mcp-local-image-smoke/percival-v2.ts \
  "$HOME/.positronic/mcp/registry.json" \
  "$HOME/.positronic/mcp/servers"
```

O script cria um HOME, projeto e servidor `opencode serve` Positronic
temporários. Instala cada imagem, limita a allowlist a uma chamada segura,
conecta à instância Positronic ativa, executa `initialize`/`tools/list`/chamada, transita
Global → Local → Global sem reiniciar, verifica duas mudanças de `refreshKey` e
exclui a instalação com confirmação tipada. O diretório temporário e os
containers criados são removidos no final. Ele não altera o registry ou os
containers existentes do operador.

AgentMail e Deep Research usam os mounts de credenciais já configurados, sem
copiar o conteúdo dos arquivos; Khan Calendar usa workspace descartável.
Notes usa um vault vazio descartável, gravável só para inicialização.
As chamadas externas ficam limitadas a `mail_get_status`,
`khan_get_status`, `research_quick_search` com uma consulta pública fixa e
`notes_get_status`. O driver não registra conteúdo retornado nem logs dos
containers. Essa é uma execução operacional com rede e credenciais existentes,
não uma fixture de CI sem credenciais.

**Resultado em 2026-10-17:** 4/4 servidores passaram; cada um anunciou o
conjunto esperado de tools e completou 3 chamadas seguras. A instância
Positronic permaneceu `connected` em cada estado de escopo, os `refreshKey`s
mudaram duas vezes por servidor e as quatro instalações temporárias foram
removidas.

| Servidor | Image ID | Tools anunciadas | Tool exercitada |
|---|---|---:|---|
| AgentMail | `sha256:e104ac7549510d4fff5c103c66f60ddc105b297dc4ee430801cd0bb6e1ecc104` | 24 | `mail_get_status` |
| Khan Calendar | `sha256:55cd5a038d22e253693d1d0681e108f57b41f060ecbeb231dad3e2f7edd51914` | 12 | `khan_get_status` |
| Deep Research | `sha256:265891c14514c809e9c05587549631426ef080219c03fde21e5d703623d3793d` | 5 | `research_quick_search` |
| Notes | `sha256:ef4082ef13905cdaa0da23830bcc6c5b88ca3beb30074e11d56593d11a097460` | 12 | `notes_get_status` |

O percurso de instalação/edição/escopo/exclusão pela TUI real e a fixture CI
sem credenciais permanecem pendentes; o driver cobre a integração de runtime
e de escopo por API.

<a name="f3-0-1-mcp-fixture"></a>
## Fixture MCP local sem credenciais (F3.0.1)

**Origem:** [F3.0.1 do plano de execução F3](./positronic/docs/plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f30--aceites-operacionais-herdados-do-plano-de-capabilities) — antiga R9, fechada como entrega agent-driven para o aceite residual. Mantém-se distinta do smoke Percival MCP v2 descrito acima, com **fronteira de credenciais** explícita.

**Fronteira:** a fixture roda em HOME temporário isolado do operador, com rede `none`, sem registry OCI privado, sem credenciais reais e sem mutação em HOME real. As ferramentas expostas (`mail_get_status`, `khan_get_status`, `notes_get_status`, `ping`) são **stubs determinísticos** da fixture, não provam os clients HTTP nem os providers reais das imagens Percival.

**Imagem base:** a mesma `Dockerfile` de [alpine:3.20](./tests/integration/mcp-local-image-smoke/Dockerfile) + [`server.sh`](./tests/integration/mcp-local-image-smoke/server.sh), publicada com tag versionada por execução (`positronic-mcp-local-smoke-f3-0-1:<UTC>`). O `server.sh` recebe o nome da tool via `$POSITRONIC_FIXTURE_TOOL` lido do ambiente do container, evitando duplicação de Dockerfiles.

**Driver:** [`tests/integration/mcp-local-image-smoke/run-f3-0-1.ts`](./tests/integration/mcp-local-image-smoke/run-f3-0-1.ts) — variante dedicada que **não substitui** `run.ts`. Para os quatro IDs (AgentMail, Khan Calendar, Deep Research, Notes) ele instala manifestos `local-image` distintos sobre o mesmo `imageId`, ativa cada um em escopo `local`, exercita `initialize`/`tools/list`/chamada protegida pelo `allowlist` de `ServerConfig`, valida isolamento entre projetos e remove a instalação com confirmação tipada.

**Pré-requisitos:** Docker Engine ativo e nenhum segredo necessário. Não usar com credenciais reais.

**Execução (cwd: `packages/positronic-mcp-docker`):**

```bash
bun ../../tests/integration/mcp-local-image-smoke/run-f3-0-1.ts
```

**Saída esperada:** um único JSON com `fixtureTag`, `imageId`, `backend: "local-image"` e o array `runs` — uma entrada por ID, com `allowed`, `called`, `result` e `removed`.

**Quando NÃO usar:** se o objetivo é validar runtime + credenciais reais das imagens Percival, use o smoke MCP v2 do Percival acima. Para F3.0.1, registre a saída da fixture e o relatório `reports/POSITRONIC_F3_MCP_SMOKE_<data>.md` (data UTC do ensaio); o percurso supervisionado pela TUI real permanece gate humano W.b/F3.0.1.

## Regressão da issue 0015 — lifecycle e boot MCP

[Relatório de 2026-10-20](positronic/docs/reports/POSITRONIC_ISSUE_0015_2026-10-20.md).
A fixture F3.0.1 agora devolve `success`, `cleanup.containers` e
`cleanup.pendingExecutions`, além dos quatro outcomes. Falhas preservam HOME
e resultado parcial; zero instalações no registry não basta para cleanup.

No diretório `packages/positronic-mcp-docker`, usando Bun 1.4.2 e Engine local:

```bash
bun ../../tests/integration/mcp-local-image-smoke/adversarial.ts
bun ../../tests/integration/mcp-local-image-smoke/broker.ts /caminho/absoluto/opencode-compilado
```

O primeiro reproduz o transporte antigo e verifica EOF, timeout, SIGKILL,
concorrência, cancelamento pré-CID e recuperação com Engine indisponível.
O segundo usa HTTP real do binário compilado para refresh, disable/delete,
exclusão de outra autoridade e restart após crash. Ambos usam recursos
sintéticos próprios. Não chamar os seis MCPs fixos nanobot como cleanup.
Boot/reboot e TUI humana têm aceites separados; o [runbook nativo](positronic/docs/guides/native-broker.md)
descreve operação e rollback.
