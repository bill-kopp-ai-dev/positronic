# POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN

- **Status:** implementado, validado em fixture e publicado nos branches `main` e `fork-tracking-main`.
- **Data:** 2026-10-16.
- **Fase:** refinamento da superficie de operador do Global Agent (F2).
- **Owners:** `@positronic/global-agent`, `packages/opencode`, `@opencode-ai/tui`.
- **Namespace:** `experimental.positronic.agent.*`, preservado.
- **Entrada publica:** `/agent-harness`.
- **Decisoes:** [ADR 0017](../decisions/0017-global-agent-runtime.md), [ADR 0012](../decisions/0012-global-agent.md) e [ADR 0003](../decisions/0003-server-mode.md).
- **Contrato atual:** [agent.md](../../../../docs/reference/capabilities/agent.md).
- **Plano relacionado:** [GLOBAL_AGENT_HOME](./POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md).

## 1. Objetivo

Substituir a tela linear "Global Agent" por "Agent Harness", dedicada a
visualizar e editar os tres documentos globais persistidos do harness:

| Tecla | Aba | Caminho no ambiente do operador |
|---|---|---|
| `1` | `AGENTS.md` | `/home/bill/.positronic/AGENTS.md` |
| `2` | `SOUL.md` | `/home/bill/.positronic/identity/SOUL.md` |
| `3` | `USER.md` | `/home/bill/.positronic/identity/USER.md` |

Os caminhos acima exemplificam o layout informado para o ambiente do operador,
nao comprovam existencia dos arquivos e nao sao constantes de codigo.
A autoridade para resolve-los e o servidor, usando `Paths.resolvePositronicPaths()`
e os helpers do Global Agent. O padrao continua `$HOME/.positronic`, com
override absoluto por `POSITRONIC_HOME`.

O fluxo desejado e: abrir `/agent-harness`, selecionar `1`, `2` ou `3`,
ler o documento e pressionar `e` para edita-lo no Neovim com LazyVim.
Salvar e retornar a mesma aba, com o conteudo atualizado e feedback visivel.
Nao exigir projeto ativo nem uma nova conversa com o agente para editar.

## 2. Baseline confirmado no codigo

### 2.1 Tela atual

Em [routes.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx):

1. A rota interna se chama `agent`; seu slash TUI ja e `agent-harness`.
2. `AgentView` usa `Frame` com titulo "Global Agent" e `useCloseRoute`.
3. Um resource consulta sequencialmente identidade e tokens.
4. SOUL, USER e metadados dos tokens sao concatenados no corpo.
5. Nao existem abas, editor, refresh ou bindings de ajuda proprios.
6. Uma falha da consulta de tokens pode impedir a exibicao da identidade.
7. `AGENTS.md` global nao e retornado pelo endpoint de identidade.

A refatoracao deve separar os documentos de harness da administracao de tokens.
O baseline desta revisao vem dos arquivos versionados; nenhum screenshot foi
fornecido nesta solicitacao. Existencia, conteudo e permissoes dos documentos
privados nao foram verificados nesta revisao e nao sao precondicao do plano.

### 2.2 Servico e HTTP existentes

Em [service.ts](../../../source/opencode/packages/positronic-global-agent/src/service.ts):

- `identity()` retorna somente `{ soul?, user? }`, sem caminhos ou revisoes.
- O helper de leitura converte ausencia e falhas de I/O em `undefined`.
  Essa tolerancia, tambem presente no contexto, nao serve para diagnostico no editor.
- `context()` rele AGENTS, SOUL e USER por turno e limita o texto injetado.
- Os limiares atuais de contexto sao 8.000 unidades UTF-16 (`string.length`)
  para AGENTS e 6.000 para SOUL/USER, apos `trim()`. Acima do limiar,
  `bounded()` emite `slice(0, max - 1) + "..."`: o resultado tem `max + 2`
  unidades antes do escape XML. Preservar esse comportamento nesta entrega;
  esses numeros nao sao limites de bytes nem de codepoints Unicode.
- `writeSoul()` valida 6.000 unidades UTF-16 antes de qualquer trim,
  serializa chamadas na instancia,
  salva a revisao anterior em `identity/versions/` e usa rename atomico.
- Nao existem `writeAgents`, `writeUser` ou compare-and-swap para identidade.

