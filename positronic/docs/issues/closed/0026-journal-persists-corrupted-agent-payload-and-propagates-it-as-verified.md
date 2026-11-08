# Issue 0026 — Journal aceita payload corrompido do agente e o replica para índice e Memory sem sinalizar

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em 2026-11-06** — nota preservada sob revisão explícita e evidência anterior retirada da Memory; o texto original não foi inferido nem reescrito |
| Severidade | Média — conteúdo agent-authored corrompido persiste como registro durável e é reexibido como "verificado" em Memory, sem sinal de adulteração |
| Componentes | [packages/positronic-journal/src/note.ts](../../../../packages/positronic-journal/src/note.ts) (`Note.Content`, validação de conteúdo); [packages/positronic-journal/src/okf.ts](../../../../packages/positronic-journal/src/okf.ts) (`validate`, `safe`); [packages/opencode/src/positronic/memory/access.ts](../../../../packages/opencode/src/positronic/memory/access.ts) (`journalOrigin`, `resolution: "verified"`); [packages/positronic-journal/src/bundle-store.ts](../../../../packages/positronic-journal/src/bundle-store.ts) (`mutate`, `reindex`) |
| Origem | Campanha de smoke test dos MCP servers globais, 2026-11-04, sessão `ses_e56eea770ffe8xFrvZWN0R4M7m`; payload corrompido emitido pela tool `journal_append` |
| Evidência | Nota `20261105-003514-smoke-test-dos-mcp-servers-weather-e-osm-89ef6d88-1b4`, revisão `ac6dd8a1…`; trecho CJK `两条` na linha 37 do `.md` em disco; `WeatherFully` na linha 2 (description); mesma corrupção propagada ao `index.md` e ao nó `observation-54a230269b84d1553a4657fe166fba72a8cd828a82b1f04884544af9a37be2c9` da Memory global, com `origin.resolution: "verified"` |
| Aberto em | 2026-11-04 |
| Relação | [ADR 0023](../../decisions/0023-journal-okf-foundation.md) (fundação do Journal OKF), [ADR 0049](../../decisions/0049-tui-project-indicator.md) (superfícies de UI que exibem notas) |

## TL;DR

O Journal valida a **forma** do conteúdo de uma nota com rigor — tipos, tamanho, formato de data, campos extras — mas não valida o **conteúdo em si**. Um payload agent-authored que carrega caracteres de escrita fora do idioma esperado é aceito, gravado em disco, propagado para o índice derivado e projetado para a Memory global com `origin.resolution: "verified"`.

O efeito é que uma nota corrompida se torna indistinguível de uma nota íntegra para qualquer consumidor downstream. Um agente que recupera essa nota pela Memory recebe o texto adulterado como evidência marcada como verificada, sem nenhum sinal de que algo está errado.

## Diagnóstico

### O que está em disco

Nota `20261105-003514-smoke-test-dos-mcp-servers-weather-e-osm-89ef6d88-1b4`, em
`~/.positronic/journals/global/notes/`, com duas adulterações:

| Local | Texto em disco | Texto esperado |
| --- | --- | --- |
| `description` (linha 2, front-matter YAML) | `WeatherFully funcional.` | `Weather fully funcional.` |
| `body` (linha 37) | `não pelo MCP osm —两条 alternativas: BR-116/…` | `não pelo MCP osm — duas alternativas: BR-116/…` |

O token `两条` (dois ideogramas CJK) substitui `duas`; `WeatherFully` funde duas
palavras. Nenhum dos dois é interpretável no contexto.

A mesma corrupção aparece no índice derivado
(`~/.positronic/journals/global/index.md:153`) e no nó de Memory
`observation-54a230269b84d1553a4657fe166fba72a8cd828a82b1f04884544af9a37be2c9`:

