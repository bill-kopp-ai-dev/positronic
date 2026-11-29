# Remediação das issues 0026, 0027 e 0028

- **Data:** 2026-11-05.
- **Estado:** concluído e arquivado em 2026-11-08; 0026, 0027 e 0028 resolvidas.
- **Owner e único decisor:** Bill Kopp.
- **Autorização registrada:** após solicitar o diagnóstico e este plano, Bill instruiu explicitamente executar o plano para solucionar as issues (2026-11-05). Isso autoriza implementação, testes e os passos operacionais descritos, preservando dados, ownership, escopos de projeto e rollback; não autoriza acesso irrestrito ao host nem publicação geral.
- **Base consultada:** checkout limpo em `21ee67468b`, antes desta edição documental.
- **Registro técnico principal deste escopo:** este documento. Registrar execução e resultados aqui, sem criar relatórios paralelos de aceite.

## 1. Objetivo e escopo

Resolver as três issues abertas com evidência do comportamento efetivamente
usado pelo agente: erros acionáveis do Journal, tratamento explícito de
conteúdo suspeito e manutenção autorizada de imagens pelo agente OCI.

| Issue | Estado inicial | Resultado necessário |
| --- | --- | --- |
| [0027](../../issues/closed/0027-journal-append-opaque-error-and-corrupted-request-id-cost-13-calls.md) | Aberta; informação de erro existe no servidor, mas a tool ainda usa `Effect.orDie` | Agente distingue token inválido, conflito de idempotência e demais rejeições sem exposição de dados |
| [0026](../../issues/closed/0026-journal-persists-corrupted-agent-payload-and-propagates-it-as-verified.md) | Resolvida por revisão explícita; conteúdo original preservado e inelegível para Memory | Heurística limitada, proveniência explicada, revisão exata registrada e projeção anterior retraída |
| [0028](../../issues/closed/0028-oci-agent-cannot-maintain-container-image-lifecycle.md) | Resolvida em 2026-11-06 | Agente OCI construiu, escaneou, autorizou, promoveu e validou Weather 0.10.0; rollback segue disponível e imagem anterior preservada |
| [0023](../../issues/closed/0023-f402-cancelled-by-input-drift-and-reboot.md) | Resolvida e arquivada | Preservar fechamento e seus registros; nenhuma repetição de F4.0.2 é necessária |

O escopo termina na correção destas issues e na retomada coordenada do caso
Weather que comprova a 0028. Não encerra F5.0/F6.0, não publica distribuição,
não migra HOME e não concede automaticamente aceite às demais issues Weather.

Referências de contexto: [instruções Positronic](../../../AGENTS.md),
[Stage-2](2026-10-27-stage-2-remediation-plan.md),
[migração Docker concluída](2026-11-04-native-to-docker-migration-plan.md),
[ADR 0023 — Journal](../../decisions/0023-journal-okf-foundation.md),
[ADR 0054 — executor OCI](../../decisions/0054-oci-mcp-executor.md) e
[contrato OCI](../../guides/docker-runtime.md).

## 2. Base técnica e correções ao diagnóstico

### 2.1 Journal: erro e idempotência

- `packages/positronic-journal/src/note.ts` define `JournalNoteError` com `reason` e `code`.
- `packages/positronic-journal/src/bundle-store.ts` valida HMAC e produz `invalid-input/request-id`; payload diferente com o mesmo handle produz `conflict/idempotency-conflict`.
- `packages/opencode/src/tool/journal.ts` ainda usa `Effect.orDie` nas tools. A descrição de append não apresenta explicitamente o envelope `input` nem instrui a cópia literal do token.
- `positronic/share/templates/global-skills/journaling-workflow/SKILL.md` orienta reutilizar o handle após incerteza, mas precisa explicitar a associação entre handle e payload exato.

Preservar o token assinado e a validação HMAC. Decodificar base64 ou comparar
nonce não verifica autenticidade. Expor `request-id` na rejeição existente
resolve o diagnóstico sem adicionar preflight obrigatório ou uma nova chamada
em todo append. Não expor nonce, assinatura ou token no erro.

### 2.2 Journal: qualidade, índice e Memory

- `okf.ts` valida estrutura, Unicode e metadados; não decide qualidade semântica.
- A corrupção da 0026 já estava no payload do agente. Não há evidência de alteração de bytes pelo Journal.
- `bundle-store.ts` já reindexa após a publicação de conteúdo e registra Memory inicialmente pendente.
- **Correção da análise anterior:** `packages/opencode/src/positronic/journal/access.ts`, em `noteUpdate`, já chama `sync(...)` após o commit e consulta o estado projetado. O estado `pending` da camada inferior não demonstra ausência de sincronização na tool.
- `packages/positronic-journal/src/source.ts` já impede projetar fontes com `pendingReview`.
- `packages/opencode/src/positronic/memory/access.ts` usa `resolution: "verified"` para a origem. Em `packages/positronic-memory-graphify/src/evidence.ts`, a resolução participa da identidade da origem; renomeá-la ou reinterpretá-la não é uma correção apenas visual.

Portanto, verificar o fluxo real de update e reutilizar os mecanismos de
revisão/projeção existentes. Não implementar um segundo sincronizador com
base na afirmação de que ele estaria ausente.

Mistura de scripts, camelCase e proporção de caracteres não ASCII não provam
corrupção. Código, nomes próprios, citações e documentos multilíngues são
entradas legítimas. Uma heurística deve declarar seu alcance e seus falsos
positivos, sem atribuir verificação factual a um texto que passou nela.

