# Plano 13 — Diagnóstico e recuperação do registry MCP, e o contrato de colagem da TUI

**Aberto em 2026-11-24.** Plano de execução para encerrar as duas issues que
sobraram abertas depois do ciclo de auditoria de 2026-11-24: a
[0029](../issues/0029-mcp-metadata-version-flag-corrupts-the-registry.md) e a
[0048](../issues/0048-tui-pasted-text-and-project-list-markdown.md). Ao
contrário do ciclo de auditoria, este plano **altera código de produto**: a
0029 precisa de diagnóstico nomeado e de um caminho suportado de recuperação do
registry de MCPs gerenciados, e a 0048 precisa das fixtures que faltam no
caminho de submit da colagem mais a regra de compatibilidade das mensagens
antigas.

| Issue | Lacuna que impede o encerramento | Entrega deste plano |
| --- | --- | --- |
| [0029](../issues/0029-mcp-metadata-version-flag-corrupts-the-registry.md) | `registry()` devolve `invalid MCP server registry`, sem nomear o campo nem o servidor; `restore()` valida antes de gravar, então um arquivo ilegível não tem recuperação suportada | Diagnóstico nomeado na leitura, operação de reparo do registry com backup, snapshot antes de cada mutação e fixtures do gestor |
| [0048](../issues/0048-tui-pasted-text-and-project-list-markdown.md) | Faltam as fixtures de exclusão de marcador e de colagem de imagem no caminho de submit, e a regra de compatibilidade para mensagens antigas sem `time.completed` | Regra de submit que não ressuscita conteúdo apagado, contrato de submit compartilhado com o componente, fixtures de texto/imagem e regra de compatibilidade do histórico |

O que já está resolvido e não entra no escopo: a prevenção da 0029 (opção
`--server-version`, validação de escrita antes do `writeJson` e regressão no
gate de CI) está qualificada na release instalada
`0.1.0-native.2740b3136177.aa9cb39e1b95`; a expansão da colagem e a gravação de
`time.completed` nas respostas determinísticas de `/projects-list` e
`/project-open` também estão qualificadas na mesma release. A auditoria que
comprovou isso está registrada no corpo das duas issues e no histórico do
repositório; este plano registra apenas o que falta para encerrá-las.

## Fora deste plano

- Nenhuma mudança no desenho do registry de MCPs gerenciados: `schemaVersion: 2`,
  `servers[]`, escopo global/local e o conjunto de campos de `InstalledServer`
  continuam como estão. O plano corrige a leitura, o reparo e a backup; não
  redesenha o formato.
- Nenhuma mudança no caminho de aquisição, pin, allowlist, escopo, ativação,
  container ou executor MCP. A operação de reparo toca apenas o arquivo do
  registry e o diretório privado de backups.
- Nenhuma mudança no contrato de escrita da TUI para prompts: a 0048 continua
  sendo uma questão de TUI, de `packages/tui`, e de compatibilidade de leitura
  na TUI.
- Não reabrir os Planos 3, 5, 6 e 12. O Plano 3 continua sendo o procedimento de
  build, instalação e qualificação da release nativa; a etapa 8 deste plano só
  o usa.
- Não tocar nas sessões já admitidas
  (`ses_7be3302c06004d2887529de38859fe07`, `ses_c6af6ab947294046a295d6ab2d09e79c`,
  `ses_3b2d0642c5da43669e49733bf1d039d8`) nem no heartbeat
  `ses_ea6b920d8ffevhkZXO1qigyp20`.
- Não corrigir agora as três falhas pré-existentes da suíte da TUI (fixtures de
  plugin `project-indicator`), a coluna do compositor sem espaços, o intervalo do
  heartbeat nem os 1392 links quebrados de `positronic/docs/`. São dívidas
  registradas, e o plano só exige que as novas fixtures não aumentem o
  conjunto de falhas.

## Ordem

