# Plano de implementação — transições de escopo MCP guiadas pela TUI

- **Data:** 2026-10-02
- **Status:** arquivado (2026-10-17) — implementação concluída; smoke operacional do bench delegado para [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) item **R9**
- **Capability:** `experimental.positronic.mcp.*` (F2)
- **Plano pai:** [Capability MCP](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) (arquivado em 2026-10-17)
- **Decisão vigente:** [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md)
- **Pendência delegada:** aceite do percurso TUI real dos 4 servidores e fixture CI sem credenciais — ver [CAPABILITIES_RESIDUAL_PLAN](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) item **R9**. Smoke de runtime e transição em sessão `serve` ativa registrado em `TEST-GUIDE.md`.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada contra o
> código real confirmou que **todos os 6 itens do §7 (DoD)** foram
> entregues:
>
> - **Backend** — `previewTransition()` + `applyTransition()`
>   implementados em `httpapi/handlers/positronic.ts:1073-1108`;
>   fingerprint + idempotencyKey + confirmationId + snapshot +
>   recovery + journal fail-closed operacionais.
> - **HTTP** — 4 endpoints tipados em
>   `groups/positronic.ts:1265-1304` + handlers em
>   `handlers/positronic.ts:1558-1561`; gate `operator-admin` em
>   `requireMcpOperator()`.
> - **TUI** — picker + assistente em
>   `tui/src/feature-plugins/positronic/mcp/{managed-api,manage,layout}.tsx`;
>   2 testes verdes em `mcp-{managed-api,route}.test.ts`.
> - **Mecanismo de atualização sem reinício** — `LocalMcpConfig.refreshKey`
>   derivado de `revision:configurationId:config.revision` em
>   `positronic-mcp-docker/src/{managed,service}.ts`; upstream
>   consome o `refreshKey` para invalidação automática de cache.
> - **Detalhe separado** — escopo/ativação/disponibilidade em
>   três linhas/cartões no `manage.tsx` com ação contextual.
> - **ADR e docs** — ADR 0004-ter atualizada; docs operacionais
>   alinhadas; `bun run generate` sem diff em `packages/client`.
>
> **Estado dos testes (auditoria 2026-10-17):**
> - `positronic-mcp-docker/test/managed.test.ts`:
>   **28 pass / 149 expect** (§6 declarava 26 — desatualizado).
> - `opencode/test/server/httpapi-positronic-mcp.test.ts` +
>   `httpapi-authorization.test.ts`:
>   **14 pass / 50 expect** (§6 declarava 14 — bate).
> - `tui/test/feature-plugins/positronic/mcp-{managed-api,route}.test.ts`:
>   **2 pass / 15 expect** (§6 declarava 2 — bate).
>
> **Único item genuíno em aberto:** smoke `tools/list` para
> AgentMail/Deep Research/Notes + reconexão em sessão Positronic
> ativa. Khan Calendar já foi validado em 2026-10-02 (vide §6).
> Delegado para o plano residual como **R9**. Este plano
> permanece em `closed/` como referência histórica.
- **Objetivo:** transformar `local → global`, `global → local` e a edição posterior dos projetos locais em fluxos guiados. O operador escolhe alcance, projetos, compartilhamento de dados e ativação; o backend prepara, valida, arquiva e aplica as configurações.

## 1. Contexto e diagnóstico verificado

O inventário separa `scope`, `activated` e configuração. Global usa um arquivo em `$POSITRONIC_HOME/mcp/servers/<id>.json`; Local usa um arquivo por projeto liberado em `<projectRoot>/.positronic/mcp/servers/<id>.json`. O runtime só publica tools quando ativação, imagem, configuração, projeto (quando local) e allowlist passam pelos gates.

Hoje [`ManagedServers.scope()`](../../../source/opencode/packages/positronic-mcp-docker/src/managed.ts) troca o escopo, esvazia `allowedProjects`, gera outro `configurationId`, grava o inventário e remove os arquivos da configuração anterior. Preserva `activated: true`. A [TUI MCP](../../../source/opencode/packages/tui/src/feature-plugins/positronic/mcp/manage.tsx) pede apenas o ID na ida para Global; a volta para Local não pede projetos. Após a troca, o menu mostra `Deactivate` porque o gate de ativação ainda está ligado, enquanto o status efetivo é `pending-configuration` ou `unassigned`. O operador precisa descobrir sozinho as ações `Configure`, `Discover and allow tools` e `Allow project`. Esta última exige digitar path/ID e não cria a configuração do novo projeto.

