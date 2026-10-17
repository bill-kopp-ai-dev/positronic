# Plano de execução — UX do Memory Navigator

Data: 2026-10-13. Melhorias aprovadas pelo operador após análise de cinco
capturas em `/home/bill/Pictures`.

## Objetivo e decisões

Deixar `/memory-navigator` objetivo e legível, com conteúdo e navegação em
primeiro plano. O escopo é a TUI F2 existente, conforme a ADR 0022: filtros
limitam leituras, operações continuam globais e evidências são dados de
referência. Reutilizar Frame, dialogs, keymap e scrollbox existentes; manter
os rótulos em inglês, como nas demais TUIs. Não há mudança de storage, API,
autorização, CAS ou orçamento; não é necessária uma nova ADR.

## Etapas e critérios de aceite

1. **Status e estados da tela.** Resumir status em uma linha; mover cobertura,
   datas, backend e limites para `i` (informações). Criar estado vazio central
   com ação explícita, distinguindo memória ausente, grafo vazio e filtro sem
   resultados. Mostrar feedback de operação compreensível, incluindo falhas.
2. **Navegação.** Abrir em List; `v` alterna List/Graph. Grafo mostra vizinhança
   do nó selecionado, sem repetir a lista inteira. `j/k` e setas selecionam;
   Enter/Tab abre inspeção; Esc volta antes de fechar a rota. Em terminais
   pequenos, grafo usa relações textuais e inspeção ocupa a área principal.
3. **Detalhe progressivo.** Inspeção com Content, Sources e Technical, alternadas
   por Tab. Conteúdo primeiro, relações por nomes legíveis e contagens de
   fontes. Sources apresenta contribuições autorizadas como citações.
   Technical oferece IDs, revisões, origem e metadados completos sob demanda.
4. **Texto e diagrama.** Truncar rótulos por largura de células do terminal,
   com reticências e tratamento de Unicode. Dimensionar o diagrama pela área
   disponível e evitar caixas excessivamente largas. Indicar limites reais;
   retirar instruções de atalhos inexistentes.
5. **Ações e ajuda.** Rodapé muda conforme estado e largura. Criar/atualizar
   confirma com escopo, fontes e limites em blocos curtos, sem fingerprint
   bruto. Preservar frases exatas para delete/rebuild. Ajuda é uma leitura
   organizada, sem botões de confirmação. Archive aparece na recuperação
   de storage e na ajuda administrativa.
6. **Validação e documentação.** Executar typecheck do pacote TUI e testes
   focados de workspace/API/fluxos/contexto. Cobrir navegação, divulgação
   progressiva, confirmações e responsividade em 80×24, 120×24, 120×40 e 140×60.
   Salvar capturas textuais com dados sintéticos e registrar resultados.
   Atualizar guia operacional e índice de planos.

## Sequência

Implementar etapas 1–3 no workspace; ajustar apresentação e layout (4),
confirmations/help (5), então adaptar testes e documentar evidência (6).

## Comandos de validação

No diretório `source/opencode/packages/tui`:

```bash
bun typecheck
bun test test/feature-plugins/positronic/memory-workspace.test.tsx test/feature-plugins/positronic/memory-flows.test.tsx test/feature-plugins/positronic/memory-context.test.tsx test/feature-plugins/positronic/memory-api.test.ts --only-failures
```

O teste de renderização grava capturas quando `MEMORY_UX_CAPTURE_DIR` aponta
para um diretório de saída. O smoke HTTP existente também deve ser atualizado
para a navegação nova e executado com HOME/projetos isolados em `/tmp`.

Roteiro de aceite manual: abrir `/memory-navigator`, selecionar um item,
alternar List/Graph, inspecionar Content/Sources/Technical, voltar com Esc,
buscar, limpar filtros e conferir status com `i`. Em 80×24, revisar uma
confirmação com PgUp/PgDn, cancelar e verificar retorno à tela.

## Reversão

Reverter somente os arquivos TUI e os ajustes correspondentes de testes e
documentação deste plano. Como não há mudança de contrato ou storage, não
é necessário converter nem restaurar os dados de memória.

## Estado da execução

- Plano registrado antes da implementação.
- Etapas 1–6 concluídas no workspace em 2026-10-13, sem commit/push.
- Typecheck TUI, 40 testes focados e 2 testes do smoke HTTP/SQLite passaram.
- Capturas revisadas em quatro tamanhos; roteiro manual disponível acima.
- Relatório e evidências em
  [execução UX](../reports/POSITRONIC_MEMORY_NAVIGATOR_UX_EXECUTION_2026-10-13.md).