```json
{
  "kind": "observation",
  "source": "global-evidence",
  "metadata": {
    "evidence": [{
      "origin": { "kind": "file", "sessionID": "ses_e56eea770ffe8xFrvZWN0R4M7m",
                  "resolution": "verified" },
      "sourceRevision": "ac6dd8a106f850ee2c6ed638c2be4e1ff58f9a1923773da7c647dadbd315bf29",
      "validity": "valid"
    }]
  }
}
```

O conteúdo recuperado contém `WeatherFully funcional` e `两条`, e o nó se
declara `validity: valid` com origem `resolution: "verified"`.

### A origem está no payload do agente, não na serialização do servidor

Verificado contra o histórico bruto da sessão
(`~/.positronic/runtime/data/opencode/opencode-positronic-oci.db`, tabela
`part`, parte `prt_1a92175f9001SjWMUB7t915OLt`, status `completed`):

- o `input.body` enviado à tool já contém `两条`;
- o `input.description` enviado já contém `WeatherFully`;
- o texto em disco é **idêntico** ao payload enviado (`description in disk` e
  `body in disk` → `True`).

Ou seja: **o Journal não corrompeu nada.** O servidor persistiu fielmente o
que recebeu. A falha é de geração, no lado do agente, e o Journal a absorveu
sem sinal.

Isso delimita a atribuição com precisão: o defeito **não** é de
serialização, de encoding ou de integridade de escrita. É a ausência de uma
barreira de qualidade que detecte payload agent-authored semanticamente
degenerado antes de ele ganhar status de registro durável e verificado.

### Por que a validação atual não pega isso

A validação de conteúdo em [okf.ts](../../../../packages/positronic-journal/src/okf.ts)
é estrutural:

```ts
export function validate(metadata: Metadata): void {
  if (typeof metadata.type !== "string" || !metadata.type.trim()) throw Note.fail("invalid-input", "okf-type")
  for (const field of ["title", "description", "resource"])
    if (metadata[field] !== undefined && typeof metadata[field] !== "string")
      throw Note.fail("invalid-input", "okf-field")
  if (metadata.tags !== undefined && (!Array.isArray(metadata.tags) || !metadata.tags.every((item) => typeof item === "string")))
    throw Note.fail("invalid-input", "okf-tags")
  // …
}
```

`validate` exige que `description` seja string, `tags` um array de strings e
`occurred_at` uma data válida. `两条` e `WeatherFully` **são** strings válidas
nesse sentido. `safe()` rejects surrogates isolados, não mistura de scripts.

O `body` é serializado por
[Okf.serialize](../../../../packages/positronic-journal/src/okf.ts) e nunca passa
por validação semântica. Não há, em nenhum ponto do caminho
`journal_append → mutate → persist → reindex → journalCommit`, uma checagem
capaz de dizer "este texto não faz sentido".

### Por que a Memory propaga como verificada