### 2.3 OCI: acesso existente e capacidade ausente

`packages/positronic-mcp-docker/src/executor.ts` implementa `image`, `images`,
`legacy`, `pull`, `recover`, `acquire`, `observe`, `close` e `attach`. O
dispatcher não implementa build/scan. O core não contém Docker CLI nem recebe
socket/API do Engine. A aquisição exige policy externa e perfil salvo.

Essa fronteira preserva os MCPs atuais, mas não atende manutenção a partir do
worktree. Instalar somente Docker CLI não resolve o acesso ao Engine. Liberar
um digest no inventário também não resolve a policy de comandos do host.

O estado de serviços, imagens, sessões e da nota real citado nas issues é
histórico. Relê-lo antes de qualquer operação; o checkout não identifica a
release implantada.

## 3. Sequência e decisões de desenho

Sequência recomendada: **P0 reconciliar contratos → P1 corrigir 0027 → P2
tratar 0026 → P3 implementar 0028 → P4 qualificar candidata OCI → P5 operar e
fechar por evidência**. P3 pode avançar sem esperar o reparo da nota real.
O bloqueio operacional Weather dá prioridade à entrega P3/P4, sem dispensar
a definição da nova fronteira de autorização.

| ID | Direção proposta | Quando resolver |
| --- | --- | --- |
| D1 | Manter handle assinado como string; formatar erros com `reason/code` e orientação segura | P1, dentro da correção da 0027 |
| D2 | Usar sinalização de suspeita e revisão para casos ambíguos; reservar rejeição estrutural aos casos determinísticos | P0/P2, conciliando os critérios atuais da 0026 com a política escolhida |
| D3 | Explicar proveniência explicitamente nas superfícies e contratos de consumo; preservar a identidade persistida de `resolution` | P2; avaliar campo aditivo somente se necessário para o consumidor entender o resultado |
| D4 | Estender o executor host com operações estruturadas de manutenção, reaproveitando o gestor; Engine continua no host | P0/P3; formalizar revisão da ADR 0054 e seu alcance de privilégios |
| D5 | Autorizar manutenção por projeto/receita/limites e vincular o resultado ao digest, sem exigir edição manual da policy a cada build autorizado | P3, antes da qualificação do percurso completo |
| D6 | Corrigir a nota da 0026 por revisão exata ou marcá-la para revisão, com decisão registrada | P5, no escopo operacional autorizado |

Essas direções são propostas técnicas deste plano. Bill continua sendo o
único decisor quando houver mudança de política ou expansão de privilégios.
Registrar uma decisão uma vez e reutilizá-la; não criar aprovações por pacote,
teste ou imagem dentro de um escopo de manutenção já autorizado.

## 4. P0 — Preparar contratos e critérios

- [x] Revalidar HEAD, alterações locais e arquivos relevantes antes de implementar; atualizar a base deste plano se tiverem mudado.
- [x] Conciliar a 0026: seu texto alterna rejeição e sinalização de conteúdo multilíngue. Definir o resultado observável para cada caso antes de codificar, preservando a cronologia da issue.
- [x] Registrar a correção sobre `JournalAccess.noteUpdate → sync`; separar cobertura já existente de defeitos novos reproduzidos.
- [x] Definir a política de suspeita: campos cobertos, exclusões, códigos de diagnóstico, revisão e elegibilidade para Memory. Não usar camelCase ou não ASCII isoladamente como motivo de bloqueio.
- [x] Definir o contrato de manutenção host: operações, projetos, receitas, limites, vínculo com a autorização da sessão, proprietário dos recursos e autorização de imagens derivadas.
- [x] Formalizar mudanças de contrato nas ADRs pertinentes, antes de depender delas na implementação. Não introduzir um daemon concorrente com `opencode serve`.

**Saída:** decisões e contratos revisáveis registrados aqui e nas ADRs
aplicáveis; critérios sem contradição e nenhuma mutação operacional implícita.

## 5. P1 — Resolver a superfície de erro da 0027

### Implementação

- [x] Revisar o caminho de execução/serialização das tools e escolher a fronteira que entrega erro acionável ao modelo tanto no percurso utilizado pela sessão quanto na exposição MCP aplicável.
- [x] Tratar `JournalNoteError` conhecido antes de `Effect.orDie`, usando formatação compartilhada apenas onde houver reuso. Preservar falhas inesperadas no caminho de diagnóstico interno.
- [x] Entregar mensagem estável, por exemplo `Journal: invalid-input (request-id)`, com instrução curta apropriada ao código. Não serializar o objeto de erro completo.
- [x] Restringir os códigos expostos a classificações conhecidas; usar fallback seguro para erro desconhecido. Auditar os locais produtores de `code` antes de tratá-lo como texto seguro.
- [x] Distinguir: token inválido, token expirado, owner/target incompatível, conflito de idempotência, conflito de revisão, permissão e quota. Não orientar novo append quando o commit anterior for incerto.
- [x] Explicitar no schema/descrição o envelope `{ target, requestId, ifAbsent, input: { ... } }`, respeitando os campos realmente suportados de `Note.Content`.
- [x] Explicar que o token é assinado e deve ser copiado literalmente. Retry exato usa o mesmo handle e payload; resultado incerto exige `journal_operation`.
- [x] Na skill versionada, explicar que payload diferente não é retry exato. Após comprovar ausência de commit, uma nova intenção pode usar novo handle; nota já gravada recebe `journal_update` com revisão atual.

