# Journal — execução J-19–J-21 e G5

Data: 2026-10-15. Autorização: executar, em sequência, **J-19 — Ações de Ciclo
de Vida**, **J-20 — Saúde, Reforço e Limites** e **J-21 — Documentação e
Validação TUI**, conforme o [plano Journal](../plans/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md).

## J-19 — Manutenção

A rota `/journal-navigator` preserva os aliases `/journal` e
`/jornal-navigator`, a paginação e o retorno de J-18. Acrescenta:

| Superfície | Comportamento |
|---|---|
| setProtected | `p`/`P`: proteger/desproteger, motivo e identidade digitada |
| setLifecycle | `c`/`a`: esfriar/reativar, motivo e confirmação |
| flagForReview | `r`: escolher tipo, confiança textual e motivo |
| resolveReview | `R`: escolher revisão e resolved/acknowledged/pending, com motivo |
| archive | `X`: motivo e `ARCHIVE <noteId>` |
| storageStats | `s`: inspeção autorizada de contagens, bytes, quotas e cobertura |
| agingCandidates | `s`: diagnóstico, páginas de 20 candidatos, sem descarte |
| restore adicional | `U`: histórico arquivado, motivo, revisão e `RESTORE <noteId>` |

`t` escolhe o alvo, liberando `p` para proteção. `[` abre conteúdo, `]` ciclo,
revisões e auditoria; `o` mantém acesso ao documento OKF. O
[keymap completo](../JOURNAL_MAINTENANCE.md#journal-navigator) documenta foco,
paginação, escolhas e confirmação.

O detalhe possui DTO adicional `management`: direitos efetivos por operação,
revisão operacional, prioridade, uso, reforço e reviews. A ausência desse DTO
em servidor antigo mantém leitura com ações desabilitadas. Nota protegida
continua revisável; lifecycle/archive ficam bloqueados. Sugestões
`related_actions` passam por allowlist e grants no servidor e são texto inerte
na interface. Não há despacho de ações fornecidas por uma nota.

A confirmação fixa alvo/noteId/documentRevision. Mudança de seleção/projeto,
ou revisão/grants atualizados, cancela a intenção ainda não enviada. Um handle
assinado é reservado antes da mutação; a identidade é rechecada após essa
reserva. O servidor segue responsável pela revalidação e CAS. Não há edição
humana de conteúdo, abertura de editor, purge, compactação textual ou botão de
repoMaintenance.

Commit confirmado invalida lista, detalhe e métricas, sem mutação otimista.
Sync pending continua visível como sucesso local com projeção pendente. Timeout,
resposta incompatível ou falha após commit levam à consulta pelo mesmo
requestId. F5 inspeciona novamente; não reenvia archive nem cria outro handle.
Uma operação desconhecida bloqueia novas mutações na própria nota, mantendo
leitura, refresh e ações em outros alvos disponíveis. Há no máximo oito
operações em memória por conexão; handles sobrevivem à reabertura da rota na
mesma conexão, sem persistência após encerrar o processo. O detalhe mostra os
identificadores para consulta administrativa existente.

`GET .../notes/:noteId/history` expõe a auditoria própria do Journal, com
páginas de até 20 eventos, cursor vinculado a identidade/geração/autorização,
ator, motivo, transições e revisões quando a intenção correspondente ainda
está retida. Agregados declaram a contagem. `h`/`H` reinicia/avança sem acumular
histórico no cliente. Nenhuma ação humana é inserida em Heartbeat history.

## J-20 — Saúde

`s` carrega estatísticas e candidatos sob demanda; cache de até 30 segundos,
um contexto por vez, refresh explícito por F5 e invalidação após manutenção.
Mover seleção não dispara inventário de disco, grafo ou LLM.

A amostra distingue contagens exatas do alvo, cobertura de índice e cobertura
parcial de disco/grafo. Active/cold excluem arquivo; protected/review podem
incluir histórico e se sobrepor. Pending review inclui flags não bloqueantes,
sem mudar a semântica separada de elegibilidade no recall. Graph sync separa
pending/synced/unavailable; ausência de integração é indisponibilidade, não
zero pendências comprovado. Estatísticas globais exigem administração global;
a autorização é revalidada também após a amostragem do grafo.

São exibidos quota Journal local/total, disponibilidade, reservas, categorias,
data e pressão textual. Memory/shared storage continuam observados sem quota
conjunta imposta. Em critical/hard aparece a frase exigida:
"limite/espaco exigem revisao de retencao ou capacidade", com indicação de
revisar dry-run ou solicitar `/memory-care` na sessão. Não há promessa de ganho
por arquivo ou VACUUM nem limpeza implícita.

O detalhe separa prioridade operacional, última confirmação factual
(`verified.at`), último reforço por evidência e último uso significativo.
Ausência é explícita; acesso da TUI não reforça a nota. Reviews mostram tipo,
status, confiança, motivo, fonte/regra e sugestões filtradas. Valores textuais
são sanitizados; links permanecem inertes.

Limites mantidos: uma página de 50 summaries, um detalhe, até 32 cursores de
navegação, uma página de 20 eventos, até 512 candidatos e oito resultados/
intenções de ação. Janela de linhas ajustada à altura, respostas de até
256 KiB e prazo HTTP de 15 segundos. O prazo não implica rollback do servidor.

## J-21 — Evidências

### Renderer e interação

Os testes reutilizam Bun, `testRender` de `@opentui/solid`, o keymap real e os
fixtures da TUI. Há **25 snapshots novos** de lista, ciclo, saúde, confirmação
e identidade digitada em **60x20, 80x24, 100x24, 120x36 e 140x60**. Os testes
anteriores de notas longas/Unicode, resize, mouse, retorno e janela limitada
continuam cobrindo a navegação.

Cobertura adicional: os oito comandos de manutenção; isolamento de letras,
números e Tab em inputs/dialogs; nota protegida revisável; identidade digitada
incorreta; seleção/projeto mudando durante reserva; proteção/CAS concorrentes;
refresh sem cancelar a mutação; resposta perdida, consulta posterior e grants
revogados. O corpus sintético tem **2000 summaries em 40 páginas**, mantendo
50 summaries e um detalhe em memória. Na execução ampla: mediana **5,34 ms** e
p95 **6,60 ms** entre solicitar página e obter seu detalhe, incluindo polling
de 5 ms do teste. São medidas de transporte sintético local, não um benchmark
de storage/rede de produção. O store real continua com seu teto de 512 notas.

### HTTP autenticado e HOME isolado

`httpapi-positronic-journal.test.ts` inicia o servidor real Effect HttpApi com
NodeHttpServer, middleware de autenticação/autorização e BundleJournalStore
em HOME temporário. Um processo separado em `packages/tui` executa o renderer
e o cliente `api.request` por TCP loopback. O resolvedor de tokens usa tokens
de fixture; não há conexão com servidor de produção ou provider LLM.

O fluxo realiza sete mutações reais: esfriar, proteger, sinalizar, resolver,
desproteger, arquivar e restaurar. Simula perda de resposta depois de um commit
HTTP real e verifica uma consulta de operação, sem nova mutação. Confere bloqueio
de arquivo protegido, estatísticas, auditoria e retirada de conteúdo/métricas
após alterar a policy da fixture. Restore preserva o lifecycle cold original.
Os testes HTTP existentes cobrem também 401, Bearer/Basic, schemas fechados,
separação de principal e operação, CAS e conteúdo humano recusado.

### Comandos e resultados

Todos os testes foram executados nos diretórios de seus pacotes.

| Escopo | Resultado |
|---|---|
| Journal TUI: route/navigation/workspace/actions/inspection/maintenance | 43 testes aprovados; 25 snapshots |
| `packages/positronic-journal/test/` | 141 testes aprovados |
| Host: HTTP Journal, bridge G2, tools V2, contexto e manutenção | 27 testes aprovados |
| TUI Positronic ampla | 380 aprovados, 1 falha preexistente em Schedules; 69 snapshots aprovados |
| Typecheck focado Positronic | 13 pacotes aprovados |
| Geração do cliente HTTP | `bun run generate` em `packages/client`, sem alterações geradas |
| Capability docs | Geradas a partir das anotações; `--check` e diff verificados |

```sh
# source/opencode/packages/tui
bun test test/feature-plugins/positronic/journal-route.test.tsx test/feature-plugins/positronic/journal-navigation.test.tsx test/feature-plugins/positronic/journal-workspace.test.tsx test/feature-plugins/positronic/journal-actions.test.tsx test/feature-plugins/positronic/journal-inspection.test.tsx test/feature-plugins/positronic/journal-maintenance.test.tsx --timeout 30000 --only-failures
bun test test/feature-plugins/positronic/ --timeout 30000 --only-failures

# source/opencode/packages/positronic-journal
bun test test/ --timeout 30000 --only-failures

# source/opencode/packages/opencode
bun test test/server/httpapi-positronic-journal.test.ts test/journal-bridge-g2.test.ts test/journal-tools-v2.test.ts test/journal-context.test.ts test/journal-maintenance.test.ts --timeout 30000 --only-failures

# raiz do superproject
./positronic/scripts/positronic-typecheck.sh

# source/opencode/packages/client
bun run generate

# source/opencode
bun scripts/generate-capabilities-docs.ts --check
```

A falha ampla é `schedule detail shows stale approval and the reauthorization
step`: espera `positronic schedule authorize mail`, enquanto o componente
apresenta orientação genérica. Já registrada no relatório J-18, seus arquivos
não foram alterados nesta execução. A suíte ampla não é inteiramente verde.

O teste V2 de Journal tinha uma expectativa antiga de cinco tools, anterior
às adições de J-11/J-15. Foi atualizado para o registro atual de dez tools,
preservando as verificações de autoridade, persistência e grants. Nenhuma tool
ou permissão foi adicionada por essa correção. O gerador de capability docs
também passou a reconhecer múltiplos ADRs na anotação já existente de reconcile
(`0023,0027`), permitindo gerar o novo contrato de histórico e atualizar o índice.

## Aceite e continuidade

J-19, J-20 e J-21 estão entregues no workspace; **G5 validado em fixtures e
HOME isolado**, com transporte HTTP autenticado real e renderer terminal.
README, contrato de manutenção, TEST-GUIDE, capability gerada e índice/plano
foram atualizados. A distribuição/stats, cards de revisão, confiança textual e
sugestões usam componentes terminais; não foram adicionadas dependências web.

O plano inteiro continua em execução. Revisão humana das 117 entradas,
autorização operacional de conversão/execução em HOME real (G2), purge
administrativo J-15.6 e políticas finais de retenção/quota conjunta continuam
pendentes. Nenhum dado de HOME real, writer ou automação de produção foi
alterado ou habilitado. Não foram feitos commit ou push nesta etapa.
