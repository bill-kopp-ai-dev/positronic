# Issue 0027 — `journal_append` devolve erro opaco e um `requestId` transcrito errado custa 13 chamadas

| Campo | Valor |
| --- | --- |
| Status | **Fechada em 2026-11-08** — correção e prova operacional V2 confirmadas; ver registro final abaixo |
| Severidade | Média — nenhuma escrita indevida ocorreu e o estado ficou íntegro, mas o diagnóstico exigiu ler código-fonte e cruzar histórico bruto da sessão |
| Componentes | [packages/opencode/src/tool/journal.ts](../../../../packages/opencode/src/tool/journal.ts) (`JournalAppendTool`, `Effect.orDie` sobre a falha); [packages/opencode/src/positronic/journal/tool-contracts.ts](../../../../packages/opencode/src/positronic/journal/tool-contracts.ts) (`Append`); [packages/positronic-journal/src/note.ts](../../../../packages/positronic-journal/src/note.ts) (`Note.Append`, `Note.Content`, `Note.Error`); [packages/positronic-journal/src/bundle-store.ts](../../../../packages/positronic-journal/src/bundle-store.ts) (`validateRequest`, `mutate`) |
| Origem | Campanha de smoke test dos MCP servers globais, 2026-11-04, sessão `ses_e56eea770ffe8xFrvZWN0R4M7m` |
| Evidência | 13 chamadas `journal_append` inválidas: 11 com `SchemaError(Unexpected key ...)`, 2 com `JournalNoteError` sem `reason`/`code`. Causa das 2 últimas: nonce do `requestId` com **um caractere divergente** do emitido (`4c9d` vs `4c7d`) |
| Aberto em | 2026-11-04 |
| Relação | [0026](./0026-journal-persists-corrupted-agent-payload-and-propagates-it-as-verified.md) (payload suspeito sob revisão), [ADR 0023](../../decisions/0023-journal-okf-foundation.md) (fundação do Journal OKF) |

## TL;DR

Duas falhas de superfície se combinam.

**A. O erro do servidor chega ao agente sem `reason` nem `code`.** Uma rejeição
do Journal — por exemplo, um `requestId` com assinatura inválida — chega como a
tag crua `JournalNoteError`. O agente não tem como distinguir "assinatura
inválida" de "sem permissão" de "conflito" de "journal cheio". O `reason` e o
`code` **existem** no tipo de erro do servidor e são perdidos na fronteira.

**B. O `requestId` é um token assinado longo, e a tool não tem como detectar
que ele foi transcrito errado.** O handle tem 224 caracteres; um único
caractere divergente em um deles invalida a assinatura HMAC e produz
`invalid-input` / `request-id` — que só chega ao agente como `JournalNoteError`.
O agente, sem o `code`, não tem como saber que o problema é o próprio token que
acabou de receber, e não o conteúdo da nota.

O efeito combinado: **13 chamadas inválidas** antes de gravar uma nota que
cabia em uma. E, no caso das 2 últimas, o defeito real era um erro de
transcrição de um único caractere — invisível para o agente.

## Diagnóstico

### A evidência, obtida do histórico bruto da sessão

Cruzando o histórico bruto (`~/.positronic/runtime/data/opencode/opencode-positronic-oci.db`,
tabela `part`) com o segredo do servidor
(`~/.positronic/journal-state/requests.key`), cada chamada `journal_append`
da sessão pode ser classificada com precisão:

| # | Erro observado | `chaves_extras` no topo | HMAC do `requestId` | Causa real |
| --- | --- | --- | --- | --- |
| 1–10 | `SchemaError(Unexpected key ... at ["body"])` | `body`, `description`, `occurred_at`, `status`, `tags`, `title`, `type` | válido | payload no formato errado |
| 11 | `SchemaError` idem | idem | **inválido** | formato errado **e** token corrompido |
| 12–13 | `JournalNoteError` (sem `reason`/`code`) | — | **inválido** | **token corrompido** |
| 14 | sucesso | — | válido | nota gravada |

A divergência do token é de **um caractere**, no nonce do payload:

