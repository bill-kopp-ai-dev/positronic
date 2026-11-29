# Projects: diretorio padrao em dev e prod

- Status: arquivado (2026-10-17) — runtime concluído; smoke pós-instalador F3A movido para o DoD do installer
- Data: 2026-09-20
- Capability: `experimental.positronic.project.create` e discovery do registry
- Decisao: [ADR 0007, resolucao de paths](../decisions/0007-projects-registry.md)
- Contrato: [project.md](../../../../docs/reference/capabilities/project.md)
- Pendência delegada: smoke pós-instalador **F3A**, agora especificado no [POSITRONIC_F3_EXECUTION_PLAN.md](../POSITRONIC_F3_EXECUTION_PLAN.md) como parte do DoD do installer.

> **Nota de arquivamento (2026-10-17):** o runtime do resolver padrão
> (`$HOME/Projects` em dev e prod) está validado em HOME real desde
> 2026-09-20. A única pendência legítima — o smoke pós-instalador —
> depende do installer F3 e foi movida para o DoD do installer como
> aceite F3A (antigo R7). Este plano permanece em `closed/` como referência
> histórica.

## Contexto e escopo

O operador solicitou projetos reais em `/home/bill/Projects/<nome>` no dev
e `$HOME/Projects/<nome>` na distribuicao final. O lancador dev ja exporta
`POSITRONIC_PROJECTS=$HOME`, mas o fallback do runtime acrescentava
`Projects` duas vezes. Corrigir o fallback compartilhado, sem hardcode de
usuario e sem implementar antecipadamente o instalador F3.

## Decisao

- Sem override, `paths.projects` passa a ser `$HOME`.
- `projectsRoot()` continua acrescentando `Projects` uma unica vez.
- `POSITRONIC_PROJECTS` explicito continua significando o diretorio pai do
  registry; isso preserva instalacoes e testes com caminhos customizados.
- `POSITRONIC_HOME`, XDG, cwd e local de instalacao nao mudam o padrao.
- Nao mover projetos antigos nem sobrescrever repositorios existentes.
  `create` continua recusando diretorios ja existentes.
- O instalador F3 deve respeitar o mesmo resolver e o HOME do usuario alvo.

## Tarefas e aceite

- [x] Corrigir fallback e alinhar exemplos de configuracao.
- [x] Testar HOME de usuarios distintos, dev com override e runtime sem override.
- [x] Testar criacao real, listagem, info e restauracao no caminho padrao.
- [x] Confirmar preservacao de arquivos preexistentes e ausencia de pasta dupla.
- [x] Atualizar ADRs, READMEs, guia dev e criterio de aceite do instalador.
- [x] Regenerar capabilities a partir do TSDoc e validar ausencia de drift.

## Validacao

Dentro de `source/opencode/packages/positronic-projects`:

```bash
bun test
bun typecheck
```

Dentro de `source/opencode`:

```bash
bun run docs:capabilities
bun run docs:capabilities:check
```

Testes usam HOME temporario, sem criar capsulas nos projetos reais do operador.
Confirmar adicionalmente o resolver com HOME real, sem escrita.

## Compatibilidade e rollback

Projetos no antigo `$HOME/Projects/Projects` nao serao movidos nem descobertos
automaticamente pelo novo padrao. Para continuar usando esse registry, definir
explicitamente `POSITRONIC_PROJECTS=$HOME/Projects`; paths e projectKeys ficam
inalterados. Nao migrar journals ou estado ativo automaticamente.
Rollback do comportamento padrao pode ser feito com esse mesmo override.

## Historico

- 2026-09-20: escopo solicitado pelo operador; implementacao iniciada.
- 2026-09-20: 44 testes de Projects, 6 de Global Agent e 5 de MCP Docker
  passaram. Typecheck de Projects e `docs:capabilities:check` passaram.
  Consulta sem escrita confirmou `/home/bill/Projects` no resolver com
  HOME real, com e sem override do lancador dev. O lancador instalado
  ja usava `$HOME` e nao precisou de alteracao.
- As regras de manutencao do README de capabilities foram incorporadas
  ao gerador para sobreviver a regeneracao, sem alterar o texto publicado.
- Instalador ainda nao implementado: smoke pos-install permanece pendente
  na F3. Nenhum projeto real foi criado, movido ou modificado nos testes.
