/# Plano — P6: Atualização autônoma com rollback

> **Arquivo histórico:** conclusão registrada no escopo e ambiente da época. A [ADR 0057](../../decisions/0057-native-agent-runtime.md) define execução nativa como alvo; este registro não comprova qualificação nativa nem encerra pendências de outras issues.


| Campo              | Valor                                                                                                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status | P6.0–P6.7 e C11 concluídos no escopo integrado documentado; instalação/ativação da unit pertence à P7 |
| Data               | 2026-11-11                                                                                                                                                             |
| Última atualização | 2026-11-11 — consolidação C11 concluída; ver registro final em §13 |
| Owner e decisor    | Bill Kopp                                                                                                                                                              |
| Decisão vigente    | [ADR 0055](../../decisions/0055-trusted-host-docker-access.md)                                                                                                            |
| Plano pai          | [POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md](./POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md) §5 "P6", §7 C11, §8                                       |
| Registro técnico   | Este documento; o plano pai recebe o registro cronológico final de execução                                                                                          |
| Escopo desta rodada | P6.7: recuperação manual, ensaio e documentação; instalação/corte permanecem em P7. |

## 1. Objetivo, autorização e relação com o plano pai

A etapa **P6** do plano pai tem por objeto o mecanismo de atualização autônoma
com rollback: o agente solicita uma atualização do próprio deployment, o pedido
sobrevive à parada do agente que o solicitou, o corte é feito por autoridade
host-owned, e o rollback é executado por essa mesma autoridade, sem depender do
agente novo.

Este documento **detailha a execução de P6**. Ele não substitui o plano pai:
mantém a máquina de estados, o critério C11, o contrato de rollback (§8) e a
ordem de provas definidos lá, e acrescenta o que ainda não estava escrito —
protocolo de barreira nos pontos de admissão reais, contrato de transporte
tipado, esquema de autorização específico de deployment, artefatos de
release/release anterior, unit/helper versionada e a matriz de prova integrada.

### 1.1. Autorização vigente

Bill autorizou a criação deste plano e, posteriormente, autorizou sua execução.
Uma execução anterior iniciou as fundações locais descritas abaixo; a rodada
atual revisa o plano contra o código.

Consequências que se aplicam já neste documento:

- A implementação atual limita-se aos arquivos versionados do repositório
  listados no histórico desta execução.
- A unit/helper do controlador host é entregue como **artefato versionado**
  dentro de P6 e **instalada em P7**. Decisão de Bill: “Artefato versionado,
  instalar na P7”.
- P6 não executa troca de release real, não para nem reinicia serviço, não
  promove imagem, não altera `~/.positronic` nem toca no deployment efetivo.
- P6 não é declarada concluída: as provas integradas existentes ainda precisam
  ser consolidadas e avaliadas contra C11 e a revisão final dos artefatos.

### 1.2. Precedência

A [ADR 0055](../../decisions/0055-trusted-host-docker-access.md) é a decisão
vigente. Este plano implementa a parte de atualização/rollback dessa ADR e não
reabre o aceite de confiança do agente sobre o Engine do host. Mudança de
contrato semântico (por exemplo, um canal de autorização novo para deployment)
exige ADR complementar — `0056` é o próximo número livre.

## 2. Estado atual e evidências

### 2.1. Fundamentos experimentais existentes antes desta execução

| Componente | Arquivo | Estado |
| --- | --- | --- |
| Ledger durável de pedidos | `packages/positronic-mcp-docker/src/update-ledger.ts` | Implementado e testado isoladamente |
| Núcleo de reconciliação | `packages/positronic-mcp-docker/src/update-controller.ts` | Implementado sobre driver abstrato; não exposto ao agente |
| Primitiva de barreira durável | `packages/positronic-mcp-docker/src/update-barrier.ts` | Implementada e testada isoladamente |
| Lock `flock` entre processos | `packages/positronic-mcp-docker/src/file-lock.ts` | Implementado via `bun:ffi`/`libc.so.6` |

Ledger: registro host privado, alvo explícito (`agent`/`executor`), hashes
explícitos, lock `flock` exclusivo, persistência atômica com `fsync` de arquivo
e de diretório (arquivo temporário exclusivo → `rename`), ID estável, retry
idêntico retorna o pedido existente, payload divergente com o mesmo ID falha,
segundo pedido é recusado enquanto existe pedido ativo, estados `finalizing-*`
mantêm a exclusão até a liberação da barreira ser confirmada, corrupção falha
fechada, histórico de pedidos terminais preservado.

Controller: persiste a **intenção de troca antes do efeito**, e após perda de
resposta ou reinício **observa a release real em vez de reenviar**. Observação
ambígua leva a `needs-manual-recovery` com o pedido ainda ativo. Preflight
recusado, drain ocupado, candidata sem saúde, falha de restauração e falha de
liberação da barreira estão cobertos por testes.

Barreira: registro durável `barrier.json` contendo o ID do pedido, leases
`flock` compartilhados em `leases.lock`, instalação/drenagem/liberação
idempotentes e escopadas ao ID. `admit()` serializa a corrida entre a leitura
da barreira e a aquisição do lease. Processo morto libera o lease no kernel e a
barreira **permanece fechada**.

Essas evidências referem-se às fundações anteriores. Nesta execução, as
alterações de schema/ledger passaram pela suíte e pelos typechecks listados em
§13; a migração de um ledger persistido da versão anterior continua sem prova.

### 2.2. As lacunas que impedem P6/C11

Este quadro registra as lacunas identificadas na análise inicial. Para o
progresso posterior e as pendências atuais, prevalecem §§2.4 e 13.

| # | Lacuna | Por que bloqueia |
| --- | --- | --- |
| L1 | A barreira não está ligada aos pontos de admissão reais | Um snapshot process-local (`/api/session/active`, `/session/status`) não é inventário global durável; prompts, schedules, heartbeat, subagentes e comandos podem admitir trabalho durante o corte |
| L2 | Não existe driver host de deployment | `switchRelease`/`observe`/`healthy`/`restore` só existem contra driver abstrato em testes |
| L3 | Não existe transporte tipado para deployment | O dispatcher atual de `executor.ts` é uma cadeia inline de `if` e não expõe operação de atualização; o token da bridge prova posse da credencial, não autorização de deployment |
| L4 | Não existe autorização específica de deployment | O modelo atual cobre `maintenance` e `vcs`; usar essas famílias diluiria a autorização do corte |
| L5 | Não existe processo host independente | O controlador precisa sobreviver à parada do agente; não pode depender do executor quando o próprio executor é o alvo |
| L6 | Não existe fixture integrada | Os testes usam arquivos temporários e driver falso; não provam sessão real, systemd real, Engine real |
| L7 | Schema do pedido é ambíguo | `previousRelease`/`previousConfig` são strings digest sem referência a manifesto/config imutável observável |
| L8 | Recuperação manual não está documentada | Falha do controlador em fronteira específica não tem procedimento escrito nem testado |

### 2.3. Mapa dos pontos de admissão

Estes dois pontos são centrais para a persistência de prompts, mas não são
os únicos pontos de início de trabalho ou de efeitos:

| Camada | Ponto de estrangulamento | Nota |
| --- | --- | --- |
| V2 | `packages/core/src/session/input.ts` → `SessionInput.admit` | Publica `SessionEvent.PromptAdmitted`; `SessionV2.prompt` admite antes de `SessionExecution.wake` |
| V1 | `packages/opencode/src/session/prompt.ts` → `createUserMessage` | Persistência em `sessions.updateMessage`/`updatePart`; `promptIfIdle` chama `onAdmitted` **antes** de persistir |

Caminhos de prompt a verificar nesses dois pontos incluem schedules
(`packages/opencode/src/schedule/runtime.ts`), heartbeat
(`packages/opencode/src/heartbeat/global-adapter.ts`), subagentes e tasks em
background (`packages/opencode/src/tool/task.ts`), comandos GitHub
(`packages/opencode/src/cli/cmd/github.handler.ts`), `prompt_async` HTTP
(`packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts`),
TUI e ACP.

Além deles, `SessionPrompt.loop` retoma execução V1, `SessionPrompt.shell`
inicia shell, e a preparação de `SessionPrompt.command` pode executar shell
antes de persistir o prompt. `SessionV2.resume` inicia ou acompanha execução
sem nova admissão. Mapear também jobs e demais efeitos iniciados fora de uma
execução já contabilizada. A integração deve bloquear ou contabilizar cada
entrada antes de seu primeiro efeito; não se pode inferir cobertura global só
pela persistência de prompts. Trabalho filho já protegido deve ter ownership
explícito para não criar janela nem dependência circular com a barreira.

O achado que decide o desenho: **`onAdmitted` no V1 ocorre antes da
persistência**. A barreira precisa adquirir o lease **antes** da persistência e
mantê-lo durante o trabalho executado; caso contrário, uma entrada admitida fica
invisível ao drain e pode ser perdida no corte.

### 2.4. Progresso desta execução

| Incremento | Estado | Implementação até agora |
| --- | --- | --- |
| P6.0 | Concluído | Contratos de sessão, leases, autorização, request/status, artefatos e transporte chegam do runtime de sessão ao ledger/controller; migração V1 terminal preserva o original |
| P6.1 | Concluído na revisão então testada | Inventário v2 de units/drop-ins e UID/GID, comparação systemd/Compose, restauração com interrupção e candidata limpa daquela revisão comprovados |
| P6.2 | Concluído para o binding configurado | Admissões V1/V2, corrida cross-process, restart, entrada pendente, liberação segura e host/container comprovados; fixture Compose valida agent e executor no mesmo diretório |
| P6.3 | Concluído para o caminho de runtime | Launcher provisiona a chave e fixture percorre autorização RuntimeAccess, executor bridge e controller systemd independente até rollback |
| P6.4 | Concluído para o ciclo provado | Ferramentas consultam chamada em SQLite real; controller reiniciado com barreira fechada reconcilia pedido repetido e executa troca e rollback uma vez |
| P6.5 | Concluído | Unit e helper versionados, schema host v2 e instalador com dry-run e validação systemd comprovados em fixture |
| P6.6 | Concluído no escopo das provas registradas | Alvo `executor`, concorrência, 21 fronteiras de failpoint e entrada V2 pendente no mesmo ciclo comprovados em fixtures |
| P6.7 | Concluído no escopo provado | Runbook, restauração explícita e reconciliação verificada, testadas em fixture |

P6.0–P6.7 estão concluídos no escopo das integrações e provas registradas
em §13. P6.1 foi concluída com inventário completo e candidata limpa da revisão
então testada, conferida contra o build record, rótulos OCI e versão embutida;
essa candidata precede as alterações posteriores de P6.6 e P6.7. C11 continua
em avaliação; as provas de fixture não equivalem à implantação real.

Quando `POSITRONIC_UPDATE_BARRIER_DIR` aponta para o diretório absoluto comum,
o grafo de `opencode` usa o adapter de `flock`; sem essa configuração, continua
permissivo. O runtime host agora exige que todos os serviços enumerados no
Compose efetivo usem o mesmo diretório e a fixture cobre agent/executor. Isso
prova a configuração declarada pela fixture, não a configuração efetiva do
deployment em operação, e não substitui C11.

## 3. Escopo

### 3.1. Dentro de P6

1. Integração da barreira nos estrangulamentos V1 e V2, com lease ligado ao
   trabalho admitido.
2. Protocolo tipado de deployment sobre a bridge, com schemas próprios e
   consulta de status por ID durável.
3. Autorização específica de deployment (claims assinados), separada de
   `maintenance` e `vcs`.
4. Driver host de deployment sobre systemd/Compose/Engine, com observação de
   identidade e saúde, e preservação de release/config anterior.
5. Controller executável host-owned, independente do agente e do executor,
   lendo o ledger durável e emitindo requisições ao driver.
6. Refinamento do schema do pedido: artefato candidato, build record, release
   anterior e config anterior como objetos observáveis.
7. Unit/helper versionada do controlador, instalável, mas **não instalada** em
   P6.
8. Fixture integrada que prova o caminho completo com autorização válida,
   sessão real, barreira durável, troca, health check e rollback.
9. Procedimento escrito e testado de recuperação manual.

### 3.2. Fora de P6 (pertence a P7)

- Instalação da unit/helper permanente no host.
- Corte real da release, troca de imagem em execução, parada/restart de
  serviço do deployment efetivo.
- Promote da candidata de P1–P5 no deployment real.
- Qualificação do critério C12 (deployment real usa o artefato final).
- Reboot real e revalidação do boot.

### 3.3. Fora do escopo por decisão de arquitetura