As etapas 1 a 3 resolvem a 0029 e as etapas 4 a 6 resolvem a 0048; os dois
blocos não se bloqueiam. A etapa 1 é a base da 2 e da 3, porque o reparo mostra
o diagnóstico que a leitura ainda esconde. As etapas 4 e 5 compartilham o
contrato de submit do prompt, então a 4 vem antes da 5. A etapa 6 depende do
comportamento já qualificado das respostas determinísticas. A etapa 7 fecha as
fixtures e os checks; a etapa 8 reconcilia a documentação; a etapa 9 qualifica
na release instalada e só acontece com autorização.

## 1. Diagnosticar o registry ilegível pelo campo e pelo servidor

**Onde.** `packages/positronic-mcp-docker/src/managed.ts`, função `registry()`
(linhas 239–254), com apoio de `validateServer` (929–941), `validateRegistry`
(943–946) e do construtor `error()` (913–915). O schema vive em
`packages/positronic-mcp-docker/src/schema.ts` (`RegistryV2` em 36–40,
`InstalledServer` em 20–34, `McpDockerError` em 126–130).

**Hoje.** `registry()` decodifica o arquivo inteiro com
`Schema.decodeUnknownOption(RegistryV2)`. Quando a decodificação falha, o
resultado é um único erro para todos os casos: `invalid MCP server registry`,
com o caminho do arquivo e nada mais. O operador vê que o gestor inteiro
caiu, mas não qual campo quebrou nem de qual servidor — exatamente o sintoma do
incidente de 06/11/2026, em que o campo `version` de `weather` recebeu `false`
e o diagnóstico não conseguiu dizer isso.

**Proposta.**

1. Extrair um diagnóstico do registry para um módulo próprio,
   `packages/positronic-mcp-docker/src/registry-diagnostic.ts`, com uma função
   pura `diagnoseRegistry(value: unknown)` que devolve, por entrada inválida,
   o caminho do campo (`servers[0].version`), o identificador do servidor quando
   ele é legível (`weather`) e o motivo (`must be a non-empty string`).
   Módulo próprio porque o diagnóstico é usado pela leitura, pelo reparo e
   pelos testes, e precisa ser exercitado sem instanciar o gestor.
2. A leitura passa a decodificar **por servidor**, e não o arquivo inteiro de
   uma vez: um `RegistryV2` falho porque um único servidor tem um campo
   inválido continua sendo lido para os demais. O erro continua sendo
   `reason: "invalid-manifest"`, com o mesmo `path` do arquivo, e a mensagem
   passa a ser
   `invalid MCP server registry: server "weather" has invalid field "version" (servers[0].version)`.
   Não entra `reason` novo nem campo novo em `McpDockerError`: a mensagem já
   atravessa o CLI (`managedCall` em
   `packages/opencode/src/cli/cmd/positronic-mcp-docker.ts:21-38`) e a API HTTP
   (`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts:69`
   e `:79`) sem contrato novo.
3. `validateServer` também passa a nomear o campo quando recusa uma escrita:
   hoje ela responde `invalid MCP server metadata` e `invalid MCP server
   identity or revision`, sem dizer qual dos dois falhou.
4. Falha de nível de registry (por exemplo `schemaVersion` fora de `2` ou
   `servers` que não é lista) é reportada no nível do campo, sem servidor.

**Por que assim.** O critério da 0029 exige mensagem que nomeie o campo **e** o
servidor, com um caminho de recuperação. Nomear os dois na leitura é o que
transforma "o gestor inteiro caiu" em "um campo de um servidor está ruim", e é
o insumo das etapas 2 e 3.

**Fora do escopo desta etapa.** Não corrigir o registry ilegível; a etapa 2
trata disso.

## 2. Um caminho suportado de recuperação do registry

**Onde.** `packages/positronic-mcp-docker/src/managed.ts` (novo método de
reparo na classe do gestor) e
`packages/opencode/src/cli/cmd/positronic-mcp-docker.ts` (novo subcomando de
`positronic mcp server`).

**Proposta.** Um subcomando dedicado, com nome a definir no momento da
implementação (`repair-registry` é o candidato mais direto), com três estratégias
explícitas e mutuamente exclusivas:

