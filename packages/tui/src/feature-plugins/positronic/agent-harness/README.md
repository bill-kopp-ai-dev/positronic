# Agent Harness

`/agent-harness` abre os documentos globais fornecidos pelo servidor:
`Rules` (`AGENTS.md`), `Identity` (`SOUL.md`) e `Operator` (`USER.md`).
A interface é sempre em inglês. O conteúdo dos documentos e os títulos de
seções derivados deles são apresentados no idioma original.

| Ação                                 | Tecla                                   |
| ------------------------------------ | --------------------------------------- |
| Selecionar documento                 | `1` / `2` / `3` ou clique na aba        |
| Editar / criar / recuperar rascunho  | `e` ou ação acima do documento          |
| Alternar `Reading` e `Source`        | `v`                                     |
| Buscar no modo atual                 | `/`                                     |
| Concluir entrada / limpar busca      | `Enter` ou `Esc` / `Ctrl+U`             |
| Próximo / anterior trecho encontrado | `n` / `N`                               |
| Próxima / anterior seção             | `]` / `[` ou clique no índice           |
| Rolar                                | setas, PageUp/PageDown, Home/End, mouse |
| Atualizar documento                  | `R`                                     |
| Abrir / fechar ajuda                 | `?`                                     |
| Voltar / cancelar confirmação        | `q` ou `Esc` / `n` ou `Esc`             |

Leitura recompõe quebras simples de parágrafos e oculta comentários HTML.
Fonte preserva o texto completo; a normalização de quebras CRLF é apenas
visual. O editor configurado em `VISUAL`/`EDITOR` sempre recebe o texto
original completo, sem passar pela projeção de leitura. Busca é literal,
sem diferenciar maiúsculas, e retorna blocos/trechos; vários termos encontrados
no mesmo bloco compõem um resultado. O trecho atual recebe fundo destacado.

O índice aparece a partir de 118 colunas e 24 linhas; em terminais menores,
`[`/`]` continuam disponíveis. A coluna de leitura tem até 96 células.
Rolagem é lembrada por documento e apresentação durante a vida da rota.
Ajuda, criação, descarte e revisão de conflito são painéis roláveis.

O indicador de uso conta o texto persistido em unidades UTF-16, usando os
limites enviados pela API. O limite de contexto considera `trim()`; o de
gravação considera o texto inteiro. Informações técnicas e o caminho do
servidor ficam na ajuda. O conteúdo de um template pode estar desatualizado;
não é usado para determinar os limites.

## Organização

- `api.ts`: contratos e mensagens de falha sem conteúdo privado.
- `layout.tsx`: carregamento, editor, publicação CAS, retenção e saída.
- `presentation.ts`: projeções Markdown e busca com o lexer `marked` do catálogo.
- `reader.ts`: navegação, coordenadas dos blocos, busca e posições de rolagem.
- `screen.tsx`: frame, ações, índice adaptável, painéis e ajuda.
- `tabs.tsx`: abas, conteúdo estilizado e comparação de versões.
- `bindings.ts`: atalhos por estado; durante busca apenas concluir/limpar,
  durante editor nenhum binding. O modo base respeita o isolamento de modais.

O Markdown usa OpenTUI com as opções completas na construção, como no Journal.
Os blocos de texto mantêm o estilo inicial imediato, sem depender de um
highlight assíncrono de Tree-sitter. Limites, storage, autorização, snapshots,
confirmação de criação e reconciliação manual continuam no contrato existente.