Sem shell host genérico, sem container privilegiado improvisado, sem rootfs do
host montado no agente, sem `docker compose` arbitrário atravessando a ponte,
sem daemon novo de agente, sem reescrita de Session V2, sem alteração de
credenciais VCS, sem `prune` global, sem migração de HOME, sem
`--enable`/`--linger`.

## 4. Invariantes

Estes invariantes valem em toda a execução de P6 e são a base dos testes:

- **I1** Nenhuma nova admissão é aceita após a barreira instalar, em qualquer
  processo, até a liberação explícita.
- **I2** Todo trabalho em execução é contabilizado até terminar, inclusive
  execução retomada; entradas duráveis pendentes são preservadas e reconciliadas
  segundo o protocolo de P6.2. Liberação da solicitante exige término seguro e
  confirmação, nunca apenas descarte de um lease enquanto o trabalho continua.
- **I3** A sessão solicitante é liberada explicitamente e não bloqueia o drain
  por conta própria.
- **I4** O pedido é persistido antes de qualquer resposta ao solicitante.
- **I5** A intenção de cada efeito é gravada antes do efeito.
- **I6** Nenhum efeito incerto é reenviado cegamente; o estado real é observado.
- **I7** Existe no máximo um pedido ativo por deployment; estados
  `finalizing-*` mantêm a exclusão.
- **I8** A barreira permanece fechada em `needs-manual-recovery`.
- **I9** A release e a config anteriores são preservadas e restauráveis até o
  corte final ser provado.
- **I10** O pedido e seu status permanecem consultáveis após a parada do
  agente, da sessão solicitante ou do próprio controlador.
- **I11** Nenhum caminho arbitrário ou argv de Docker atravessa a ponte.
- **I12** Autorização de deployment é verificada por operação; o token da
  bridge continua sendo autenticação de transporte.

## 5. Desenho

### 5.1. Visão de componentes

```
  Agente (container)                     Host
  ┌───────────────────────────┐          ┌──────────────────────────────────┐
  │ tool update_deployment    │          │ positronic-update-controller      │
  │  └─ authorization claim   │          │  (unit própria, sobrevive ao       │
  │     (Ed25519, escopada)   │          │   agente; não é o executor)        │
  │                           │          │      │        │                     │
  │ SessionInput.admit  ──┐   │          │      │        └── ledger durável    │
  │ SessionPrompt.create ─┼──┼─ barrier │      └── driver host              │
  │   (lease flock)        │   │  dir    │           (systemd/Compose/Engine)│
  └───────────────────────────┘          └──────────────────────────────────┘
                                    ▲
                                    │ bridge Unix socket, protocolo tipado
                                    │ deployment-submit / deployment-status
```

Três domínios de estado, todos duráveis e reconciliáveis:

| Store | Localização | Responsabilidade |
| --- | --- | --- |
| Ledger | diretório privado de deployment no host | histórico de pedidos, estado, exclusão de concorrência |
| Barreira | diretório compartilhado host↔container, **mesmo path absoluto** | bloqueio de admissão, leases de trabalho |
| Intent log | mesmo diretório do ledger | intenção gravada antes de cada efeito |

### 5.2. Diretório compartilhado e barreira

O diretório compartilhado é resolvido por **uma única configuração
autoritativa**, e montado no container no mesmo path absoluto. O deployment
efetivo já faz isso com `/home/bill/.positronic`
(`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/compose.json`),
o que permite registro durável de barreira e leases `flock` entre processos
host e container.

Requisitos:

- `barrier.json` com `{ version, id }` — o ID do pedido dono.
- `leases.lock` — um `flock` compartilhado por unidade de trabalho; **o inode
  nunca é removido**, senão outro writer poderia criar um inode novo e burlar a
  exclusão.
- `barrier.lock` — serializa leitura da barreira e aquisição de lease, para
  fechar a corrida entre `admit()` e `install()` (já coberta pela primitiva
  existente).

Restrição importante: o lock de
`packages/core/src/file-lock.ts` é um lock por diretório com `owner.json` e
identidade de processo; **não substitui** o `flock` Linux do pacote MCP Docker.
São mecanismos diferentes e ambos ficam.

### 5.3. Protocolo de admissão (V1 e V2)

A regra única, aplicada nos dois estrangulamentos:

1. Abrir/aderir o lease `flock` compartilhado **antes** de persistir a
   entrada.
2. Se a barreira estiver fechada para admissão, a entrada **não é persistida**
   e o solicitante recebe erro explícito de barreira fechada.
3. Manter o lease durante todo o trabalho executado pela entrada.
4. Liberar o lease ao terminar o trabalho.

Consequência no V1: `onAdmitted` deixa de ser o ponto de Acquisição; o lease é
adquirido **antes** de `onAdmitted` e antes de `createUserMessage`. Sem isso,
`onAdmitted` antes da persistência criaria janela em que a barreira
declara "drenado" e a entrada ainda não existe.

Consequência no V2: adquirir proteção antes de publicar
`SessionEvent.PromptAdmitted` e definir transferência explícita de ownership
entre admissão e execução. Promoção não significa conclusão: um lease de
execução permanece até o runner cessar seus efeitos. Projetar e testar
`resume: false`, fila e steers, retry idêntico ou conflitante, interrupção,
falha de persistência, concorrência e restart: o descritor não é durável e
entradas pendentes precisam continuar recuperáveis sem execução desprotegida.
Definir o tratamento de pendências admitidas antes da barreira, evitando tanto
drain falso quanto espera indefinida. V1 `noReply`, `loop`, `shell` e efeitos
de preparação de comandos, assim como V2 `resume`, devem entrar no mesmo
contrato de exclusão. A API deve representar posse, transferência e liberação
de forma segura inclusive em erro e cancelamento.

A sessão solicitante precisa de um protocolo concreto: persistir o pedido e
devolver seu ID, encerrar ou suspender com segurança a execução que o solicitou,
confirmar que ela e seus efeitos protegidos terminaram e só então considerar
liberado seu lease. A confirmação deve sobreviver a falhas ou ser reconciliada
por observação; ela não autoriza soltar um lease de trabalho ainda ativo.
Enquanto a confirmação ou o drain não forem possíveis, permanecer em estado
ativo, sem trocar a release. Definir como o controller independente recebe a
confirmação, inclusive se o executor for o alvo.

Drenagem: `drained()` exige que a barreira pertença ao pedido e que
`leases.lock` esteja livre sob lock exclusivo, sem espera.

Implementação parcial: a admissão V2 e o drain do runner usam leases distintos.
Se a barreira fechar entre a gravação e o início do drain, a entrada fica
pendente e a retomada requer ação explícita; não se presume recuperação de
provider após crash. No V1, o runner retém seu lease até o finalizador de idle;
`prompt_async` só responde após a persistência. `requesterReleased(id)`
reconcilia pela barreira e exige ausência de *todos* os leases, condição mais
forte que verificar somente a solicitante. Isso depende de todos os processos
pertinentes usarem o mesmo diretório configurado e ainda não está ligado ao
driver real.

### 5.4. Protocolo do pedido de atualização

Máquina de estados (a mesma do plano pai, com as responsabilidades de P6
detalhadas):

```
awaiting-barrier → admitted → releasing → drained → switching → verifying
  verifying → finalizing-success → succeeded
  switching/verifying → rolling-back → finalizing-rollback → rolled-back
  awaiting-barrier/admitted/releasing/drained → finalizing-cancellation → cancelled
  observação ambígua ou recuperação insegura → needs-manual-recovery
```

Transições:

| Estado | Entrada | Efeito durável antes de avançar |
| --- | --- | --- |
| `awaiting-barrier` | pedido aceito | ledger persistido |
| `admitted` | barreira instalada | `barrier.json` gravado com o ID do pedido |
| `releasing` | liberação da sessão solicitada | aguarda confirmação/reconciliação de término seguro e liberação do lease |
| `drained` | leases livres | lock exclusivo em `leases.lock` obtido |
| `switching` | intenção de troca | **intenção gravada antes do efeito host** |
| `verifying` | troca efetuada | observação de systemd/Compose/image ID/versão/saúde |
| `finalizing-*` | desfecho conhecido | exclusão de concorrência **mantida** até liberar a barreira |
| `succeeded`/`rolled-back`/`cancelled` | desfecho final | barreira liberada e observação confirmada |
| `needs-manual-recovery` | observação ambígua | barreira **mantém fechada**; pedido segue ativo |

Ordem obrigatória de efeitos:

1. Persistir o pedido antes de responder ao solicitante.
2. Instalar a barreira na autoridade de sessão **antes** do drain.
3. Liberar explicitamente a sessão solicitante.
4. Drenar execuções/jobs existentes sem iniciar novos efeitos.
5. Gravar a intenção durável antes de cada efeito.
6. Observar systemd/Compose/image ID/saúde após crash.
7. Não reenviar efeito incerto cegamente.
8. Manter a barreira fechada em `needs-manual-recovery`.

O controller grava no intent log separado antes de avançar para `switching` ou
de iniciar uma restauração. Se o processo parar entre intenção e transição, a
reconciliação exige recuperação manual; não se presume atomicidade entre os
arquivos.
Leitura de intenções deve falhar fechada para erro de acesso ou registro
corrompido, distinguindo arquivo ausente legítimo de falha. Incluir criação,
durabilidade, concorrência e recuperação de registro parcial no contrato.
Observação desconhecida durante `switching`, `verifying` ou rollback nunca
deve disparar outro efeito: manter a barreira e exigir recuperação manual.

### 5.5. Release e artefatos

O schema inicial no código transporta apenas identidades; paths são resolvidos
pela configuração host-owned. Shape consolidado em P6.0:

```ts
Request = {
  id: ID,                   // ID durável do pedido
  sessionID: ID,            // sessão solicitante
  target: "agent" | "executor",
  candidate: {
    imageId: Digest,        // image ID imutável
    buildRecord: Digest,    // hash do build-record.json
    version: string,        // versão embutida na imagem
    hostExecutor?: {        // executável do host, quando o alvo é o executor
      digest: Digest,       // digest dos bytes a instalar
      version: string,      // versão do executável
    },
  },
  previous: {
    release: Digest,        // identidade da release anterior
    config: Digest,         // hash da config anterior
  },
}
```

O digest e o claim assinado da autorização aceita são metadados do ledger, não
campos do request. A bridge parcial valida claims separados para status e
reconciliação e vincula sessão, pedido, alvo e payload. P6.1 conecta a resolução host-owned desses digests ao manifesto/build record,
à imagem observada e ao snapshot v2 com inventário completo e retenção
restaurável. O status registra transições e `updatedAt` para pedidos novos;
registros antigos sem histórico não têm horários inventados. Observações ainda
precisam ser persistidas e integradas ao driver.

O build do candidato usa o fluxo canônico existente
(`positronic/scripts/positronic-docker-build.py`), que já produz
`build-record.json`, `build.log` e `image-inspect.json` com `commit`,
`sourceTree`, `archivedFork`, `upstream`, `patchCatalogSha256` e identidade
final da imagem. O plano **não** reaproveita cegamente o `operate.py` externo
que existe no deployment real: aquele script é um precedente de operação, não
um artefato versionado.

### 5.6. Driver host

O driver resolve **exclusivamente por configuração host-owned**:

- unit alvo, diretório de deployment, Compose, settings e executáveis;
- nenhum path arbitrário e nenhum argv genérico de Docker atravessa a ponte.

Operações: `preflight`, `installBarrier`, `drain`, `switchRelease`, `observe`,
`healthy`, `restore`, `releaseBarrier`.

`observe` deve distinguir: systemd ativo/inativo, Compose em execução, image ID
efetivo, versão em execução, hash do executável host e saúde. Observação
ambígua ≠ sucesso e ≠ falha: é `needs-manual-recovery`.

`switchRelease` deve preservar a release anterior (diretório de deployment e
config) de forma restaurável, conforme a §8 do plano pai, e **não** reativar
unit de release antiga por conta própria.

### 5.7. Transporte tipado

O dispatcher atual de `packages/positronic-mcp-docker/src/executor.ts` é uma
cadeia inline de `if` e não expõe atualização. P6 adiciona um grupo próprio de
operações de deployment, com schemas em
`packages/positronic-mcp-docker/src/`, consumidos via
`runtime-client.ts` (que já valida resposta por `Schema.Decoder`).

Operações mínimas:

| Operação | Semântica |
| --- | --- |
| `deployment-submit` | registra o pedido durável; idempotente por ID; devolve estado atual |
| `deployment-status` | consulta por ID; devolve estado, transições e observações |
| `deployment-reconcile` | retoma um pedido existente sem submeter novo efeito |

