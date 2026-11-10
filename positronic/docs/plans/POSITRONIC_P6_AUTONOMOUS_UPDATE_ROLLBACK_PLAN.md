# Plano — P6: Atualização autônoma com rollback

| Campo              | Valor                                                                                                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status             | Em execução parcial — contratos e fundações locais iniciados; P6/C11 incompleta                                                                                          |
| Data               | 2026-11-11                                                                                                                                                             |
| Última atualização | 2026-11-10 — revisão contra o código; datas anteriores do histórico mantidas como registradas                                                                           |
| Owner e decisor    | Bill Kopp                                                                                                                                                              |
| Decisão vigente    | [ADR 0055](../decisions/0055-trusted-host-docker-access.md)                                                                                                            |
| Plano pai          | [POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md](./POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md) §5 "P6", §7 C11, §8                                       |
| Registro técnico   | Este documento; o plano pai recebe o registro cronológico final de execução                                                                                          |
| Escopo desta rodada | Revisão documental do plano contra o código; sem alteração de runtime, deployment, instalação de unit ou troca de imagem.                                                   |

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
- P6 não é declarada concluída por este documento. O critério C11 continua
  aberto até a prova integrada existir.

### 1.2. Precedência

A [ADR 0055](../decisions/0055-trusted-host-docker-access.md) é a decisão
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
| P6.0 | Parcial, não congelado | Request, status com histórico, claims e prova de autorização persistida; faltam contratos de lease e integração ao runtime |
| P6.1 | Parcial | Build canônico gera manifesto vinculado ao build record e imagem; verificador de candidata e fixtures locais; falta build real e resolução/retenção da release anterior |
| P6.2 | Parcial | Barreira configurável ligada às admissões e runners V1/V2; confirmação conservadora pela ausência de leases; faltam integração ao controller host e provas de corridas/restart completas |
| P6.3 | Parcial | Operações tipadas opcionais na bridge e claim verificado por operação, com teste de socket; faltam provisionamento, emissor na sessão e integração ao controller independente |
| P6.4–P6.7 | Não iniciados | Sem driver/controller host, unit/helper, fixture integrada ou runbook executável |

Nenhum incremento está concluído. A suíte de `packages/positronic-mcp-docker`
passou com 140 testes e 1 skip; os typechecks de `packages/positronic-mcp-docker`
e `packages/core` passaram. O histórico em §13 registra `catalog`, `verify` e
`check:arch` como aprovados para aquele delta; esta revisão não os repetiu.
Smoke integrado de P6 permanece pendente.

Quando `POSITRONIC_UPDATE_BARRIER_DIR` aponta para o diretório absoluto comum,
o grafo de `opencode` usa o adapter de `flock`; sem essa configuração, continua
permissivo. O controller abstrato exige confirmação e a barreira pode
confirmar conservadoramente a ausência de todos os leases, mas ainda falta
ligá-la ao driver host e demonstrar que todos os processos do deployment usam
o mesmo diretório. Isso não constitui evidência de C11.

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

O estado `switching` persistido já registra intenção de troca no núcleo atual,
mas o intent log separado ainda não é usado pelo controller. P6.0 deve definir
qual registro é autoridade para cada efeito e como estado e intenção são
conciliados após crash; não presumir atomicidade entre arquivos separados.
Leitura de intenções deve falhar fechada para erro de acesso ou registro
corrompido, distinguindo arquivo ausente legítimo de falha. Incluir criação,
durabilidade, concorrência e recuperação de registro parcial no contrato.
Observação desconhecida durante `switching`, `verifying` ou rollback nunca
deve disparar outro efeito: manter a barreira e exigir recuperação manual.

### 5.5. Release e artefatos

O schema inicial no código transporta apenas identidades; paths são resolvidos
pela configuração host-owned. Shape atual, ainda a congelar em P6.0:

```ts
Request = {
  id: ID,                   // ID durável do pedido
  sessionID: ID,            // sessão solicitante
  target: "agent" | "executor",
  candidate: {
    imageId: Digest,        // image ID imutável
    buildRecord: Digest,    // hash do build-record.json
    version: string,        // versão embutida na imagem
  },
  previous: {
    release: Digest,        // identidade da release anterior
    config: Digest,         // hash da config anterior
  },
}
```