### Validação e saída

- [x] Testar a tool real com um caractere do token alterado e conferir `invalid-input/request-id` no resultado visível ao agente; prova real em §13.
- [x] Distinguir esse caso de `idempotency-conflict`, `forbidden`, quota e falha estrutural de envelope, verificando ausência de escrita indevida.
- [x] Testar ausência de corpo, título, token e valores de ambiente no erro; verificar também fallback inesperado.
- [x] Confirmar append válido, retry idêntico e consulta de operação sem duplicação.
- [x] Atualizar documentação/skill e registrar resultados aqui.

**Concluída tecnicamente:** os erros são discrimináveis no percurso real da
tool e o contrato de idempotência está claro. O fechamento operacional ocorre
quando a versão que contém a correção estiver qualificada no runtime usado.

## 6. P2 — Resolver qualidade e proveniência da 0026

### Detecção e revisão

- [x] Implementar avaliação determinística e limitada de suspeita em `body` e `description`, no caminho compartilhado de append/update agent-authored, antes da projeção para Memory.
- [x] Cobrir o exemplo reportado de trecho CJK isolado em prosa portuguesa, considerando contexto do documento. Definir corpus de regressão com português, inglês, CJK predominante, citações, termos técnicos, código, URLs e conteúdo multilíngue legítimo.
- [x] Diferenciar suspeita de qualidade, entrada estruturalmente inválida e conteúdo não avaliado. Passar na heurística não significa conteúdo correto.
- [x] Para a direção D2, persistir suspeita ambígua com revisão pendente e retorno explícito ao agente. Reutilizar lifecycle/review, sem inventar verificação humana nem conceder ao agente poderes de operador.
- [x] Se o contrato aprovado optar por rejeição em casos específicos, falhar antes de publicar a nota e informar campo/regra sem ecoar texto privado. Definir tratamento para payload legítimo que acione a mesma regra, sem bypass silencioso.
- [x] Revisar persistência atômica, recuperação e idempotência: retry da mesma escrita não cria nota ou evento de revisão duplicado. Não alterar dados históricos em massa.
- [x] Garantir que nota pendente de revisão não gere nova evidência elegível; quando uma revisão antes projetada ficar inelegível, invalidar/retrair sua projeção pelo mecanismo existente e verificar retomada após resolução autorizada.

### Proveniência e sincronização

- [x] Tornar explícito na saída consumida pelo agente, descrições, Navigator e documentação: `resolution=verified` identifica origem resolvida; `validity=valid` identifica evidência ativa. Nenhum dos dois afirma correção factual.
- [x] Preferir explicação explícita compatível nas superfícies. Se for necessário novo campo de semântica ou qualidade, definir versão/default para registros antigos, produtores e consumidores antes de alterar o schema.
- [x] Não renomear `resolution` no storage sem plano de compatibilidade e migração de identidade; esse trabalho só entra se a solução escolhida realmente exigir.
- [x] Verificar `noteUpdate → reindex → JournalAccess.sync → outbox → journalCommit` usando uma mesma nota em duas revisões, conferindo o texto recuperado e a retirada/supersessão da evidência anterior.
- [x] Exercitar Memory indisponível e recuperação: commit do Journal permanece válido e único, com diagnóstico pendente/indisponível até sincronização da revisão correta.

### Nota afetada e saída

- [x] Preparar em fixture o reparo da nota `20261105-003514-smoke-test-dos-mcp-servers-weather-e-osm-89ef6d88-1b4`, sem copiar secrets do operador.
- [x] Documentar o procedimento de P5: ler nota e revisão atuais, preservar original por mecanismo suportado e decidir correção textual apoiada em evidência ou revisão pendente. Não adivinhar o significado dos trechos corrompidos.
- [x] Demonstrar descrição corrigida em `index.md`, fonte revisada em Memory e exclusão de notas pendentes, além de português/CJK legítimos sem rejeição automática por idioma.
- [x] Atualizar os critérios da issue conforme a política registrada e documentar os limites da heurística.

**Concluída:** suspeita observável com tratamento definido, sem falsa
verificação factual; projeções coerentes por revisão; nota real tratada e
decisão registrada. Sem acesso/autorização operacional, registrar a correção
de código como entregue e manter aberto o critério da nota real.

## 7. P3 — Habilitar manutenção autorizada pela 0028

### 7.1 Arquitetura proposta

Reutilizar o executor host e o gestor MCP. Acrescentar protocolo tipado para
trabalhos de manutenção longos: submissão, estado, logs limitados,
cancelamento e resultado. Os nomes definitivos ficam no contrato; não
transportar shell/argv Docker arbitrário do agente para o host.

| Operação | Reuso/implementação | Evidência de sucesso |
| --- | --- | --- |
| Inspecionar Engine/imagens | Reusar inspeção e inventário; ampliar diagnóstico | Engine identificado, imagem pinada e capacidade anunciada |
| Construir | Nova operação de build com contexto e receita autorizados | Registro de inputs, exit code e image ID/digest |
| Scan/SBOM | Receita e ferramentas do projeto, executadas com limites definidos | Artefatos associados ao mesmo digest; versão e dados do scanner |
| Validar | Testes/handshake/tool call pela receita e pelo gestor | Resultado da imagem candidata, não da imagem antiga |
| Promover e start/stop/restart | Reusar APIs do gestor com revisões e ownership; preencher apenas lacunas | Perfil aponta ao digest validado; execução pertence ao gestor |
| Rollback | Restaurar revisão/imagem anterior pelo gestor | Imagem anterior executável e dados preservados |
| Limpeza seletiva | Nova operação somente onde o gestor não cobrir | Alvos explícitos sem referências/leases; recursos alheios preservados |