Semântica de retry: um retry **consulta o pedido anterior**; não submete novo
efeito. O envelope atual da bridge (`{ version, token, operation, args }` sobre
socket Unix, JSON delimitado por newline) é preservado; o que muda é a
tipagem do payload e o grupo de operações.

### 5.8. Autorização

Precedente reaproveitado de
`packages/positronic-mcp-docker/src/runtime-policy-authorization.ts` e
`packages/opencode/src/positronic/runtime/policy-authority.ts`:

- claims **Ed25519**, escopados à ação, ao recurso, ao hash do payload, à
  sessão e ao request, com expiração curta;
- chave entregue por FD não herdado e vinculada ao PID de lançamento — sem
  chave no HOME e sem chave no mount compartilhado;
- canonicalização estável do payload.

Diferença em relação a `maintenance`/`vcs`: deployment tem **família própria**,
recurso próprio (alvo + deployment) e verificação de autorização própria no
controller. O token da bridge continua sendo prova de posse da credencial de
transporte — não é autorização de deployment.

O digest da autorização aceita fica registrado junto ao pedido no ledger. O
contrato deve permitir verificar a autorização originalmente aceita e limitar
a reconciliação às ações autorizadas, mesmo após expiração do claim; um digest
isolado não é prova suficiente sem o registro verificável correspondente.

### 5.9. Unit/helper versionada

Artefato entregue em P6, **não instalado**:

- binário/script do controller com dependências mínimas (Bun pinado pelo build
  OCI);
- unit `positronic-update-controller.service` em `Type=simple`, com
  `ExecStart` sob `flock` próprio, apontando para configuração host-owned;
- instalador versionado e config schema, com `--dry-run` obrigatório e
  verificação de ownership do HOME preservada (precedente de
  `positronic-native-install.py`).

O schema autoritativo é `UpdateHostRuntime.Paths`, em
`packages/positronic-mcp-docker/src/update-host-runtime.ts`. O builder
`positronic/scripts/positronic-update-controller-build.py --bun <bun-1.3.14>
--output <diretório-novo>` produz o helper e seu registro fora do checkout. Para
um provisionamento futuro, o instalador recebe `--home`, `--bun`, `--release`,
`--config`, `--helper-directory` e `--unit-directory`, todos com caminhos
absolutos; os diretórios de destino devem existir e pertencer ao usuário.
`--dry-run` imprime o plano JSON para um arquivo escolhido pelo operador;
`--apply-plan <arquivo>` revalida e exige o mesmo plano. A operação não faz
reload, enable ou start: a ativação continua uma etapa explícita de P7.

P7 instala essa unit, liga-a ao mecanismo de disparo e executa o corte real.
Nenhuma unit do deployment atual (`positronic-docker.service`,
`positronic-docker-executor.service`,
`positronic-broker-native.service`) é alterada, parada ou desabilitada em P6.

## 6. Incrementos

| # | Incremento | Entregável | Prova | Estado |
| --- | --- | --- | --- | --- |
| P6.0 | Congelar contratos | Schemas e contratos de posse do lease, liberação da solicitante, intenções, pedido, status, artefatos, transporte e autorização; ADR se necessária | testes de schema, falha de contrato e caminho sessão→host | Concluído; pedido autorizado persiste no host e chega ao controller por bridge tipada |
| P6.1 | Build/release canônico | Build record e manifesto de release; identidade do candidato e da release anterior | build isolado, captura host e rollback observado | Concluído; inventário efetivo validado, snapshot/restauração em fixture e build limpo 786173f34018 verificados; sem implantação |
| P6.2 | Barreira integrada V1/V2 | Admissões, retomadas e efeitos protegidos; ownership e liberação segura de leases e solicitante | testes Core/OpenCode + corrida multi-processo/container | Concluído para a configuração enumerada; agent/executor compartilham mount, lease bloqueia troca, corrida e restart passam |
| P6.3 | Transporte e autorização | Grupo `deployment-*` na bridge, schemas e claims Ed25519 de deployment | testes de bridge + rejeição de claim inválido/expirado | Concluído para o caminho de runtime; launcher provisiona autoridade, RuntimeAccess submete, executor acorda controller host independente e status volta à mesma sessão |
| P6.4 | Controller e driver host | Driver systemd/Compose/Engine e controller executável | testes com unit e Engine de fixture | Concluído no ciclo provado: chamada da sessão SQLite, restart em `admitted`, reconciliação, retry e rollback sem intenções duplicadas |
| P6.5 | Unit/helper versionada | Unit, instalador e config schema, **sem instalação** | `systemd-analyze --user verify` e render de unit | Concluído; bundle pinado e instalador exercitados em diretório temporário, configuração v2 validada pelo runtime e unit renderizada verificada |
| P6.6 | Fixture integrada | Cenário completo com sessão real, autorização, barreira, troca, saúde e rollback | fixture integrada OpenCode e fixtures de suporte | Concluído no escopo provado: 21 fronteiras, entrada V2 no mesmo ciclo, executor e concorrência; detalhes e limites em §13 |
| P6.7 | Recuperação manual e docs | Runbook de recuperação, ADR/catálogo/docs atualizados | revisão do runbook contra os estados da máquina | Concluído no escopo da fixture, com recuperação explícita e sem replay de restauração incerta |

Regras transversais:

- Cada incremento entrega código, testes e registro; nenhum incremento é
  declarado concluído por prova parcial.
- Rodar testes e `bun typecheck` a partir dos diretórios dos pacotes afetados.
- `packages/core`, `packages/opencode` e `packages/positronic-mcp-docker` são
  fontes gerenciadas/incorporadas: mudanças podem exigir
  `python3 positronic/scripts/positronic-fork.py catalog`,
  `... verify` e `bun run check:arch`.
- Mudança de Protocol/HttpApi exige `bun run generate` em `packages/client`;
  nunca editar `src/generated` ou `src/generated-effect` diretamente.

## 7. Matriz de testes

### 7.1. Unitários

| ID | Caso | Alvo |
| --- | --- | --- |
| U1 | Lease adquirido antes da persistência; barreira fechada rejeita antes de persistir | `packages/core`, `packages/opencode` |
| U2 | Lease liberado ao término do trabalho | idem |
| U3 | `onAdmitted` no V1 não precede a aquisição do lease | `packages/opencode` |
| U4 | Retry com mesmo ID e mesmo payload devolve o pedido existente | `update-ledger` |
| U5 | Mesmo ID com payload divergente falha | `update-ledger` |
| U6 | Segundo pedido recusado enquanto há pedido ativo | `update-ledger` |
| U7 | `finalizing-*` mantém exclusão até liberação da barreira | `update-ledger` |
| U8 | Corrupção do ledger falha fechada | `update-ledger` |
| U9 | Intenção gravada antes do efeito de troca | `update-controller` |
| U10 | Resposta perdida → observa release, não reenvia | `update-controller` |
| U11 | Observação ambígua → `needs-manual-recovery`, barreira fechada | `update-controller` + barreira |
| U12 | Falha de liberação da barreira → pedido ativo e retomada por outro controlador | `update-controller` |
| U13 | Morte de processo libera lease, barreira permanece fechada | `update-barrier` |
| U14 | Corrida entre `admit()` e `install()` serializada | `update-barrier` |
| U15 | Claim de deployment inválido, expirado ou de outra sessão é rejeitado | autorização |
| U16 | Bridge não aceita operação de deployment arbitrária nem argv genérico | transporte |
| U17 | V1 `loop`, `shell` e efeitos de preparação de comandos, e V2 `resume`, não iniciam trabalho desprotegido durante a barreira | `packages/core`, `packages/opencode` |
| U18 | V2 `resume: false`, fila/steers, promoção, retry, interrupção, erro e restart preservam entradas e ownership; promoção não libera execução ativa | idem |
| U19 | Solicitante ainda ativa impede drain; término e confirmação seguros liberam somente seu próprio trabalho | admissão + controller |
| U20 | Intent log ausente é distinguido de erro de acesso, corrupção e registro parcial; nenhuma falha é tratada como ausência de intenção | ledger + controller |
| U21 | Observação desconhecida em troca, verificação ou rollback mantém barreira e não dispara efeito adicional | controller |
| U22 | Claim aceito, status e artefatos são vinculados e verificáveis após restart; identidade ou integridade divergente falha fechada | autorização + ledger + driver |

### 7.2. Integração

| ID | Caso | Prova |
| --- | --- | --- |
| I1 | Pedido por sessão ativa: ID durável, solicitante liberada, admissão bloqueada, drain concluído, status consultado após reconexão | fixture com sessão real |
| I2 | Pedidos concorrentes: segundo recusado, sem dupla exclusão | fixture |
| I3 | Falha em cada transição durável: estado consultável, sem efeito duplicado, sem entrada admitida perdida | fixture |
| I4 | Corte sobrevive à parada do solicitante: controller continua, pedido e status legíveis | fixture |
| I5 | Build candidate → troca → versão em execução verificada → saúde | fixture com build real |
| I6 | Candidata sem saúde → rollback executado pelo controller independente → release anterior restaurada | fixture |
| I7 | Preflight recusado: nenhum efeito host, barreira liberada, pedido `cancelled` | fixture |
| I8 | Retry após queda de conexão consulta o pedido anterior; nenhum efeito repetido | fixture |
| I9 | Entradas pendentes, retomadas, shell e comandos concorrentes não escapam da barreira; nenhum trabalho admitido é perdido no restart | fixture com sessão real |
| I10 | Solicitante encerra com segurança e confirma liberação; controller prossegue mesmo com o executor como alvo, sem depender do processo que vai parar | fixture |
| I11 | Erros e corrupção em cada registro de intenção e observação ambígua em cada fase preservam exclusão e não repetem efeitos | fixture |

### 7.3. Fixture integrada

Estende os precedentes existentes
(`positronic/tests/docker-access-fixture.py` e
`positronic/tests/docker-deployment-fixture.py`) sem tocar no deployment real:

- projeto, HOME, state compartilhado e units temporários com identidade
  exclusiva;
- unit do controller em diretório temporário, verificada com
  `systemd-analyze --user verify`;
- container do agente com o diretório compartilhado montado no mesmo path
  absoluto, para que o `flock` atravesse o namespace;
- Engine de fixture para Compose da candidata;
- cleanup verificado no Engine, sem tocar em containers alheios;
- a sessão solicitante real, exercitando os dois estrangulamentos conforme a
  versão do core em execução.

## 8. Critérios de aceite

C11 do plano pai permanece o critério que encerra P6:

| ID | Critério | Evidência |
| --- | --- | --- |
| C11 | Atualização sobrevive à parada do agente | Sessão solicitante liberada, admissão/drain reais, pedido/status durável, concorrência excluída, versão ativa verificada e rollback independente |

Derivados exigidos para marcar P6 como concluída:

- C11.1 Barreira integrada nas admissões e nos demais pontos de início de
  trabalho V1/V2, com proteção antes da persistência ou do primeiro efeito,
  ownership de leases e liberação segura da solicitante comprovados.
- C11.2 Transporte tipado de deployment e autorização específica verificada.
- C11.3 Controller host independente, com unit versionada entregue (instalação
  em P7).
- C11.4 Driver host observado sobre systemd/Compose/Engine, com identidade e
  saúde.
- C11.5 Fixture integrada cobrindo I1–I11, sem tocar no deployment real.
- C11.6 Procedimento de recuperação manual escrito e testado.
- C11.7 Registro de execução no plano pai com comandos, artefatos e resultados.

Enquanto C11 não tiver evidência integrada, **P6 permanece incompleta** e
registrada como tal no plano pai. Ledger, controller e barreira isolados não
substituem essa prova.

### 8.1. Consolidação de encerramento P6

As evidências finais de §13 foram consolidadas contra C11.1–C11.7 e I1–I11.
A matriz de 21 fronteiras foi executada em duas passagens; a fixture integrada
final cobriu concorrência, alvo executor, entrada V2 pendente no mesmo ciclo,
troca, health failure e rollback. Recuperação manual e reconciliação foram
ensaiadas separadamente. Os artefatos finais necessários às provas P6 foram
construídos/verificados; builds anteriores são mantidos como histórico, sem
serem atribuídos à revisão final. A fixture final de sessão/rollback passou
(1 teste, 40 asserções), os testes focados do controller/ledger/barreira
passaram (29 testes, 230 asserções), e a suíte de instalação do controller
passou (1 teste). O registro pai aponta resultados e limites.

**P6/C11 concluída no escopo integrado das superfícies enumeradas.** Isso
qualifica o mecanismo e as provas, não declara atualização autônoma ativa no
deployment real. P6 entrega unit/helper versionada e verificada sem instalação;
instalação/ativação segue explicitamente na P7 após configuração host-owned
completa e validada.