O caso de `khan-calendar` observado em 2026-10-02 confirmou `scope: global`, `activated: true`, ausência da nova configuração global e remoção da configuração local. O diretório de dados montado permaneceu; o arquivo que descrevia rede, mount e tools não. O cartão de detalhes também considera qualquer arquivo de configuração como `configured`, mesmo quando o status é `pending-tools`, `image-missing` ou `error`.

Este plano não propõe copiar silenciosamente uma configuração local para todos os projetos: isso poderia compartilhar dados e credenciais privados. A confirmação tipada do ID continua necessária para ampliar o alcance, além da credencial de operador já exigida pelo endpoint HTTP.

## 2. Resultado esperado e decisões de produto

1. **Uma única tarefa para o operador.** `Switch Global/Local` abre um assistente com etapas claras: destino, projetos (se Local), origem das configurações, revisão do alcance e confirmação. Ao concluir, a TUI exibe o resultado e o próximo passo apenas se houver impedimento real.
2. **Projetos por seleção, não por digitação.** A lista vem de `GET /experimental/positronic/projects`, usa `projectKey` como identidade e mostra nome, path canônico e estado de registro. Entradas sem `summary` (projetos órfãos/com erro) aparecem como indisponíveis, com o motivo. Busca incremental, seleção múltipla por espaço/clique, contador e revisão final. Projeto atual registrado pode vir destacado, mas nenhum projeto é liberado sem confirmação. “Todos os projetos” é uma ação explícita e aparece como decisão de alcance amplo.
3. **Ativação explícita ao concluir.** O assistente pergunta `Ativar ao concluir?`, inicialmente preenchido com o valor anterior de `activated`. Se a nova configuração não passar nos gates, não publica tools e explica o impedimento. A prévia mostra de forma separada `Escopo`, `Ativação solicitada` e `Disponibilidade prevista`.
4. **Configuração proposta pelo backend.** Rede e allowlist podem ser sugeridas a partir de uma configuração existente; o backend compara configurações locais e aponta diferenças. Mounts são mostrados com source, target e modo, com confirmação específica de compartilhamento para Global ou para múltiplos projetos locais. Nenhum segredo é lido ou exibido. Quando não houver um modelo seguro, o assistente pede apenas os campos faltantes ou permite salvar um rascunho desativado.
5. **Sem perda silenciosa.** Configurações anteriores são arquivadas antes da aplicação, com identificador de recuperação. Cancelar a prévia não muda nada. Erro de aplicação preserva o estado anterior ou deixa a nova instalação inequivocamente desativada, com ação de recuperação visível.
6. **Mesma regra em TUI, HTTP e CLI.** Todas as superfícies usam o mesmo serviço de transição. Nenhum comando antigo pode continuar chamando a troca direta e destrutiva sem passar por prévia, revisão e arquivamento.

### Critério de disponibilidade

`activated` representa a escolha do operador; `status` representa a disponibilidade efetiva. O painel deve exibir ambos, além do escopo. `ready` só aparece quando ao menos uma tool é permitida e os gates necessários passam. Em Local, o status deve ser calculado por projeto; um único rótulo `unassigned` no projeto corrente não resume a situação dos demais projetos liberados.

## 3. Fluxos da TUI

### 3.1 Local → Global

1. O operador escolhe `Switch to Global`. A TUI obtém a prévia administrativa com os projetos atualmente liberados, as diferenças entre suas configurações, tools, mounts e o alcance futuro.
2. Se houver mais de uma configuração local, escolhe qual usar como **modelo**; o backend não escolhe arbitrariamente. A TUI apresenta rede e allowlist propostas e permite revisar as ferramentas. Mounts/credenciais do modelo aparecem somente como metadados; compartilhar os mesmos paths em todos os projetos exige confirmação específica. Também é possível fornecer outros mounts ou deixar o destino desativado para completar depois.
3. A revisão mostra `Antes: projetos A, B` e `Depois: todos os projetos`, o perfil global proposto, estado de ativação desejado e impedimentos. O operador digita o ID para confirmar o aumento de alcance.
4. O backend revalida a prévia, prepara o arquivo global, arquiva as configurações locais, aplica o novo registro e só publica tools se o perfil final estiver válido e a ativação tiver sido escolhida. A TUI mostra resultado, projetos afetados e caminho/ID do arquivo de recuperação.

### 3.2 Global → Local