| Estratégia | Efeito | Exigência |
| --- | --- | --- |
| Listar (padrão) | Não escreve nada; imprime o diagnóstico por servidor e por campo | — |
| Descartar entradas inválidas | Reescreve o registry mantendo apenas as entradas válidas | Confirmação explícita com a lista de servidores afetados |
| Reconstruir a partir dos backups | Reconstrói o registry a partir do `server.json` mais recente de cada servidor em `~/.positronic/mcp/backups/` | Confirmação explícita com a lista de servidores reconstruídos |

Regras que valem para qualquer estratégia:

1. **Backup antes de escrever.** O arquivo atual é copiado para
   `~/.positronic/mcp/backups/<timestamp>-registry-corrupt/registry.json`, com
   diretório `0700` e arquivo `0600`, antes de qualquer escrita. O nome do
   backup preserva o carimbo de tempo e a origem.
2. **Escopo estrito.** A operação toca apenas o arquivo do registry. Não
   altera pins, allowlists, montagens, escopos, credenciais, configurações de
   servidor nem containers.
3. **Escrita atômica.** Reaproveitar `writeJson` (988–998), que grava em
   arquivo temporário e renomeia.
4. **Recibo de auditoria.** O evento vai para `~/.positronic/logs/audit.jsonl`
   pelo mesmo `audit()` usado pelas demais operações, com a estratégia, os
   servidores afetados e a revisão resultante.
5. **Falha explícita.** Quando o registry está válido, o comando informa que
   não há o que reparar e não escreve nada.

`restore()` (675–721) continua recusando um registry ilegível — reescrever um
inventário corrompido por conta própria seria piores que a falha. O caminho
suportado passa a ser a operação dedicada de reparo; depois dela, as demais
operações do gestor respondem de novo, e `restore` volta a funcionar.

**O que a operação de reparo não faz.** Ela não escolhe sozinha o valor
correto de um campo quebrado. Um `version: false` é descartado ou restaurado de
um backup; o gestor não inventa `0.10.0`. O valor pretendido na operação
original continua sendo conhecimento do operador, registrado no log de auditoria
da mutação que o gravou.

## 3. Snapshot do registry antes de cada mutação

**Onde.** `packages/positronic-mcp-docker/src/managed.ts`, nos pontos que
gravam `registryPath(this.paths)` (`activate` em 371, `install`/`update`/`mutate`
e `delete` em 665, `restore` em 717).

**Proposta.** Antes de cada escrita do registry, gravar um snapshot do arquivo
resultante em
`~/.positronic/mcp/backups/<timestamp>-registry-snapshot/registry.json`,
mantendo os dez snapshots mais recentes e descartando os demais. O snapshot é a
fonte de verdade da estratégia "restaurar de um snapshot" da etapa 2 e é o que
torna uma corrupção futura recuperável sem edição manual.

**Por que.** A 0029 registra que o reparo de 06/11/2026 foi uma edição
surgical do arquivo, fora das interfaces do gestor, porque nenhuma interface
conseguia operar sobre o arquivo ilegível. Com snapshot antes de cada mutação, a
próxima ocorrência tem recuperação suportada e auditada, e o snapshot passa a
ser o alvo natural da estratégia de restauração.

**Limite.** O registry não guarda credenciais — guarda identificadores, origem da
imagem, escopo e caminhos de projeto — mas o snapshot herda essa mesma
sensibilidade de caminho. Ele fica no diretório privado de backups, com `0600`,
e nunca é copiado para log ou documentação.

## 4. O marcador colado que o operador apagou não pode voltar no submit

**Onde.** `packages/tui/src/prompt/part.ts`
(`trackedPastedTextRanges` em 42–47 e `expandTrackedPastedText` em 62–67) e
`packages/tui/src/component/prompt/index.tsx` (submit em 1203–1207).

**Hoje.** O componente insere o marcador no composer e guarda o conteúdo
colado numa parte de texto com `source.text.start/end` e `source.text.value`:
`pasteText` (1313–1335) e `pasteInputText` (1337–1376). No submit, o texto é
expandido por offsets: `expandTrackedPastedText` substitui o intervalo
`[start, end)` pelo conteúdo colado, sem olhar o que está de fato naquele
intervalo.