## 9. Recuperação manual e rollback

### 9.1. Quando a recuperação manual é necessária

- `needs-manual-recovery`: observação ambígua do estado real após crash.
- Barreira fechada com pedido ativo e controlador indisponível.
- Falha de liberação da barreira.
- Falha de restauração da release anterior.

### 9.2. Procedimento

O [runbook de P6](../../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md) detalha diagnóstico,
restauração explícita e reconciliação do pedido. Não liberar a barreira nem
editar o ledger para contornar uma falha de verificação.

1. Identificar o pedido ativo no ledger e ler a última intenção gravada.
2. Observar o estado real: systemd, Compose, image ID em execução, versão,
   hash do executável host, saúde, leases e barreira.
3. Classificar: efeito aplicado / não aplicado / ambíguo.
4. Se ambíguo, **não** reenviar o efeito. Decidir por observação
   (unidade ativa, container em execução, versão em execução).
5. Se a release anterior estiver preservada e íntegra, restaurá-la e
   reabilitar a autoridade anterior.
6. Liberar a barreira somente após confirmação de estado healthy da release
   restaurada; caso contrário, manter fechada e escalar.
7. Registrar o incidente, o estado final real e a lição no plano pai.

A §8 do plano pai permanece a fonte de verdade para rollback de deployment:
preservar imagem por identidade, build record, Compose efetivo, settings,
units e backup privado antes do corte; restaurar release/config anterior sem
sobrescrever trabalho admitido depois do backup; não fazer cleanup global para
"destravar".

## 10. ADR, catálogo e documentação

| Item | Ação |
| --- | --- |
| ADR 0055 | Atualizar com o contrato final de deployment/rollback, se o texto mudar |
| ADR nova (`0056`) | Somente se houver mudança semântica de contrato não coberta pela 0055 |
| Catálogo de patches | Regenerar se `packages/core`, `packages/opencode` ou `packages/positronic-mcp-docker` mudarem |
| `bun run check:arch` | Executar quando as fronteiras de dependência forem afetadas |
| Plano pai (§9) | Receber o registro cronológico de execução de P6 ao fim |
| Runbook | Procedimento de recuperação manual em P6.7 |
| README do pacote | Descrever a nova superfície de deployment quando existir |

## 11. Definition of Done

P6 está concluída quando, e somente quando:

1. Todos os incrementos P6.0–P6.7 estão implementados, com testes passando nos
   pacotes afetados.
2. C11 e C11.1–C11.7 têm evidência registrada, incluindo a fixture integrada.
3. A unit/helper está versionada e verificada, **sem instalação** no host.
4. O deployment real, as units em operação e o HOME não foram alterados por
   P6.
5. A ADR 0055 (ou a complementar) reflete o contrato implementado.
6. O plano pai registra a execução e aponta para este documento.

## 12. Riscos e limites conhecidos

| Risco | Mitigação |
| --- | --- |
| Lease esquecido trava o drain indefinidamente | Lease preso ao descritor; morte do processo libera no kernel; lease é escopado ao trabalho admitido |
| Retomada ou shell inicia fora da admissão de prompt | Mapear os pontos de execução e proteger o primeiro efeito; testar V1 e V2 |
| Sessão solicitante bloqueia o próprio drain ou libera lease cedo demais | Protocolo de término seguro e confirmação, reconciliável após falhas |
| Intenção ausente ou corrompida é interpretada como segurança para repetir efeito | Registro durável e leitura que falha fechada; observação antes de qualquer decisão |
| Barreira e ledger divergem | Reconciliação por observação; estado `needs-manual-recovery` é terminal para a exclusão e manual para a decisão |
| Controller como alvo do próprio update | Controller é processo host separado, não o executor; P7 garante ordem de startup |
| Release anterior corrompida | Preservação e verificação de integridade antes do corte; backup verificado |
| Reuso do `operate.py` externo | Não reaproveitar cegamente; artefato versionado próprio, com build record canônico |
| Escopo de P6 crescer até virar P7 | Instalação de unit e corte real estão explicitamente fora de P6 |

## 13. Status e histórico

**P6.7 — implementação, 2026-11-11:** Bill autorizou a conclusão da
recuperação manual. O helper host aceita `--manual-restore ID`, uma única vez e
somente sem intenção anterior de restauração, e `--manual-reconcile ID` depois
de restaurar. O segundo valida claim, posse e drain da barreira, snapshot,
imagem retida, arquivos, configuração systemd/Compose, identidade e saúde da
release anterior. Registra intenção auditável, transição para
`finalizing-rollback`, libera barreira e termina em `rolled-back`; uma falha de
liberação retoma pela finalização normal. Nenhuma restauração incerta é
reenviada automaticamente. O runbook explica intervenção quando uma intenção
de restauração já existe. A fixture systemd/Engine, a partir de
`after-intent-switch`, comprovou restauração, recusa de repetição,
reconciliação, imagem anterior, status da sessão e barreira aberta: 1 teste,
48 asserções. Nenhuma unit permanente, HOME ou deployment real foi alterado.
O build limpo de P6.1 precede estas alterações, e não se declara nova identidade
de release nem implantação.

Verificações finais: 29 testes e 230 asserções de controller/ledger/barreira,
typechecks dos pacotes MCP Docker e OpenCode, catálogo regenerado, `verify` e
`check:arch` passaram. O entrypoint do controller também foi empacotado com
Bun 1.3.14 em container temporário, sem instalar o bundle. A fixture integrada
usou o código-fonte; o bundle não constitui release de produção qualificada.

**P6.7 — planejamento e execução parcial, 2026-11-11:** Bill autorizou
planejar e implementar P6.7. O plano é: (1) revisar estados, intent log,
barreira, snapshot e operações efetivamente disponíveis; (2) documentar
diagnóstico e retomada seguros por estado; (3) implementar reconciliação manual
auditável e limitada ao pedido e às evidências verificadas, sem repetir efeitos
incertos; (4) ensaiar restauração, falhas, retomada e liberação em fixture; e
(5) atualizar contratos e registro pai conforme as provas. As etapas 1–2 foram
realizadas no [runbook](../../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md). Na etapa 3 foi
identificada uma lacuna: `needs-manual-recovery` não possui transições de saída,
e o controlador retorna imediatamente nesse estado. A liberação manual da
barreira deixaria o ledger ativo e não constitui recuperação. Não se declara
P6.7 nem C11.6 concluídos sem uma operação de recuperação e seu ensaio completo.

`bun test test/update-controller.test.ts test/update-ledger.test.ts
test/update-barrier.test.ts`, executado em `packages/positronic-mcp-docker`,
passou: 25 testes, 203 asserções. Esses testes demonstram os comportamentos
documentados, inclusive finalização após falha de liberação e retenção da
exclusão para estado ambíguo; não demonstram recuperação manual integral.
Nenhum código de runtime ou deployment real foi alterado nesta rodada; os
artefatos e alterações P6.6 anteriores foram preservados.

**P6.6 — fechamento das duas lacunas, 2026-11-11:** a fixture agora aguarda
um marcador produzido somente ao alcançar a fronteira, verifica estado
durável e barreira, reinicia o controller e confere o resultado e as intenções.
O runner deixou de parar apenas por existir um failpoint configurado. Os 21
casos passaram individualmente: 18 na primeira passagem e os três iniciais
em repetição após corrigir a corrida em `before-transition-admitted`. A primeira
passagem terminou com erro de parsing porque o script foi editado enquanto
executava; a repetição seletiva terminou com `all 3 boundaries passed`. Não se
atribui uma saída verde única de 21 casos ao script. Casos de intenção incerta
mantiveram a barreira e exigiram recuperação manual, sem repetir o efeito.

A fixture integrada também criou entrada V2 durável antes do corte, recusou
`resume` e verificou a entrada ainda não promovida com a barreira fechada e,
após rollback e liberação, retomou o runner V2 real e confirmou a promoção no
SQLite. A fixture final passou (1 teste, 40 asserções no processo principal;
as verificações V2 rodam em subprocessos). Corrigiu-se ainda o fingerprint
systemd, que incluía estado volátil de execução em `Exec*`; comandos e
configuração permanecem comparados. Typechecks dos pacotes MCP e OpenCode e
os 13 testes focados do controller passaram. O deployment efetivo não foi
alterado. P6.7 e o aceite C11 permanecem abertos.

**Diagnóstico adicional de P6.6 — 2026-11-11:** uma nova execução da fixture
com `POSITRONIC_TEST_P6_FAILPOINT=after-transition-drained` falhou na asserção
de intenções: observou apenas `switch`, enquanto a fixture esperava também
`restore`. A verificação do failpoint ocorre antes de liberar o lease da sessão
solicitante, quando o controller ainda não pode alcançar `drained`; em seguida,
a fixture remove o failpoint da unit antes de liberar esse lease. Portanto a
execução não demonstra parada nem restart nessa fronteira. A matriz precisa
sincronizar cada parada com a fronteira efetivamente atingida, incluindo os
caminhos distintos de sucesso, rollback e cancelamento, antes de ser considerada
evidência. Os dois itens abertos de P6.6 permanecem abertos.

**Continuação de P6.6 — 2026-11-11:** o runner V1 executa em processo
separado, gera a chamada `deployment_submit` e possui seu próprio lease. A
fixture confere a part por conexão independente ao SQLite em arquivo, envia
o pedido pela bridge assinada e aciona o controller systemd de fixture. O
controller aguarda a sessão; enquanto a barreira está fechada, prompt, loop,
shell e comando são recusados sem adicionar mensagem. Após cancelamento seguro
e saída do runner, o ciclo de Compose executa troca e rollback; uma nova
instância abre o SQLite e consulta o status pela ferramenta de sessão.
Repetição e reconciliação usam o mesmo pedido e o intent log contém apenas uma
troca e uma restauração. A fixture rejeita um pedido concorrente no ledger.

Interrupções controladas pararam o controller durante a parada da unit na
troca e na restauração. Após restart, o estado ambíguo passou a
`needs-manual-recovery`, a barreira permaneceu fechada e as intenções não
foram repetidas. A variante com o runner dentro do container do agente passou
o ciclo de rollback, usando o mesmo socket e mount absoluto da barreira do host.
A variante combinada executou a bridge em seu processo systemd real; o controller
independente completou troca saudável e reconexão enquanto o ciclo parava e
reiniciava essa unit, comprovado pela mudança do PID. Dois outros pedidos
simultâneos foram rejeitados pela bridge enquanto o primeiro estava ativo.
Preflight com settings divergentes revelou que exceções
deixavam o pedido em `awaiting-barrier`; o controller agora cancela preflight
rejeitado antes dos efeitos, inclusive quando já havia barreira própria após
crash. A fixture systemd verificou `cancelled`, ausência de intent e preservação
da imagem anterior. Se liberar a barreira falhar, a finalização continua ativa.
Passaram as variantes systemd/Engine de rollback (30 asserções), interrupção de
troca (26), interrupção de restauração com reconexão (27), preflight recusado
(18) e candidata saudável (29). Os testes de controller e ledger passaram
(20 testes, 99 asserções), assim como o teste focal do runner, typechecks de
OpenCode e MCP Docker, catálogo, `verify`, `check:arch` e `git diff --check`.
Não restaram containers ou units temporárias da fixture.

Foi produzida uma candidata histórica em checkout isolado limpo, sem alterar o branch de
trabalho: commit de fixture `73617c25e9aaf841a39afd1c0ac8dd70ee3d00c6`, imagem
`sha256:f6b1d3bcd6d77e6add4d2de234d8b579c8795015932f6ded0b97f8cc98750658`,
build record `sha256:f5462bbe956bcd8ba63a54835676bc75136916d822a12def12589eaa33970de1`,
evidência em `/tmp/positronic-p66-final-n6LuAf/release`. Manifesto, record e
rótulos OCI concordam. Essa revisão antecede a recusa do alvo `executor`; os
testes e este registro também continuaram evoluindo após sua captura. A fixture
usou essa imagem na troca e observou o servidor `opencode serve` saudável e a
versão `0.1.0-dev.73617c25e9aa` pelo endpoint dentro do container; a nova
instância da sessão consultou `succeeded` pelo SQLite e pela bridge.

As provas ainda não são a matriz integral: faltam falhas em **cada** transição
e registro de intenção, concorrência de pedidos por sessões independentes, entradas
V2 pendentes no mesmo ciclo e um pedido cujo alvo declarado seja `executor`.
C11/P6.6 permanecem
abertos e nenhuma instalação ou corte do deployment efetivo foi feita.