1. O operador escolhe `Switch to Local` e abre o seletor de projetos registrados. A lista mostra nomes e paths, suporta filtro sem perder marcações, seleção múltipla, navegação por teclado/mouse e estado vazio com link/atalho para `/projects`.
2. O projeto atual pode ser pré-selecionado **como proposta** se estiver registrado; o operador revisa a lista. Zero projetos é aceito apenas se escolher explicitamente `Salvar como Local desativado, sem projetos`.
3. O backend propõe uma configuração por projeto com base no perfil global. Rede e tools podem ser reaproveitadas após revisão; mounts que apontam para dados compartilhados exigem decisão explícita: reutilizar nos projetos escolhidos, informar override por projeto ou deixar os projetos afetados desativados/pendentes. Não inferir paths a partir do nome do projeto.
4. A revisão mostra exatamente quais projetos ganharão acesso e se compartilharão o mesmo diretório de dados. O backend prepara todos os perfis selecionados e aplica a mudança. Falha em qualquer projeto impede publicação parcial sem escolha explícita do operador.

### 3.3 Editar projetos de um servidor já Local

Substituir `Allow project` e `Revoke project` com entrada livre por `Manage allowed projects`, reutilizando o seletor. A TUI compara conjunto atual e pretendido (`adicionar`, `manter`, `remover`), preserva perfis dos mantidos e pede decisão sobre configuração dos novos. O backend cria os perfis novos, arquiva os removidos e altera `allowedProjects` numa operação coordenada. Remoção revoga chamadas imediatamente. Para administração avançada, edição de rede, mounts e tools por projeto continua disponível no detalhe do projeto selecionado.

### 3.4 Navegação e estados

- O assistente é uma pequena máquina de estados (`choose-target → choose-projects/template → review-config → preview → confirm → applying → result`). `Esc` volta ou cancela sem mutação até `applying`; após o commit, mostra resultado e recuperação.
- Toda entrada textual tem foco modal: bindings da rota MCP ficam restritos ao modo `base`, como no ajuste já feito em `manage.tsx`. `a`, `r`, `q` e teclas numéricas não podem disparar ações enquanto um campo de texto ou seletor modal recebe input.
- Enquanto aplica, bloquear submissões repetidas, manter `server.id` selecionado mesmo ao mudar de aba e atualizar inventário, configuração, status e sessão MCP ao final. Em `409`, refazer a prévia e pedir nova confirmação; nunca reenviar cegamente.
- Painel de detalhe: três linhas/cartões separados (`Scope`, `Activation`, `Availability`). Mostrar ação contextual `Complete global setup`, `Choose local projects`, `Review pending tools` ou `Fix validation error` conforme o status retornado pelo backend. `configured` não pode ser inferido só pela existência de um arquivo.
- Em terminais estreitos, o seletor vira página própria; em largura maior, lista e resumo ficam lado a lado. Marcação, filtro, foco e rolagem não se perdem ao abrir detalhes de um projeto.

### 3.5 Ajuste de usabilidade após os testes de campo (2026-10-02)

- O resumo Local mostra a quantidade de projetos com configuração completa, o diretório da sessão e o acesso efetivo **nesta sessão**. Cada projeto mantém seu próprio estado. A ação `Next` prioriza o projeto que precisa de configuração, ferramentas ou correção de imagem.
- A configuração de rede, mounts e ferramentas é editada numa única tela. Quando há vários projetos pendentes, o operador pode aplicar a mesma configuração a todos; compartilhar mounts graváveis nesse passo exige confirmação específica.
- Retirar o acesso Local revoga imediatamente as chamadas, mas preserva a configuração do projeto como perfil inativo. Reatribuir o projeto reaproveita esse perfil se a identidade da configuração ainda corresponder ao servidor. `Delete a saved project setup` exclui explicitamente o perfil inativo. Excluir o servidor inclui esses perfis no backup e os remove.
- `Activation: on` expressa a escolha do operador; os estados por projeto são calculados mesmo com o servidor desligado, de modo que `Project setups complete` não seja confundido com ativação.

## 4. Contrato de backend proposto

Criar no pacote `@positronic/mcp-docker` um serviço de **preview + apply** para transições de escopo e reconciliação dos projetos locais. HTTP e CLI chamam esse serviço; a TUI não orquestra uma sequência de `scope`, `allow-project` e `save-config` independente.

### 4.1 Preview sem mutação

