# Agent Harness — leitura e navegação visual

- **Status:** implementado e validado no workspace.
- **Data:** 2026-10-16.
- **Fase:** F2, refinamento da superfície do operador.
- **Capability:** `experimental.positronic.agent.*`, `/agent-harness`.
- **Base:** [plano funcional](./POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md), [contrato](../../../../docs/reference/capabilities/agent.md), ADRs [0012](../decisions/0012-global-agent.md) e [0017](../decisions/0017-global-agent-runtime.md).

## 1. Contexto e objetivo

As três capturas fornecidas pelo operador em 2026-10-16 mostram uma tela
funcional, mas com Markdown literal, comentários de instalação dominando o
início do documento, abas pouco explicativas, ações discretas e espaço mal
distribuído. Tornar a leitura, a navegação e a edição fáceis de descobrir.

O preview atual usa `code` com estilo vazio. O Journal já utiliza
`MarkdownRenderable`, estilos do tema e nós com largura explícita; Projects
oferece o frame e a navegação de retorno. Reutilizar essas primitives de
Solid/OpenTUI. A pesquisa versionada de forks não oferece componente mais
adequado para esse leitor. Declarar `marked` do catálogo, já utilizado pelo
upstream e pelo renderizador, para reconhecer blocos/código sem inventar um
parser Markdown. Nenhuma biblioteca externa nova ou ADR é necessária.

## 2. Escopo e invariantes

- Abas `Rules`/`Identity`/`Operator`, mantendo arquivos e teclas 1/2/3.
- Interface em inglês, independentemente do idioma dos documentos. Conteúdo
  e títulos derivados dos arquivos são apresentados no idioma original.
- Modo Leitura padrão com Markdown estilizado e comentários HTML ocultos;
  Fonte mostra o documento completo. Códigos literais preservam comentários.
- Coluna de leitura limitada a 96 células, índice de seções em terminal largo
  e navegação por clique e `[`/`]` também em terminal estreito.
- Busca literal sem diferenciar maiúsculas, com navegação entre resultados,
  estado sem resultados e modo de entrada que isola os atalhos da tela.
- Ação de edição visível e clicável, estado editável/somente leitura,
  utilização dos limites de gravação/contexto e progresso de rolagem.
- Ajuda e confirmações organizadas; rascunho preservado continua explícito.
- Adaptar a 60×20, 80×24, 120×40 e 180×50; no modo compacto abreviar rótulos,
  manter atalhos essenciais e permitir rolar ajuda/conteúdo.

Leitura, busca, índice e troca de apresentação não escrevem arquivos. Fonte e
Leitura são projeções; o editor recebe sempre os bytes/texto completos obtidos
pelo controlador existente. Preservar autoridade local, CAS, snapshots,
confirmação de criação, rascunho em memória e proteção ao sair. Não mudar APIs,
limites do runtime, configuração do terminal/Neovim nem arquivos privados.
O template AGENTS versionado já informa 8.000; a divergência da captura é
conteúdo legado do operador. A interface apresenta os valores da API sem
reescrever esse conteúdo. Unidades UTF-16 são explicadas na ajuda.

## 3. Etapas de implementação

1. [x] Registrar baseline, escopo, reuso e critérios neste plano e no índice.
2. [x] Implementar projeção de leitura, seções e busca com coordenadas reais
   dos blocos renderizados, preservando código, listas e Markdown original.
3. [x] Aplicar abas semânticas, superfícies do tema, layout adaptável, ações,
   índice e progresso; integrar os bindings sem interferir em modais/editor.
4. [x] Organizar ajuda, feedback e limites; documentar o uso no componente.
5. [x] Verificar comportamento e apresentação com testes do pacote, atualizar
   snapshots inspecionados e registrar resultados/limitações abaixo.

## 4. Verificação e aceite

Executar em `source/opencode/packages/tui`:

```sh
bun typecheck
bun test test/feature-plugins/positronic/agent-harness-*.test.*
bun test test/feature-plugins/positronic/projects-frame.test.tsx test/feature-plugins/positronic/projects-wireframes.test.tsx
```