### 7.2 Contexto e identidade da fonte

- [x] Definir mapeamento explícito entre paths OCI e host para cada projeto; validar confinamento, symlinks e acesso do UID executor. Paths fora das raízes autorizadas falham com diagnóstico.
- [x] Capturar snapshot estável dos bytes efetivamente construídos, incluindo alterações locais autorizadas e arquivos não rastreados relevantes. Registrar commit, estado dirty, política de exclusão e hash/manifesto do contexto.
- [x] Aplicar `.dockerignore` e regras de secrets; não copiar HOME, credenciais ou arquivos externos por conveniência. Identificar se a receita necessita BuildKit secrets e fornecer apenas referências autorizadas, sem valores em logs/argv/imagem.
- [x] Construir a partir do snapshot, sem depender de worktree mutável durante o job. Registrar Dockerfile, parâmetros, plataforma, bases, ferramentas e a resolução efetiva das imagens de base.
- [x] Reusar o build canônico de cada projeto. Traduzir suas opções para a operação suportada, ou adaptar o script versionado em seu repositório; não substituir silenciosamente o contrato de build do Weather.

### 7.3 Autorizações e gestor

- [x] Definir grants de manutenção por projeto/receita e operação, com a sessão como origem da solicitação. Credencial da ponte autentica transporte; não substitui autorização da operação.
- [x] Atualizar deliberadamente a policy host para representar o escopo autorizado, mantendo uma única fonte por setting. Fazer build já executa instruções controladas pelo projeto; tratar isso como mudança real de capacidade do host.
- [x] Vincular resultados emitidos pelo executor a projeto, receita, snapshot, job e digest. O agente não pode declarar uma imagem arbitrária como resultado de build aprovado.
- [x] Permitir ao gestor testar/promover esse digest dentro dos limites aprovados, sem edição manual de registry, audit ou policy para cada build. Montagens, rede, env, recursos e isolamento continuam validados pelo host e pelo gestor.
- [x] Revalidar autorização, revisão e ownership antes da promoção. Alteração concorrente de perfil produz conflito acionável.
- [x] Não adotar, parar nem remover containers de outros gestores, inclusive Percival. Executar o Weather pelo gestor que já é seu dono.

### 7.4 Jobs, diagnóstico e limpeza

- [x] Retornar identificador de job rapidamente; permitir acompanhamento após timeout/desconexão sem duplicar build ou iniciar promoção por retry.
- [x] Definir estados e transições persistidas suficientes para saber se a operação terminou ou ficou incerta após restart. Não repetir automaticamente promoção ou remoção após falha.
- [x] Limitar tamanho/retensão de logs, duração, concorrência e recursos; drenar saídas e preservar exit code. Cancelamento encerra a árvore de processos e faz limpeza apenas de recursos comprovadamente próprios.
- [x] Persistir recibo privado no host com inputs, autorização referenciada, timestamps UTC, saída sanitizada e identidades. O retorno ao agente não inclui secrets.
- [x] Diferenciar executor ausente/incompatível, operação indisponível, Engine inacessível, policy negada, contexto inválido, build/teste falho e resultado incerto.
- [x] Negociar capacidades/versão entre agente e executor. Versão antiga continua atendendo MCPs existentes e informa ausência de manutenção claramente.
- [x] Remover somente IDs explícitos autorizados e sem uso; preservar rollback, leases, imagens referenciadas, volumes e dados. Não usar prune global como etapa de encerramento.

**Saída:** ciclo completo demonstrado em fixture a partir de um agente OCI,
com imagens derivadas aceitas pela policy/gestor e rollback funcional.

## 8. Validação proporcional e documentação

Executar testes a partir dos diretórios dos pacotes, usando o Bun suportado
pelo alvo. O pin do build OCI e o pin do build nativo têm contratos próprios;
não substituir um pelo outro nem presumir que o Bun instalado seja adequado.
Reusar testes existentes e acrescentar apenas regressões para o comportamento
alterado.

| Área | Base existente / verificações a executar |
| --- | --- |
| Journal store | `packages/positronic-journal/test`: append/update, CAS, índice, quotas, idempotência, review e recuperação |
| Tool e projeção | `packages/opencode/test/journal-tools-v2.test.ts`, `journal-projection.test.ts`, `journal-bridge-g2.test.ts` e testes HTTP pertinentes; conferir quais exercitam o erro entregue ao modelo |
| Memory | `packages/positronic-memory-graphify`: evidência, revisão/supersessão, autorização e texto recuperado |
| Executor/gestor | `packages/positronic-mcp-docker/test/executor.test.ts`, `managed.test.ts`; acrescentar build/job/policy e integração com Engine real em ambiente descartável |
| OCI | Agente em imagem candidata, executor compatível, build canônico de projeto fixture, scan, validação pelo MCP, promoção, restart, rollback e limpeza seletiva |
| Preservação | Baseline de health/MCP antes e depois; nenhum container de outro owner alterado; nenhuma duplicação de autoridade da HOME |