Entrada sugerida: `{ id, targetScope, expectedServerRevision, projectKeys?, sourceProjectKey?, mountDecisions?, activateWhenReady? }`. O backend resolve `projectKeys` pelo serviço Projects e usa paths canônicos. Para Local → Global, `sourceProjectKey` identifica o perfil-modelo quando houver mais de um. `mountDecisions` explicita compartilhamento ou overrides; nenhum booleano genérico autoriza todos os mounts sem prévia.

Resposta tipada: servidor e revisão atuais, conjunto de projetos antes/depois, perfis de origem e destino com revisões, diferenças de rede/tools/mounts, ferramentas que seriam publicadas, avisos, bloqueios, disponibilidade prevista por projeto, dados faltantes, confirmação exigida, e `previewToken`/fingerprint. Não retornar conteúdo de credenciais. Preview administrativa exige token de operador se incluir paths/mounts privados.

O fingerprint cobre revisão do servidor, revisões/identidades das configurações lidas, identidade da imagem, `projectKey` + path canônico dos projetos selecionados e decisões do operador. Aplicação com prévia obsoleta devolve `409` e não escreve nada.

### 4.2 Aplicação coordenada

Entrada sugerida: `{ proposal, previewToken, idempotencyKey, confirmationId? }`, onde `proposal` repete as escolhas normalizadas da prévia, inclusive `activateWhenReady`. O token identifica o fingerprint calculado para **essa** proposta; o backend não confia em campos da TUI sem recomputá-los. A confirmação tipada é obrigatória em Local → Global. O servidor revalida autorização de operador, fingerprint, projetos registrados, imagem, mounts, allowlist e política de escopo sob o lock do inventário. Descoberta de ferramentas pode validar nomes antes do commit, sem invocar tools; timeout/erro gera bloqueio explícito, não liberação ampla.

Ordem de escrita proposta:

1. Criar snapshot privado do registro e de **todos** os arquivos afetados, com permissões `0700/0600`, manifesto e identificador de recuperação; validar que o backup pode ser lido.
2. Preparar configurações de destino com novo `configurationId` em arquivos temporários. Para Local, preparar todos os projetos escolhidos. Nenhum arquivo temporário deve ser considerado efetivo pelo runtime.
3. Validar a configuração de destino e seus mounts/imagem/tools. Se houver bloqueios, abortar sem trocar o registro; opcionalmente permitir um commit **desativado** somente quando o operador escolheu explicitamente salvar um rascunho.
4. Publicar os arquivos de destino por rename atômico e, **por último**, gravar o inventário com novo escopo, projetos, `configurationId`, revisão e ativação final escolhida. O gate antigo deixa de valer no mesmo ponto em que o novo inventário aparece. Perfis antigos passam ao arquivo de recuperação; não apagá-los antes do commit.
5. Registrar auditoria `started/committed/failed`, resultado por projeto e referência do backup; atualizar a sessão MCP para desconectar clientes revogados e observar a nova configuração sem reinício.

Filesystem e Docker não formam uma transação única. Registrar um pequeno journal de aplicação/recovery para que falhas entre renames e escrita do inventário sejam detectadas no início seguinte; enquanto a aplicação estiver inconclusa, negar publicação do servidor. A repetição com a mesma `idempotencyKey` devolve o resultado anterior ou retoma a recuperação, sem duplicar concessões. Definir retenção e comando de rollback dos snapshots, sem apagar dados montados nem imagens.

### 4.3 Superfícies e compatibilidade

- Adicionar contratos `preview-scope-transition`, `apply-scope-transition`, `preview-project-selection` e `apply-project-selection` no grupo/handler HTTP Positronic, todos tipados. Novas mutações passam pelo gate `operator-admin`; o token remoto comum não basta. Gerar novamente o cliente após mudar `HttpApi`.
- `ManagedMcpApi` da TUI usa os novos endpoints. A operação antiga `action: "scope"` não pode permanecer como atalho público para `ManagedServers.scope()` destrutivo; migrar CLI `mcp server scope` para o mesmo serviço ou exigir o novo fluxo de prévia/confirm. `allow-project`/`revoke-project` também devem convergir para a reconciliação, mantendo apenas compatibilidade controlada durante a migração.
- O schema v2 de inventário/configuração pode continuar se `configurationId` e os perfis atuais forem suficientes. O formato do journal/snapshot e qualquer mudança de schema persistido devem ser registrados na ADR 0004-ter **antes** da implementação, como exigem as diretrizes do projeto.
- Preservar acesso aos registros já pendentes, inclusive `khan-calendar` Global sem configuração. O assistente deve começar em `Complete global setup` e não exigir voltar para Local para se recuperar.