Em [groups/positronic.ts](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
e [handlers/positronic.ts](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts):

- `GET /experimental/positronic/agent/identity` le SOUL/USER.
- `PUT` no mesmo path aceita apenas `{ soul: string }`.
- A descricao do PUT diz "operator-only", mas o handler chama `writeSoul`
  sem uma verificacao explicita de papel.
- O middleware de [authorization.ts](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/middleware/authorization.ts)
  implementa autenticacao geral e o canal `ServerAuth.LocalOperator`.
  Autenticacao geral, sozinha, nao prova autoridade para editar o harness.
- `Server.fetchLocal()` atribui esse contexto ao transporte em processo; alem
  da TUI local, o cliente de plugins do servidor tambem o utiliza. Portanto,
  `LocalOperator` identifica um canal confiavel do host, nao presenca humana.

### 2.3 Padroes a reutilizar

| Referencia real | Reuso |
|---|---|
| [projects/tabs.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/tabs.tsx) | barra de abas, destaque ativo, clique e preview Markdown |
| [projects/bindings.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/bindings.ts) | `1/2/3`, `e`, bindings por modo e ausencia de bindings durante editor |
| [projects/frame.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx) | header/body/footer e retorno a rota de origem |
| [projects/edit.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/edit.tsx) | estados de editor, mensagens e tratamento discriminado do resultado |
| [projects/layout.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/layout.tsx) | leitura antes de editar, rascunho temporario, PUT e refresh |
| [editor.ts](../../../source/opencode/packages/tui/src/editor.ts) | `openEditor`, suspensao/restauracao do renderer e temporario privado |
| [positronic-dev.sh](../../scripts/positronic-dev.sh) | preservacao de XDG do operador para carregar a configuracao LazyVim |

Reutilizar primitives e contratos, nao importar o estado especifico de Projects
nem introduzir dependencia de `packages/tui` em `packages/opencode`.

## 3. Escopo e invariantes

### Incluido

1. Tres abas fixas, nesta ordem: AGENTS, SOUL, USER.
2. Preview independente, rolavel, com caminho real e estado do documento.
3. Edicao via `openEditor`, configurado para Neovim/LazyVim pelo operador.
4. Leitura no servidor conectado; escrita pelo canal local confiavel, com
   versionamento e conflitos. Attach HTTP permanece somente leitura nesta v1.
5. Refresh, ajuda, retorno a rota anterior e estados de erro acionaveis.
6. Testes de servico, HTTP, TUI, editor e regressao de contexto.
7. Atualizacao documental e geracao de contratos na fase de implementacao.

### Fora do escopo

- Quarta aba de tokens, criacao/revogacao de tokens ou mudanca de suas APIs.
- Edicao de PROJECT.md, policy, journals, memorias ou templates do instalador.
- Editor inline, execucao de LLM para salvar ou comandos de shell para mutar.
- Instalar/configurar LazyVim, alterar configuracao do desktop ou impor um binario.
- Watchers, polling, migracao de storage ou sincronizacao entre maquinas.
- Historico navegavel, merge automatico ou force overwrite de conflitos.
- Renomear novamente a rota interna `agent` ou o namespace do runtime.
- Redefinir limites ou formato do contexto injetado por turno.

### Invariantes

- Leitura, troca de aba e refresh nao criam/alteram documentos do harness,
  snapshots ou diretorios pelo servico. Logs de autenticacao existentes seguem
  seu contrato, sem conteudo dos documentos.
- Operacao global nao depende do projeto ou da `sessionID`.
- Cliente nao resolve o HOME do servidor nem envia um path arbitrario para gravar.
- Documento completo e documento truncado para prompt sao coisas distintas.
- Rascunho nunca parte de `context()` nem de texto truncado para exibicao.
- Erro de I/O nao vira "not configured" na nova API.
- Conteudo privado nao entra em logs, audit metadata, toast de erro ou transcricao.
- Nenhum arquivo real de `/home/bill/.positronic` sera alterado por testes.

## 4. Arquitetura implementada

```text
/agent-harness -> rota interna agent -> AgentHarnessLayout
     |
     +-> GET documento pela TuiPluginApi.request
     |
     +-> e -> GET fresco -> openEditor(rascunho privado no cliente)
     |                         |
     |                         +-> Neovim/LazyVim -> retorno do conteudo
     |
     +-> PUT conteudo + revisao pela TuiPluginApi.request
                                |
                                +-> GlobalAgent -> snapshot -> rename
                                      no POSITRONIC_HOME do servidor
```

**Edicao direta, no sentido da UX:** o operador altera o documento sem mediacao
do LLM. Como em Projects, o editor abre uma copia temporaria e o servidor
publica a alteracao. Nao abrir o path persistido via spawn no cliente:
isso quebraria attach remoto, cancelamento, versionamento e controle de conflito.

### 4.1 Modelo de documento

Adicionar um contrato especifico de arquivo, preservando `Identity` legado:

```ts
type HarnessDocumentId = "agents" | "soul" | "user"

type HarnessDocument = {
  id: HarnessDocumentId
  filename: string
  path: string
  exists: boolean
  content: string
  revision: string | null
  editable: boolean
  runtimeLimit: number
  writeLimit: number
}

type HarnessWriteInput = {
  content: string
  expectedRevision: string | null
}
```

- `path` e informativo e vem do servidor; nao e aceito no input de escrita.
- `revision` representa o conteudo persistido, nao mtime ou o texto do prompt.
  Usar SHA-256 hexadecimal minusculo dos bytes originais; `null` significa
  ausencia. Hash de conteudo nao detecta o caso ABA (alterar e restaurar os
  mesmos bytes); esta entrega detecta divergencia do conteudo atual.
- `expectedRevision` e obrigatorio no PUT: hash de 64 digitos hexadecimais ou
  `null` para criar somente se ausente. Omiti-lo nunca significa sobrescrever.
- Arquivo vazio existente tem hash e `exists: true`, distinto de ausencia.
- `editable` reflete exclusivamente a autoridade da requisicao, nao permissoes
  de filesystem, tamanho ou disponibilidade do editor. O handler acrescenta
  esse campo ao documento retornado pelo servico e repete o gate no PUT.
- `runtimeLimit` informa o limiar de truncamento atual em unidades UTF-16,
  sem prometer tamanho final ou injecao integral (ver 2.2). `writeLimit`
  informa o limite de gravacao na mesma unidade; sao contratos distintos.
- `exists: false` implica `content: ""` e `revision: null`. Documento existente
  exige hash, inclusive quando `content` e vazio. `filename` corresponde
  estritamente ao ID, sem aceitar nomes fornecidos pelo cliente.

Leitura de arquivos excessivos deve ter limite operacional separado:
teto proposto de 1 MiB de bytes persistidos por documento. Verificar tamanho no
handle aberto e limitar a leitura a teto + 1 bytes, inclusive se o arquivo crescer
apos o stat. Decodificar UTF-8 estritamente, sem substituir bytes invalidos
nem remover BOM; rejeitar surrogates isolados no input string antes de codificar.
Acima do teto ou com encoding invalido, responder erro explicito; nunca fornecer
preview parcial editavel. No PUT, limitar tambem bytes UTF-8 do conteudo e tamanho
do corpo HTTP, prevendo overhead JSON e escapes (teto de documento nao e teto
do JSON bruto). Essa protecao nao muda o orcamento do prompt.

### 4.2 Servico e persistencia

Adicionar `readHarnessDocument(id)` e `writeHarnessDocument(id, input)` ao
Global Agent, com erro tipado por motivo. O servico retorna os dados de arquivo;
o HTTP acrescenta `editable` conforme a autoridade da requisicao. Reutilizar
os helpers existentes para os tres paths permitidos; nao fazer discovery
recursivo de `identity/`. Validar tambem no servico ID, encoding, limites e
revisao, pois chamadas diretas nao passam pelo schema HTTP. Autorizar o invocador
e responsabilidade da composicao confiavel do host.

Fluxo de escrita:

1. Validar schema e autoridade no HTTP antes de ler ou criar estado privado.
2. Validar no servico os limites de gravacao: AGENTS <= 8.000, SOUL/USER <= 6.000
   unidades UTF-16 (`string.length`), sem trim ou normalizacao. Esses sao limites
   propostos para a nova API; somente SOUL ja tem restricao de escrita existente.
3. Serializar todas as mutacoes de harness por HOME com lock compartilhado.
4. Sob lock, reler e comparar `expectedRevision` antes de qualquer snapshot;
   divergencia resulta em conflito, mesmo se o input coincide com o estado atual.
5. Se o arquivo existe e os bytes nao mudaram, retornar sem snapshot ou
   substituicao. Ausente com input vazio e criacao explicita pela API, nao no-op.
6. Se existe arquivo anterior, guardar seus bytes exatos em `identity/versions/`,
   com prefixos `AGENTS-`, `SOUL-`, `USER-`, timestamp e sufixo aleatorio,
   criacao exclusiva e modo `0600`. Criacao de ausente nao gera snapshot anterior;
   substituicao de arquivo vazio gera. Falha no snapshot impede a substituicao.
7. Criar temporario exclusivo no diretorio do destino com `0600`; conferir
   novamente paths e revisao imediatamente antes de publicar via rename.
8. Remover temporario em falhas, sem remover snapshots validos.
9. Apos rename, retornar conteudo e hash dos bytes publicados, sem depender de
   uma releitura sujeita a falha ou a nova alteracao externa. Atomicidade aqui
   significa visibilidade da substituicao; durabilidade contra perda de energia
   exigiria fsync de arquivo/diretorio e fica fora da garantia desta entrega.

Diretorios novos devem ser privados (`0700`); nao aplicar chmod recursivo
nem alterar permissao de arquivos alheios. Politica proposta: resolver uma vez
a raiz configurada pelo host para sua raiz fisica, aceitando symlink nessa raiz
ou acima dela. Abaixo da raiz fisica, recusar symlinks em `identity/`,
`versions/`, lock e documentos, alem de documentos que nao sejam arquivos
regulares. `path` exibe o caminho configurado pelo host; validacao usa a raiz
fisica. Aplicar a politica a GET, PUT e escrita legada, antes de abrir/criar
paths, inclusive se o destino ainda nao existe: resolver o ancestral existente
mais proximo e validar os componentes restantes sem mkdir no GET. Revalidar
antes da publicacao.
Verificacoes de paths e rename nao garantem protecao absoluta contra um
processo do mesmo usuario que troque ancestrais durante a operacao.

Arquivos preexistentes acima do limite podem ser visualizados integralmente
ate o teto operacional, com aviso. Cancelar/no-op continua sem PUT, inclusive
nesses documentos. PUT acima do limite recebe 400, mesmo sem mudanca.
Nao cortar silenciosamente para salvar:
se o operador editar, deve reduzir explicitamente para cumprir o limite.
Conteudo vazio pode ser salvo com aviso de que o runtime usara "not configured";
nao apagar o arquivo como efeito implicito.

**Concorrencia:** exigir lock por HOME fisico desde esta entrega, compartilhado
por instancias e processos cooperantes, da leitura/CAS ate o rename. Avaliar
reuso de `FileLock.withLock` em `@opencode-ai/core/file-lock`, com nome exclusivo
do harness; GET nao adquire esse lock e nao cria diretorios. Cobrir timeout,
cancelamento, liberacao e recuperacao segura de owner morto; timeout resulta em
erro temporario de storage, preservando rascunho. Um editor externo sem lock
ainda pode escrever entre a verificacao final e o rename; nao ha garantia
absoluta nesse caso. Nao introduzir coordenador distribuido nem uma segunda
implementacao de lock se a primitive existente atender ao contrato.

`writeSoul` legado deve compartilhar o mesmo lock/helper de persistencia,
preservando input, retorno, limite e nomes de snapshots existentes. A escrita
legada continua sem CAS no payload; nao prometer protecao contra um cliente
legado que envie conteudo antigo depois de uma escrita nova. Ela deve observar
a mesma politica de paths e recusar falha de leitura do anterior, sem tratar
I/O como ausencia. Seu GET/retorno tolerante permanece compativel. Nao deixar
dois caminhos de escrita com sincronizacao independente.

### 4.3 HTTP e autorizacao

Adicionar endpoints dedicados sem alterar a shape legada de `identity`:

| Metodo/path proposto | Input | Sucesso |
|---|---|---|
| `GET /experimental/positronic/agent/harness/:document` | enum `agents/soul/user` | `HarnessDocument` |
| `PUT /experimental/positronic/agent/harness/:document` | `HarnessWriteInput` | `HarnessDocument` atualizado |

Usar identifiers `experimental.positronic.agent.harness.read` e
`experimental.positronic.agent.harness.edit`, distintos dos de identidade.
Adicionar tags TSDoc de capability ao contrato do servico com invocadores
explicitos; no descriptor de agent do gerador, definir o override ja suportado
`namespace: "experimental.positronic.agent"`, pois a inferencia atual usa a
primeira capability e manteria incorretamente `agent.identity.*`. Registrar as operacoes
e schemas em `groups/positronic.ts`, handlers no builder correspondente e
regenerar o client pelo script existente.

| Situacao | Resultado HTTP |
|---|---|
| ID/input/revisao/encoding invalido ou limite de gravacao excedido | 400 |
| Requisicao nao autenticada quando auth obrigatoria | 401 |
| Sem autoridade de operador para gravar | 403 |
| Revisao divergente, inclusive criado/removido desde a leitura | 409 |
| Documento acima do teto operacional ou corpo HTTP acima do teto de transporte | 413 |
| Path recusado (symlink ou tipo nao regular) | 409, motivo distinto de revisao |
| Lock ocupado/indisponibilidade temporaria | 503 |
| Falha de storage/snapshot/rename | 500, mensagem sanitizada |
| Arquivo ausente em GET | 200, `exists: false`, `revision: null` |

**Proposta de seguranca para v1:** gravacao permitida pelo canal confiavel
`ServerAuth.LocalOperator`; bearer/Basic comuns nao concedem edicao do harness.
Leitura remota segue autenticacao existente e retorna `editable: false`.
Nao inventar um header que transforme uma requisicao em operador.
Edicao remota com credencial administrativa dedicada fica fora desta entrega.
HTTP para localhost, inclusive attach na mesma maquina, continua sem esse
contexto e recebe `editable: false`. No servidor sem auth configurada e sem
tokens ativos, a politica atual permite leitura anonima; este plano preserva
esse comportamento, sem anunciar leitura sempre autenticada.
Essa restricao de escrita e uma mudanca de compatibilidade a aprovar/documentar,
pois o PUT legado hoje nao verifica explicitamente o papel. Aplicar o mesmo
gate ao PUT legado para evitar bypass pelo endpoint antigo. Declarar tambem
seus erros de validacao, paths, tamanho, lock e I/O ao adaptar a persistencia.
Erro 403 deve constar em ambos os contratos de PUT; GET nao depende desse gate.

A capacidade operator-only e uma propriedade de autoridade do host:
nao exportar a nova mutacao como tool agentica nem confiar em payload
`invoker: "operator"` enviado pelo cliente. Plugins em processo com acesso a
`Server.fetchLocal` continuam dentro da fronteira de confianca do host; esse
gate nao prova origem humana e nao cria isolamento contra esses plugins.
Isolamento adicional de plugins exigiria outro desenho de autoridade, fora
desta refatoracao; registrar esse limite na ADR e nos testes do gate.

Erros novos devem ter `reason` estavel e mensagem sanitizada, permitindo
distinguir conflito de revisao, path recusado, tamanho, encoding, lock e I/O
sem classificar por texto. O cliente trata falhas de transporte separadamente.
A falha de uma resposta PUT nao prova que a gravacao falhou: se o resultado
for incerto, preservar rascunho e executar GET. Se `exists: true` e os bytes
atuais coincidirem com o rascunho, informar que o conteudo ja esta persistido,
sem reenviar PUT;
se divergirem, manter recuperacao manual. Nunca repetir automaticamente com
uma revisao atualizada.

## 5. Layout e interacoes

```text
+-----------------------------------------------------------------------+
| Agent Harness                                  [? help | esc close]  |
+-----------------------------------------------------------------------+
| [1 AGENTS.md]    2 SOUL.md    3 USER.md                                |
| /home/bill/.positronic/AGENTS.md                      global | ready   |
+-----------------------------------------------------------------------+
|                                                                       |
| Conteudo Markdown do documento selecionado                            |
| Corpo rolavel, preservando separacao e quebras de linha                |
|                                                                       |
+-----------------------------------------------------------------------+
| AGENTS.md | saved                   e edit | R refresh | 1/2/3 tabs    |
+-----------------------------------------------------------------------+
```

- Aba inicial: AGENTS.md. Destaque ativo por cor e marcador, nao so cor.
- Reutilizar `Frame`, com titulo "Agent Harness" e hints reais.
- Barra e metadados fixos fora do scrollbox; corpo com `flexGrow` e `minHeight=0`.
- Markdown segue `ProjectTabs`: `conceal={false}` e SyntaxStyle do projeto.
  Validar comentarios HTML, headings, listas, caracteres especiais e linhas longas.
  Se Markdown ocultar informacao relevante, preferir preview de fonte Markdown
  com `<code filetype="markdown">`; nao omitir trechos do arquivo.
- Um documento por vez; tokens e dados de projetos nao aparecem no corpo.
- Preservar scroll por aba quando viavel; ao trocar, restaurar posicao valida.
- Caminho longo quebra ou trunca somente o rotulo, nunca o conteudo editavel.
- Em terminais estreitos, compactar espacamento e footer; manter `1/2/3` visiveis.
  Validar pelo menos 60x20, 80x24 e 120x40.
- "Nao configurado", "arquivo vazio", "erro de leitura" e "sem permissao para
  editar" devem ser estados diferentes.

### 5.1 Keymap

| Modo | Tecla | Acao |
|---|---|---|
| Navegacao | `1`, `2`, `3` | selecionar aba, tambem por clique |
| Navegacao | `e` | editar documento ativo apos leitura fresca |
| Navegacao | `R` (`shift+r`) | recarregar documento ativo |
| Navegacao | setas, PageUp/PageDown, Home/End | navegar no conteudo rolavel |
| Navegacao | `?` | ajuda com abas, editor e aplicacao no proximo turno |
| Navegacao | `q`, `escape` | voltar a `returnRoute`, fallback home |
| Ajuda | `?`, `q`, `escape` | fechar somente ajuda |
| Confirmacao de criacao | `y` / `n,escape` | criar ausente pela edicao / cancelar |
| Conflito/erro com rascunho | `e` | abrir recuperacao manual conforme 5.3 |
| Conflito/erro com rascunho | `R` | buscar versao atual, sem descartar rascunho |
| Conflito/erro com rascunho | `q`, `escape` | solicitar descarte antes de sair |
| Confirmacao de reconciliacao | `y` / `n,escape` | aceitar nova base para editar / manter rascunho |
| Confirmacao de descarte | `y` / `n,escape` | descartar e sair / manter rascunho |
| Editor ativo | nenhuma tecla TUI | editor detem o TTY |

Implementar bindings por modo, sem chamar `useCloseRoute` incondicionalmente:
esse helper registraria `q/escape` mesmo em ajuda e em recuperacao de rascunho.
Reutilizar `navigateToReturnRoute` com o dispatcher especifico da tela.
Impedir bindings conflitantes com o scrollbox e testar consumo de eventos.

### 5.2 Estados e concorrencia de UI

Estado minimo: `activeDocument`, cache por ID, loading/error por documento,
modo de ajuda/confirmacao, busy, rascunho pendente (ID, base, revisao e texto)
e operacao capturada. Enquanto houver rascunho, manter o alvo fixo; tabs por
tecla ou clique ficam bloqueadas ate salvar ou descartar explicitamente.

```text
browse -> reading-for-edit -> editing -> saving -> saved -> browse
                                  |         |
                                  |         +-> conflict / save-error
                                  +-> cancelled / no-editor / spawn-error / read-error
```

- Cada handler consulta estado atual dentro da execucao e captura ID/revisao
  antes do primeiro await. Nunca salvar usando a aba ativa apos retorno do editor.
- Uma edicao por vez; sem double-submit, fechamento ou troca de alvo durante
  leitura para edicao/editor/PUT. Cliques e comandos da paleta tambem devem
  respeitar o bloqueio. O contrato atual de `api.route` nao oferece guard: incluir
  um guard interno em `packages/tui/src/context/route.tsx`, antes de `setStore`,
  registrado pelo layout builtin e removido no cleanup. Durante busy, recusar
  navegacao; com rascunho, guardar o destino e exibir confirmacao de descarte.
  Ao confirmar, limpar rascunho/guard e executar o destino capturado; cancelar
  mantem a rota. Sem guard, navegacao existente deve seguir normalmente. Nao
  e necessario ampliar a API publica de plugins para este layout builtin.
  A protecao de descarte cobre navegacao normal; encerramento abrupto do processo
  perde o rascunho em memoria e nao e coberto por esta entrega.
- Refresh de leitura deve ser permitido quando seguro; nunca apagar um rascunho.
- Respostas atrasadas sao aplicadas somente ao ID e geracao que as originou.
- Erro em uma aba nao bloqueia as outras. Fetch sob demanda evita dependencia
  entre documentos e remove completamente a consulta de tokens desta tela.
- Distinguir "salvo, falha ao recarregar" de "falha ao salvar".
- Em conflito ou falha de PUT, manter rascunho em memoria e mostrar recuperacao.
  Nao guardar o path `tmpfile` como recuperavel: `openEditor` remove o temporario.
- Sair com rascunho exige confirmacao de descarte. Sem force-save automatico.
- Reabrir `/agent-harness` enquanto ja estiver na rota deve preservar estado e
  `returnRoute` original; nao substituir a origem por `agent` e criar retorno
  para a propria tela. SessionID pode existir nos params legados, sem condicionar
  requests ou autoridade global.

### 5.3 Recuperacao manual

1. Preservar separadamente texto do rascunho, conteudo base e revisao original.
2. `R` consulta o documento atual sem alterar rascunho nem sua revisao base.
   Erro de GET mantem recuperacao pendente e impede rebase/salvamento.
3. `e` consulta a versao atual e mostra lado a lado ou em modos alternados
   base, rascunho e versao atual. Se divergiu, pedir confirmacao explicita para
   usar essa versao como nova base da reconciliacao; nunca atualizar so o hash.
4. Apos confirmacao, reabrir o rascunho preservado no editor. O operador incorpora
   manualmente o que deseja manter; sem merge automatico ou marcadores gravados
   no documento. Cancelar preserva o rascunho anterior e sua base.
5. Aceitar resultado `ok` significa salvar a reconciliacao com CAS contra a
   revisao que foi apresentada. Aqui, texto igual ao rascunho anterior ainda
   pode exigir PUT se difere da nova base; no-op compara com a base aceita.
6. Nova alteracao concorrente volta a 409 e mantem rascunho. Se o arquivo foi
   removido, confirmar tambem recriacao com `expectedRevision: null`.

## 6. Edicao com LazyVim

Usar `openEditor({ renderer: api.renderer, value, filename, extension: "md" })`
com basename correto: AGENTS.md, SOUL.md ou USER.md.

O helper usa `VISUAL || EDITOR`. Para LazyVim, o operador configura `nvim`
no ambiente; nao usar `EDITOR=lazyvim` como se fosse necessariamente um binario.
Respeitar `VISUAL` quando definido e preservar os overrides
`POSITRONIC_EDITOR_XDG_*` existentes para Neovim carregar a configuracao real
mesmo com o runtime Positronic isolado em `runtime/`.

Fluxo detalhado:

1. `e` captura aba e busca documento completo/revisao fresca.
2. Sem autoridade, mostrar motivo e nao spawnar editor.
3. Se ausente, pedir confirmacao explicita antes de preparar rascunho vazio;
   publicar somente se o resultado `ok` tiver conteudo de comprimento > 0.
   Resultado vazio para ausente e no-op; whitespace e conteudo literal. A API
   pode criar arquivo vazio via PUT explicito com `expectedRevision: null`.
4. Abrir rascunho privado; suspensao e retomada pertencem ao helper compartilhado.
5. `:wq` retorna conteudo salvo; `:cq` cancela sem PUT.
6. `:q!` sem alteracoes persistidas produz conteudo original: nao fazer PUT.
   Se houve `:w` antes de `:q!`, o rascunho ja foi salvo; explicar essa semantica.
7. Resultado `ok` sem mudanca: informar "sem alteracoes", sem snapshot.
8. Resultado `ok` alterado: PUT com revisao capturada, depois GET/refetch.
9. Em erro de PUT ou conflito, preservar o conteudo retornado por `ok` e voltar
   ao terminal funcional. Em resultado incerto, reconciliar por GET conforme 4.3.

Tratar os tags atuais `ok`, `no-editor`, `exit`, `spawn-error` e o novo
`read-error` proposto abaixo. Nao normalizar newline como prompt: preservar
conteudo UTF-8 valido, incluindo BOM, newline final e CRLF, salvo alteracao
explicita feita pelo editor.

**Cuidado do helper atual:** se o editor excluir o temporario, o read falha
e `openEditor` devolve string vazia. Para harness, isso nao pode virar uma
gravacao vazia acidental. Antes de conectar o PUT, ajustar o helper com erro
discriminado `read-error`, atualizar seus consumidores e testes; nao tratar
temporario ausente, ilegivel, nao regular, UTF-8 invalido ou grande demais como
edicao valida. Prever limite opcional de bytes no helper para harness (1 MiB),
sem impor novo limite aos demais consumidores. Em `read-error`, manter a base
e qualquer rascunho anterior; nao prometer recuperar bytes que nao foram lidos.
O helper limpa o temporario em todas as saidas. Todos os call sites precisam
compilar e tratar a nova union, incluindo Projects, Skills, MCP, Schedules,
prompt, sessao e wrapper legado; inventariar tambem consumo indireto.

## 7. Etapas de implementacao

### AH0. Aprovar contrato e capturar baseline

- [x] Ler as diretrizes vigentes do superprojeto e submodulo.
- [x] Aprovar transporte, fronteira de confianca local/plugins, politica de paths,
      lock por HOME, limites de escrita novos e semantica de ausencia.
- [x] Registrar estado de trabalho preexistente (git status/worktrees) e, no
      inicio da implementacao, executar suites focadas para capturar o baseline.
- [x] Emendar ADR 0017 para AGENTS/SOUL/USER, versionamento, CAS e autoridade.
- [x] Nao alterar documentos privados nem instalar editor.

**Aceite:** contrato autorizado pela solicitacao de execucao do operador em 2026-10-16.

### AH1. Contrato de documentos no Global Agent

- [x] Implementar enum/DTO/erros, resolucao fixa e leitura diagnostica.
- [x] Implementar escrita atomica, snapshots exatos, validacao e conflito por revisao.
- [x] Reutilizar lock por HOME fisico, com testes de processos e liberacao.
- [x] Compartilhar sincronizacao com `writeSoul`, mantendo contrato legado.
- [x] Cobrir ausencias, vazio, paths proibidos, limites e falhas de I/O.

**Aceite:** fixtures dos tres documentos independentes; context() sem regressao.

### AH2. Transporte HTTP e gate de operador

- [x] Declarar GET/PUT, parametros, payload, sucesso e erros.
- [x] Implementar handlers, erros discriminados e autoridade do canal confiavel.
- [x] Aplicar gate ao PUT legado; testar ausencia de bypass por bearer/header.
- [x] Gerar clients e validar o contrato publico.

**Aceite:** servidor A e cliente B nunca escrevem no HOME de B por engano.

### AH3. Tela de leitura com abas

- [x] Extrair `AgentView` para `AgentHarnessLayout`.
- [x] Remover tipos/helpers/imports locais que ficarem sem uso.
- [x] Reutilizar Frame; implementar barra `1/2/3`, scroll, loading, erro e ajuda.
- [x] Ajustar title da paleta para "Open Agent Harness".
- [x] Manter rota interna `agent`, `positronic.agent.open`, slash e keybind legado.
- [x] Preservar origem ao reabrir a rota; incluir guard interno de navegacao e
      testa-lo com operacao/rascunho pendente e demais rotas sem guard.
- [x] Atualizar descricao de `positronic_agent` em `packages/tui/src/config/keybind.ts`.
- [x] Remover apenas a consulta e apresentacao de tokens desta tela.

**Aceite:** tres previews independentes, incluindo AGENTS, sem projeto ativo.

### AH4. Editor, recuperacao e persistencia

- [x] Adicionar `read-error`, validar temporario e atualizar todos os consumidores.
- [x] Conectar `e` ao editor com basename e ambiente LazyVim preservados.
- [x] Implementar busy, captura de alvo, cancelamento, ausencia e no-op.
- [x] Implementar PUT por revisao, refetch e retencao de rascunho em falhas.
- [x] Implementar reconciliacao manual, resposta incerta e confirmacao de descarte.

**Aceite:** nenhum erro do editor ou conflito sobrescreve um documento real.

### AH5. Testes e aceite operacional

- [x] Executar matriz abaixo e typecheck agregado.
- [x] Executar smoke LazyVim em POSITRONIC_HOME de fixture, com tres documentos.
- [x] Confirmar hot reload no proximo turno V1/V2, sem reiniciar servidor.
- [x] Registrar evidencias reais, sem declarar smoke remoto indisponivel como aprovado.

### AH6. Fechamento documental e politica de publicacao

- [x] Atualizar este plano incrementalmente, com resultados e SHAs reais.
- [x] Atualizar ADR 0017, arquitetura e guia de testes existente aplicavel ao harness.
- [x] Regenerar capabilities a partir dos contratos/JSDoc; ajustar derivacao do
      namespace do gerador, nunca editar agent.md gerado.
- [x] Incluir o plano no indice de plans na fase de implementacao.
- [x] Commit/push somente quando solicitados; seguir diretrizes do submodulo.

## 8. Arquivos previstos

Paths de codigo relativos a `source/opencode`:

| Arquivo | Alteracao prevista |
|---|---|
| `packages/positronic-global-agent/src/service.ts` | Interface, helper compartilhado, leitura/escrita de harness |
| `packages/positronic-global-agent/src/paths.ts` | reutilizar paths; helper de snapshot somente se necessario |
| `packages/positronic-global-agent/test/service.test.ts` | regressao identidade/contexto e escrita legada |
| `packages/positronic-global-agent/test/harness.test.ts` | novo: persistencia e conflitos dos tres documentos |
| `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts` | schemas/endpoints/erros |
| `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts` | handlers e gate |
| `packages/opencode/test/server/httpapi-positronic-harness.test.ts` | novo: contratos e autoridade |
| `packages/tui/src/feature-plugins/positronic/routes.tsx` | substituir AgentView, alinhar titulo da paleta e preservar origem |
| `packages/tui/src/config/keybind.ts` | alinhar descricao de positronic_agent |
| `packages/tui/src/context/route.tsx` e teste focado em `packages/tui/test/` | guard interno de navegacao com cleanup e regressao das demais rotas |
| `packages/tui/src/feature-plugins/positronic/agent-harness/layout.tsx` | novo: composicao e operacoes |
| `packages/tui/src/feature-plugins/positronic/agent-harness/tabs.tsx` | novo: barra e preview |
| `packages/tui/src/feature-plugins/positronic/agent-harness/bindings.ts` | novo: bindings puros por modo |
| `packages/tui/src/feature-plugins/positronic/agent-harness/api.ts` | novo: DTOs, requests e erros tipados |
| `packages/tui/src/editor.ts` e `packages/tui/test/editor.test.ts` | read-error, limite opcional e regressao |
| Consumidores de openEditor em `packages/tui/src/` e respectivos testes | tratar nova union, inclusive wrappers de Projects/Skills/Schedules e MCP |
| `scripts/generate-capabilities-docs.ts` | namespace comum de agent e tags das novas capabilities |
| `packages/client/src/generated*` | regenerar, somente quando houver diff |

Nao criar framework generico de editores ou dezenas de componentes.
Ajuda, estados e tipos podem permanecer nos quatro modulos da feature;
a pequena extensao de navegacao descrita em 5.2 e uma dependencia compartilhada.
Criar testes TUI `agent-harness-{route,bindings,http,wireframes}.test.{ts,tsx}`
conforme a responsabilidade, sem colocar testes na raiz do fork.
Inventariar consumidores de `OpenEditorResult` antes de modificar sua union.

A implementacao acrescenta tambem `src/harness.ts` no Global Agent e modulos
`groups/harness.ts` / `handlers/harness.ts` no HTTP, mantendo schemas separados
da leitura limitada do body e das verificacoes de autoridade.

## 9. Matriz de validacao

| Camada | Cenarios obrigatorios |
|---|---|
| Leitura | tres paths corretos, ausencia, vazio, I/O, conteudo completo, override HOME |
| Escrita | tres destinos, limites UTF-16/UTF-8 e Unicode, CRLF/newline, no-op, snapshot exato/vazio, criacao sem snapshot, 0600/0700 |
| Conflito | revisao stale, ausencia/vazio, hash obrigatorio, criacao/remocao concorrente, PUT legado/novo e dois processos com mesmo HOME fisico |
| Lock | exclusao por HOME, timeout, cancelamento, liberacao, owner morto e GET sem criar estado |
| Seguranca | IDs invalidos, traversal, symlinks abaixo da raiz, raiz configurada via symlink, arquivos nao regulares, sem listar tokens/versions na API |
| Autoridade | canal local aceita; HTTP inclusive localhost nao grava; bearer/Basic/header/URL/credencial MCP nao elevam; GET anonimo segue config; plugins confiaveis documentados |
| Falhas | snapshot/write/rename falham sem substituir original; temporario eliminado/invalido; limpeza; resposta PUT perdida apos rename e GET de reconciliacao |
| HTTP | metodos/payloads/status, reasons, 400/401/403/409/413/500/503, corpo JSON limitado, clients atualizados |
| TUI | abas por tecla/clique, requests independentes, refresh, ajuda, retorno, scroll |
| Async | alvo capturado, respostas atrasadas, double-submit, busy, paleta/retorno, rascunho preservado, R nao troca base e reconciliacao explicita |
| Editor | VISUAL precede EDITOR, no-editor, spawn-error, :cq, no-op, XDG LazyVim |
| Visual | 60x20, 80x24, 120x40; caminho longo, linhas longas, Markdown e Unicode |
| Runtime | proximo turno rele AGENTS/SOUL/USER, limites e ausencia continuam validos |

### 9.1 Comandos de gates

Executar cada bloco no **cwd indicado**, nao rodar testes da raiz.
Os arquivos abaixo foram implementados; resultados da execucao constam em 13.1.

**Cwd `source/opencode/packages/positronic-global-agent`:**

```bash
bun typecheck
bun test test/
```

**Cwd `source/opencode/packages/opencode`:**

```bash
bun typecheck
bun test test/server/httpapi-positronic-harness.test.ts
bun test test/server/httpapi-authorization.test.ts
bun test test/system-context/positronic.test.ts
bun test test/f1-v2-integration.test.ts
```

**Cwd `source/opencode/packages/tui`:**

```bash
bun typecheck
bun test test/feature-plugins/positronic/agent-harness-route.test.ts
bun test test/feature-plugins/positronic/agent-harness-bindings.test.ts
bun test test/feature-plugins/positronic/agent-harness-http.test.tsx
bun test test/feature-plugins/positronic/agent-harness-wireframes.test.tsx
bun test test/editor.test.ts
bun test test/feature-plugins/positronic/projects-edit.test.tsx
bun test test/feature-plugins/positronic/projects-tabs.test.tsx
bun test test/feature-plugins/positronic/skills-wireframes.test.tsx
bun test test/feature-plugins/positronic/mcp-setup-editor.test.tsx
```

Adicionar gates focados para consumidores indiretos do editor que forem alterados,
incluindo Schedules/Skills e as suites existentes de prompt/sessao pertinentes.
Nao limitar regressao ao teste do helper.

**Cwd `source/opencode/packages/client`:**

```bash
bun run generate
bun typecheck
```

`check:generated` regenera e compara a arvore com o indice Git, portanto falha
se os novos gerados ainda estiverem como diff nao staged, mesmo estando corretos.
Executa-lo depois de revisar e colocar os gerados no indice, ou verificar
idempotencia comparando os arquivos antes/depois de uma segunda geracao em
fixture temporaria. Nao usar essa falha esperada para descartar diffs legitimos.
Quando os gerados estiverem no indice revisado, executar no mesmo cwd:

```bash
bun run check:generated
```

Se nao houver staging autorizado nesta entrega, registrar a verificacao
de idempotencia e deixar esse gate para a preparacao do commit.

**Cwd `source/opencode`:**

```bash
bun run docs:capabilities
bun run docs:capabilities:check
```

**Cwd do superprojeto:**

```bash
./positronic/scripts/positronic-typecheck.sh
git diff --check
git -C source/opencode diff --check
```

Nao mascarar erros com `|| true`. Confirmar scripts e suites no checkout
da implementacao; adicionar regressao dos demais consumidores se o editor mudar.

### 9.2 Smoke manual em fixture

1. Preparar `POSITRONIC_HOME` absoluto temporario com AGENTS, SOUL e USER pequenos
   e distinguiveis; isolar runtime/XDG/TMPDIR nessa fixture. Manter o HOME real
   do operador para o editor e preservar os overrides `POSITRONIC_EDITOR_XDG_*`,
   ou copiar uma configuracao de editor para fixture. Alterar somente HOME sem
   configurar os overrides pode impedir LazyVim de carregar. Rodar a TUI em
   tmux e encerrar explicitamente o processo/servidor de fixture ao concluir.
2. Abrir `/agent-harness` sem projeto ativo; validar aba 1 e title da paleta.
3. Percorrer abas por `1/2/3` e clique, scroll, ajuda, refresh e retorno.
4. Com `VISUAL=nvim` ou `EDITOR=nvim`, confirmar LazyVim carregado e editar cada aba.
5. Salvar com `:wq`; verificar destino na fixture, snapshot e preview atualizado.
6. Cancelar com `:cq` e sair com `:q!` sem `:w` previo; confirmar ausencia de PUT.
   Testar `:w` seguido de `:q!` separadamente: retorna o rascunho salvo e pode gerar PUT.
7. Repetir sem editor e com executavel inexistente; terminal deve permanecer funcional.
8. Alterar arquivo por writer cooperante durante edicao; confirmar 409,
   preservar rascunho e reconciliar manualmente com nova base confirmada.
   Testar `R`, cancelamento da recuperacao e novo conflito durante reconciliacao.
9. Simular falha antes do rename, resposta perdida depois do rename e refresh
   apos PUT; verificar mensagens distintas, GET de reconciliacao e ausencia
   de repeticao automatica da escrita.
10. Remover documento da fixture; leitura nao cria, edicao exige confirmacao.
11. Fazer novo turno e validar releitura do harness, inclusive V2.
12. Em cliente separado, confirmar leitura do HOME do servidor e bloqueio de escrita
    sem canal local confiavel, inclusive attach HTTP em localhost e servidor
    sem auth configurada. Registrar indisponibilidade se nao houver ambiente.
13. Reabrir slash/paleta na propria rota; validar retorno a origem e protecao
    contra navegacao com operacao ou rascunho pendente.

Nao usar conteudo privado real nos snapshots de teste ou no registro do smoke.

## 10. Riscos e rollback

| Risco | Mitigacao |
|---|---|
| Gravar HOME errado em attach | transporte API; path informativo vindo do servidor |
| Perda por preview truncado | leitura integral, teto explicito e nunca editar contexto |
| Escalada pela API legada | gate de operador tambem no PUT de identidade |
| Perda de rascunho em 409/500/503 ou falha de transporte | retencao em memoria e reconciliacao manual; encerramento abrupto nao e coberto |
| Resposta PUT perdida apos publicar | GET de reconciliacao e nenhuma repeticao automatica com nova revisao |
| LocalOperator interpretado como prova humana | explicitar plugins confiaveis e limite da autoridade do host |
| Arquivo temporario removido virar documento vazio | erro explicito no helper antes de conectar PUT |
| LazyVim nao carregar | preservar overrides XDG; smoke real, sem configurar desktop |
| Terminal quebrado | helper compartilhado e testes de restauracao em todas as saidas |
| Fechar rota com rascunho/ajuda | bindings por modo e guard interno para navegacao via paleta |
| Race de writer externo nao cooperante | releitura final e limite de garantia documentado |
| Regressao de contexto/SDK | suites V1/V2, API aditiva e clients regenerados |

Rollback de UI: voltar a composicao anterior sem remover arquivos globais.
Rollback de backend: retirar endpoints novos sem alterar o formato dos documentos;
manter o gate de seguranca corrigido no endpoint legado.
Recuperacao de conteudo: selecionar snapshot anterior e restaurar somente por
acao explicita do operador, nunca automaticamente durante rollback de codigo.
Nao apagar `identity/versions`, recriar templates nem copiar bancos.

## 11. Definition of Done

- [x] `/agent-harness` abre "Agent Harness", preservando rota interna e retorno.
- [x] Abas `1 AGENTS.md`, `2 SOUL.md`, `3 USER.md` exibem somente seu documento.
- [x] Tela nao consulta tokens e funciona sem projeto ou sessao.
- [x] `e` abre Neovim/LazyVim pelo helper existente, com ambiente correto.
- [x] Save publica no servidor e retorna a mesma aba; cancel/no-op nao gravam.
- [x] Ausencia, vazio, erro, excesso de tamanho e autoridade sao distinguiveis.
- [x] Substituicoes dos tres arquivos guardam snapshot exato; criacao nao inventa
      revisao anterior. Rename, permissoes, revisao e lock por HOME estao cobertos.
- [x] PUT legado nao permite contornar gate ou sincronizacao.
- [x] Conflitos/erros de PUT preservam rascunho; rebase e manual e confirmado,
      resposta incerta e reconciliada por GET, sem force overwrite automatico.
- [x] Temporario ausente nao apaga documento; renderer sempre retorna funcional.
- [x] Hot reload e limites de contexto permanecem validos em V1/V2.
- [x] Gates de implementacao passam, geracao e idempotente e smoke isolado tem
      evidencia registrada; check contra indice e feito ao preparar o commit.
- [x] ADR, capabilities geradas, guia existente e plano refletem a entrega real.
- [x] Commits e push executados apos solicitacao explicita, seguindo o fluxo do submodulo; sem estado privado.

## 12. Decisoes aprovadas pelo operador (2026-10-16)

1. Ordem das abas AGENTS/SOUL/USER e tecla `e` para documento ativo.
2. Edicao humana por rascunho/API, sem abrir diretamente o path persistido no cliente.
3. Escrita v1 exclusiva do canal local confiavel, incluindo plugins confiaveis
   do host; HTTP inclusive localhost somente leitura, conforme auth existente.
4. Snapshot exato de documentos anteriores no diretorio de versoes existente,
   substituicao atomica e lock compartilhado por HOME fisico.
5. Novos limites de gravacao de 8.000/6.000/6.000 unidades UTF-16; teto
   operacional de 1 MiB, UTF-8 estrito e limiares de contexto preservados.
6. Criacao de ausente somente por edicao confirmada, nunca por leitura.
7. Sem tokens nesta TUI; suas APIs/CLI permanecem disponiveis.
8. Sem renomear rota interna/namespace nem instalar/configurar LazyVim.
9. Politica de raiz fisica confiavel com symlinks abaixo dela recusados.
10. Recuperacao manual com confirmacao de nova base; retencao em memoria
    protege falhas normais de PUT, com guard interno de navegacao e sem
    persistencia de rascunho apos crash.

## 13. Historico

| Data | Estado | Evidencia |
|---|---|---|
| 2026-10-16 | Rascunho revisado para aprovacao | Revisao estatica da rota, servico, paths, HTTP, autorizacao, consumidores do editor, FileLock, gerador e scripts de validacao. Corrigidos limites UTF-16/contexto, fronteira de confianca local/plugins, snapshots, concorrencia, paths, recuperacao, guard de navegacao e gates. Baseline de screenshot/permissoes privadas nao comprovado nesta revisao. Somente este plano alterado; nenhuma implementacao ou suite de runtime executada. |


### 13.1 Execucao e evidencias (2026-10-16)

Contrato aprovado pela solicitacao explicita de executar este plano. Baseline:
superprojeto `9150e7bc8f468bed7f403965ee7bc3db9abdcb50`, fork
`33af7b95f22fbacba2cdea6597a2012f9321d58a`. O fork estava limpo antes da
implementacao. Documentacao publicada no commit `992f7c29f` do `main`; codigo
publicado no commit `2500932b3` de `fork-tracking-main`, com o gitlink atualizado
no `main`. Nenhum documento do harness no HOME real foi lido ou alterado.

**Implementacao:** quatro modulos da TUI, servico diagnostico/persistencia em
`packages/positronic-global-agent/src/harness.ts`, contratos em
`groups/harness.ts` e handlers em `handlers/harness.ts`. O namespace, a rota
interna e o payload legado de identidade foram preservados. Snapshot sem
mudanca foi eliminado; `writeSoul` usa o mesmo lock e publica pelo mesmo helper.
Erros do body sao sanitizados antes de schema diagnostics. O body aceita o
custo de escapes JSON e e limitado tambem quando enviado em chunks; no adapter
Node, a leitura encerra sem destruir o socket antes de entregar 413.

**Correcoes encontradas durante o aceite:**

- `LocationServiceMap` nao tinha vinculo ao proprio mapa ao montar extensoes
  globais que dele dependem (JournalAccess); isso bloqueava o carregamento real
  de instancias. `packages/core/src/location-services.ts` passou a vincular esse
  servico ao mapa dono. Teste novo `location-map-extension.test.ts` e a suite
  `location-layer.test.ts` cobrem identidade do mapa, cache e isolamento.
- O teste de contexto V2 capturava dependencias de placement de Journal/Memory
  sem fixture; agora essas dependencias sao isoladas explicitamente, mantendo
  o Global Agent real e testando escritas CAS nos tres documentos entre turnos.
- Uma assercao antiga de Schedules esperava um comando literal que a tela atual
  ja nao exibe; foi alinhada a instrucao existente "reauthorize in the CLI".
- Atalhos da tela podiam receber letras digitadas na paleta. O layer agora usa
  `OPENCODE_BASE_MODE`, com teste de eventos reais em modo modal.
- O slash TUI colidia com o comando legado de prompt do servidor. Autocomplete
  agora prioriza slashes TUI e a submissao exata despacha localmente antes de
  exigir modelo, criar sessao ou chamar LLM. Com argumentos, o comando remoto
  continua disponivel. A tentativa inicial de diagnostico usou somente texto
  sintetico e foi recusada pelo provider; depois da correcao, o total de sessoes
  da fixture ficou inalterado ao abrir o slash. Nenhuma chamada paga foi usada
  como gate de aceite.
- `<code>` ocultava sintaxe Markdown por default; todos os previews do harness
  agora usam `conceal=false`. O smoke confirmou marcadores da fonte visiveis.
- O gerador apagaria um apendice manual ja versionado de Journal. O apendice
  foi incorporado ao descriptor do gerador, preservando integralmente esse
  documento e permitindo o gate de geracao sem remover orientacao existente.

**Resultados dos gates:**

| Cwd / gate | Resultado |
|---|---|
| `packages/positronic-global-agent`: `bun test test/` | 42 passaram; baseline anterior: 13 |
| `packages/opencode`: harness HTTP + authorization + system-context/positronic + f1-v2-integration | 27 passaram |
| `packages/tui`: harness (incluindo modal), editor, Projects, Skills, MCP, Schedules, prompt e sessao | 153 passaram, 23 snapshots; baseline inicial editor/Projects: 27 |
| `packages/core`: location-map-extension + location-layer | 5 passaram |
| Typecheck por pacote (Global Agent, opencode, TUI, Core, Client, SDK JS) | passou |
| `positronic-typecheck.sh` | 13 workspaces passaram |
| Client: generate + typecheck + check:generated | passou; contrato Client V2 nao precisou de diff |
| SDK JS: `packages/sdk/js/script/build.ts` | regenerado para a superficie experimental; segunda geracao idempotente |
| `docs:capabilities` + `docs:capabilities:check` | passou; agent e indice gerados |
| Diff/links/formatacao | conferidos ao fechamento |

O SDK que cobre estas rotas experimentais e `packages/sdk/js/src/v2/gen`;
por isso seus gerados mudam mesmo quando `packages/client/src/generated*`
permanece identico. Os gerados nao foram editados manualmente. A verificacao de
idempotencia do SDK compara hashes de todos os arquivos `.ts` gerados antes e
depois da segunda execucao, sem staging. `check:arch` nao existe neste checkout.

**Smoke real:** fixture sintetica em
`/tmp/positronic-agent-harness-smoke-20261016`, com HOME do operador preservado
apenas para carregar Neovim/LazyVim e runtime/XDG/TMPDIR isolados. Evidencias:
`evidence.json`, `server-evidence.json`, `sdk-idempotence.json` e
`tui-{60x20,80x24,120x40}.txt`. O indicador `lazyvim.txt` registra somente
`true`, sem copiar configuracao pessoal. Os processos tmux/servidor de fixture
foram encerrados explicitamente.

- Tres documentos salvos no LazyVim com destino correto, retorno a mesma aba e
  snapshots exatos. Cancelar `:cq`, `:q!` sem `:w` e no-op nao alteraram arquivos
  nem inventario de snapshots; `:w` seguido de `:q!` publicou o texto salvo.
- Writer cooperante em outro processo mudou USER durante a edicao: 409 manteve
  rascunho e base; `R`, cancelamento de descarte e cancelamento da reconciliacao
  nao gravaram. Nova base confirmada e reconciliacao manual publicaram via CAS,
  retendo snapshot exato da versao externa.
- Arquivo ausente: refresh nao criou; confirmar criacao e sair vazio nao criou;
  resultado nao vazio criou sem snapshot anterior ficticio.
- Abas por tecla e clique; ajuda e retorno; reabertura pela paleta preservou
  origem; slash abriu a rota; Home/End percorreram 150 linhas. Dimensoes reais
  60x20, 80x24 e 120x40 mantiveram as tres abas. Sem editor e com executavel
  inexistente, terminal e troca de abas continuaram funcionais.
- Servidor real: `Server.fetchLocal` leu/gravou os tres IDs. HTTP loopback
  retornou `editable=false` e recusou PUT novo e legado com 403. Processo cliente
  separado, com POSITRONIC_HOME proprio, recebeu o path/conteudo do servidor A.
  Este smoke comprova processos separados em loopback, sem alegar cross-host.
- Falhas de snapshot/temporario/rename, lock ocupado, cancelamento, owner morto,
  raiz fisica compartilhada e resposta PUT perdida foram exercitadas por testes
  automatizados em fixtures; resposta incerta usa GET sem repetir a mutacao.
- Releitura apos escrita nos tres documentos foi validada nas suites V1/V2,
  sem provider pago e sem reiniciar o servico; limites de contexto preservados.