O alvo `executor` revelou uma lacuna de implementação: o manifesto candidato
identifica somente imagem OCI e o switch atual altera o Compose, sem identificar
ou substituir o executável host do executor. O bootstrap host agora recusa
esse alvo, e o preflight cancela um pedido de alvo diferente do configurado.
Uma fixture com sessão no container e executor real comprovou o cancelamento
de pedido `executor` em configuração `agent` sem intents nem troca.
Após essa proteção, nova candidata limpa foi construída no checkout isolado
`689531e9e44751a27e803ef4a8c85f3341d32c28`, imagem
`sha256:f269c1a5bc5249a366abc4df46f09520b0ce03565e3e956fb6899547eb62c582`,
build record `sha256:e86202bc15c70cb02f0278765ae8f558be4c1b3cd94c7c0ec7154495c88880c6`,
evidência `/tmp/positronic-p66-proof-P2NK9c/release`. Manifesto, record,
imagem e rótulos OCI foram conferidos; o branch do produto não foi modificado.
A fixture combinada passou (1 teste, 33 asserções): sessão no container,
executor real com PID substituído, controller independente, concorrentes
recusados, troca e status `succeeded` após reconexão; o servidor da imagem
respondeu healthy com versão `0.1.0-dev.689531e9e447`.
Fechar I10 exige definir a identidade do executável candidato, verificar sua
origem e integridade, instalá-lo e observá-lo no ciclo da fixture, preservando
rollback; simplesmente reiniciar a unit do executor não prova sua atualização.

**P6.6 em andamento — 2026-11-11:** Bill autorizou a fixture integrada e a
matriz I1–I11. O primeiro ensaio com o runner V1 real revelou que
`deployment_submit` e `deployment_status` eram inicializadas, mas ausentes da
lista de ferramentas oferecidas ao modelo. O registro foi corrigido. O teste
`packages/opencode/test/session/prompt.test.ts` agora executa o runner com
modelo local de fixture, produz e persiste a chamada, usa a bridge e claim
Ed25519 reais e mantém o lease do próprio runner. O controller com barreira
real recusa outro pedido, aguarda a sessão e, após cancelamento seguro,
executa uma troca e uma restauração simuladas. O ledger permanece consultável.

Este ensaio usa driver de release simulado e controller no processo de teste;
não integra a sessão ao systemd/Compose/Engine da fixture anterior nem prova
restart durante efeitos ou a matriz I1–I11. P6.6 e C11 permanecem abertos. Nenhum
deployment efetivo foi alterado. A candidata limpa de P6.1 precede a correção
no registro de ferramentas e não identifica esta revisão; a prova I5 precisa
usar um build correspondente ao código que for efetivamente integrado.

Verificações: teste focado do runner (1 teste, 10 asserções), testes do registro
de ferramentas (17 testes, 31 asserções), `bun typecheck` em `packages/opencode`,
regeneração e verificação do catálogo, `bun run check:arch` e `git diff --check`.

**Pausa de implementação — 2026-11-11:** foi ampliada a máquina de estados do
controller com failpoints internos vinculados ao ID do pedido, antes/depois das
transições e dos registros de intenção. A fixture focada percorre 25 limites,
reinicia a reconciliação e confirma que switch/restauração não são duplicados;
`bun test test/update-controller.test.ts` em `packages/positronic-mcp-docker`
passou (13 testes, 166 asserções). O `bun typecheck` do mesmo pacote passou.

Começou também o contrato de candidata `hostExecutor` e instalação atômica do
executável da unit, mas esta linha não foi validada ponta a ponta: a fixture
existente usa candidatos históricos sem esse artefato, e o caminho ainda não
tem prova de backup/restauração após interrupção. As alterações experimentais
desse caminho foram retiradas antes do commit desta pausa. Uma tentativa de
integrar entrada V2 diretamente ao harness amplo `prompt.test.ts` encontrou
conflito de substituição dos nodes compartilhados e falhou antes dos testes; a
alteração foi retirada. Portanto, V2 pendente no ciclo e concorrência entre
sessões independentes continuam abertas. Nenhuma candidata nova foi construída,
nenhum deployment foi alterado e P6.6/C11 seguem incompletas.

Arquivos da tentativa inicial de integração V2 no `prompt.test.ts` e do binário
do executor foram removidos do working tree por não estarem validados. O commit
desta pausa contém somente failpoints do controller, teste focado e este
registro; a continuação deve primeiro implementar uma fixture V2 isolada do
harness compartilhado e definir retenção atômica do executável anterior antes
de aceitar o alvo `executor`.

**P6.5 concluída — 2026-11-11:** Bill autorizou a unit/helper versionada,
instalador e schema sem instalação operacional. A unit
`positronic/systemd/positronic-update-controller.service` executa o controller
independente sob `flock` próprio, `Type=simple` e `UMask=0077`. O builder
`positronic-update-controller-build.py` empacota o entrypoint e dependências com
Bun 1.3.14, pinado pela build OCI, e registra hashes do Bun e do helper, commit
e condição dirty. O schema autoritativo de configuração é `UpdateHostRuntime.Paths`
(v2, propriedades extras recusadas); `--check-config` carrega a configuração
privada e valida também os invariantes e a chave pública pelo mesmo runtime que
executa o controller.

O instalador exige um `--dry-run` antes de `--apply-plan`: renderiza a unit,
executa `systemd-analyze --user verify`, verifica hash/versão do bundle e Bun,
permissões e chave de configuração, nome da unit, diretório privado de lock e
a posse do HOME com o mesmo critério conservador do instalador nativo. O plano
inclui hashes e destinos; a aplicação futura exige comparação integral após nova
validação, recusa substituir arquivos e não faz daemon-reload, enable ou start.
O Bun fornecido deve permanecer no caminho registrado. P7 continua responsável
por provisionamento, instalação e ativação. O ensaio de aplicação desta rodada
usou exclusivamente diretórios temporários e não registrou a unit no systemd.

A fixture `POSITRONIC_TEST_BUN_1314=/tmp/positronic-p65-bun-1.3.14 python3
positronic/tests/update-controller-install-test.py` criou o bundle, renderizou
e verificou a unit, rejeitou schema extra, permissões inseguras, HOME com owner
incerto e plano alterado, aplicou somente na fixture, executou o helper sob flock
e verificou exclusão concorrente. O Bun foi extraído da imagem OCI local para
`/tmp`; o bundle de trabalho em `/tmp/positronic-p65-controller-build` é dirty,
não é release de produção. A suíte focada de controller/systemd/autorização
passou (14 testes, 2 skips opt-in, 67 asserções) e `bun typecheck` passou em
`packages/positronic-mcp-docker`; catálogo regenerado, `positronic-fork.py
verify`, `bun run check:arch` e `git diff --check` passaram. P6.6, P6.7 e C11 continuam abertos; nenhuma
unit operacional, serviço, HOME ou deployment real foi alterado.

**P6.4 concluída no ciclo provado — 2026-11-11:** Bill autorizou o controller
e driver host com integração de sessão, repetição e reconciliação após restart.
A fixture cria uma sessão V1 e mensagens/part de ferramenta no SQLite em arquivo,
confere o registro por conexão independente e usa as ferramentas reais
`deployment_submit` e `deployment_status` para ler o histórico e enviar o pedido
assinado ao executor. Com um lease real impedindo o drain, ela para a unit
temporária systemd do controller em `admitted`, verifica a barreira fechada,
solicita reconciliação e repete o mesmo pedido. Após liberar o lease, observa
troca, falha de saúde e rollback; o intent log contém exatamente uma intenção de
troca e uma de restauração, e o status volta à mesma sessão. O controller, as
duas units alvo e o Engine/Compose da fixture são isolados do deployment real.

O restart integrado ocorreu **antes da troca**, enquanto a solicitante era
mantida por um lease adquirido diretamente pela fixture; a part de ferramenta
foi semeada por APIs reais de sessão, sem executar o runner/modelo. As provas
unitárias existentes cobrem resposta perdida e intenção incerta sem replay,
mas não são uma interrupção em cada efeito no ciclo integrado. O fluxo completo
do runner, liberação do seu próprio lease, restart durante efeitos e matriz
I1–I11 continuam em P6.6/C11. Nenhuma instalação ou mutação do deployment real.

Verificações desta rodada: fixture Engine/systemd e SQLite em arquivo,
`POSITRONIC_TEST_DOCKER_BARRIER=1 POSITRONIC_TEST_SYSTEMD_FIXTURE=1 bun test test/host-deployment-session-rollback.test.ts`
em `packages/opencode` (1 teste, 27 asserções); `bun typecheck` em
`packages/opencode`; testes de controller, transporte e processo autorizado em
`packages/positronic-mcp-docker` (14 testes, 78 asserções); catálogo regenerado,
`positronic-fork.py verify` e `bun run check:arch` passaram. Mudanças de teste e
catálogo não alteram o código da candidata limpa de P6.1.

**P6.1 concluída — 2026-11-11:** a revisão final de código foi registrada em
`786173f340180ac3192fe037fe4be10fe1b01164` e construída pelo script canônico, sem
`--allow-dirty`, no checkout isolado e limpo
`/tmp/positronic-p61-source-20261111-01`. Evidências em
`/tmp/positronic-p61-final-20261111-02`:

- versão: `0.1.0-dev.786173f34018`;
- tag: `positronic:dev-786173f34018`;
- image ID: `sha256:03409707230b57394e049767395eaa68d129c3c8f3d7be09be6a2c9176b4d5db`;
- build record: `sha256:c2dcc821677fd6e29a22c297c973c15753f0b412975727561c3a77a71e86ca18`;
- source tree: `bf186e266ccc4cb26acd338ceed6b465a404585053d132e929e7d892ac5a0082`.

`verifiedManifest`, comparação dos rótulos OCI (versão, revisão, árvore e
catálogo) e execução de `/opt/positronic/bin/opencode --version` em container
temporário sem rede passaram. `build-record.json` registra `dirty: false`;
a verificação final do builder confirmou HEAD/status/conteúdo das fontes
inalterados. `validation.json` registra os resultados. O inventário efetivo
foi novamente conferido em leitura somente (duas units, dois drop-ins,
12 arquivos e três referências externas), com saída em `live-inventory.json`.
Os scripts usados estão junto às evidências; nenhum conteúdo de credencial
foi copiado para logs/documentação.

O snapshot v2 preserva artefatos e UID/GID, inclui o manifesto de units/papéis
e recusa alteração desse binding também antes da restauração. A prova final
com Engine/systemd temporários passou (1 teste, 20 asserções), incluindo
barreira e ambas units paradas após interrupção, recuperação explícita,
candidata sem saúde e rollback. O teste de snapshot/GID passou (1 teste,
23 asserções). As demais provas válidas desta rodada estão registradas abaixo.

Comandos reproduzíveis desta revisão (testes executados nos diretórios dos
respectivos pacotes):

```sh
# packages/positronic-mcp-docker
bun typecheck
bun test test/deployment-snapshot.test.ts
POSITRONIC_TEST_DOCKER_BARRIER=1 POSITRONIC_TEST_SYSTEMD_FIXTURE=1 bun test test/deployment-release.test.ts test/deployment-snapshot.test.ts test/update-host-systemd.test.ts test/update-host-previous.test.ts test/update-host-driver.test.ts test/update-host-compose.test.ts
# packages/opencode
bun typecheck
POSITRONIC_TEST_DOCKER_BARRIER=1 POSITRONIC_TEST_SYSTEMD_FIXTURE=1 bun test test/host-deployment-session-rollback.test.ts
# checkout isolado /tmp/positronic-p61-source-20261111-01, HEAD 786173f34018
python3 positronic/scripts/positronic-docker-build.py --output /tmp/positronic-p61-final-20261111-02
# validação posterior, sem alterar o checkout
bun /tmp/positronic-p61-final-20261111-02/verify-release.ts
```

**P6.1 está concluída.** Neste registro histórico, P6.4–P6.7 e C11 ainda estavam
abertos; o registro posterior de P6.4 descreve o avanço. Nenhuma unit permanente foi instalada, nem se alterou o HOME
ou o deployment efetivo. O commit posterior a esta candidata registra somente
estas evidências e o resumo no plano pai; não altera código, dependências ou
artefatos de build e não exige reconstrução da mesma revisão de código.

**P6.6 — execução da etapa em andamento (2026-11-11).** Bill autorizou executar
as quatro lacunas de P6.6: matriz de falhas por transição e registro de
intenção no ciclo integrado, concorrência por sessões independentes, entrada V2
pendente no mesmo ciclo do corte e alvo `executor` como caso válido.