Adicionar testes de projeção (comentários, código, parágrafos, Unicode,
seções repetidas e limites), busca/navegação e isolamento de entrada. Exercitar
o renderizador real nas quatro dimensões, inclusive documentos ausentes,
vazios, erros, readonly, ajuda longa e recuperação. Inspecionar os frames para
confirmar que cabeçalho, conteúdo e ações não se sobrepõem. Manter a cobertura
existente de edição, conflitos, resposta perdida, saída e modais.

Aceite: documento legível por padrão, Fonte íntegra, índice/busca alcançam o
conteúdo correto, editor e proteções preservados, nenhum estado real do
operador alterado. Contraste usa os tokens do tema; inspeção automatizada de
frames não certifica contraste em todos os emuladores/temas.

## 5. Rollback

Reverter somente os componentes/bindings/projeções desta entrega para restaurar
o preview Fonte anterior. Sem migração ou alteração de storage/API.

## 6. Execução e evidências

### Entrega em 2026-10-16

- `presentation.ts` usa o lexer `marked` do catálogo para separar blocos,
  preservar Fonte/CRLF/referências e projetar Leitura sem comentários. Código,
  listas aninhadas, tarefas, tabelas, quebras explícitas e Unicode têm cobertura.
- `reader.ts` navega pelas coordenadas reais dos blocos, guarda posições por
  aba/apresentação e oferece busca por trechos (um resultado por bloco, mesmo
  que o termo apareça várias vezes). O bloco atual recebe fundo destacado.
- `screen.tsx` organiza ações, índice (a partir de 118×24), ajuda e estados;
  `tabs.tsx` apresenta as abas semânticas e o Markdown com estilo imediato.
  Coluna de leitura com até 96 células; Fonte usa a largura disponível.
- O `Frame` compartilhado recebeu um footer opcional; o layout padrão das
  outras capabilities mantém seus snapshots e testes.
- As mensagens do harness foram alinhadas em inglês, incluindo confirmação,
  recuperação, limites e sucesso com o nome do documento. O caminho completo e
  a semântica das unidades ficam na ajuda.
- [README do componente](../../../source/opencode/packages/tui/src/feature-plugins/positronic/agent-harness/README.md)
  registra atalhos, comportamento e organização.

### Evidências

- `bun typecheck` em `packages/tui`: aprovado.
- Suíte Agent Harness: 48 testes, incluindo controlador de edição/CAS,
  isolamento de modais, projeção, busca com teclado, índice/cliques,
  redimensionamento, ajuda rolável e passagem exata do texto ao editor.
- Regressão do Frame e wireframes de Projects: 14 testes aprovados,
  mantendo os 12 snapshots anteriores.
- Quatro snapshots do harness inspecionados: 60×20, 80×24, 120×40 e 180×50.
  Asserções de spans confirmam títulos e ênfase em negrito no renderizador.
- Estados compactos exercitados: ausente, vazio, falha de leitura, limite
  excedido, conteúdo só de comentários, criação, rascunho preservado, revisão
  de conflito e descarte. A ajuda começa no topo e restaura a leitura ao sair.
- A construção completa de `MarkdownRenderable` preserva a apresentação
  imediata; o texto não depende de highlight assíncrono de Tree-sitter.
- Dependência declarada em `packages/tui/package.json` e lockfile atualizados
  com instalação offline, reutilizando o `marked` já presente no workspace.

Validação feita com o renderizador real OpenTUI em fixtures e transporte
controlado. Não foi feito aceite humano em um emulador de terminal, nem
certificação de contraste em todos os temas. Nenhum arquivo real de identidade
do operador foi alterado. Publicação não faz parte desta etapa; ainda sem
commit/novo SHA de implementação.

### Ajuste de idioma em 2026-10-16

Após avaliar positivamente a TUI nas novas capturas, o operador esclareceu que
o padrão da interface é inglês. Abas, descrições, ações, modos Reading/Source,
índice, busca, ajuda, confirmações, mensagens de estado/erro e descrições da
paleta foram corrigidos. Conteúdo, títulos de seções e dados dos documentos
continuam no idioma original. Os snapshots e as expectativas existentes foram
atualizados para a interface em inglês, mantendo as fixtures em português.
