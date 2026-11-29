# Proposta — UX do Journal Navigator

Data: 2026-10-16. Status: **implementado e validado**.

## 1. Contexto e motivação

Proposta solicitada pelo operador após análise das 13 capturas em
`/home/bill/Pictures/screenshot-2026-10-16_*.png`, entre 09:56:33 e
09:58:40. As imagens cobrem Active, Cold, Protected, Pending Review,
Archived, saúde, busca e seleção de destino. Não há captura da confirmação
final; as sugestões para essa etapa vêm da leitura da implementação.

Achados:

- A lista corta títulos parecidos, dificultando distinguir as notas. O
  workspace limita sua largura a 40 colunas, mesmo em terminais largos.
- Cada item repete o estado do filtro, enquanto datas e contexto ficam
  embutidos em títulos longos.
- A leitura começa com tipo legado, ID, revisão e sincronização; o conteúdo
  aparece depois. Parágrafos sem quebras ocupam quase toda a tela.
- Markdown aparece literalmente, incluindo marcadores de títulos e negrito.
- Foco e seleção dependem de mudanças discretas de cor e pequenos rótulos.
- Filtros vazios deixam quase toda a tela sem orientação.
- Saúde e seleção de destino usam texto concentrado no canto superior
  esquerdo, com pouca hierarquia visual.
- O rodapé omite controles relevantes em alguns estados. A ajuda reúne
  navegação, manutenção e detalhes operacionais em um bloco contínuo.
- Duas imagens são recortes estreitos da busca; validar responsividade
  exige renderização em tamanhos reais de terminal.

## 2. Referências e contrato atual

- [Contrato Journal](../../../../docs/reference/capabilities/journal.md).
- [Guia de manutenção](../JOURNAL_MAINTENANCE.md).
- [ADR 0028](../decisions/0028-journal-operational-contract.md).
- [Plano de mover categorias](./POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md).
- [UX do Memory Navigator](./POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md).

Reusar Frame, temas, keymap, dialogs e scrollbox das TUIs existentes.
Projects já usa o renderer Markdown do OpenTUI. Manter os rótulos em inglês
para acompanhar as demais superfícies do produto.

## 3. Escopo

Layout, apresentação, descoberta de ações, formulários e navegação da TUI.
Preservar autorização atual, CAS, paginação do servidor, conteúdo somente
leitura e confirmação digitada. Destinos continuam compondo operações
existentes; proteção e revisão são dimensões sobrepostas ao ciclo de vida.
Restaurar e aplicar um efeito posterior continuam exigindo releitura e
confirmações separadas.

Não há proposta de mudança de storage, API, schema, política de retenção
ou novas capabilities. Se a implementação exigir alteração de contrato,
revisar este escopo e a ADR antes de executá-la.

## 4. Mudanças propostas

### UX1 — Estrutura e identidade visual

- Cabeçalho com Journal Navigator e seletor de escopo visível: `Global [t]`
  ou nome legível do projeto. Avaliar reuso de seletor de projetos existente,
  com pesquisa por nome/chave e fallback para entrada textual.
- Filtros com espaçamento, marcador do selecionado e destaque de fundo.
  Proposta de rótulos: Active, Cold, Protected, Needs review e Archived.
  `Needs review` é apenas rótulo; o destino e a frase exata de confirmação
  continuam usando `Pending Review`.
- Quantidade de resultados, busca aplicada e página em linha secundária.
  Não calcular totais de categorias a partir da página carregada. Qualquer
  contagem adicional deve usar estatísticas autorizadas, indicando cobertura
  e atualização, sem confundir totais do escopo com resultados da busca.
- Cor principal para foco/seleção; texto secundário para metadados;
  warning/error conforme o estado real. Usar também texto e marcadores.

### UX2 — Lista legível e layout adaptável

- Em tela larga, lista com aproximadamente 35% da área, inicialmente entre
  36 e 60 colunas; ajustar pelos testes de renderização.
- Item com título e segunda linha de contexto/data legível. Estados extras
  aparecem como rótulos curtos, sobretudo Protected, Review e Archived.
- Preservar título completo no detalhe. Datas devem identificar seu sentido;
  não apresentar data de importação como data original do evento legado.