Achados que decidem a execução (verificados no código atual, sem mutação do
deployment real):

1. **A barreira de failpoints já existe no controller, mas só é unitária.**
   `packages/positronic-mcp-docker/src/update-controller.ts` lê
   `POSITRONIC_UPDATE_FAILPOINT` e `POSITRONIC_UPDATE_FAILPOINT_REQUEST`, e o
   `update-controller.test.ts` percorre 25 fronteiras com driver falso. A
   lacuna real não é o mecanismo, é a prova: a fixture integrada
   (`packages/opencode/test/host-deployment-session-rollback.test.ts`) só
   exercita interrupção de switch e de restore, com o controller como unit
   systemd real. Falta cobrir cada transição e cada registro de intenção no
   ciclo integrado, provando que o estado durável é consultável, que nenhum
   efeito é duplicado e que a exclusão é preservada.
2. **A concorrência provada hoje é da mesma sessão.** Na fixture integrada os
   concorrentes reusam `actor` e trocam apenas `callID`, o que produz o mesmo
   `requestId`. A exclusão por requisição está no ledger
   (`UpdateLedger.Store.submit`: um único `active`, `Conflict` no segundo) e
   na autorização por sessão (`DeploymentAuthorization.issue` liga `sessionID`
   ao payload e ao `requestId`). Falta provar duas sessões independentes no
   mesmo instante, com `requestId` distintos, e a recusa do segundo pedido sem
   dupla exclusão.
3. **A prova V2 existe isolada, não no ciclo do corte.**
   `packages/opencode/test/update-admission-session.test.ts` prova entrada
   pendente preservada e `resume` bloqueado por barreira real. Falta a mesma
   prova dentro do corte: entrada V2 pendente no instante do corte, não perdida
   e não promovida enquanto a barreira estiver fechada.
4. **O alvo `executor` está recusado por contrato, não por bug.**
   `update-host-runtime.ts` recusa `target: "executor"` porque o manifesto
   candidato (`deployment-release.ts`) identifica apenas uma imagem OCI, e o
   switch (`update-host-compose.ts`) só troca `service.image`; o executável do
   host é instalado independentemente e não é identificado pelo manifesto.
   Reiniciar a unit do executor não prova atualização. Fechar I10 exige: a
   identidade do executável candidato no manifesto, verificação de origem e
   integridade, instalação atômica, observação do binário efetivamente em
   execução e rollback preservado.

Plano específico de execução desta rodada:

- **A. Matriz de failpoints integrada.** Tornar a barreira de failpoints
  alcançável no ciclo integrado (o controller systemd precisa receber o
  failpoint do ambiente da unit, sem depender do processo que vai parar) e
  percorrer as fronteiras de transição e de intenção, provando estado
  consultável, ausência de efeito duplicado e exclusão preservada.
- **B. Concorrência por sessões independentes.** Duas sessões reais distintas,
  com `requestId` distintos, submetendo no mesmo instante; o segundo pedido
  é recusado por conflito de ledger, sem dupla exclusão e sem liberar a
  exclusão do primeiro.
- **C. Entrada V2 pendente no mesmo ciclo.** Sessão V2 real com entrada
  pendente no instante do corte; barreira fechada bloqueia promoção e `resume`;
  a entrada não é perdida e é promovida após a liberação.
- **D. Alvo `executor`.** Contrato de `hostExecutor`: identidade (digest) do
  executável candidato no manifesto, verificação de origem e integridade
  contra o artefato, instalação atômica com retenção do executável anterior,
  observação do binário em execução e rollback que restaura o anterior.

Nenhuma instalação operacional, corte real de release, promoção no deployment
efetivo ou reinício de serviço faz parte desta rodada; P7 permanece responsável
por isso.

**P6.6 — resultado da rodada (2026-11-11).** Dois dos quatro itens foram
concluídos, um ficou parcialmente coberto e um continua aberto. Nenhuma
instalação, corte ou promoção do deployment efetivo foi feita.

- **D — alvo `executor`: concluído.** O manifesto candidato passou a identificar
  o executável do host (`hostExecutor` com digest e versão), e o build script
  `positronic/scripts/positronic-docker-build.py` emite essa identidade a
  partir de `--host-executor`. O preflight compara a identidade do manifesto
  com a do build record e confere o digest do artefato candidato contra o
  manifesto. A instalação é atômica (arquivo temporário, `rename`, `fsync` do
  diretório) e o executável anterior entra no snapshot v2 como destino de
  restauração. A observação confere o digest do arquivo instalado e o
  `ExecStart` efetivo da unit; a prova do binário em execução lê
  `/proc/<pid>/exe` com fallback para `cmdline`, rejeitando inode `(deleted)`.
  O rollback restaura os bytes do snapshot e reinicia a unit. A fixture
  systemd nova cobre os dois caminhos: candidata saudável até `succeeded` e
  candidata que sai com código 1 até `rolled-back`, com o digest instalado
  de volta ao anterior byte a byte (1 teste, 9 asserções).
- **B — concorrência por sessões independentes: concluído.** A fixture integrada
  passa a submeter dois pedidos de sessões reais distintas no mesmo instante.
  Os `requestId` são distintos, o segundo é recusado com `deployment-conflict` e
  os pedidos concorrentes não viram entradas duráveis; o pedido ativo original
  não perde a exclusão (40 → 45 asserções).
- **A — matriz de failpoints por transição: resultado histórico, superado pelo fechamento de 2026-11-11.** O
  failpoint deixou de ser um retorno e passou a ser uma queda real: a classe
  `UpdateController.Failpoint` é lançada, `Controller.run()` devolve o estado
  durável e `UpdateControllerRunner.serve()` não avança além da fronteira, de
  modo que a unit `oneshot` não continua o trabalho depois do ponto de parada.
  `POSITRONIC_UPDATE_FAILPOINT_REQUEST` passou a ser opcional, porque o ID do
  pedido só é conhecido depois do `submit`. O script
  `positronic/scripts/positronic-p6-failpoint-matrix.sh` percorre 21 fronteiras
  no ciclo integrado. A última execução daquele registro falhou em
  `after-transition-drained`; a matriz foi então repetida em duas passagens sem
  instrumentação de depuração e concluiu as 21 fronteiras, conforme o registro
  final deste §13.
- **C — entrada V2 pendente no mesmo ciclo do corte: resultado histórico,
  superado pelo fechamento de 2026-11-11.** A prova final manteve a entrada
  pendente durante o mesmo ciclo integrado, bloqueada pela barreira e promovida
  após sua liberação; a evidência está no registro final deste §13.

Dois defeitos reais de produção foram descobertos e corrigidos pela fixture:

1. **Inventário systemd volátil.** O digest da configuração efetiva era
   recalculado a cada pre-flight e comparado com o valor capturado. O inventário
   incluía fatos que mudam a cada ativação (`pid=` e `start_time=` em
   `ExecStart`, ordem de `Requires`/`After`, mtime dos arquivos externos), então
   **nunca coincidia depois de um restart do controller**: toda reconciliação
   falhava com `effective deployment changed after capture` e o switch era
   engolido, produzindo um rollback indevido. A correção ordena as
   dependências, neutraliza `pid`/`start_time` e remove o mtime do inventário
   de arquivos externos, mantendo `device`, `inode`, `mode` e `size`.
2. **Observação pontual do release.** `observe()` reportava `previous` enquanto
   a candidata ainda subia, o que disparava rollback indevido logo após o
   switch. Agora a observação espera o release assentar: `candidate` é
   imediato; `previous` só é reportado quando o release anterior está saudável;
   caso contrário, aguarda até 120 s em intervalos de 500 ms.

Além disso, o lifecycle systemd parou de exigir `ActiveState=inactive`: uma
unit que já falhou permanece em `failed` após `systemctl stop`, e a
verificação de parada agora aceita `inactive` ou `failed`, desde que não haja
`MainPID`.

Verificações desta rodada: `bun typecheck` passou em
`packages/positronic-mcp-docker` e em `packages/opencode`;
`bun test test/update-controller.test.ts` passou (13 testes, 166 asserções);
`bun test test/deployment-transport.test.ts` passou (2 testes);
`POSITRONIC_TEST_SYSTEMD_FIXTURE=1 bun test test/update-host-executor.test.ts`
passou (1 teste, 9 asserções); a fixture integrada sem failpoint passou
(1 teste, 40 asserções). A instrumentação de depuração usada durante a
diagnóstico foi removida antes deste registro. P6.7 permanece não iniciado.

**Fechamento técnico P6.1 — 2026-11-11 (build final pendente):** Bill autorizou
expressamente inventário completo, comparação da configuração efetiva,
restauração em fixture, commit da revisão final e build limpo isolado. Essa
instrução não autoriza publicação Git nem instalação/corte do deployment.

Snapshot e configuração host agora têm versão 2. O mapa de artefatos contém
IDs estáveis, destinos host-owned, hashes, modos Unix e UID/GID restauráveis; units enumeram
fragmentos, drop-ins, executáveis/configuração e ordem de inicialização. O
systemd é consultado para todos os hooks Exec, Environment/EnvironmentFiles,
dependências e necessidade de reload; Compose é resolvido pelo CLI. Arquivos
host-owned referenciados e não declarados, drop-ins divergentes, symlinks e
origens alteradas são recusados. Diretórios de configuração usados por helpers
são explícitos e conferidos; credenciais externas permanecem referências,
observadas por metadados, sem cópia de conteúdo. Só o digest da configuração
efetiva é armazenado. A captura revalida arquivos e configuração após cópia e
retenção; o preflight repete essa prova antes do corte.

Restauração confere todo o inventário antes de escrever, para agente antes do
executor, restaura arquivos por rename sincronizado, recarrega systemd e inicia
executor antes do agente. Checkpoints após cada rename permitem registrar
progresso; falha interrompe a sequência e não reinicia serviços. Não há
transação entre renames; recuperação segue explícita, com barreira fechada.
V1 não é reescrito nem promovido silenciosamente: um novo pedido exige
recaptura com o inventário completo. O builder canônico agora recusa produzir
manifesto aceito se HEAD, status ou conteúdo das fontes mudarem durante build
limpo.

A fixture `packages/opencode/test/host-deployment-session-rollback.test.ts`
passou com Engine e systemd reais temporários: duas units, drop-in, recusa de
drop-in extra, interrupção após rename durável, ambas units paradas/barreira
fechada, recuperação explícita e posterior troca/candidata sem saúde/rollback
(1 teste, 19 asserções). A prova continua usando ator RuntimeAccess, não uma
Session SQLite integral: P6.6/C11 permanece aberto. A bateria focada MCP com
Engine/systemd passou (9 testes, 67 asserções); a suíte do pacote passou
(159 pass, 7 skip, 0 fail). A prova adicional de snapshot/captura
passou (2 testes, 26 asserções), incluindo mudança de origem durante a captura,
modos, destino divergente, adulteração e recusa de V1. Typechecks MCP Docker e
OpenCode passaram, assim como os dois testes Python do manifesto, regeneração
e verificação do catálogo, `bun run check:arch` e `git diff --check`.

Uma inspeção somente leitura do deployment efetivo, com
`/tmp/positronic-p61-live-inventory.ts` e `UpdateHostSystemd.Restore.inventory`,
validou duas units, dois drop-ins, 12 arquivos de runtime/configuração e três
referências externas. Nenhum conteúdo de credencial foi copiado ou impresso.
A inspeção não criou snapshot/tag da instalação, não mudou files/units nem
reiniciou serviços. A barreira e o novo controller serão provisionados somente
na fase de implantação; a comprovação de P6.1 é do mecanismo e do inventário,
não uma alegação de deployment real P7.

**Revisão final de permissões — 2026-11-11:** o snapshot também preserva GID
por arquivo e a restauração aplica UID/GID antes do chmod. O inventário de
units e papéis dos arquivos fica embutido no snapshot e deve coincidir com a
configuração host inclusive antes da restauração; origens com grupos
que o processo não pode restaurar ou com bits especiais são recusadas. O teste
com grupo suplementar passou (1 teste, 23 asserções), mantendo o owner e o modo
original. A fixture integrada passou novamente com o inventário embutido e
UID/GID (1 teste, 20 asserções); a espera da barreira usa estado publicado,
com timeout, em vez de uma pausa fixa. O build limpo de `09fcba0583d8`, em
`/tmp/positronic-p61-final-20261111-01`, concluiu antes desta correção e é
intermediário; a candidata final será construída da revisão com UID/GID.