```
emitido:  ...ImVjMTRjZjFjLWQxZTQtNGM3ZC1hZmRiLTdhNzBmODE2OTM5NiJ9   nonce=ec14cf1c-...-4c7d-afdb-...
enviado:  ...ImVjMTRjZjFjLWQxZTQtNGM5ZC1hZmRiLTdhNzBmODE2OTM5NiJ9   nonce=ec14cf1c-...-4c9d-afdb-...
                                                                                     ^^^^^
```

Como a assinatura HMAC cobre o payload inteiro, um caractere trocado no nonce
invalida a assinatura. O `requestId` foi emitido corretamente pelo servidor
(`journal_request` devolveu-o íntegro, e o mesmo valor está no histórico) e
**transcrevido** na chamada seguinte.

A reprodução contra uma cópia isolada do estado real do Journal
(`/tmp/jhome`, com o `requests.key` copiado) confirma o `reason` e o `code`
que o servidor produz:

```
payload A (com occurred_at): OK committed=true
payload B (mesmo handle, corpo diferente): FALHOU reason=conflict code=idempotency-conflict
```

e, com o token de um caractere corrompido:

```
A: FALHOU reason=invalid-input code=request-id
```

`reason=invalid-input` + `code=request-id` é exatamente o que o agente
**não** viu: recebeu `JournalNoteError` e ficou sem saber que o problema era o
próprio token.

### Por que A acontece: `reason` e `code` existem e são descartados

O tipo de erro do servidor carrega a informação:

```ts
export class Error extends Schema.TaggedErrorClass<Error>()("JournalNoteError", {
  reason: Schema.Literals(["invalid-input", "forbidden", "not-found", "conflict", "payload-too-large", "journal-full", "io", "corrupt", "legacy-journal", "disabled"]),
  code: Schema.String,
}) {}
```

E o servidor sabe exatamente qual caso ocorreu:

```ts
// bundle-store.ts — validateRequest
if (signature.length !== supplied.length || !timingSafeEqual(signature, supplied))
  throw Note.fail("invalid-input", "request-id")
```

A camada HTTP (`JournalErrors`) e a CLI expõem `reason` e `code`. A tool
`journal_append` não expõe: o caminho legado em
[journal.ts](../../../../packages/opencode/src/tool/journal.ts) usa
`Effect.orDie`, que converte a falha em defeito e chega ao agente apenas como
a tag da classe, sem os campos.

O `code` já distingue causas concretas e acionáveis: `request-id`,
`idempotency-conflict`, `request-expired`, `journal-busy`, `note-collision`,
`request-owner`, `journal-date`. Sem ele, o agente só tem um erro binário.

### Por que B acontece: o `requestId` é opaco e não há verificação

O handle é `payload_b64url + "." + hmac_b64url`, com 224 caracteres. O
payload é JSON com `key`, `principal`, `at` e `nonce`; a assinatura cobre
todos eles.