O digest e o claim assinado da autorização aceita são metadados do ledger, não
campos do request. A bridge parcial valida claims separados para status e
reconciliação e vincula sessão, pedido, alvo e payload. Falta definir e
conectar a resolução host-owned dos digests para manifests, build record,
imagem e configuração anteriores, verificação de integridade e retenção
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

P7 instala essa unit, liga-a ao mecanismo de disparo e executa o corte real.
Nenhuma unit do deployment atual (`positronic-docker.service`,
`positronic-docker-executor.service`,
`positronic-broker-native.service`) é alterada, parada ou desabilitada em P6.

## 6. Incrementos

| # | Incremento | Entregável | Prova | Estado |
| --- | --- | --- | --- | --- |
| P6.0 | Congelar contratos | Schemas e contratos de posse do lease, liberação da solicitante, intenções, pedido, status, artefatos, transporte e autorização; ADR se necessária | typecheck + testes de schema e falhas de contrato | Parcial; schemas iniciais, contratos e transporte ainda incompletos |
| P6.1 | Build/release canônico | Build record e manifesto de release; identidade do candidato e da release anterior | build em diretório isolado, registro de artefato | Parcial; manifesto e validação em fixture, falta build real e release anterior |
| P6.2 | Barreira integrada V1/V2 | Admissões, retomadas e efeitos protegidos; ownership e liberação segura de leases e solicitante | testes unitários em `packages/core` e `packages/opencode` | Parcial; integração configurável e fixtures locais, faltam prova de deployment, corridas/restart e ligação ao driver |
| P6.3 | Transporte e autorização | Grupo `deployment-*` na bridge, schemas e claims Ed25519 de deployment | testes de bridge + rejeição de claim inválido/expirado | Parcial; bridge opcional e prova persistida testadas; faltam provisionamento e integração da sessão/controller |
| P6.4 | Controller e driver host | Driver systemd/Compose/Engine e controller executável | testes com unit temporária e Engine de fixture | Não iniciado |
| P6.5 | Unit/helper versionada | Unit, instalador e config schema, **sem instalação** | `systemd-analyze --user verify` e render de unit | Não iniciado |
| P6.6 | Fixture integrada | Cenário completo com sessão real, autorização, barreira, troca, saúde e rollback | fixture `positronic/tests/` | Não iniciado |
| P6.7 | Recuperação manual e docs | Runbook de recuperação, ADR/catálogo/docs atualizados | revisão do runbook contra os estados da máquina | Não iniciado |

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

## 9. Recuperação manual e rollback

### 9.1. Quando a recuperação manual é necessária

- `needs-manual-recovery`: observação ambígua do estado real após crash.
- Barreira fechada com pedido ativo e controlador indisponível.
- Falha de liberação da barreira.
- Falha de restauração da release anterior.

### 9.2. Procedimento (a detalhar e ensaiar em P6.7)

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

