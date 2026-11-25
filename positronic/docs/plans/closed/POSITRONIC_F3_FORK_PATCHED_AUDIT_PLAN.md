# F3.8 — Auditoria e desenho da incorporação

> **Registro histórico.** Esta auditoria documenta a formação do monorepo.
> A [ADR 0001 vigente](../../decisions/0001-fork-strategy.md) rege novas
> incorporações do OpenCode.

Data: 2026-10-19. Auditoria executada antes de RP0, sobre fontes limpas.

- Superprojeto: `da1b0863a2e8512fd4c7b4123c17ae32d91a94d6`.
- Fork: `7e18126ee8e6410dd79b7e32f459fd49b9c55e28`.
- Base upstream: `3dd1b3053979971d8eb03ef37b29de07b892d95c`.
- Inventário completo, dependências de workspace e status de cada diff:
  [audit.json](../../upstream/audit.json). São 1.150 caminhos alterados;
  inclui documentação traduzida, SDK gerado, suporte e testes.

## Layout decidido

Todos os workspaces do fork são preservados em `packages/`, incluindo
core, schema, protocol, server, client, SDKs, llm, TUI, plugins, dependências
nativas e workspaces auxiliares. Preservar a árvore inteira evita descartar
consumidores ou a configuração de resolução do lockfile. Capabilities próprias
ficam em `packages/positronic-*`. Há um único catálogo Bun e lockfile na raiz.
Arquivos de suporte sem colisão mantêm paths. Metadados upstream que colidem
com arquivos do produto, workflows e configurações pessoais são preservados
em `vendor/opencode/`; não passam a operar como workflows do produto.

`@positronic/opencode-core` expõe uma lista explícita de subpaths utilizados
por capabilities e glue Positronic. Só depende de core/schema/llm upstream.
`@positronic/runtime` reexporta as mesmas fábricas e tags LayerNode;
`@positronic/platform/file-lock` reexporta o mesmo FileLock. Não se cria outro
runtime, Context, domínio de locks, armazenamento ou daemon. O contrato
público `@opencode-ai/plugin/tui` permanece como API de plugin.

## Execução e gates

1. RP0: extrair capabilities sem mudar seus contratos, registrar procedência.
2. RP1: incorporar árvore transitiva e suporte, criar fachada/adapters,
   corrigir referências e instalar com catálogo/lock único.
3. RP2: comparar toda árvore incorporada à base, separar adições próprias
   dos diffs upstream, catalogar famílias/ADRs/testes e hashes. Verificar
   reaplicação exata, fronteiras de import e identidade de serviços/locks.
4. RP3: integrar commit upstream real por cherry-pick em checkout isolado;
   reaplicar catálogo, medir conflitos, ajustes manuais, tempo e regressões.
   Não promover o bump ao runtime do produto.
5. RP4: retirar gitlink somente depois dos gates; preservar referências
   `refs/positronic/archive/{upstream-base,fork-f34,upstream-observed}`.
   Rebuild OCI local, smokes e documentação exercitados sem diretório antigo.

Cada família confirmada recebe ADR e teste de regressão. O catálogo inclui
hashes de todos os arquivos, patches binários e distinção adição/modificação;
a verificação de integridade e o replay protegem inclusive traduções/assets.
Mudanças de runtime também exigem testes comportamentais existentes e os
novos testes de interoperabilidade. Patches têm menos de seis meses neste
corte; a decisão inicial é manter e revisar por release.

## Recuperação e limites

O fork original está preservado em refs Git e em arquivo/patch de recuperação
fora do checkout. Antes de cada corte, comparar inventário e fontes byte a
byte. Falha de sync ou build impede RP4. O retorno ao checkpoint anterior
não envolve HOME. Esta execução não converte Journal/Memory, não ativa
Heartbeat/Dream/OKF, não publica imagens e não executa F4/F5 ou G2.

## Aceite executado

RP0–RP4 concluídos em 2026-10-19. Ver [relatório](../reports/POSITRONIC_F38_FORK_PATCHED_2026-10-19.md) e [sync RP3](../reports/POSITRONIC_F38_UPSTREAM_SYNC_2026-10-19.md). A tabela de patches final, independente do submódulo, está em `positronic/upstream/patches.json`.