- Seleção com fundo e marcador; painel em foco com título/borda destacados.
- Rodapé da lista distingue janela visível, itens carregados e total da
  consulta: `1–20 visible · 50 loaded · 115 results`, conforme dados reais.
  Mostrar página e Next/Previous apenas quando disponíveis.
- Em 80×24, lista e detalhe usam a área principal alternadamente; Enter
  abre detalhe, Esc retorna à lista, preservando seleção e busca.
- Abas e atalhos se adaptam à largura, sem cortar comandos essenciais.
  Respeitar largura em células para Unicode e títulos extensos.

### UX3 — Conteúdo primeiro e inspeção progressiva

- Detalhe começa com título completo e resumo curto de estado/data.
- Navegação visível entre Content, Activity, Technical e OKF. Manter `[`,
  `]` e `o` para Content, Activity e OKF; propor `i` para Technical.
  Tab/Shift+Tab continuam alternando foco entre lista e detalhe.
- Content usa Markdown renderizado, sem links executáveis, mantendo
  sanitização e conteúdo somente leitura. Texto simples continua legível.
- Limitar largura de leitura a aproximadamente 80–100 colunas. Documentos
  OKF e blocos técnicos podem usar largura maior com quebra apropriada.
- Technical concentra IDs, revisões completas, tipo, datas de geração,
  sincronização e projeções. Manter um indicador compacto de sincronização
  no resumo quando houver pendência ou indisponibilidade.
- Activity organiza ciclo de vida, proteção, revisões e auditoria em seções.
  Revisões mostram motivo e estado antes de IDs e versões de regras.

### UX4 — Busca, estados vazios e retorno

- Busca permanece visível quando aplicada, com quantidade de resultados e
  comando explícito para limpar. `Ctrl+U` no campo limpa a consulta; conferir
  compatibilidade com as bindings do input antes de adotar.
- Distinguir ausência de notas autorizadas no filtro, busca sem resultados,
  carregamento e falha. Indicar ações como mudar filtro, limpar busca ou F5.
  Não inferir existência de notas sem autorização.
- Exemplo: `No protected notes available in this scope` com orientação
  para escolher outra categoria; evitar painel de detalhe vazio duplicado.
- Esc segue a hierarquia: fechar painel temporário, voltar à lista e então
  retornar à rota de origem. Preservar o comportamento atual da consulta
  aplicada ao sair da edição da busca e explicá-lo na ajuda.

### UX5 — Mover e confirmar com contexto

- `m` abre painel de largura limitada e adaptável, com título da nota,
  escopo, estado atual e opções de destino acompanhadas de explicações.
- Exibir efeito esperado e bloqueios por destino, calculados com o planner
  e os direitos atuais. Não inferir autorização a partir do nome do filtro.
- Opção já satisfeita aparece como tal. Bloqueios explicam o motivo;
  proteção e revisões pendentes permanecem visíveis.
- Revisão da operação organizada em Nota, Alteração, Efeitos e Motivo.
  Exibir progresso: `1 Review and reason → 2 Confirm identity`.
- Usar campos rotulados para tipo/confiança da revisão. Preferir Tab para
  navegar campos e setas para escolher valores, eliminando a necessidade
  de ciclar opções por Tab/Shift+Tab sem foco visível.
- Apresentar a frase MOVE exata integralmente na etapa de identidade;
  explicitar destino canônico e não abreviar IDs usados para confirmar.
- Se Restore for necessário, indicar as etapas e o resultado já aplicado.
  Uma falha posterior deve comunicar o resultado parcial com clareza.
- Rodapé durante confirmação mostra os controles do formulário ativo.
  Diferenciar sucesso, bloqueio, conflito, falha e resultado incerto.
  Em resultado incerto, F5 consulta a operação existente.

### UX6 — Saúde e ajuda organizadas

- Saúde em blocos: Notes, Storage, Synchronization e Review candidates.
  Duas colunas em tela larga, seções empilhadas em tela pequena.
- Storage com uso/limite e barra textual com valor numérico; separar
  armazenamento do escopo, total Journal e Memory observado.
- Sincronização mostra pendentes, sincronizados, indisponíveis e cobertura.
  Não apresentar pendência como corrupção ou impor quota à Memory.