**Continuação P6.1 — 2026-11-11:** build canônico iniciado com checkout limpo
do commit `2f9d34d57f4f092ef66b688617b1526909aef4f3`, em
`/tmp/positronic-p6-clean-20261111-01`, produziu imagem
`sha256:9df185996073d7a9ad1e7d24aea95a666faae2e2b32201362c17d88eb6810f44`,
build record `sha256:cd5be32f2287d347bfe96babe220b3a686b6d62ecd956c13e777236bf0059716`
e source tree `92679ada6fd6093ad3bfb9d18dc669a9258a180c84392402cf856e85d13e5b3a`;
o manifesto e o record passaram por `verifiedManifest`. As alterações abaixo
vieram após o início desse build: ele não é candidato da revisão final.

A resolução da release anterior agora usa automaticamente os mesmos arquivos
host configurados como destinos de restauração; Compose divergente ou destinos
duplicados são recusados. Antes do snapshot, a unit carregada é conferida com
o arquivo indicado e drop-ins são recusados, pois ainda não são preservados.
A fixture de runtime passou a capturar por `UpdateHostRuntime.resolvePrevious`
e comprovou rollback em Engine e systemd temporários (1 teste, 10 asserções).
Testes de manifesto/snapshot/configuração passaram (3 testes, 22 asserções),
assim como os de systemd com units temporárias reais (3 testes, 10 asserções)
e os typechecks MCP Docker/OpenCode. O catálogo foi regenerado.

Em leitura somente, o deployment efetivo possui duas units, sendo que a do
executor possui drop-ins; o modelo atual captura uma unit e um executável,
portanto não representa a configuração efetiva completa. A configuração real
de Compose também não contém a barreira exigida. Não se criou snapshot ou tag
de retenção para a instalação efetiva, nem se alterou ou reiniciou seu runtime.
Falta modelar e provar a captura completa desses artefatos sem presumir que
settings/executável configurados correspondem aos efetivos, e então produzir
build canônico de uma revisão final limpa. P6.1 e C11 permanecem abertos.

| Data | Evento |
| --- | --- |
| 2026-11-11 | Plano criado com base na análise do plano pai, ADR 0055, núcleo experimental de P6, pontos de admissão V1/V2, bridge/executor, autorização, deployment efetivo e fixtures. Sem execução, sem alteração de deployment. |
| 2026-11-11 | Execução parcial iniciada após autorização de Bill: schemas iniciais de deployment/autorização, helpers de manifesto, ledger v2 com intent log, fixtures atualizadas e porta de admissão em Core. Primeira execução revelou 11 falhas por fixtures com o request antigo e erros de tipo nos helpers; após correção, `bun test --timeout 30000` em `packages/positronic-mcp-docker` passou (140 pass, 1 skip, 0 fail), e `bun typecheck` passou em `packages/positronic-mcp-docker` e `packages/core`. Revisão final vinculou claims ao session/request do payload e adicionou teste de autorização. `positronic-fork.py catalog`, `positronic-fork.py verify` e `bun run check:arch` passaram; ADR 0055 atualizada. Nenhuma integração de runtime ou operação no deployment real; P6/C11 continua incompleta. |
| 2026-11-10 | Revisão estática a pedido de Bill: corrigidos o mapa de execução e as exigências de leases, liberação da solicitante, intenções, observação ambígua, autorização, artefatos e status; ampliada a matriz de provas. Nenhum teste ou operação de runtime foi executado nesta revisão. O commit `4808d2efb0` registra as fundações em 2026-11-10; as datas 2026-11-11 já presentes no histórico e no cabeçalho são posteriores à data do ambiente e permanecem como registradas até reconciliação com sua origem. |
| 2026-11-10 | Implementação retomada por instrução de Bill: intent log serializado com o ledger, sincronização de arquivo e diretório, validação de propriedade e registros, recusa de intenções duplicadas e leitura fechada em corrupção ou registro parcial; digest de autorização inválido é recusado antes de gravar o ledger. Controller registra intenção antes de troca/restauração; interrupção entre intenção e transição exige recuperação manual, sem repetir efeito; observação desconhecida em `verifying` mantém a exclusão. Em `packages/positronic-mcp-docker`, `bun test --timeout 30000` passou (143 pass, 1 skip de Engine real, 0 fail) e `bun typecheck` passou; catálogo regenerado e `positronic-fork.py verify` e `bun run check:arch` passaram. Isso não concluiu P6.0 nem integrou a barreira, a autorização, o driver ou a fixture. |
| 2026-11-10 | Continuação: claim de submissão validado e gravado atomicamente com o pedido, revalidável na data de aceite após restart; status com transições duráveis; bridge opcional `deployment-submit/status/reconcile` com claims por ação e wake do controller independente, testada em socket de fixture. O controller exige chave para pedidos assinados; falta ligar provisionamento, emissão pela sessão e controller host. `SessionAdmission.acquire` retorna lease individual, sem liberação por ID de sessão que possa liberar outro trabalho; a integração continua pendente. Build canônico gera `release.json` vinculado ao build record e imagem, recusa diretório de evidência não vazio e tem validação local de identidade/integridade. Fixtures de manifesto Python passaram (2 testes), suíte do pacote passou (148 pass, 1 skip de Engine real), typechecks do pacote e Core passaram, catálogo regenerado e `check:arch` passou; não houve build real nem instalação. Barreira integrada, driver, unit, fixture completa e recuperação manual seguem pendentes; C11 não está concluído. |
| 2026-11-10 | Continuação: adapter Effect de `SessionAdmission` para a barreira `flock` em diretório absoluto, com leases independentes e liberação idempotente; fixture confirma que um lease não libera outro e que a barreira recusa novas admissões. O controller agora exige confirmação explícita do driver de que a solicitante parou antes de drenar; fixture mantém um lease real e verifica que não há drain ou troca antes da confirmação. Os testes focados e typechecks dos pacotes afetados passaram. A confirmação ainda não está ligada à autoridade de sessões e o adapter ainda não protege os pontos V1/V2; não considerar esses testes como prova integrada. |
| 2026-11-10 | Integração local da barreira: `SessionV2.prompt` adquire lease antes da persistência e o executor V2 mantém outro durante o drain; prompt pendente permanece no banco quando a barreira impede sua retomada. No V1, prompt, `promptIfIdle`, loop, shell, comando, sumário e trabalhos auxiliares destacados são protegidos; o runner conserva lease até concluir o finalizador de idle, inclusive após interrupção do chamador. `prompt_async` confirma após persistência. O builder do aplicativo seleciona o adapter quando `POSITRONIC_UPDATE_BARRIER_DIR` é configurado; nenhum ambiente ou deployment foi alterado. `requesterReleased` verifica conservadoramente ausência de todos os leases sob a barreira. Fixtures com barreira real cobrem recusa V1/V2, runner ativo, interrupção, finalização e entrada V2 pendente; testes de runner, prompt e SDK/HTTP passaram, assim como typechecks Core, Server e OpenCode. A confirmação ainda precisa ser ligada ao driver host e comprovada entre namespaces e processos; permanecem testes de corrida/restart e a fixture integrada de P6. |
| 2026-11-10 | Continuação P6.0–P6.2: build OCI canônico do commit limpo `b8143199c71922cd2aa25cf551d709c10437a11c`, evidências em `/tmp/positronic-p6-build-b8143199c7`, imagem `sha256:fe3ab8629c3a30574c5cc8ce0369f5ee537e67c983e3538f5009e10e666b9df1` e build record `sha256:9810a92058bebb93c0c19cde4a4f8631cdd056e766c16e4fbb895ba438a2ef95`; `verifiedCandidate` conferiu o manifesto e o record. O build precede as alterações desta rodada e não é prova da versão final. Implementados snapshot privado de artefatos anteriores com verificação de integridade em fixture e binding das operações de barreira para um driver host. Migração explícita de ledger V1 terminal exige evidência verificada da versão e preserva o original; ledger ativo sem claim/intent log é recusado para recuperação manual. Testes do pacote: 153 pass, 2 skip, 0 fail; testes de admissão OpenCode: 7 pass; fixture Docker opt-in: 1 pass com adapter de sessão no container e barreira no host. O controller de teste aguardou lease em outro processo. `bun typecheck` nos pacotes MCP e OpenCode, regeneração e verificação do catálogo e `bun run check:arch` passaram. Sem implantação ou instalação; não há driver host completo, retenção de imagem, validação de todos os processos, sessão real entre namespaces nem prova de restart integral; P6.0–P6.2 continuam parciais. |

Continuação: `UpdateHostPreflight` resolve os diretórios e a referência de
retenção exclusivamente por configuração host-owned, verifica candidata e
snapshot, e consulta o Engine pelo socket explicitamente configurado. A
retenção usa referência reservada e recusa substituir uma referência já
existente de outra imagem; a tag não protege contra remoção forçada ou prune
de terceiros. A verificação e criação são serializadas pelo lock do controller,
mas o Engine não oferece compare-and-swap de tag contra operações externas;
cada pedido precisa de referência exclusiva e revalidação. `UpdateHostDriver` compõe essa verificação com a barreira e a
repete antes de troca ou restauração. Uma fixture opt-in com Engine real usou
pedido assinado, snapshot privado, tag exclusiva criada e removida na própria
fixture e um lease real; executou troca simulada e verificou a recusa de
restauração com snapshot adulterado, sem tocar no deployment. A fixture também comprovou recusa de tag conflitante e uso de
implementação com métodos em classe. O preflight confere também versão,
revisão e source tree nos rótulos OCI da imagem. A fixture verificou a recusa
de um build record consistente com versão forjada. `POSITRONIC_TEST_DOCKER_BARRIER=1 bun test
test/update-host-driver.test.ts test/deployment-release.test.ts test/deployment-snapshot.test.ts`
passou (3 testes, 35 asserções), typecheck do
pacote passou e a suíte do pacote passou (153 pass, 2 skip). Os efeitos
systemd/Compose, o controller executável e a prova das sessões em todos os
processos seguem pendentes; P6.0–P6.2 permanecem parciais.

Build de trabalho intermediário: `/tmp/positronic-p6-host-driver-b814-01`,
imagem `sha256:abd77619d1d194e04a3dc894064ccef97dadbea2de99ad6c0b6fb201a3b2a947`,
árvore `c48ed7753baab79a77de8d6ceadf5a60fbfa634df562611ca9265fdb8c3bdb63`.
Ele não inclui a posterior fixação explícita do socket no argumento `--host` e
não é a build final das alterações.

O build record histórico da instalação efetiva, em leitura somente, produz o
manifesto de versão `0.1.0-dev.c9ba26df0227.dirty.0e47ae1d1c50`, record
`sha256:b6fdf9636315e79ae0bff465905a0b5dedaa017d019c929de2910dac37cf688a`
e imagem `sha256:12eb906d8bf68bcf6802354190d60af668db4c5e73217fdd53d32c18105b3bf2`.
O ID observado no container e seus rótulos de versão, revisão e source tree
coincidem com esse record. O snapshot pode gerar seu manifesto a partir de um
record histórico quando `release.json` não existe, sem alterar a instalação;
isso foi testado em fixture. Nenhum snapshot nem tag da instalação efetiva foi
criado; os artefatos de retenção ainda precisam ser integrados ao fluxo host.

Após interrupção do servidor, o build em `/tmp/positronic-p6-host-driver-b814-04`
não concluiu. O build retomado em `/tmp/positronic-p6-host-driver-recovery-01`
produziu a imagem `sha256:1be2e383395c8652ec2d1e1981a205b31c25455f9fbf87ab556749833495efc9`;
ele precede o suporte de snapshot para records históricos.

O build de trabalho seguinte, em `/tmp/positronic-p6-host-driver-recovery-02`,
incluiu o suporte de records históricos e gerou a imagem
`sha256:07b24cf1680088c2fe12d2fe8e61d4ca303af877ad1ba7bc11b907ac9a712ed6`,
build record `sha256:05176bd3706094c20d6daec2299203f285b53c8f22f4ea3ffc08087e2e2d9f7c`
e árvore `c655a1f910a67c295721fc44c589da64c8d1405f9c137fa72b4f0f6bcae92fa7`.
`verifiedCandidate` confirmou o manifesto e o record. É uma build de trabalho
com alterações não commitadas, não uma release aceita ou instalada; esta
atualização documental do próprio plano ocorreu depois da captura da árvore.

**Próximo passo histórico (superado pelos registros posteriores):** fechar os contratos pendentes de P6.0 e, na ordem de
dependências, implementar os incrementos com as provas aplicáveis. Não
instalar units nem alterar o deployment real em P6.

Prova adicional desta rodada: `bun test test/update-admission-session.test.ts`
em `packages/opencode` passou (3 testes), inclusive entrada V2 em SQLite
persistida por um processo e lida por outro com a retomada recusada pela
barreira fechada. Não prova recuperação de provider nem todos os cenários de
fila e concorrência.