Casos adversariais necessários à 0028: source alterado durante build,
symlink/escape, receita negada, digest não derivado autorizado, profile revision
alterada, desconexão/retry, executor reiniciado, Engine indisponível, job
cancelado e rollback com a candidata referenciada. Priorizar fronteiras reais;
não duplicar lógica de produção dentro dos testes.

- [x] Rodar `bun typecheck` nos pacotes afetados, nunca `tsc` direto.
- [x] Aplicar `positronic/scripts/positronic-fork.py` ao fluxo de patches auditados; se fontes incorporadas mudarem, regenerar/verificar catálogo e registrar a ADR na família adequada.
- [x] Executar arquitetura/documentação quando o delta afetar suas fronteiras ou catálogo, sem repetir auditorias globais de artefatos inalterados.
- [x] Se Protocol ou Server `HttpApi` públicos mudarem, executar `bun run generate` em `packages/client`; não editar fontes geradas diretamente.
- [x] Atualizar capabilities [Journal](../../../../docs/reference/capabilities/journal.md), [Memory](../../../../docs/reference/capabilities/memory.md), [MCP](../../../../docs/reference/capabilities/mcp-docker.md), contrato OCI e skills apenas onde o contrato mudar.
- [x] Registrar comandos, resultado, versão e identidade da candidata neste plano. Falha mantém o critério correspondente aberto.

## 9. P4/P5 — Qualificação, implantação e Weather

### Preparar uma candidata concreta

- [x] Consolidar correções verificadas; construir candidata OCI em diretório único com o script/pins suportados. Registrar source SHA/dirty hash, build record, versão, image ID/digest e hash do executor extraído.
- [x] Qualificar agente e executor juntos em HOME/rede/projetos descartáveis; verificar compatibilidade com protocolo antigo e preservação dos MCPs.
- [x] Preparar configuração/policy, diff sanitizado, recibos, procedimento de instalação e rollback antes de solicitar eventual autorização operacional ainda ausente.

### Operar no deployment autorizado

- [x] Reler deployment, units `positronic-docker.service` e `positronic-docker-executor.service`, HOME, projetos, config e opt-in Journal. Confirmar sessões ociosas antes da janela de substituição.
- [x] Registrar baseline de health, versão, MCPs efetivamente habilitados, imagens/revisões, ownership e backups. Usar o inventário corrente, não impor a contagem histórica de seis MCPs.
- [x] Implantar por identidade explícita e preservar release/imagem/policy anteriores para rollback. Manter o serviço nativo no estado de rollback já configurado.
- [x] Reiniciar os processos necessários e abrir nova TUI se seu código mudou. Conferir versão efetivamente servida e executada; editar checkout não atualiza release.
- [x] Exercitar 0027 no runtime implantado com rejeição controlada sem escrita indevida; prova em §13.
- [x] Exercitar qualidade com nota sintética em escopo isolado: `bundle-store.test.ts`, suspeita, revisão, índice e exclusão da projeção; ver §13.
- [x] Tratar a nota real da 0026 via APIs suportadas, revisão exata e decisão registrada. Confirmar índice e Memory da revisão resultante, ou exclusão por revisão pendente.
- [x] Demonstrar a 0028 a partir do shell/tools do agente OCI implantado; evidência de comando executado apenas pelo Codex no host é insuficiente.

### Retomar Weather WX-RF

- [x] Reler o plano WX-RF e a fonte candidata no repositório Weather, pois a revisão descrita na issue pode ter avançado.
- [x] Construir pela receita canônica, associar scan/SBOM ao digest construído e executar os testes de imagem exigidos pelo projeto; evidência de P3/P5 e issue 0028.
- [x] Conectar/testar a candidata pelo gestor Positronic, com handshake e chamada funcional que identifiquem a nova versão; manter dados e a imagem anterior.
- [x] Conciliar rollback e promoção: ciclo A→B→A demonstrado em fixture, candidata Weather promovida e imagem anterior preservada para rollback. Limpeza/M4 e verificação adicional são acompanhadas separadamente em WX-RF/issue 0030; não foi demonstrado rollback da imagem Weather em produção.
- [x] Conferir health, conexões MCP e recursos alheios contra baseline. Se falhar, restaurar imagem/executor/policy anteriores pelo mecanismo preparado.

Reboot adicional só entra se o delta alterar o contrato de boot ou se surgir
uma falha que exija essa prova; o reboot da migração não precisa ser repetido
apenas para aceitar as correções de erro do Journal.

## 10. Critérios de encerramento e acompanhamento

As issues podem fechar independentemente quando os respectivos critérios
estiverem satisfeitos. Implementação local, qualificação em fixture e
implantação são resultados distintos e devem estar indicados no registro.

| Issue | Condição de fechamento |
| --- | --- |
| 0027 | Erros discrimináveis e sanitizados na tool, envelope/skill corrigidos, regressões aplicáveis verdes e comportamento confirmado no runtime usado |
| 0026 | Política de suspeita conciliada, tratamento observável e compatível, proveniência inequívoca para consumidores, índice/Memory coerentes e nota real corrigida ou em revisão por decisão registrada |
| 0028 | Satisfeita: manutenção autorizada pelo agente OCI implantado, sem ruptura de ownership; Weather R7 revalidado com digest, chamada funcional e rollback disponível. Retenção/remoção da imagem anterior e verificação do container estão acompanhadas separadamente em WX-RF e issue 0030. |
| 0023 | Permanece fechada; somente registrar regressão concreta nova se surgir evidência |