**O defeito.** Quando o operador apaga o marcador, o extmark virtual não
desaparece em todos os caminhos: a remoção por caractere na posição do
marcador apaga o extmark, mas a remoção por seleção apenas ajusta o intervalo.
O resultado é um intervalo de largura zero — ou um intervalo que aponta para
um trecho que já não é o marcador — e a expansão reinsere o conteúdo colado
exatamente onde o operador o apagou. O modelo recebe um texto que não existe
mais na tela.

**Proposta.**

1. `trackedPastedTextRanges` passa a receber o texto corrente do composer e só
   devolve um intervalo quando o trecho em `[start, end)` **ainda é** o
   marcador (`source.text.value`) e o intervalo não é vazio. Um marcador
   apagado ou alterado não produz intervalo, e o conteúdo não é enviado.
2. `expandTrackedPastedText` mantém a ordem de substituição e passa a ignorar
   intervalos vazios, para que um intervalo degenerado nunca vire texto no
   meio do prompt.
3. O ponto de chamada no submit usa o texto capturado e as partes capturadas
   sem filtro, como já é hoje, para não reintroduzir o defeito que a 0048
   corrigiu em 24/11/2026.

**Decisão de comportamento.** O operador que apaga o marcador apaga o conteúdo
colado: nada é enviado. O operador que edita o **marcador** também não envia o
conteúdo, porque o texto na tela deixou de ser o marcador que o gestor
reconhece. O operador que edita o texto **em volta** do marcador continua
enviando o conteúdo colado, e o range vivo segue o marcador — é o caso já
coberto pela fixture "follows the live marker range after the operator edited
the input".

## 5. O caminho de submit da colagem de imagem

**Onde.** `packages/tui/src/component/prompt/index.tsx` (`pasteAttachment` em
1378 em diante, filtro de partes e montagem do payload em 1206–1207 e
1261–1264) e `packages/tui/test/prompt/part.test.ts`.

**Hoje.** A colagem de imagem e de PDF cria uma parte do tipo `file`, com o
marcador visual (`[Image 1]`, `[PDF 1]`) no composer e o conteúdo em `url`
data-URI. No submit, as partes de texto são filtradas e as partes de arquivo
são enviadas no campo `files` do prompt. Não existe fixture que cubra esse
caminho: a suíte cobre o texto colado, não o arquivo.

**Proposta.**

1. Extrair o contrato de submit para `packages/tui/src/prompt/part.ts`, com uma
   função que recebe as partes capturadas e o texto capturado e devolve o texto
   final e a lista de arquivos, e que o componente passa a usar. O caminho já
   tem esse precedente: a fábrica `pastedTextPart` é compartilhada entre o
   componente e o teste para o contrato de dados não divergir. O mesmo vale
   para o contrato de envio.
2. Com o contrato compartilhado, a fixture de colagem de imagem cobre: uma
   parte `file` com `mime: "image/png"` sobrevive ao submit como arquivo, com
   nome e URI de dados; a parte de texto colado é expandida e não vaza como
   parte; o texto do marcador de imagem permanece no texto do prompt, como
   hoje; o mesmo para `application/pdf`.
3. A fixture de exclusão de marcador, no mesmo arquivo, exercita o caminho de
   submit: com o marcador removido do texto, o prompt admitido não contém o
   conteúdo colado.

**Decisão de comportamento.** O texto do marcador de imagem (`[Image 1]`)
continua indo ao modelo junto com o arquivo. É o comportamento atual, é o que o
operador vê na tela e mudá-lo mudaria o que o modelo recebe sem que a issue
0048 peça isso. A fixture registra esse comportamento para que uma mudança
futura seja deliberada.

## 6. Compatibilidade das mensagens antigas sem `time.completed`