## 5. Etapas de implementação

| Etapa | Entrega | Critério de saída |
|---|---|---|
| 0 | Atualizar ADR 0004-ter e contratos de preview/apply, estado do journal, recuperação e regras de mounts | Decisões registradas em ADR e contratos tipados |
| 1 | Serviço backend puro de cálculo da prévia, resolução por `projectKey`, diff e validação de perfis | Prévia sem escrita, com fingerprint e metadados de rede/tools/mounts |
| 2 | Executor com lock, fingerprint, backup, staging, commit por último, idempotência e recovery | Snapshot privado, journal fail-closed, retry e rollback cobertos por testes |
| 3 | Endpoints HTTP tipados, autenticação administrativa e CLI sobre o mesmo serviço | Escopo/projetos não têm mais mutação direta |
| 4 | Seletor de projetos reutilizável e assistente de escopo na TUI | Picker pesquisável, multisseleção, seleção explícita de todos e revisão |
| 5 | Estados de detalhe, avisos acionáveis, reconexão e documentação operacional | Escopo/ativação/disponibilidade separados; ação de recovery documentada |
| 6 | Verificação automatizada e aceite manual nos quatro servidores do bench | Testes automatizados passaram; smoke manual permanece pendente |

Implementação provável: `packages/positronic-mcp-docker/src/managed.ts` e novo módulo de transição; `packages/opencode/src/server/routes/instance/httpapi/{groups,handlers}/positronic.ts`; CLI `positronic-mcp-docker.ts`; `packages/tui/src/feature-plugins/positronic/mcp/{managed-api,manage}.tsx` e componentes próprios para picker/assistente. Reusar a listagem de Projects já exposta pela API e padrões visuais da TUI `/projects`.

## 6. Verificação planejada (executar na implementação)

Não executar estes comandos na criação deste plano. Rodar por pacote, conforme `AGENTS.md`:

```bash
cd source/opencode/packages/positronic-mcp-docker && bun test test/managed.test.ts
cd source/opencode/packages/opencode && bun test test/server/httpapi-positronic-mcp.test.ts test/server/httpapi-authorization.test.ts
cd source/opencode/packages/tui && bun test test/feature-plugins/positronic/mcp-managed-api.test.ts test/feature-plugins/positronic/mcp-route.test.ts
cd source/opencode/packages/tui && bun typecheck
```

Criar/ajustar fixtures e testes de contrato para:

- Local → Global com um perfil, múltiplos perfis divergentes, sem perfil, mounts compartilhados aceitos/recusados, tools vazias, imagem ausente e `activated` antes/depois.
- Global → Local com um/vários/zero projetos, projeto movido/removido, perfis por projeto, diferença de mounts e falha de escrita em um projeto.
- Edição posterior dos projetos locais: adicionar, manter e remover em lote; revogação imediata, recuperação do snapshot e nenhuma exclusão de dados montados.
- Fingerprint/revisão obsoletos, duas submissões simultâneas, idempotência, falha antes/depois do commit, recuperação após interrupção e auth `401/403` antes do serviço.
- TUI: seleção múltipla sob filtro e rolagem, clique e teclado, cancelamento em cada etapa, `a` dentro de IDs/paths, `409`, resultado parcial proibido e estados `disabled`, `pending-configuration`, `pending-tools`, `ready`, `image-missing`, `error`.

Aceite manual: usar servidores do Percival Bench, alternar ambos os sentidos, confirmar a disponibilidade nos projetos selecionados e a ausência nos demais, verificar que as ferramentas mudam na sessão sem reinício, conferir permissões dos snapshots e executar rollback de uma transição de demonstração. Não usar dados privados reais como fixture.

### Execução em 2026-10-02

