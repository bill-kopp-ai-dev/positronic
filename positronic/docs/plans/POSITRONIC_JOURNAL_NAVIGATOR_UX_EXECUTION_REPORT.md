# Journal Navigator — execução da refatoração de UX

Data: 2026-10-16. Status: **implementado e validado em renderização sintética**.

Plano executado: [UX1–UX6](./POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_UX_PLAN.md).
Contrato operacional, autorização, CAS, paginação e operações do servidor
permanecem preservados. Não houve migração nem escrita no Journal real.

## Entrega

- **UX1–UX2:** escopo no cabeçalho, filtros com marcador e fundo, rótulo
  Needs review, foco explícito e seleção por teclado/mouse. Lista de aproximadamente
  35% (36–60 colunas) em terminais largos; lista/detalhe alternados em telas
  menores. Rodapé separa janela visível, carregados e total real da consulta;
  paginação só oferece Next/Previous quando disponíveis. Títulos completos no
  detalhe e datas identificadas como geração do documento, sem inferir data
  original de evento legado. Recorte de títulos respeita células Unicode.
- **UX3:** Content, Activity, Technical e OKF, com `[`, `]`, `i` e `o` e abas
  clicáveis. Content renderiza Markdown com largura máxima de 96 colunas;
  Technical concentra IDs, revisões, geração e projeções. OKF conserva o texto
  literal. Links de Markdown e tabelas não emitem handles de hyperlink.
  Activity separa manutenção, revisões (motivo/estado antes de IDs) e auditoria.
- **UX4:** busca aplicada visível, Ctrl+U limpa dentro e fora do input;
  Enter/Esc ao sair da edição preservam a consulta. Vazio de filtro, vazio de
  busca, carregamento e falha têm mensagens distintas. Esc respeita painel
  temporário → lista → rota de origem. F5 preserva reautorização e inspeção.
- **UX5:** seletor Move limitado a 100 colunas, com título, escopo, estado e
  efeito/bloqueio por destino usando o planner e direitos atuais. Formulários
  usam Tab/Shift+Tab para foco e setas para valores. Revisão e identidade têm
  progresso explícito, rolagem PageUp/PageDown e frase MOVE integral. O destino
  canônico continua Pending Review. Restore parcial e resultados incertos
  conservam os controllers existentes; mensagens de operação distinguem sucesso,
  rejeição e incerteza por texto e cor.
- **UX6:** saúde com Notes, Storage, Synchronization e Review candidates;
  duas colunas em telas largas e blocos empilhados em telas pequenas. Barras
  numéricas distinguem escopo e total Journal, sem quota de Memory. Amostra,
  cache, cobertura e política ficam em bloco secundário. Ajuda e rodapé são
  contextuais. Guia de manutenção e keymap foram atualizados.

## Escolhas dentro do escopo

O browser Projects existente é uma superfície de rota, sem seletor genérico
pronto para este fluxo. Foi mantido o fallback textual previsto: `t` recebe
`global` ou nome/chave de projeto registrado, visível no cabeçalho. Não foi
introduzida uma consulta auxiliar ao registry ou contagem de outras categorias.

A resposta atual de aging não contém títulos. A saúde reutiliza títulos da
página já autorizada quando disponíveis e mostra noteId nos demais casos.
A abertura direta de candidato pela saúde, proposta como possibilidade, não
foi adicionada; a leitura continua pela lista. Não houve mudança de API/schema.

O renderer OpenTUI pode reinstalar callbacks de hyperlinks ao atualizar estilos.
A integração cria Markdown com opções completas, remove links nos chunks e
células e reconstrói a instância quando conteúdo/tema mudam. Os testes verificam
os callbacks efetivos depois de renderizações e redimensionamentos.

As alterações locais anteriores em `actions.ts` e `workspace.tsx` foram
preservadas. Em particular, permanecem o cancelamento por revisão/direitos,
a busca com debounce e a invalidação das inspeções em F5.

## Verificações

Executadas em `source/opencode/packages/tui`:

- `bun typecheck`: **passou**.
- Os seis arquivos de testes especificados no plano, mais
  `test/feature-plugins/positronic/journal-ux.test.tsx`: **62 passaram,
  0 falhas, 37 snapshots, 559 assertions**. Execução final sem atualizar snapshots,
  em 13,29 s, com HOME e POSITRONIC_HOME isolados em
  `/tmp/positronic-journal-ux-Aw9cpM`.
- `git diff --check` na raiz e no submódulo: **passou**.

Os ensaios usam o renderer real OpenTUI e respostas HTTP sintéticas. Cobrem
80×24, 120×24, 120×40 e 160×50, além dos tamanhos anteriores; títulos longos,
Unicode, Markdown, links/tabelas, busca/filtros vazios, falhas de acesso,
redimensionamento, mouse, teclado, foco, retorno e paginação. Os testes de ações
verificam confirmação exata, direitos, CAS, timeout/incerteza com o mesmo
requestId, revogação e Restore com releitura/confirmação separada.

Evidências versionadas:

- [Snapshots de UX](../../../source/opencode/packages/tui/test/feature-plugins/positronic/__snapshots__/journal-ux.test.tsx.snap).
- [Snapshots de manutenção](../../../source/opencode/packages/tui/test/feature-plugins/positronic/__snapshots__/journal-maintenance.test.tsx.snap).
- [Testes de UX](../../../source/opencode/packages/tui/test/feature-plugins/positronic/journal-ux.test.tsx).

A execução emitiu avisos de teardown do realce assíncrono TreeSitter ao destruir
alguns renderers, sem falha de teste, e o aviso de API TUI depreciada no teste
de rota existente. Não foi realizado smoke interativo contra o servidor/HOME
real; os resultados acima não afirmam esse ensaio nem liberação de produção.
