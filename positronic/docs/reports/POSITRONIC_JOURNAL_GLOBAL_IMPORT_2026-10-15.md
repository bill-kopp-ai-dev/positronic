# Consolidação local do Journal global — 2026-10-15

## Autorização e escopo

O operador autorizou migrar as 117 entradas dos quatro journals legados para
`/home/bill/.positronic/journals/global`, dispensando backups por se tratar de
um ambiente de testes. A autorização foi registrada na ADR 0023 antes da
publicação. A dispensa é local; não altera a retenção do produto.

| Origem | Entradas importadas |
|---|---:|
| Percival Notes MCP | 11 |
| cevap-unesp | 14 |
| Percival (projeto `nanobot`) | 91 |
| Percival AgentMail MCP | 1 |
| Total | 117 |

## Execução

- Inventário validado contra os quatro SHA-256 previamente levantados.
- Conversão manual preparada em diretório temporário privado fora do HOME
  real, reutilizando `Inventory.scan`, `JournalMigration` e `Okf`.
- Conferência exata do corpo UTF-8 de cada entrada contra o marcador legado,
  recusando truncamento. Cada posição recebeu um noteId determinístico próprio;
  entradas repetidas não foram deduplicadas por texto.
- Frontmatter conserva autor, timestamp, referências, posição, hash do
  arquivo legado, nome, chave e caminho do projeto original. Títulos incluem
  projeto, data original e posição para identificação na lista.
- Registro explícito das revisões aceitas no estado privado do bundle, sem
  simular append agêntico ou inventar sessão histórica autenticada. O operador
  local lê conforme a política vigente; não foram concedidas permissões a
  sessões de agentes desconhecidas.
- Publicação de diretórios completos no filesystem de destino sob o mesmo
  `FileLock` do store, com pausa dos writers. Conteúdo, estado, identidade e
  índice pertencem ao bundle `global`.
- Após leitura e conferência de todas as notas publicadas, foram removidos os
  quatro `JOURNAL.md` e a antiga cópia de reparo
  `JOURNAL.md.invalid-20260926T095134.bak`. Diretórios de origem vazios e staging
  temporário foram removidos. Nenhum backup dos arquivos legados foi criado.
- Writers liberados (`pause.lock` com `paused: false`).

Conteúdo canônico: `journals/global/notes/<noteId>.md`. O manifesto privado
`journal-state/global/import-manifest.json` conserva correspondência e hashes,
sem cópias dos corpos. Estado operacional em `state.json`; índice derivado em
`state.sqlite` e `journals/global/index.md`.

## Conferências operacionais

Estas conferências foram executadas sobre a conversão preparada e repetidas
sobre o HOME real após a publicação; não houve execução de suítes de testes.

- 117 arquivos de notas, 117 identidades únicas e nenhuma entrada ausente.
- Leitura das 117 notas pelo `BundleJournalStore`, com comparação dos hashes
  de corpo/documento, autor, timestamp, referências e projeto de origem.
- Paginação completa em três páginas de 50/50/17; total autorizado 117.
- Índice `current`, cobertura 100%, 117 notas ativas.
- `Conformance.inspect`: conforme, sem diagnósticos de links quebrados.
- Leitura pela API real `Server.fetchLocal`, usada pela TUI, com política e
  HOME reais: HTTP 200 nas três páginas, 117 identidades distintas. Leitura
  de detalhe HTTP 200 com hash do corpo correspondente ao manifesto.
- Ausência dos quatro arquivos legados e da cópia histórica após conclusão.

Na TUI já aberta, usar F5 em `/journal-navigator` com alvo `global`; as notas
importadas estão no filtro Active. Não é necessária mudança de projeto.

## Limites

Esta operação não confirma replay no grafo Memory: a projeção segue `pending`.
Também não declara concluído o gate G2 completo nem modifica defaults de
instalações sem opt-in. A migração de dados foi local; publicação do código e
documentação segue o histórico Git do projeto.

## Revisão posterior das notas (2026-10-16 UTC)

Revisão de integridade executada sobre as 117 notas individuais e suas
projeções, sem testes de suíte:

- IDs determinísticos conferem com a posição e o hash do journal de origem;
  IDs, hashes de corpo e documentos são únicos.
- Em cada nota, hash do corpo/documento, autor, timestamp, referências e
  campos de projeto conferem com o manifesto. Não há corpo vazio, texto UTF-8
  substituído, NUL nem nota acima de 8 KiB.
- Os 117 arquivos, registros de estado e linhas SQLite correspondem um a um;
  revisão, caminho, data, direitos locais de operador e sessão histórica não
  atribuída conferem. Não há operações pendentes importadas.
- O índice contém um link para cada nota; bundle segue conforme, com zero
  diagnósticos de link. A API real da TUI já foi exercitada em três páginas.
- Busca textual por marcadores de truncamento/rascunho não encontrou
  ocorrências. Inspeção de títulos e trechos inicial/final não mostrou artefatos
  introduzidos pela conversão. As entradas documentam eventos históricos e
  podem conter planos/status que mudaram depois; esse conteúdo foi preservado,
  não reescrito como se ainda descrevesse o estado atual.

Resultado: nenhuma divergência ou defeito de migração foi encontrado; nenhuma
das 117 notas precisou ser alterada. Body hashes únicos: 117/117; notas com
caracteres não ASCII: 86; referências originais preservadas em metadata: 15.