**Onde.** `packages/tui/src/routes/session/streaming-part.tsx`
(`assistantPartStillStreaming` em 8–10), os pontos de chamada em
`packages/tui/src/routes/session/index.tsx` (1665 e 1722) e
`packages/tui/test/component/streaming-part.test.tsx` (121–134).

**Hoje.** A regra é `message.time.completed === undefined && last`: a última
mensagem sem `time.completed` é tratada como ainda em streaming e pintada como
texto comum. As respostas determinísticas gravadas a partir de 24/11/2026 já
nascem com `time.completed`
(`packages/opencode/src/session/prompt.ts:1169`), mas as mensagens antigas, que
não têm esse campo, continuam sendo pintadas como texto comum quando a sessão
é reaberta: o `##` e o `**` literais reaparecem.

**Proposta.** A regra passa a considerar o estado da sessão: uma mensagem sem
`time.completed` só é tratada como em streaming enquanto a sessão não está
ociosa. Com a sessão em `idle`, a mensagem é pintada como Markdown, que é o
que o operador espera ao reabrir uma conversa antiga.

1. `assistantPartStillStreaming` recebe o status da sessão
   (`{ type: "idle" | "busy" | "retry" }`) e devolve
   `message.time.completed === undefined && last && status?.type !== "idle"`.
2. Os pontos de chamada passam o status corrente, que a TUI já tem em
   `sync.data.session_status[sessionID]`.
3. Quando o status é desconhecido, o comportamento atual é preservado: a
   mensagem é tratada como em streaming. É o caminho seguro para o turno ao
   vivo, em que o status pode ainda não ter chegado.

**Plano B, se o status não estiver disponível para sessões ociosas.** Se a
sessão carregada do histórico não tiver `session_status`, a regra acima não
muda nada e o Markdown literal continua. Nesse caso o backfill passa a ser do
lado do servidor, na projeção das mensagens: uma mensagem sem `time.completed`
em sessão que não está executando recebe `time.completed = time.created` na
leitura. O backfill é mais caro porque toca a projeção e todos os clientes, e
por isso é o plano B, não o A. A decisão é tomada depois de medir o caso real
na TUI instalada, não antes.

## 7. Qualificar em fixture

**Fixtures novas.**

| Arquivo | Caso |
| --- | --- |
| `packages/positronic-mcp-docker/test/managed.test.ts` | Registry com `version: false` produz erro que nomeia `version` e `weather`; registry válido com um servidor quebrado continua lendo os demais; reparo lista sem escrever; reparo descarta a entrada inválida depois de confirmar; reparo reconstrói a partir dos backups; reparo grava backup do arquivo corrompido antes de escrever; reparo emite evento de auditoria; snapshot do registry é gravado antes de cada mutação; `restore` continua recusando registry ilegível e aponta a operação de reparo |
| `packages/tui/test/prompt/part.test.ts` | Marcador apagado não envia o conteúdo colado; marcador alterado não envia o conteúdo colado; edição em volta do marcador continua enviando; colagem de imagem sobrevive ao submit como arquivo; colagem de PDF sobrevive ao submit como arquivo; a parte de texto colado não vaza como parte |
| `packages/tui/test/component/streaming-part.test.tsx` | Mensagem antiga sem `time.completed` em sessão `idle` é pintada como Markdown; a mesma mensagem em sessão `busy` é pintada como texto comum; mensagem com `time.completed` não muda de comportamento |

**Checks do checkout.** `bun typecheck` em `packages/tui`,
`packages/positronic-mcp-docker` e `packages/opencode` (a etapa 2 toca o CLI);
`bun test` nos três pacotes; `python3 positronic/scripts/positronic-fork.py
catalog` e `verify`; `bun run check:arch`; `bun run docs:capabilities:check`;
varredura dos links relativos nos arquivos tocados.

**Regra de leitura do resultado da suíte da TUI.** As três falhas pré-existentes
de `project-indicator` continuam sendo as três falhas conhecidas. Qualquer
falha adicional é regressão deste plano.

## 8. Reconciliação documental

