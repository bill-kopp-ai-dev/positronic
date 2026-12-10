# Desenvolvimento do Positronic

Este documento trata de `alternative-positronic`. Bill Kopp é o único owner e decisor do projeto; uma instrução explícita autoriza o trabalho em seu escopo. Convenções, limites e procedimentos de commit estão em [positronic/AGENTS.md](positronic/AGENTS.md).

Para contribuir com o projeto original OpenCode, consulte o [repositório e as orientações upstream](https://github.com/anomalyco/opencode/blob/dev/CONTRIBUTING.md). Mudanças no Positronic são mantidas neste monorepo.

## Preparar o checkout

Use Bun **1.4.2**, fixado em `package.json` e no CI, e confirme a versão do executável antes de usá-lo:

```sh
bun --version
bun install --frozen-lockfile --ignore-scripts
git config core.hooksPath .githooks
```

O script `./positronic/scripts/positronic-setup-fork.sh` executa a instalação com lock fixado, configura os hooks e verifica o catálogo. Os hooks existentes permanecem ativos.

## Verificar mudanças

Execute testes do diretório do pacote afetado; o comando de teste da raiz é bloqueado. Por exemplo:

```sh
cd packages/opencode
bun test test/f1-v2-integration.test.ts
bun typecheck
```

Escolha testes e checks proporcionais aos arquivos e contratos alterados. O [workflow de CI](.github/workflows/check.yml) instala dependências com lock fixado e executa verificação do catálogo e das fronteiras, documentação gerada, typecheck e regressões. Os comandos de verificação disponíveis na raiz incluem:

```sh
bun run check:arch
bun run docs:capabilities:check
bun run typecheck
python3 positronic/scripts/positronic-docs-release-sync.py
```

O último comando confere se versão, commit e digests dos três READMEs públicos continuam
iguais aos do guia de instalação; o CI executa o mesmo check.

Mantenha a documentação pública em inglês em [docs/](docs/README.md) e os registros técnicos em [positronic/docs/](positronic/docs/README.md). A referência pública reúne [interfaces e capabilities por domínio](docs/reference/inventory.md) e [notas de release](docs/reference/release/README.md).

Para documentação de capabilities altere a fonte e execute `bun run docs:capabilities`, seguido de `bun run docs:capabilities:check`. Alterações em fontes incorporadas exigem a ADR da família aplicável, regeneração do catálogo e verificação conforme [ADR 0044](positronic/docs/decisions/0044-build-support.md) e [ADR 0045](positronic/docs/decisions/0045-documentation-assets.md). Para movimentos, exclusões ou mudanças que afetem a reconstrução, ensaie replay em diretório vazio. Veja os comandos e regras específicos em [positronic/AGENTS.md](positronic/AGENTS.md#incorporação-seletiva-do-opencode).

## OpenCode e histórico

A [ADR 0001](positronic/docs/decisions/0001-fork-strategy.md) rege a avaliação de mudanças upstream por SHA. Use `positronic/scripts/positronic-fork.py` para patches auditados e ensaios isolados; valide os consumidores afetados e registre a origem e as adaptações. Uma troca integral da base é uma migração de escopo próprio.

Use nomes curtos de branch e commits no formato convencional `type(scope): resumo`. Commit e push seguem o escopo solicitado pelo owner; PR ou aprovação adicional não são exigidos para a mesma decisão.