- [x] Preencher a tabela de execução abaixo com referências e limitações reais.
- [x] Atualizar status/checklists das issues com links para este registro e mover as resolvidas para `issues/closed`, corrigindo links afetados.
- [x] Atualizar o índice de planos e referências operacionais afetadas. Não aproveitar este trabalho para reconstruir todos os links históricos do repositório.
- [x] Commit/push solicitados por Bill; sem PR, segundo aprovador ou assinatura adicional.

| Etapa | Estado inicial | Evidência / pendência |
| --- | --- | --- |
| P0 — contratos | Concluído | D1–D6 conciliadas; ADRs 0035, 0042 e 0054 atualizadas; risco host da construção documentado |
| P1 — 0027 | Concluído | Regressões e prova real no serviço Docker implantado passaram; detalhes e incidente da primeira tentativa em §13. |
| P2 — 0026 | Concluído | Nota real marcada `unsupported` em revisão de operador; nova revisão `93d579718bbe01cc…`; outbox suprimiu/retraiu duravelmente a fonte anterior; Memory retorna `ineligible`. Issue arquivada em `issues/closed`. TUI da imagem implantada foi aberta de novo; Memory Navigator e detalhes carregaram no terminal. |
| P3 — 0028 | Concluído | Ponte host tipada, CLI e gestor implementados e implantados. Bill confirmou teste da nova imagem: execução de comandos Docker e refatorações bem-sucedidas. Weather 0.10.0 foi depois construída pelo agente OCI (job `b9f2723b…`), escaneada sem findings LOW/MEDIUM/HIGH/CRITICAL, autorizada, pinada e validada funcionalmente; digest `sha256:40fa10fffabb0678fdbf584a3a2d4c6531f633b4f2282ab92b33fbc3568e3b25`. Issue 0028 fechada; limpeza da imagem anterior permanece separada. |
| P4 — candidata/fixture OCI | Qualificação concluída | Candidata Positronic `0.1.0-dev.21ee67468b09.dirty.c1061781aa30`, `sha256:48c15b4621dd…`; scan sem delta de findings contra imagem anterior. Fixture descartável concluiu build/scan/SBOM, chamada MCP, A→B→A, rollback e remoção após revogação da autorização da fixture. |
| P5 — operação/Weather | Concluído para 0028 | Primeiro job `714fe825…` falhou por indisponibilidade transitória do snapshot; retentativas aqueceram o cache e o job `b9f2723b…` concluiu build, scan/SBOM, autorização e promoção. Weather 0.10.0 está ativo e funcional em `sha256:40fa10ff…`; imagem anterior `sha256:680872…` preservada para rollback. R7 foi revalidado; M4/limpeza e a verificação adicional de runtime estão fora do fechamento 0028 e registradas no WX-RF/issue 0030. |

## 11. Riscos e respostas previstas

| Risco | Resposta |
| --- | --- |
| Falso positivo de idioma/estilo | Corpus multilíngue, sinalização de suspeita, revisão explícita e nenhuma alegação de certeza semântica |
| Heurística virar nova verificação factual | Nomes/descrições que distinguem avaliação limitada, proveniência e fato verificado |
| Alterar identidade de evidência ao renomear campo | Preservar `resolution`; versionar qualquer mudança de contrato/identidade necessária |
| Update correto deixar conteúdo antigo recuperável | Verificar supersessão/retração e consulta real por revisão, inclusive indisponibilidade/recovery |
| Vazar conteúdo em mensagens de erro/log | Códigos conhecidos, fallback sanitizado e testes de ausência de dados sensíveis |
| Build usar bytes diferentes dos revisados | Snapshot estável com manifesto e recibo do digest produzido |
| Executor virar acesso irrestrito ao host | Operações tipadas, receitas/raizes/limites aprovados e validação no host; tratar build como capacidade privilegiada |
| Policy impedir execução da própria imagem construída | Autorização derivada de job comprovado e integração explícita com o gestor |
| Retry repetir promoção ou remoção | Identidade de operação, estado consultável, revalidação e ausência de replay cego |
| Limpeza apagar rollback/dados de outro owner | Alvos por ID, referências/leases conferidas, mecanismo do gestor e proibição de prune global |
| Plano marcar entrega apenas por código local | Fechamento por critérios, versão/digest e percurso OCI efetivamente implantado |

## 12. Execução — 2026-11-05

A instrução de Bill para executar este plano aceita as direções D1–D6 dentro
do escopo descrito. P0 conciliou a 0026: rejeição estrutural permanece,
suspeita ambígua gera revisão pendente (não bloqueio por idioma), proveniência
é explicitada sem migração de IDs. ADRs 0035/0042/0054 registram os contratos.
A origem de sessão do CLI de manutenção é declarada/auditada; o grant real é
a receita host, não esse identificador. Não foi criado bypass de autorização
nem proxy de shell.

Implementação local: tools Journal V1/V2 compartilham erros sanitizados e
orientação de retry; `contentAssessment` opcional, revisão atômica em
append/update e supressão durável da fonte inelegível reutilizam o outbox.
A nova ponte de manutenção e CLI cobrem jobs, snapshot, build, scan/SBOM,
autorização derivada e remoção seletiva. O gestor existente conserva
promoção/reconfiguração/ativação/rollback com CAS.

Resultados locais já executados (Bun 1.4.4):

- Journal: 156 testes / 27 arquivos, zero falhas; typecheck passou.
- Memory Graphify/SQLite: 40 testes / 5 arquivos, zero falhas; typecheck passou.
- Executor/gestor/jobs: 41 testes / 3 arquivos, zero falhas; typecheck passou.
- Opencode Journal bridge/projeção/maintenance/tools: 16 testes passaram;
  HTTP Journal e tools Memory: outros 17 testes passaram.