Em [memory/access.ts:320-329](../../../../packages/opencode/src/positronic/memory/access.ts#L320-L329):

```ts
const journalOrigin = (source: JournalSource.Identity): MemoryEvidence.Origin => ({
  version: 1,
  kind: "file",
  id: source.sourceId,
  ...(source.projectKey ? { projectKey: source.projectKey } : {}),
  ...(source.sessionID ? { sessionID: source.sessionID } : {}),
  resolution: "verified",
})
```

`resolution: "verified"` significa "esta origem é um arquivo autoritativo do
Journal, sincronizado e íntegro" — é uma afirmação sobre **proveniência e
integridade da fonte**, não sobre a qualidade semântica do texto que a fonte
contém. O Journal é a fonte autoritativa; portanto o Journal marca a origem
como verificada.

O problema é que essa semântica não sobrevive à composição: um consumidor
lê `resolution: "verified"` e `validity: "valid"` e conclui que o conteúdo
merece confiança, quando o que está verificado é apenas que a nota veio do
Journal e não foi alterada por terceiros.

### Caminho de reparo hoje

`journal_update` existe e aceita substituir o conteúdo factual com
`expectedRevision` exato — o que permite corrigir a nota. Porém:

- `journal_update` exige `expectedRevision` lido via `journal_read`, mais um
  `requestId` novo de operação `update`;
- a nota corrompida continua indexada e projetada em Memory enquanto não for
  corrigida, e a correção de texto **não** dispara, por si só, a reemissão do
  nó de Memory com o texto restaurado;
- não há detecção que sinalize a nota para revisão: `pendingReview` é
  `false` e `flagForReview` é uma operação explícita de operador, não um
  efeito automático de conteúdo.

Nenhuma correção foi aplicada nesta sessão. A nota permanece como está, e
este registro é a evidência do defeito.

## Impacto

1. **Corrupção silenciosa e indistinguível.** Uma nota com texto degenerado
   tem exatamente o mesmo formato, tamanho e status de uma nota íntegra. Não
   há campo, flag ou marca que indique adulteração.
2. **Propagação para a memória de longo prazo.** A nota é projetada para a
   Memory global e recuperável por qualquer sessão futura via
   `memory_retrieve`. O agente que a recuperar não tem como saber que duas
   palavras foram fundidas e um trecho foi trocado por ideogramas.
3. **Contaminação do índice.** `index.md` carrega a `description` corrompida,
   que é o texto exibido em listagens e no CLI. O primeiro lugar onde um
   operador olha para descobrir a corrupção é também onde ela aparece.
4. **Falsa sensação de verificação.** `origin.resolution: "verified"` e
   `validity: "valid"` comunicam integridade onde a única coisa verificada é
   a proveniência do arquivo.
5. **Custo de auditoria.** Identificar a adulteração exigiu comparar o
   `.md` em disco com o payload histórico da sessão. Sem esse cruzamento, a
   corrupção é indistinguível de texto originalmente malformado — e a
   distinction entre "o agente escreveu isso" e "o Journal corrompeu isso"
   fica ambígua para quem não fez a verificação.

## Remediação aplicada

Nenhuma. Ver a seção "Caminho de reparo hoje" para o procedimento disponível e
seus limites.

## Solução proposta

### Barreira de qualidade no caminho de append

O `journal_append` deve rejeitar, ou ao menos sinalizar, payload
agent-authored com degeneração semântica detectável. Sinais de custo baixo,
sem dependência de dicionário de idioma:

- **token de escrita CJK em corpo ou descrição de nota redigida em português
  ou inglês**, quando nenhum outro token do documento usa esse script;
- **palavra colada com maiúscula no meio** que produz uma forma não
  lexicada (`WeatherFully`), detectável pelas transições
  minúscula→maiúscula→minúscula dentro de uma palavra;
- **razão de caracteres não-ASCII muito acima da mediana do próprio
  documento**, comparada com o registro recente de notas do mesmo target.

O sinal mais simples e mais barato é o **mistura de scripts**: um documento
redigido em português/inglês que introduz um ideograma CJK isolado é, com
praticidade total, degeneração e não escolha de estilo.

### Distinção explícita entre proveniência e qualidade na Memory

A semântica de `origin.resolution` deve continuar significando proveniência —
é a leitura correta. O que falta é a leitura oposta não ser fácil de
inferir: `resolution: "verified"` + `validity: "valid"` não deve ser lido
como "conteúdo correto". Duas opções:

1. nomear o campo de modo que a semântica de proveniência seja explícita no
   próprio nome (`provenance: "verified"`), e reservar `validity` para a
   integridade do registro; ou
2. anexar ao nó de Memory o marcador de qualidade do conteúdo que a origem
   carrega, para que o consumidor downstream possa distinguir.

A opção 1 é mais barata e não altera o grafo. A opção 2 é mais informativa,
mas introduz um novo campo no contrato de evidência.

### Sinalização de revisão para conteúdo degenerado

Quando a barreira detectar degeneração, a nota deve ser marcada para revisão
(`pendingReview`) e o operador notificado, em vez de ser gravada como
`stable` e propagada à Memory sem sinal.

## Critérios de aceitação

- [ ] `journal_append` detecta e rejeita, com mensagem explícita, payload
      agent-authored com token de escrita em script divergente do restante do
      documento.
- [ ] A detecção cobre `body` e `description`, e não produz falso positivo
      sobre texto intencionalmente multilíngue — nesse caso, a nota é
      sinalizada para revisão, não gravada como corrupta.
- [ ] Regressão: payload com um ideograma CJK isolado em corpo em português
      falha na tool, nomeando o campo e o token; payload íntegro grava.
- [ ] A semântica de `origin.resolution` na Memory passa a ser inequívoca
      quanto a proveniência, sem sugerir verificação de conteúdo.
- [ ] Nota adulterada pode ser corrigida por `journal_update` com
      `expectedRevision` exato, e a correção propaga a reindexação do
      `index.md`.
- [ ] Regressão: após `journal_update` que restaure o texto, o `index.md`
      reflete a descrição corrigida.
- [ ] A nota `20261105-003514-smoke-test-dos-mcp-servers-weather-e-osm-89ef6d88-1b4`
      é corrigida ou marcada para revisão, com decisão do operador registrada.
- [ ] `bun test` em `packages/positronic-journal` e
      `packages/positronic-memory-graphify` continua verde.
- [ ] A semântica de Journal não muda: proveniência, verificação,
      idempotência, lifecycle e protection permanecem como estão.

## Comandos de validação

```bash
# Nota corrompida em disco
grep -n '两条\|WeatherFully' \
  ~/.positronic/journals/global/notes/20261105-003514-smoke-test-dos-mcp-servers-weather-e-osm-89ef6d88-1b4.md

# Mesma corrupção no índice derivado
grep -n 'WeatherFully' ~/.positronic/journals/global/index.md

# Nó de Memory correspondente
# -> observation-54a230269b84d1553a4657fe166fba72a8cd828a82b1f04884544af9a37be2c9
#    com origin.resolution = "verified" e validity = "valid"

# Payload original corrompido (histórico bruto da sessão)
python3 - <<'PY'
import json, sqlite3
con = sqlite3.connect("file:/home/bill/.positronic/runtime/data/opencode/opencode-positronic-oci.db?mode=ro", uri=True)
row = con.execute(
    "SELECT data FROM part WHERE id = ?",
    ("prt_1a92175f9001SjWMUB7t915OLt",),
).fetchone()
payload = json.loads(row[0])["state"]["input"]["input"]
print("payload corrompido:", "两条" in payload["body"], "WeatherFully" in payload["description"])
PY

# Estado do Journal
python3 - <<'PY'
import json
d = json.load(open("/home/bill/.positronic/journal-state/global/state.json"))
print("notes:", len(d["notes"]), "operations:", len(d["operations"]))
PY
```

## Riscos

**Baixo a médio.** A barreira de qualidade é heurística; o risco real é
falso positivo, não falso negativo.

| Risco | Mitigação |
| --- | --- |
| Rejeitar nota legitimamente multilíngue | Falhar para *revisão*, não para descarte; o operador decide |
| Falso negativo em degeneração que não introduz script novo | Aceitar cobertura parcial: o sinal é uma barreira, não uma garantia |
| Reindexação mais cara a cada append | O custo é o mesmo já pago em `reindex`; apenas um predicado é acrescentado |
| Mudança de semântica em `origin.resolution` | Preferir renomear o campo a reinterpretá-lo; reinterpretação silenciosa quebraria consumidores |
| Contrato de evidência da Memory afetado | Se a opção 2 for adotada, é mudança de contrato e exige versionamento explícito |

## Referências

- [packages/positronic-journal/src/note.ts](../../../../packages/positronic-journal/src/note.ts) —
  `Note.Content`, `Note.Error` com `reason`/`code`.
- [packages/positronic-journal/src/okf.ts](../../../../packages/positronic-journal/src/okf.ts) —
  `validate` e `safe`: validação estrutural, sem barreira semântica.
- [packages/positronic-journal/src/bundle-store.ts](../../../../packages/positronic-journal/src/bundle-store.ts) —
  `mutate` (append, persistência, `reindex`).
- [packages/opencode/src/positronic/memory/access.ts](../../../../packages/opencode/src/positronic/memory/access.ts) —
  `journalOrigin` com `resolution: "verified"`, `journalCommit`.
- [packages/positronic-memory-graphify/src/evidence.ts](../../../../packages/positronic-memory-graphify/src/evidence.ts) —
  `Origin.resolution`, `Evidence.validity`, semântica de proveniência.
- [packages/opencode/src/tool/journal.ts](../../../../packages/opencode/src/tool/journal.ts) —
  `journal_append` e `journal_update` (superfície de correção).
- [ADR 0023 — Fundação do Journal OKF](../../decisions/0023-journal-okf-foundation.md) —
  contrato de conteúdo e verificação do Journal.

## Histórico

| Data | Evento |
| --- | --- |
| 2026-11-04 | Campanha de smoke test dos MCP servers globais grava a nota `20261105-003514-smoke-test-dos-mcp-servers-weather-e-osm-89ef6d88-1b4` com payload agent-authored corrompido (`WeatherFully`, `两条`). |
| 2026-11-04 | O Journal persiste o payload sem alteração e o propaga para `index.md` e para a Memory global, onde o nó recebe `origin.resolution: "verified"` e `validity: "valid"`. |
| 2026-11-04 | Corrupção detectada por inspeção do `.md` em disco; a nota é referenciada como suspeita na resposta ao operador. |
| 2026-11-04 | Atribuição fechada por cruzamento com o histórico bruto da sessão: o payload já continha a corrupção antes do envio; o servidor não alterou o conteúdo. |
| 2026-11-04 | Issue aberta com o diagnóstico, o impacto da propagação para Memory e a proposta de barreira de qualidade mais semântica explícita de proveniência. |

## Política de resolução em execução — 2026-11-05

Bill autorizou executar o plano de remediação 0026–0028. Para conciliar os
critérios históricos de rejeição e sinalização: Unicode/estrutura inválidos
continuam rejeitados; mistura de scripts ambígua é persistida com revisão
pendente e excluída da Memory. Não se rejeita um idioma nem se afirma que uma
heurística verifica fatos. Código, URLs e citações reconhecidas são excluídos
da regra limitada. `resolution=verified` conserva o significado de origem
resolvida, explicado nas superfícies, sem alterar IDs. O fechamento ainda
depende da qualificação e do tratamento da nota real, registrados no
[plano arquivado](../../plans/closed/POSITRONIC_ISSUES_0026_0028_REMEDIATION_PLAN.md).

## Resolução — 2026-11-06

A regra `journal-quality-v1` sinaliza a suspeita sem afirmar corrupção nem
rejeitar conteúdo por idioma. No runtime implantado, a nota
`20261105-003514-smoke-test-dos-mcp-servers-weather-e-osm-89ef6d88-1b4` foi
marcada pelo operador como `unsupported`, com revisão
`93d579718bbe01cc2e6ed638c2be4e1ff58f9a1923773da7c647dadbd315bf29` e
`pendingReview=true`. O conteúdo original permaneceu intacto. A projeção
Memory da revisão atual ficou `ineligible`, e o outbox registrou a fonte da
revisão anterior como `suppressed` e retraída. Assim, os trechos não continuam
ativos como evidência de Memory apresentada como origem resolvida. A revisão
do conteúdo e eventual correção permanecem explícitas para o operador; nenhum
significado foi adivinhado.

A implantação usada nesta verificação passou health e manteve os seis MCPs
ativados prontos. A execução completa e as evidências estão no
[plano de remediação](../../plans/closed/POSITRONIC_ISSUES_0026_0028_REMEDIATION_PLAN.md).