| Data | Evento |
| --- | --- |
| 2026-11-11 | Plano criado com base na análise do plano pai, ADR 0055, núcleo experimental de P6, pontos de admissão V1/V2, bridge/executor, autorização, deployment efetivo e fixtures. Sem execução, sem alteração de deployment. |
| 2026-11-11 | Execução parcial iniciada após autorização de Bill: schemas iniciais de deployment/autorização, helpers de manifesto, ledger v2 com intent log, fixtures atualizadas e porta de admissão em Core. Primeira execução revelou 11 falhas por fixtures com o request antigo e erros de tipo nos helpers; após correção, `bun test --timeout 30000` em `packages/positronic-mcp-docker` passou (140 pass, 1 skip, 0 fail), e `bun typecheck` passou em `packages/positronic-mcp-docker` e `packages/core`. Revisão final vinculou claims ao session/request do payload e adicionou teste de autorização. `positronic-fork.py catalog`, `positronic-fork.py verify` e `bun run check:arch` passaram; ADR 0055 atualizada. Nenhuma integração de runtime ou operação no deployment real; P6/C11 continua incompleta. |
| 2026-11-10 | Revisão estática a pedido de Bill: corrigidos o mapa de execução e as exigências de leases, liberação da solicitante, intenções, observação ambígua, autorização, artefatos e status; ampliada a matriz de provas. Nenhum teste ou operação de runtime foi executado nesta revisão. O commit `4808d2efb0` registra as fundações em 2026-11-10; as datas 2026-11-11 já presentes no histórico e no cabeçalho são posteriores à data do ambiente e permanecem como registradas até reconciliação com sua origem. |
| 2026-11-10 | Implementação retomada por instrução de Bill: intent log serializado com o ledger, sincronização de arquivo e diretório, validação de propriedade e registros, recusa de intenções duplicadas e leitura fechada em corrupção ou registro parcial; digest de autorização inválido é recusado antes de gravar o ledger. Controller registra intenção antes de troca/restauração; interrupção entre intenção e transição exige recuperação manual, sem repetir efeito; observação desconhecida em `verifying` mantém a exclusão. Em `packages/positronic-mcp-docker`, `bun test --timeout 30000` passou (143 pass, 1 skip de Engine real, 0 fail) e `bun typecheck` passou; catálogo regenerado e `positronic-fork.py verify` e `bun run check:arch` passaram. Isso não concluiu P6.0 nem integrou a barreira, a autorização, o driver ou a fixture. |
| 2026-11-10 | Continuação: claim de submissão validado e gravado atomicamente com o pedido, revalidável na data de aceite após restart; status com transições duráveis; bridge opcional `deployment-submit/status/reconcile` com claims por ação e wake do controller independente, testada em socket de fixture. O controller exige chave para pedidos assinados; falta ligar provisionamento, emissão pela sessão e controller host. `SessionAdmission.acquire` retorna lease individual, sem liberação por ID de sessão que possa liberar outro trabalho; a integração continua pendente. Build canônico gera `release.json` vinculado ao build record e imagem, recusa diretório de evidência não vazio e tem validação local de identidade/integridade. Fixtures de manifesto Python passaram (2 testes), suíte do pacote passou (148 pass, 1 skip de Engine real), typechecks do pacote e Core passaram, catálogo regenerado e `check:arch` passou; não houve build real nem instalação. Barreira integrada, driver, unit, fixture completa e recuperação manual seguem pendentes; C11 não está concluído. |
| 2026-11-10 | Continuação: adapter Effect de `SessionAdmission` para a barreira `flock` em diretório absoluto, com leases independentes e liberação idempotente; fixture confirma que um lease não libera outro e que a barreira recusa novas admissões. O controller agora exige confirmação explícita do driver de que a solicitante parou antes de drenar; fixture mantém um lease real e verifica que não há drain ou troca antes da confirmação. Os testes focados e typechecks dos pacotes afetados passaram. A confirmação ainda não está ligada à autoridade de sessões e o adapter ainda não protege os pontos V1/V2; não considerar esses testes como prova integrada. |
| 2026-11-10 | Integração local da barreira: `SessionV2.prompt` adquire lease antes da persistência e o executor V2 mantém outro durante o drain; prompt pendente permanece no banco quando a barreira impede sua retomada. No V1, prompt, `promptIfIdle`, loop, shell, comando, sumário e trabalhos auxiliares destacados são protegidos; o runner conserva lease até concluir o finalizador de idle, inclusive após interrupção do chamador. `prompt_async` confirma após persistência. O builder do aplicativo seleciona o adapter quando `POSITRONIC_UPDATE_BARRIER_DIR` é configurado; nenhum ambiente ou deployment foi alterado. `requesterReleased` verifica conservadoramente ausência de todos os leases sob a barreira. Fixtures com barreira real cobrem recusa V1/V2, runner ativo, interrupção, finalização e entrada V2 pendente; testes de runner, prompt e SDK/HTTP passaram, assim como typechecks Core, Server e OpenCode. A confirmação ainda precisa ser ligada ao driver host e comprovada entre namespaces e processos; permanecem testes de corrida/restart e a fixture integrada de P6. |

**Próximo passo:** fechar os contratos pendentes de P6.0 e, na ordem de
dependências, implementar os incrementos com as provas aplicáveis. Não
instalar units nem alterar o deployment real em P6.