- O servidor valida a assinatura em
  [bundle-store.ts:578](../../../../packages/positronic-journal/src/bundle-store.ts#L578)
  e rejeita com `invalid-input` / `request-id` se não bater.
- Não existe verificação de integridade **antes** do envio: nem a tool, nem
  o agente, nem um preflight que detecte "esse token não é o que eu recebi".
- A description da tool pede um `requestId` "obtained from
  `journal_request`", sem advertir que é um token assinado que não pode ser
  reescrito à mão.

Uma falha de transcrição de um caractere é indistinguível, do ponto de vista
do agente, de um problema de conteúdo, de permissão ou de estado.

### Reprodução local do `idempotency-conflict` (achado adjacente)

Ao reusar o mesmo handle com payloads diferentes, o servidor responde
`conflict` / `idempotency-conflict`. O `journaling-workflow` documenta que o
mesmo `requestId` deve ser **reutilizado** após timeout, e a skill do repo
proíbe "append it again under a new requestId" — mas não deixa explícito que
**o mesmo handle não aceita payload diferente**. Como o `reason` não chega ao
agente, um agente que reusa o handle para corrigir o corpo recebe
`JournalNoteError` e não sabe que o problema é o handle.

## Impacto

1. **Diagnóstico exige engenharia reversa.** Para distinguir as causas, foi
   necessário ler `tool-contracts.ts`, `note.ts`, `bundle-store.ts` e
   `okf.ts`, e depois cruzar o histórico bruto da sessão com o segredo HMAC do
   servidor. Um agente sem essa leitura não tem como sair do impasse.
2. **Erro de transcrição é invisível e ocupa a campanha.** 2 das 13 chamadas
   falharam por causa de **um caractere** em um token de 224. Nenhum sinal
   apontava para o token.
3. **Custo desproporcional.** 13 chamadas inválidas para gravar uma nota.
   O Journal é o mecanismo de continuidade do agente; desperdiçá-lo em
   auto-diagnóstico degrada o registro de decisões.
4. **A description da tool não descreve a superfície real.** Ela sugere um
   payload plano (`title`, `body`, … no nível da chamada), enquanto o schema
   exige que tudo isso vá em `input`. A leitura natural da instrução leva ao
   erro, e o servidor responde `SchemaError` nomeando a chave — o que é útil,
   mas só depois de a tentativa ter sido feita.
5. **O estado permaneceu íntegro.** Verificação: 150 notas em `state.json` e
   150 arquivos `.md` no bundle, sem órfãos em nenhuma direção; nenhuma nota
   duplicada; a tentativa com `idempotency-conflict` não gravou nada.

## Remediação no código

A campanha original terminou sem correção de código: a nota foi gravada na
chamada 14 com um handle novo, e o `requestId` corrompido não foi reutilizado.
Depois, a correção foi implementada no checkout e passou regressões locais,
conforme a seção P1 do [plano de remediação](../../plans/closed/POSITRONIC_ISSUES_0026_0028_REMEDIATION_PLAN.md).

- As tools do Journal formatam rejeições conhecidas como
  `Journal: <reason> (<code>)`, com orientação segura; detalhes inesperados usam uma mensagem
  genérica. O formatter limita os códigos expostos e não inclui payload,
  token ou diagnóstico privado.
- A descrição de `journal_append` documenta o envelope `input`, a cópia literal
  do handle assinado e a reconciliação antes de retry.
- A skill de workflow documenta que retry exige o mesmo payload e que um
  handle não pode ser reutilizado para uma intenção diferente.
- Testes locais cobrem códigos discrimináveis, sanitização, conflito e
  ausência de escrita indevida.

## Pendência de fechamento

A tentativa de observar a falha numa resposta real de modelo no runtime V2
implantado não concluiu: naquele momento não havia modelo disponível em
`/api/model` nem conexão V2 ativa. Nenhuma ferramenta foi chamada nessa sessão
controlada e nenhum Journal foi escrito. O teste de regressão local não
substitui essa observação operacional; por isso a issue permanece aberta.

### Expor `reason` e `code` na superfície de erro da tool — implementado

O erro entregue ao agente deve incluir o par, por exemplo
`Journal: invalid-input (request-id)`. O `code` já distingue causas
concretas no servidor; a informação existe e basta não descartá-la na fronteira.

Critérios a preservar: a mensagem não deve vazar o corpo da nota, o título,
o valor do token nem segredos de ambiente. `reason` e `code` são
classificações fechadas e strings de diagnóstico do servidor, não conteúdo.
O token, em particular, **não** deve ser ecoado no erro.

### Tornar detectável o token corrompido

Opções, em ordem de custo:

1. **Preflight de handle.** Uma tool de leitura (`journal_operation` já
   aceita `requestId`) que confirme o handle antes do append, devolvendo um
   resultado inequívoco. Custo: uma chamada extra por campanha.
2. **Verificação local de auto-consistência.** Como o payload é JSON
   base64url, a tool pode decodificá-lo e reexibi-lo de forma canônica
   (por exemplo, `at` e `nonce`), de modo que o agente **veja** o token que
   vai enviar e compare com o que recebeu.
3. **Envelope estruturado.** Devolver o handle como objeto `{ payload, signature }`
   em vez de string opaca, para que a transcrição seja separada da
   concatenação e o erro aponte o campo. Muda o contrato da tool.

A opção 2 é a mais barata e ataca a causa raiz: o agente não precisa adivinhar
o que mudou, ele vê.

### Corrigir a description da tool — implementado

A description de `journal_append` deve declarar que o conteúdo
(`type`, `title`, `description`, `tags`, `status`, `occurred_at`, `body`) vai
em `input`, que `target`, `requestId` e `ifAbsent` são os únicos campos de
nível superior, e que o `requestId` é um token assinado a ser copiado
verbatim.

### Registrar a restrição de idempotência na skill — implementado

O `journaling-workflow` deve stating que o mesmo handle não aceita payload
diferente, e que a resposta `conflict` / `idempotency-conflict` indica
exatamente isso.

## Critérios de aceitação

- [ ] Uma rejeição do servidor chega ao agente com `reason` e `code`
      discrimináveis, em vez de `JournalNoteError` genérico.
- [ ] `reason=invalid-input` com `code=request-id` é reproduzível quando o
      `requestId` é adulterado em um caractere, e é distinguível de
      `conflict` / `idempotency-conflict`, `forbidden` e `journal-full`.
- [ ] A mensagem de erro não inclui corpo, título, `requestId` completo nem
      valores de ambiente; teste explícito de ausência.
- [ ] A description de `journal_append` declara que o conteúdo vai em `input`
      e que o `requestId` é um token assinado a ser copiado verbatim.
- [ ] A skill `journaling-workflow` declara que o mesmo handle não aceita
      payload diferente.
- [ ] Regressão: append com token adulterado falha com `code=request-id`
      identificável; append com handle e payload novos grava.
- [ ] `bun test` em `packages/opencode` e `packages/positronic-journal`
      continua verde.
- [ ] A semântica de Journal não muda: idempotência, proveniência,
      verificação, lifecycle e protection permanecem como estão.

## Comandos de validação

```bash
# Reprodução do token adulterado (1 caractere) contra uma cópia isolada
cp -a ~/.positronic/journal-state /tmp/jhome/
cp -a ~/.positronic/journals /tmp/jhome/
cp -a ~/.positronic/journal-state/requests.key /tmp/jhome/journal-state/

# Estado do Journal após a campanha
python3 - <<'PY'
import json
d = json.load(open("/home/bill/.positronic/journal-state/global/state.json"))
print("notes:", len(d["notes"]), "operations:", len(d["operations"]))
PY

# Classificação das chamadas da campanha (histórico bruto da sessão)
# -> journal_append: 11 SchemaError, 2 JournalNoteError, 1 sucesso
# -> as 2 JournalNoteError têm HMAC inválido do requestId
```

## Riscos

**Baixo.** A mudança é restrita à formatação da mensagem de erro e à
description da tool. Não altera contrato de conteúdo, semântica de
idempotência, proveniência nem verificação.

| Risco | Mitigação |
| --- | --- |
| Vazamento do token ou do conteúdo pelo erro | Restringir a mensagem a `reason`/`code`; teste explícito de ausência |
| Reuso do handle com payload diferente passa a parecer erro do usuário | `idempotency-conflict` é específico e acionável; a skill deve declarar a restrição |
| Exposição de `code` revela detalhes internos do servidor | Os `code` já são classificações fechadas e não contêm payload nem segredo; revisar a lista antes de expor |

## Referências

- [packages/opencode/src/tool/journal.ts](../../../../packages/opencode/src/tool/journal.ts) —
  `JournalAppendTool`, `Effect.orDie` que converte a falha em tag genérica.
- [packages/opencode/src/positronic/journal/tool-contracts.ts](../../../../packages/opencode/src/positronic/journal/tool-contracts.ts) —
  `Append` da tool e `onExcessProperty: "error"`.
- [packages/positronic-journal/src/note.ts](../../../../packages/positronic-journal/src/note.ts) —
  `Note.Append`, `Note.Content`, `Note.Error` com `reason` e `code`.
- [packages/positronic-journal/src/bundle-store.ts](../../../../packages/positronic-journal/src/bundle-store.ts) —
  `validateRequest` (verificação HMAC e `request-id`), `mutate`
  (idempotência e `idempotency-conflict`).
- [packages/opencode/src/positronic/journal/access.ts](../../../../packages/opencode/src/positronic/journal/access.ts) —
  `context`, `principal`, o gate de papel e a exposição de `reason`/`code` na
  camada HTTP.
- [ADR 0023 — Fundação do Journal OKF](../../decisions/0023-journal-okf-foundation.md) —
  contrato de conteúdo e verificação do Journal.

## Histórico

| Data | Evento |
| --- | --- |
| 2026-11-04 | Campanha de smoke test dos MCP servers globais: a gravação da nota de resultado falha 13 vezes com dois erros de superfície distintos, ambos opacos ao agente. |
| 2026-11-04 | 11 falhas por payload com chaves extras no nível superior, rejeitado pelo schema da tool com `SchemaError` nomeando a chave culpada. |
| 2026-11-04 | 2 falhas por `requestId` com assinatura inválida, que chegam ao agente apenas como `JournalNoteError`. |
| 2026-11-04 | Diagnóstico por cruzamento do histórico bruto da sessão com o segredo HMAC do servidor: um caractere divergente no nonce do token (`4c9d` vs `4c7d`) invalida a assinatura. Reproduzido localmente contra cópia isolada do estado: `reason=invalid-input`, `code=request-id`. |
| 2026-11-04 | Verificação de integridade: 150 notas e 150 arquivos `.md`, sem órfãos; nenhuma nota duplicada. |
| 2026-11-04 | Issue aberta com a proposta de expor `reason`/`code`, tornar o token corrompido detectável e corrigir a description da tool. |

## Execução parcial — 2026-11-06

Tools Journal V1/V2 agora formatam falhas conhecidas com códigos permitidos
e orientação de retry, sem ecoar token ou conteúdo. Envelope, handle assinado,
idempotência e skill foram esclarecidos. Regressões de tool cobrem token
inválido, conflito, sanitização e comportamento de retry; os testes relevantes
e typecheck passaram. Evidências e comandos estão no
[plano 0026–0028](../../plans/closed/POSITRONIC_ISSUES_0026_0028_REMEDIATION_PLAN.md).

O runtime OCI atual está saudável, mas `/api/model` não lista modelos e a
integração MiniMax tem zero conexões V2. A sessão controlada não executou
ferramentas nem escreveu no Journal. Credenciais legadas não foram migradas
automaticamente para V2. Assim, a regressão em código está entregue; o item
de aceitação que exige observar uma rejeição real numa resposta de modelo
segue aberto até existir conexão V2 autorizada.

Bill confirmou posteriormente que testou a nova imagem do agente Positronic,
que executou comandos Docker e concluiu as refatorações previstas. Isso
confirma o caminho de manutenção da issue 0028, mas não registra a rejeição
específica de `requestId` inválido numa resposta do modelo V2; por isso esta
issue permanece aberta até essa observação direcionada.

## Encerramento — 2026-11-08

A prova na sessão V2 implantada `ses_e44454b53ffeZbAe7oAkoRF6Wk`
confirmou que um token com um caractere da assinatura alterado produz
`invalid-input (request-id)`, sem eco do token e sem append confirmado; o
modelo relatou a rejeição. A origem do token era outra sessão, portanto a
prova verifica a assinatura inválida, não a portabilidade de handles.
Uma prova com modelo real em HOME isolado da mesma imagem confirmou também a
alteração de um caractere de handle emitido na própria sessão e zero notas.
A evidência, os testes e o incidente da tentativa anterior estão no
[plano arquivado](../../plans/closed/POSITRONIC_ISSUES_0026_0028_REMEDIATION_PLAN.md#13-revalidação-e-incidente-de-prova--2026-11-08); a
nota sintética da tentativa anterior foi preservada para revisão e sua projeção retraída. Os checklists anteriores são históricos; as suítes completas dos packages não foram executadas nesta revalidação.