1. **Catálogo do fork.** Todos os arquivos de código deste plano estão em
   `positronic/upstream/patches.json` como fontes incorporadas (7.419 caminhos
   gerenciados, entre eles `packages/positronic-mcp-docker/src/managed.ts`,
   `packages/opencode/src/cli/cmd/positronic-mcp-docker.ts`,
   `packages/tui/src/prompt/part.ts`,
   `packages/tui/src/component/prompt/index.tsx`,
   `packages/tui/src/routes/session/streaming-part.tsx` e
   `packages/tui/test/prompt/part.test.ts`). Qualquer alteração exige
   `positronic-fork.py catalog` e `verify`, e a revisão do diff do catálogo
   antes do commit.
2. **Adendo de ADR.** O contrato de diagnóstico e recuperação do registry de
   MCPs gerenciados pertence à família da
   [ADR 0055](../decisions/0055-trusted-host-docker-access.md) (o agente como
   administrador confiável do Engine e a gestão de MCPs). O contrato de
   renderização da TUI pertence à
   [ADR 0040](../decisions/0040-tui-capabilities.md), e a gravação de
   `time.completed` nas respostas determinísticas de comandos slash pertence à
   [ADR 0050](../decisions/0050-slash-command-surface.md). Os adendos são
   escritos na família correspondente, no mesmo commit do código que mudam.
3. **Issues.** A 0029 e a 0048 registram o progresso por etapa, com a evidência
   do checkout e da release, e passam a `closed/` quando os critérios de
   resolução estiverem cumpridos.
4. **Índice de planos.** `positronic/docs/plans/README.md` recebe a linha deste
   plano e a sequência recomendada passa a apontar para ele.

## 9. Release instalada, só com autorização

A qualificação na máquina operacional exige autorização explícita e segue o
procedimento do [Plano 3](./closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md):
Bun 1.4.2 pinado, diretório de saída novo fora do checkout, release revisada
antes de instalar, parada do serviço para o dono do HOME e instalação com os
mesmos caminhos e o mesmo opt-in já configurados.

Regras próprias desta etapa:

1. **A prova do reparo não usa o registry operacional.** A corrupção de
   referência é reproduzida em um HOME isolado, com registry de fixture, e o
   reparo é exercitado ali. O registry real da máquina
   (`~/.positronic/mcp/registry.json`) é apenas lido, e o SHA-256 dele é
   conferido antes e depois.
2. **A prova da 0048 não reenvia prompt pendurado.** A colagem é feita por pty
   numa sessão nova, com viewport largo, e o texto admitido é lido do banco.
   Nenhum prompt já admitido é reenviado.
3. **A compatibilidade do histórico é observada, não forçada.** A sessão antiga
   é aberta e a mensagem sem `time.completed` é conferida na tela; o estado do
   registro não é editado para fabricar o caso.
4. **Uma execução por vez.** A tela do compositor tem a mecânica de `Enter`
   adaptativo já registrada pelo ciclo de auditoria, e o harness do Plano 12 não
   é reconstruído.

## Critérios de conclusão

## Registro de execução

**Encerramento por decisão do operador — Bill Kopp, 2026-11-25.** Bill
considera desnecessária a implementação de compatibilidade de Markdown para
mensagens históricas sem `time.completed` e determina o fechamento deste plano
e das issues 0029 e 0048. O comportamento histórico observado permanece uma
limitação aceita pelo operador; não é declarado corrigido nem qualificado.