Continuação: a restauração de Compose, settings, unit e executável foi ligada
ao driver por callback de ciclo de vida host. O driver exige que o callback
seja executado uma vez e conclua; ele revalida snapshot e imagem retida antes
de restaurar. O snapshot verifica todos os arquivos e os destinos previamente,
prepara arquivos no mesmo diretório, sincroniza e substitui cada destino por
rename. O chamador deve parar os serviços e serializar outros escritores;
renames múltiplos não são transação: interrupção parcial exige reconciliação,
mantendo a barreira. Fixture Docker e teste do snapshot passaram (2 testes,
37 asserções), inclusive adulteração e destino symlink; `bun typecheck` passou
no pacote MCP. O lifecycle systemd/Compose real, a ligação aos processos de
sessão e as provas completas de P6.0–P6.2 ainda não estão implementados. Nenhum
arquivo do deployment efetivo foi restaurado ou modificado.

Continuação: o preflight e a troca do binding do driver agora exigem
`docker compose config --format json` sobre paths host-owned e validam o
inventário completo de serviços, a variável de barreira em cada serviço e
uma única montagem bind gravável no mesmo path absoluto. Inventário divergente,
montagem conflitante ou configuração não resolvível bloqueiam o corte. O teste
de driver executou a resolução do Compose real em fixture; junto aos testes de
layout, snapshot e barreira, passou (6 testes, 56 asserções), e o typecheck do pacote
passou. A inspeção somente leitura do Compose efetivo constatou que ele ainda
não define a variável de barreira; nenhuma alteração foi feita na instalação.
Essa validação não prova que todos os processos externos ao Compose participam,
nem que a imagem em execução usa a variável. Permanecem o lifecycle host real,
a integração de autorização/controller e as provas de sessões entre processos.
Os testes de admissão V2 e do adapter entre host e container passaram também
(4 testes, 16 asserções), sem constituir a fixture completa de sessão real
entre namespaces.

Continuação: `UpdateHostSystemd.Restore` implementa a sequência de restauração
para uma unit de usuário definida pelo host: recusa alvo divergente ou a própria
unit do controller, para e verifica a unit, executa a restauração, recarrega o
systemd e inicia novamente a mesma unit. Falha durante a restauração não
reinicia a unit. Uma fixture opt-in com unit transitória real comprovou parada
antes do callback e que falha mantém a unit parada (2 testes, 6 asserções).
Uma tentativa anterior de testar o ciclo de sucesso falhou no restart após
`daemon-reload`, pois a unit transitória não permaneceu carregada; portanto o
reinício de uma unit versionada ainda não foi comprovado. Não foi instalada
unit nem modificado o deployment em operação.

Um teste em processos separados submeteu pedido assinado ao transporte,
reiniciou o controller com a chave pública, verificou que ele aguarda um lease
em outro processo, recusou pedido concorrente e concluiu após liberar o lease
(1 teste, 10 asserções). O efeito de troca nessa prova é simulado; não equivale
à integração completa de emissor de sessão, systemd/Compose e sessão real.

Continuação: a bridge decodifica os códigos de erro específicos de deployment;
um teste com socket real verificou que `deployment-denied` chega ao cliente.
Foi adicionada autoridade Ed25519 separada para deployment, com descritor
vinculado ao PID, remoção das variáveis de ambiente e inicialização no servidor.
O teste em subprocesso validou assinatura, ação e rejeição de PID obsoleto.
Essa autoridade ainda não está conectada à autorização de uma sessão, ao
provisionamento de chave nem ao controller executável; não habilita atualização.
O driver real de troca Compose e a fixture de sessão com rollback permanecem
pendentes. Nenhuma operação de deployment foi executada.

Continuação: foram ligados ao runtime de sessão `deployment_submit` e
`deployment_status` (status/reconciliação). O servidor deriva sessão e ID do
histórico durável da chamada, confere o payload, exige decisão de política por
ação e recurso e recusa schedules; status e reconciliação só localizam chamadas
da mesma sessão. A prova com executor e socket reais cobriu submissão assinada,
consulta, sessão diferente, chamada não persistida, payload divergente e
política negada. Os testes de sessão e autoridade passaram (2 testes,
11 asserções), assim como typecheck OpenCode. Isso ainda não provisiona a chave
ou inicia o controller; a fixture usa identidade de sessão fornecida pelo
teste, e não prova o término da sessão real nem rollback Compose.

Continuação: `DeploymentKey.provision` cria um novo par Ed25519 somente em
diretório host privado, recusa sobrescrita e sincroniza os arquivos; o novo
launcher entrega a chave privada por descritor para um processo servidor
local. `UpdateControllerRunner.create` lê a chave pública host-owned e procura
o pedido ativo no ledger antes de executar o controller; a prova em processos
separados passou a usar esse runner. Ainda falta um entrypoint independente,
o provisionamento no launcher OCI e a configuração host completa.

`UpdateHostCompose.Switch` verifica os artefatos e a configuração, limita a
troca aos serviços nomeados pelo host, exige a imagem anterior observada no
arquivo Compose, prepara uma atualização somente da imagem e a aplica após a
parada da unit, recusando alteração concorrente. `UpdateHostDriver.compose`
liga troca e restauração ao mesmo lifecycle. Fixture opt-in com Engine real,
duas imagens próprias e unit transitória confirmou a troca do arquivo e a
integridade do snapshot anterior; como a unit transitória desaparece após
`daemon-reload`, a fixture termina com erro de reinício esperado. Observação
real de saúde, controller executável e prova de rollback integrado permanecem
pendentes. Nenhum serviço ou arquivo do deployment efetivo foi alterado.

**Registro adicional — 2026-11-10:** Continuação P6.3: o executor host agora habilita deployment somente quando ledger, chave pública e unit do controller estão configurados em conjunto; configuração parcial falha no startup. A chave é aberta sem seguir symlink, validada como Ed25519, regular, do owner e não gravável por grupo/outros. Após validar e persistir o pedido assinado, a bridge sinaliza apenas `systemctl --user start <unit>` com nome validado; nenhum efeito de troca ocorre no executor. `bun typecheck` e fixtures focadas de bridge/controller/key passaram (4 testes, 31 asserções); em OpenCode, typecheck e fixtures de sessão/admissão passaram (6 testes, 20 asserções). P6.0–P6.2 continuam parciais; ainda não existe bootstrap de driver/controller executável configurado, provisionamento operacional no launcher, confirmação de todos os processos do deployment, nem prova integrada de corridas/restart e sessão real. Sem instalação ou alteração do deployment real.

**Registro adicional — 2026-11-10:** Continuação P6.0–P6.3: criado o entrypoint independente `update-controller-main.ts` e o bootstrap `UpdateHostRuntime`, que valida config host-owned privada, compõe preflight/snapshot/barreira/Compose/systemd e mantém o controller em reconciliação até terminal ou recuperação manual. A observação consulta IDs imutáveis e health dos containers de todos os serviços de release; `update-previous-main.ts` e `UpdateHostPrevious.capture` resolvem a release ativa a partir dos artefatos host-owned, exigem os containers saudáveis com a mesma imagem e retêm essa imagem antes de devolver a identidade anterior. O launcher de autoridade ganhou `--key-directory`: cria um par Ed25519 exclusivo com modo 0600 no primeiro uso, valida propriedade e correspondência em usos posteriores e entrega a chave privada somente por descritor. A fixture autorizada foi ampliada para manter o controller vivo enquanto aguarda o lease e terminar após liberação; outra fixture comprova corrida de admissão/barreira entre processos. Verificações: typechecks MCP Docker e OpenCode passaram; 8 testes/49 asserções do pacote MCP, 5 testes/25 asserções de barreira/controller e 9 testes/30 asserções OpenCode passaram; prova Docker host/container passou (1 teste/4 asserções). `positronic-fork.py catalog`, `verify` e `bun run check:arch` passaram. P6.0–P6.3 permanecem parciais até a unit versionada e a fixture integrada com sessão real, Compose/systemd durável, troca saudável e rollback; nenhum deployment foi instalado ou alterado.

**Registro adicional — 2026-11-10:** A fixture integrada com Engine e systemd temporário agora submete pedido assinado, instala a barreira, troca o Compose, detecta candidata sem health e restaura snapshot, unit, settings e imagem anterior, verificando health e status `rolled-back`. A primeira execução identificou que `starting` era confundido com candidata não saudável e levava à recuperação manual; o observer agora aguarda health até 120 s, recusando imediatamente serviço parado, sem healthcheck ou `unhealthy`. A fixture passou (1 teste/7 asserções); fixture de systemd versionada temporária passou incluindo `systemd-analyze --user verify` (3 testes/9 asserções); captura/retention da release ativa passou com Engine real (1 teste/3 asserções). Isso fecha a prova de rollback do driver, mas ainda não compõe a chamada de uma sessão OpenCode real dentro da mesma fixture nem comprova inventário/config do deployment completo; P6.0–P6.3 seguem parciais e nenhuma unit permanente foi instalada.

**Registro adicional — 2026-11-10:** A fixture foi elevada ao caminho de runtime: `RuntimeAccess.deploymentSubmit` envia a chamada durável pelo socket do executor; o executor acorda com `systemctl --user start --no-block` um controller em processo systemd separado, carregado pelo novo `UpdateHostRuntime`; a fixture retém o lease solicitante, comprova que Compose ainda aponta para a versão anterior, libera o lease e observa a troca/health failure/rollback pelo ledger e status da mesma sessão. Agent e executor estão enumerados no Compose fixture e validam o mesmo bind mount absoluto. A versão controller e a unit alvo temporárias passaram `systemd-analyze --user verify`; o teste integrado passou (1 teste/10 asserções), assim como os testes reais V2 de entrada pendente/restart (3 testes/12 asserções), cross namespace host/container (1 teste/4 asserções), controller/barreira/Engine/systemd (14 testes/71 asserções) e autorização/session runtime OpenCode (10 testes/34 asserções). Typechecks MCP Docker/OpenCode e `verify`/`check:arch` passaram. Build de trabalho isolado em `/tmp/positronic-p6-20261110-final`: tag `positronic:dev-7562926f7850-dirty-6fcaa8d5cef0`, image ID `sha256:c266bfeb3e27f545437fac3904905a04f7f64e1c1e5c1f312fac6c2b2304ab8a`, build record `sha256:58d52ec6928b5c31d2e1d305facd87f0b991351746d3cc8095e9ba655c82947e`, source tree `6fcaa8d5cef0f929f572c64d43613cabaa9b7104599316043cfaf41f0a9be02c`; `verifiedCandidate` e os rótulos OCI concordaram. O build é explicitamente `--allow-dirty`; somente esta atualização documental ocorreu após sua captura, portanto não é candidata limpa aceita. P6.0, P6.2 e P6.3 fechados para as superfícies enumeradas; a resolução/restauração da versão anterior de P6.1 está comprovada, mas P6.1 permanece parcial até build limpo e captura automática da configuração efetiva. A fixture usa ator de runtime com registro de chamada fornecido pelo teste, não uma linha da Session SQLite real; C11/P6.6 permanece aberto. Nenhuma unit permanente ou deployment real foi alterado.

**Fechamento C11/P6 — consolidação final, 2026-11-11:** este registro supersede
os estados provisórios acima para a rodada final. A fixture
`packages/opencode/test/host-deployment-session-rollback.test.ts` executa a
sessão/runner com banco SQLite real, submete a chamada de deployment durável,
observa o controller separado, a barreira, a troca e o rollback; passou com
Engine e units systemd temporárias (1 teste, 40 asserções). A bateria de
failpoints percorreu as 21 fronteiras em duas passagens; a entrada V2
permaneceu pendente dentro do mesmo ciclo e só foi promovida após a barreira
abrir. Recuperação manual e reconciliação da release anterior passaram na
fixture (1 teste, 48 asserções). Testes focados do controller/ledger/barreira
passaram (29 testes, 230 asserções), a instalação em fixture passou (1 teste),
e o pacote `packages/opencode` passou no cenário de rollback integrado
(40 asserções). Essas evidências fecham C11.1–C11.7 e I1–I11 para as
superfícies listadas, não para configuração não enumerada.

A identidade limpa do build final usado na rodada P7 está registrada no plano
pai; builds históricos acima não devem ser confundidos com ela. A unit/helper
continua entregue e verificada, mas a instalação real é P7. No deployment
ativo não havia config host-owned, ledger/chave pública e inventário completo
para o controller; assim nenhuma ativação autônoma é alegada. Nenhuma alteração
de P6 instalou unit ou migrou HOME.