- Diagnósticos de envelhecimento continuam sugestões, sem alegação de
  validade factual. Usar títulos quando disponíveis nos dados autorizados;
  recorrer ao ID quando não houver título. Abrir detalhe de candidato pode
  reutilizar a leitura autorizada existente, preservando retorno à saúde.
- Amostra, cache, cobertura e detalhes de política em bloco secundário.
- Ajuda separada por navegação, leitura, ações e recuperação. Rodapé
  contextual com até 5–6 controles relevantes; demais comandos em `?`.

## 5. Esboço de tela larga

Representação conceitual; textos e valores são ilustrativos.

```text
 Journal Navigator                                      Global [t]
 [1 Active]  2 Cold  3 Protected  4 Needs review  5 Archived
 Search: busca [/]                  6 results · Page 1 · Sync pending
 ───────────────────────────────────────────────────────────────────
 NOTES                       │ [Content] Activity Technical OKF
                             │
 ▶ Percival Notes MCP        │ Percival Notes MCP — título completo
   28 Sep · Active           │ Active · Review pending
                             │
   Percival Notes MCP        │ Revisado e reescrito o plano de integração…
   29 Sep · Active           │
                             │ Seção do documento
                             │ Texto com largura de leitura limitada.
                             │
 6 loaded · 6 results        │
 ───────────────────────────────────────────────────────────────────
 ↑↓ Select   Enter Read   / Search   m Move   s Health   ? Help
```

## 6. Sequência e validação prevista

1. UX1–UX3: estrutura, lista e leitura; maior benefício imediato.
2. UX4–UX5: estados, mover e confirmações.
3. UX6: saúde, ajuda e revisão final de responsividade.

Implementação prevista principalmente em `journal/workspace.tsx`,
`journal/panels.tsx`, `journal/move-panel.tsx` e apresentação. Reusar os
controllers de navegação, inspeção e ações existentes. Há alterações locais
prévias em `actions.ts` e `workspace.tsx` na data da proposta; incorporá-las
com cuidado quando houver implementação.

Executar do diretório `source/opencode/packages/tui` na implementação:

```bash
bun typecheck
bun test test/feature-plugins/positronic/journal-workspace.test.tsx test/feature-plugins/positronic/journal-navigation.test.tsx test/feature-plugins/positronic/journal-actions.test.tsx test/feature-plugins/positronic/journal-maintenance.test.tsx test/feature-plugins/positronic/journal-inspection.test.tsx test/feature-plugins/positronic/journal-route.test.tsx
```

Validar renderização em 80×24, 120×24, 120×40 e 160×50: títulos extensos,
Unicode, Markdown, busca vazia, filtros vazios, falhas e mudança de tamanho.
Cobrir teclado/mouse, foco, retorno, paginação, autorização, confirmação,
conflito de revisão, resultado incerto e Restore com resultado parcial.
Usar dados sintéticos e HOME isolado para operações mutantes.

## 7. Critérios de conclusão

- [x] Notas distinguíveis e título completo acessível no detalhe.
- [x] Conteúdo precede metadados técnicos, com Markdown legível.
- [x] Foco, filtro, busca e escopo sempre identificáveis.
- [x] Estados vazios e erros orientam a próxima ação.
- [x] Mover mostra estado, destino, efeito e bloqueio compreensíveis.
- [x] Formulários preservam as confirmações e operações atuais.
- [x] Saúde apresenta resumo e detalhes com hierarquia visual.
- [x] Terminais pequenos mantêm leitura e comandos essenciais acessíveis.
- [x] Verificações previstas executadas e evidências registradas.
- [x] Guia Journal e keymap atualizados para o comportamento entregue.

## 8. Reversão e status

Reverter alterações TUI e documentação correspondentes. Não há migração
de dados prevista.

2026-10-16: análise das imagens e implementação atual concluída; proposta
registrada.

2026-10-16: UX1–UX6 implementadas e validadas. Ver
[relatório de execução](./POSITRONIC_JOURNAL_NAVIGATOR_UX_EXECUTION_REPORT.md),
incluindo decisões de escopo, verificações e limites do ensaio.