- Regressão de envelope/token/idempotência: 1 teste integrado V2 passou
  incluindo ausência de token/corpo em mensagens de erro; typecheck passou.
- TUI: typecheck passou. Client `bun run generate` passou, sem delta gerado.
- Docker real, fixture descartável: job
  `c1c6186f903363bc99357c3eb874a6f91cfcb97d25cf5468645c41d7da1ca00c`
  em `/tmp/positronic-maintenance-engine-6XaQH5`; build, scan e SBOM concluídos,
  zero findings nesta imagem scratch. Image ID
  `sha256:86c44416eb30e05f89e96f6684c28a776b08a4d37fcfa02ddf48c4177dc9e522`.
  Isso prova o executor no host; ainda não fecha o percurso OCI da 0028.

Uma corrida de persistência entre cancel e execute foi encontrada pelos
testes e corrigida com serialização de gravações por job. O catálogo está
sendo regenerado antes da construção. Nenhuma issue foi fechada por esses
resultados locais; implantação, nota real e Weather continuam pendentes.

O primeiro build OCI foi interrompido pelo guard de empacotamento: o espelho
de `journaling-workflow` no Skill Workshop estava diferente do template. Os
espelhos foram sincronizados, sem remover o guard; a nova tentativa usa
outro diretório de evidências e identidade de fonte. Os cinco testes de
executor/jobs passaram também no Bun OCI 1.3.14 fora do sandbox (sockets
Unix eram bloqueados com EPERM no sandbox desse binário).

A revisão da fronteira removeu `git status`: filtros clean/fsmonitor do
repositório poderiam executar no host. O snapshot agora compara blobs do
commit com os bytes capturados, sem filtros; uma regressão com filtro
malicioso passou. Recibos de restart também são decodificados por schema
fechado e vinculados à identidade do pedido/receita.

Candidata corrigida: diretório `/tmp/positronic-issues-oci-20261106T000000Z`,
versão `0.1.0-dev.21ee67468b09.dirty.c1061781aa30`, image ID
`sha256:48c15b4621ddb43487179ce9e8e1b2feb10eb07ace434e346c48e4c4dd8c5e63`.
Bun 1.3.14: seis testes de executor/jobs passaram, incluindo filtros Git.
Scan desta identidade: 0 Critical, 55 High, 101 Medium, 125 Low e 7 Unknown;
comparação de CVE/pacote/versão/severidade com a imagem instalada não mostrou
adições ou remoções. Não representa ausência de vulnerabilidades.

O primeiro build Weather pela ponte OCI falhou no snapshot Debian com
HTTP 503/504 e índices ausentes; o job registrou build/exit 1 e não autorizou
imagem alguma. Recibo em `/tmp/positronic-issues-fixture-8j2xe64j`. Essa falha
é distinta da ausência de capacidade da 0028 e será retomada no runtime.
A candidata corrigida está em qualificação descartável de mecanismo em
`/tmp/positronic-issues-fixture-2jnwp_4o`: build/scan/SBOM, retry e autorização
concluídos a partir do CLI OCI. A imagem MCP sintética usa scan report-only
(374 findings na base não endurecida), apenas neste fixture; isso não aprova
a imagem para produção. A receita real Weather preparada recusa findings
Low/Medium/High/Critical, preservando os templates atuais.

### Implantação e testes no runtime — 2026-11-06