- `packages/positronic-mcp-docker`: `bun test test/managed.test.ts test/service.test.ts` — 26 testes passaram (auditoria 2026-10-17: agora **28 pass / 149 expect** — incremento de 2 cenários), incluindo perfis divergentes, mounts, fingerprint obsoleto, idempotência, falha no segundo destino, permissões do snapshot e recovery.
- `packages/opencode`: `bun test test/server/httpapi-positronic-mcp.test.ts test/server/httpapi-authorization.test.ts` — 14 testes passaram (auditoria 2026-10-17: confirmado **14 pass / 50 expect**).
- `packages/tui`: `bun test test/feature-plugins/positronic/mcp-managed-api.test.ts test/feature-plugins/positronic/mcp-route.test.ts` — 2 testes passaram (auditoria 2026-10-17: confirmado **2 pass / 15 expect**).
- `bun typecheck` passou em `positronic-mcp-docker`, `opencode` e `tui`; `bun run generate` foi executado em `packages/client` sem gerar diff.
- `git diff --check` passou nos repositórios raiz e submódulo.
- Smoke operacional isolado com as quatro imagens locais passou Global → Local → Global, isolamento do segundo projeto, mudança do `refreshKey` e rollback encadeado dos dois snapshots. Os arquivos ficaram em `tmp` e foram removidos. `tools/list` passou para Khan Calendar; AgentMail e Deep Research requerem configuração privada, e Notes requer mount, então não enviei esses dados.
- A reconexão em uma sessão Positronic ativa e a descoberta de tools de AgentMail, Deep Research e Notes continuam pendentes. Não foi alterado `$POSITRONIC_HOME` nem usado segredo real.

> **Auditoria 2026-10-17:** o item `[ ]` "Confirmar `tools/list`
> para os quatro servidores e atualização da sessão MCP ativa sem
> reinício" foi delegado para
> [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md)
> item **R9** (consolidado com a pendência equivalente do plano pai MCP_PLAN).

> **Atualização R9 (2026-10-17):** smoke com as quatro imagens v2 passou
> `initialize`, `tools/list`, chamada segura e mudanças de escopo numa instância
> Positronic `serve` descartável ativa; evidências e limitações estão em
> [`TEST-GUIDE.md`](../../../TEST-GUIDE.md#smoke-operacional-mcp-v2-do-percival-r9).
> O aceite manual da TUI continua em R9.

## 7. Definition of Done

- [x] A TUI conduz as mudanças de escopo e projetos locais pelo fluxo de preview/apply.
- [x] A escolha de projetos locais usa lista pesquisável e multisseleção, e serve à gestão posterior.
- [x] A prévia mostra alcance, configurações, diferenças, mounts compartilhados, tools e ativação; Global exige ID e credencial administrativa.
- [x] O backend prepara os destinos, cria snapshot, bloqueia publicação durante recuperação e trata retries idempotentes.
- [x] O detalhe separa escopo, ativação e disponibilidade por projeto e mostra ações contextuais de correção/recuperação.
- [x] HTTP e CLI chamam o serviço seguro; ADR e documentação operacional foram atualizados. A geração do cliente foi executada; as rotas MCP experimentais são consumidas pela TUI via `api.request`, então não houve arquivos gerados a alterar.
- [x] **(evidência em [TEST-GUIDE.md](../../../TEST-GUIDE.md#smoke-operacional-mcp-v2-do-percival-r9); aceite TUI continua em R9)** Confirmar `tools/list` para os quatro servidores e atualização da sessão MCP ativa sem reinício. O smoke v2 usou mounts privados em modo seguro e tool allowlists reduzidas; não copiou credenciais nem dados privados para o repositório.

## 8. Rollback e plano B

Antes da publicação, qualquer cancelamento abandona apenas a prévia. Após publicação, a ação `Restore previous scope` usa o snapshot e a revisão esperada; exige confirmação e revalida projetos/imagem antes de reativar. Se a recuperação automática falhar, manter o servidor desativado, mostrar o ID do snapshot e oferecer CLI administrativa para concluir ou restaurar. Nunca restaurar automaticamente acesso global por causa de um erro, nem apagar a imagem ou os diretórios montados.

Se a transição coordenada exigir mudanças maiores que o previsto, entregar primeiro o seletor de projetos e a separação visual dos três estados, mantendo a troca de escopo bloqueada por uma explicação acionável até o backend seguro estar disponível. Não apresentar a sequência atual de chamadas independentes como solução final.

## 9. Histórico

| Data | Estado | Registro |
|---|---|---|
| 2026-10-02 | rascunho | Diagnóstico do fluxo atual e plano de transição guiada; nenhuma implementação deste plano iniciada. |
| 2026-10-02 | implementação | ADR 0004-ter atualizada; serviço de preview/apply com fingerprint, backup privado, journal, idempotência e recovery; endpoints HTTP administrativos, CLI, picker e assistente TUI migrados. Testes e smoke isolado com as quatro imagens registrados em §6; resta a integração da sessão MCP ativa. |