Em 2026-11-25, o checkout passou a diagnosticar campos inválidos do inventário
MCP com o ID do servidor e o caminho do campo. A TUI só expande texto colado
quando o marcador ainda está presente, e renderiza mensagens históricas sem
`time.completed` como Markdown quando a sessão está `idle`. A recuperação
auditada do registry, snapshots antes de mutação e o subcomando dedicado foram
implementados e cobertos em fixture. A candidata OCI
`0.1.0-dev.be0f42b9cf58` (imagem
`sha256:7e26a3d61cacdb8de53938c813b8c7d63564e601308f977394d2d9e9d7e95c2d`)
passou a pré-qualificação somente leitura contra o Engine
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7` e o deployment Docker registrado. A
inspeção posterior mostrou que esse deployment referenciava uma imagem removida,
enquanto a autoridade efetiva era a unit nativa. Em 2026-11-25, a release nativa
`0.1.0-native.586e2ef51e43.b3e879f1b54f` foi construída de árvore limpa e
instalada pelo instalador suportado; o launcher, a unit ativa e o servidor em
`127.0.0.1:4096` passaram a apontar para ela. O serviço iniciou saudável e o
MCP readiness retornou `degraded` apenas para os já conhecidos `khan-calendar`
e `notes` como `not-started`. A repetição manual dos cenários de TUI nesta
release foi executada em uma TUI nova; o rodapé confirmou a mesma versão.

Evidência manual da TUI (screenshots de 2026-11-25): marcador removido passou;
edição ao redor e duas colagens expandiram o conteúdo esperado; imagem foi
enviada e descrita; PDF foi enviado como arquivo, mas os provedores testados
recusaram `application/pdf`; edição interna do marcador não foi possível porque
a TUI o trata como bloco indivisível. Uma sessão histórica ainda exibiu
delimitadores Markdown literais, pois o status ocioso não estava disponível;
esse critério permanece pendente e requer o backfill do plano B.

**0029.**

- [x] Um registry com campo inválido falha com mensagem que nomeie o campo e o
      servidor, e o diagnóstico continua disponível por servidor.
- [x] Existe um caminho suportado de recuperação: a operação de reparo lista o
      problema, grava backup do arquivo corrompido, aplica a estratégia escolhida
      com confirmação, emite recibo de auditoria e devolve o gestor à operação
      normal.
- [x] Cada mutação do registry deixa um snapshot recuperável.
- [x] A release nativa qualificada contém a correção e a regressão está no gate
      de CI; identificar a instalação efetiva antes de qualquer verificação.

**0048.**

- [x] A exclusão, múltiplas colagens e a colagem de imagens estão cobertas por
      testes da TUI no caminho de submit; um marcador apagado não envia o
      conteúdo colado. A edição interna do marcador não foi possível no fluxo
      manual porque a TUI o trata como bloco indivisível.
- [ ] Uma resposta antiga sem `time.completed` é pintada como Markdown, com a
      regra de compatibilidade implementada e coberta por teste.
- [x] Checks focados no checkout e qualificação na release instalada, com a
      identidade da instalação conferida antes da verificação.

**Plano.**

- [ ] Catálogo do fork regenerado e verificado, adendos de ADR escritos, issues
      atualizadas e índice de planos reconciliado.

## Riscos e limites conhecidos

- **O reparo mexe no inventário.** A operação de reparo escreve no arquivo do
  registry. Ela exige confirmação, grava backup antes de escrever e não toca
  containers, pins, allowlists, escopos ou credenciais. Ainda assim, é a única
  parte do plano que escreve em estado gerenciado; por isso tem estratégia
  explícita e recibo de auditoria.
- **A regra de compatibilidade depende de um sinal externo.** A etapa 6 depende
  de `session_status` estar disponível para sessões ociosas; o plano B
  (backfill na projeção) é mais caro e mais amplo, e só entra se o caso real
  exigir.
- **A mudança de comportamento do marcador é visível.** Depois da etapa 4, um
  marcador alterado deixa de enviar o conteúdo colado. É a intenção do
  operador, mas muda o que o modelo recebe em relação ao comportamento atual.
- **O escopo de `packages/**` é gerenciado.** Qualquer erro de catálogo ou de
  adendo de ADR invalida o commit; o `verify` do fork é o portão.
- **A qualificação instalada depende de autorização.** As etapas 1 a 8 não
  exigem instalação; a etapa 9 exige autorização explícita e a identidade da
  release precisa ser conferida antes de qualquer verificação.
- **Dívidas pré-existentes não são escopo.** As três falhas de `project-indicator`,
  a coluna do compositor sem espaços, o heartbeat e os links quebrados de
  `positronic/docs/` continuam registrados onde já estão.