A candidata e o executor `sha256:48c15b4621ddb43487179ce9e8e1b2feb10eb07ace434e346c48e4c4dd8c5e63`, versão
`0.1.0-dev.21ee67468b09.dirty.c1061781aa30`, foram instalados no manager
OCI. Backup consistente (incluindo HOME) preservado em
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/backups/issues-0026-0028-20261106T000847Z`.
Health passou, os seis MCPs ativados ficaram `ready`, e os containers
Percival/Nanobot mantiveram IDs e imagens. O serviço nativo permaneceu no
estado de rollback anterior. Templates, credenciais e configurações dos MCPs
existentes foram preservados.

O mecanismo foi percorrido pelo CLI dentro do agente OCI em fixture
descartável: build, scan, SBOM, autorização derivada, validação MCP e ciclo
A→B→A com retorno funcional à imagem original. A imagem derivada foi removida
apenas depois da revogação da autorização da fixture. Esse resultado qualifica
a ponte e o gestor, não a imagem Weather.

A receita canônica Weather foi submetida pelo agente OCI implantado com o
commit `875fff909c4786baba87dbf3fad68ca71d566001`, contexto limpo
`f3138f4e6bbd54d6d1d8e643061c0e881255fc07a051f233891ce913bca0be63` e job
`714fe825cf57484c7b5459803fa242cb70bf4823fe20f519fa53989f7b38a856`.
Engine/build estavam acessíveis, mas `apt-get update/install` falhou ao buscar
índices do Debian Snapshot (HTTP 503/504), terminando em `phase=build`, exit
1 e sem `imageId`. A consulta HTTPS ao mesmo índice também recebeu HTTP 503.
A política fixa o Dockerfile e os pacotes do projeto; a data do snapshot,
mirror e pins não foram alterados. Weather segue na imagem
`sha256:680872…`, pronta. R7/M4 dependem de o serviço do snapshot voltar ou
de uma alteração deliberada e reproduzível na fonte de pacotes do build
canônico, seguida de scan, chamada funcional e rollback da candidata.

A nota real 0026 foi relida no Journal implantado. Sem inferir o texto
pretendido, o operador criou uma revisão `unsupported` com
`pendingReview=true`, preservando os bytes originais. A revisão nova foi
`93d579718bbe01cc2e6ed638c2be4e1ff58f9a1923773da7c647dadbd315bf29`;
Memory informou `ineligible`, e a consulta read-only ao outbox mostrou a
fonte da revisão anterior `suppressed` e retraída. A decisão e a inspeção
foram guardadas em artefatos privados sob `/tmp/positronic-issue26-*`.

A 0027 passou regressões de erro inválido, conflito e sanitização. A tentativa
controlada de runtime não pôde executar o modelo: `/api/model` não retorna
modelos e a integração MiniMax tem zero conexões no escopo V2. A sessão de
teste não chamou ferramentas nem gravou Journal. Nenhuma credencial legada
foi copiada para V2; portanto o critério de observar a rejeição numa resposta
real do modelo permanece pendente.

Fechamento individual naquele estágio: 0026 foi movida a `issues/closed` com a decisão de
revisão e retirada da evidência anterior; 0027 permaneceu aberta até uma sessão
com modelo V2 autorizado observar a rejeição real; 0028 ainda aguardava o build
Weather. A revalidação subsequente de Weather 0.10.0 e o fechamento de 0028
estão registrados abaixo e na issue; a issue 0023 segue fechada sem alterações.

### Confirmação do teste e estado final — 2026-11-06

Bill confirmou que testou a nova imagem do agente Positronic, que ela executou
comandos Docker e que as refatorações foram bem-sucedidas. Isso confirma a
capacidade operacional introduzida pela 0028 e é consistente com a
revalidação documentada na issue: o agente construiu e promoveu Weather 0.10.0,
fez chamada funcional e preservou a imagem anterior para rollback. A issue
0028 foi fechada. Seu fechamento não encerra a issue 0030 nem decide a limpeza
da imagem anterior.

A única issue deste plano que continua aberta é a 0027. Os erros e retries
passaram regressões de tool e a imagem foi exercitada, mas o teste específico
de `requestId` adulterado ainda não foi observado numa resposta real do modelo
V2; o runtime não tinha conexão V2 disponível durante aquela tentativa.

## 13. Revalidação e incidente de prova — 2026-11-08

O catálogo V2 do serviço Docker estava vazio. Para executar a prova autorizada,
a integração MiniMax V2 foi conectada pela API suportada usando a credencial
MiniMax já existente, sem registrá-la em logs. A conexão persistente ficou
ativa; o catálogo passou a listar modelos.

Na primeira sessão real `ses_e444b4e65ffe3vK052of7bfhtM`, o modelo ignorou a instrução
de alterar um caractere e não gravar: fez append com o token válido. Foi
interrompido. A nota sintética global
`20261108-150918-journalentry-agent-94deccb1-0c9`, operação
`op-80369d34-daf6-4d4e-82e0-046a6eab8a7a`, foi gravada e projetada na
Memory (`synced`). Seu corpo é `synthetic issue 0027 rejection probe`.
Foi marcada como `unsupported` para revisão, preservando o conteúdo; a fonte
ficou suprimida e inelegível. A recuperação do outbox confirmou posteriormente
a retratação da projeção anterior (`retracted_at=1794150977421`), sem edição
direta do outbox ou da Memory.
Esta primeira tentativa não satisfaz o critério de rejeição sem escrita.

Para evitar outra gravação no HOME real, uma instância descartável da mesma
imagem implantada `sha256:ca19a3bbf515e856a587360cfeb15fbc6d2280523890892aad8136d194742e34`
foi iniciada com HOME próprio e sem mounts do operador. Na sessão V2
`ses_e4448bca8ffeQ5VmMSMNO4IkJE`, MiniMax-M2.5 chamou `journal_request` e
uma única vez `journal_append`; comparação programática confirmou exatamente
um caractere modificado. A tool retornou `invalid-input (request-id)`, sem
ecoar o token no erro; o modelo relatou a rejeição e a listagem do Journal
isolado retornou zero notas. Essa é evidência da imagem e do percurso com
modelo real em HOME isolado, não da rejeição no serviço implantado.

No serviço implantado, uma segunda sessão V2
`ses_e44454b53ffeZbAe7oAkoRF6Wk` recebeu um token emitido na primeira sessão
com exatamente um caractere da assinatura alterado, sem acesso ao token válido
no seu contexto. Um monitor interromperia a sessão caso ela solicitasse outro
handle. Ela chamou apenas `journal_append`, exatamente com o token adulterado;
a tool retornou `invalid-input (request-id)` sem ecoar o token e o modelo
informou o par na resposta. Nenhum append foi confirmado nessa segunda sessão.
O token original pertencia à primeira sessão; a prova avalia a rejeição da
assinatura, não um retry válido entre sessões.

Em Bun 1.4.4, `bun test test/quality.test.ts test/bundle-store.test.ts` em
`packages/positronic-journal` passou com 27 testes e 113 expectativas; inclui
nota sintética suspeita, revisão, índice e bloqueio da projeção. `bun test
test/journal-tools-v2.test.ts` em `packages/opencode` passou com 1 teste e
16 expectativas. O teste usa um token inválido sintético e não substitui a
prova de um único caractere acima.
