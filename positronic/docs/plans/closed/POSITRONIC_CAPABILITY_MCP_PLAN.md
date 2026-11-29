# Plano da capability MCP — broker Positronic, imagens locais e gestão pela TUI

- **Data:** 2026-10-01
- **Status:** arquivado (2026-10-17) — implementação v2 concluída; instalações v1 removidas; aceite manual ponta a ponta da TUI delegado para [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) item **R9**
- **Pendência delegada:** aceite operacional ponta a ponta dos 4 servidores do Percival Bench pela TUI real — ver [CAPABILITIES_RESIDUAL_PLAN](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) item **R9**.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada contra o
> código real confirmou que **todos os 4 itens E0-E4** foram
> entregues:
>
> - **E0** — ADR 0004-ter escrita + esquemas v2 + decisão de
>   reinstalação limpa.
> - **E1** — `local-image` (ID `sha256` completo) + `pinned-image`
>   (RepoDigest) implementados em
>   `positronic-mcp-docker/src/managed.ts`; `--pull=never`
>   documentado.
> - **E2** — `authorize()`, `transitionPending()`, `effective()`,
>   `allowedProjects`, `revision`, snapshot, lock recuperável,
>   backup, exclusão recuperável, auditoria de allow/deny/mutação
>   sem credenciais implementados.
> - **E3** — CLI + 4 endpoints HTTP tipados
>   (`preview-scope-transition`, `apply-scope-transition`,
>   `preview-project-selection`, `apply-project-selection`) +
>   autorização `operator-admin` em `requireMcpOperator()` + TUI
>   picker e assistente.
> - **E4** — Inventário v1 + Legacy removidos; F5 surfaces
>   preservadas como legado de leitura.
>
> **Estado dos testes (auditoria 2026-10-17):**
> - `positronic-mcp-docker/test/managed.test.ts`:
>   **28 pass / 149 expect** (plano declarava 26 — desatualizado).
> - `opencode/test/server/httpapi-positronic-mcp.test.ts` +
>   `httpapi-authorization.test.ts`:
>   **14 pass / 50 expect**.
> - `tui/test/feature-plugins/positronic/mcp-{managed-api,route}.test.ts`:
>   **2 pass / 15 expect**.
>
> **Único item genuíno em aberto:** aceite operacional ponta a
> ponta dos 4 servidores do Percival Bench pela TUI real (instalação
> → edição → atribuição Global/Local → exclusão), com allowlists
> revisadas antes da ativação. Delegado para o plano residual
> como **R9**. Este plano permanece em `closed/` como referência
> histórica da F5/F5.4.
- **Escopo:** substituir a direção de runtime Docker MCP Gateway pela gestão Positronic, liberar o uso de imagens construídas no Docker Engine local e entregar instalação, ativação, configuração, atribuição a projetos e exclusão pela TUI.
- **Decisão arquitetural:** [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md), substituindo a direção da [ADR 0004-bis](../decisions/0004-bis-mcp-docker-catalog.md).
- **Melhoria planejada:** [Transições de escopo guiadas pela TUI](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md), cobrindo seleção de projetos locais, prévia e aplicação segura no backend.
- **Baseline:** [capability atual](../../../../docs/reference/capabilities/mcp-docker.md), [ADR 0004](../decisions/0004-mcp-docker-direct.md), [plano F5](./POSITRONIC_F5_MCP_CATALOG_REFACTOR.md), [migração F5](./POSITRONIC_F5_MIGRATION.md), [TUI atual](./POSITRONIC_MCP_TUI_SURFACE.md), [Percival Bench](./POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md) e [revisão estratégica](../reports/POSITRONIC_MCP_STRATEGY_REVIEW_2026-10-01.md).

## 1. Objetivo e decisão de escopo

O operador precisa testar agora servidores MCP encapsulados em imagens Docker locais, sem publicar um catálogo OCI Positronic nem criar o repositório de distribuição dos servidores. A capability MCP deve funcionar integralmente **nesse escopo local**: instalar uma imagem já presente no Engine, configurar o servidor, disponibilizar suas tools ao agente no escopo correto e administrar tudo pela TUI. O Docker Engine e a Docker CLI continuam necessários; Docker Desktop e o plugin `docker mcp` deixam de ser requisitos do caminho de invocação.

Há duas classes de servidores, mutuamente exclusivas em cada instalação:

| Classe | Alcance quando efetiva | Configuração | Liberação de projeto |
|---|---|---|---|
| **Global** | Todos os projetos Positronic registrados; também o contexto global sem projeto, se esse contexto carregar MCP | Uma configuração global | Nenhuma lista de projetos |
| **Local** | Somente projetos explicitamente liberados | Uma configuração por projeto liberado | Lista explícita de projetos, resolvidos por path ou `projectKey` |

`global=true/false` é a intenção exposta pela interface; o schema persiste `scope: "global" | "local"` para evitar dois booleanos contraditórios. `activated=true/false` é um gate **independente** do escopo. A instalação começa sempre com `activated: false`, inclusive quando a fonte futura for um repositório. A ativação pode anteceder a configuração, conforme o fluxo desejado, mas só produz disponibilidade depois que a configuração e os demais gates passarem.

### Fora desta entrega

- Descoberta, download, build remoto, assinatura e instalação a partir de repositório ou catálogo OCI; publicação F3 permanece futura.
- Docker MCP Gateway, Docker profiles, OAuth compartilhado entre profiles e `dynamic-tools` no runtime do agente.
- Remoção automática de imagens Docker ou dos dados montados quando se exclui um servidor do Positronic.
- Promessa de distribuição entre hosts: um ID de imagem local identifica conteúdo **neste Engine**; exportação e publicação terão fluxo próprio.

O backend e a TUI reservarão uma fonte `repository` para extensão futura, mas nenhuma chamada de catálogo, pull ou instalação remota será simulada nesta entrega.

## 2. Estado anterior à implementação

Os itens abaixo documentam o ponto de partida. Em 2026-10-01, a decisão operacional mudou para reinstalação limpa: os registros e as quatro imagens v1 foram removidos, e o código de compatibilidade v1 foi eliminado. Dados montados e arquivos privados foram preservados para a reinstalação.

1. O `registry.json` inicial era `schemaVersion: 1` e continha quatro manifests (`agentmail`, `khan-calendar`, `deep-research`, `notes`), todos com `scope: "project"`, mounts e redes diferentes. Os caminhos e dados privados permanecem fora do repositório. Naquele momento, o leitor v1 em [`store.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/store.ts) e [`activeConfigs`](../../../source/opencode/packages/positronic-mcp-docker/src/service.ts) estavam no caminho do agente.
2. O validador v1 exige `nome@sha256:<digest-de-manifesto>`; o bench publicou as quatro imagens num registry OCI **local** para obter essas referências. `docker image inspect --format '{{.Id}}'` devolve um **ID de imagem**, que não pode ser interpolado como `nome@sha256:<RepoDigest>`. O novo tipo local deve modelar essa diferença.
3. A TUI `/mcp` inicial era de leitura, organizada em Overview, Catalogs, Profiles e Legacy, e acessava o backend por `api.request`. A [TUI F5.4](./POSITRONIC_MCP_TUI_SURFACE.md) deixou mutações dependentes de autorização administrativa ainda não entregue. Esta dependência fez parte do plano.
4. `policy.mcp.trustedCatalogs` já existia para o modelo F5. Ela não é um gate adequado para imagens sem catálogo. O novo gate foi definido para instalações, projetos e tools Positronic; nenhuma referência a digest de catálogo é inventada.
5. O serviço MCP atual registra tools anunciadas pelo servidor, e há chamadas tanto em `src/mcp/catalog.ts` quanto em `src/tool/code-mode.ts`. A autorização deve abranger esses caminhos e qualquer outro consumidor das mesmas tools.

## 3. Contrato de estado

### 3.1 Inventário de instalações

`$POSITRONIC_HOME/mcp/registry.json` passa a `schemaVersion: 2`. Ele é o inventário dos servidores **instalados neste host**; não é um catálogo público. Cada registro contém, no mínimo:

```json
{
  "schemaVersion": 2,
  "servers": [
    {
      "id": "notes",
      "displayName": "Notes",
      "description": "Servidor de notas",
      "version": "0.1.5",
      "source": { "type": "local-image", "imageId": "sha256:<64 hex>" },
      "transport": "stdio",
      "activated": false,
      "scope": "local",
      "allowedProjects": [],
      "revision": 1
    }
  ]
}
```

- `id` é único no host e identifica a instalação. Um servidor não pode ser simultaneamente global e local sob o mesmo ID. Reinstalar ou atualizar a imagem é uma revisão explícita, nunca troca silenciosa por tag.
- `source.type: "local-image"` aceita somente o ID completo `sha256:<64 hex>` confirmado por `docker image inspect` no Engine de destino. A TUI pode mostrar a tag usada durante o build como **rótulo informativo**, mas a execução usa o ID. `docker run --pull=never` evita acesso implícito a registry. Verificar que o ID inspecionado coincide com o registro antes de publicar uma configuração efetiva.
- `source.type: "pinned-image"` preserva uma referência OCI `nome@sha256:<RepoDigest>` já obtida, como as quatro do bench. Ela exige a referência exata e `docker image inspect` antes da conexão; `pull` é uma ação explícita do operador quando a imagem não está no cache. Também usa `--pull=never` na invocação. Esse tipo **não** implementa descoberta ou instalação a partir de catálogo.
- O discriminante `source.type: "repository"` fica **reservado no contrato de domínio**, com um provider não disponível nesta versão. O schema persistido v2 rejeita esse tipo enquanto não houver implementação e testes. A UI mostra “Descobrir/instalar de repositório — indisponível”, sem ação mutativa.
- `allowedProjects` deve estar vazia para `scope: "global"`. Para `scope: "local"`, cada entrada armazena `projectKey` e `projectRoot` canônico. A TUI aceita path ou ID, resolve pelo serviço Projects, verifica o projeto registrado e deduplica pelo `projectKey`. Um projeto movido ganha outra chave e requer nova liberação; não se tenta casar por nome ambíguo.
- `revision` é usada como precondição de escrita para detectar edições simultâneas da CLI/TUI. O leitor rejeita `registry.json` v1 e campos legados em v2.

### 3.2 Configuração separada da instalação

| Classe | Arquivo de configuração | Conteúdo |
|---|---|---|
| Global | `$POSITRONIC_HOME/mcp/servers/<id>.json` | Configuração única aplicada em todos os contextos elegíveis |
| Local | `<projectRoot>/.positronic/mcp/servers/<id>.json` | Configuração daquele servidor **naquele projeto** |

Cada arquivo tem `schemaVersion: 2`, `serverId`, `revision`, `network`, `mounts`, `allowedTools` e opções de execução suportadas. A fonte da imagem pertence ao inventário, para que uma configuração local não consiga substituí-la. O schema cobre e a TUI edita as informações necessárias: nome/descrição/versão e imagem no inventário; rede `none|bridge|host`; cada mount (`source`, `target`, `readonly`); transporte `stdio`; e as tools explicitamente liberadas. Campos novos de configuração específicos de servidor exigem descritores tipados e validadores no backend; a TUI constrói campos a partir desse schema, sem codificar formulários distintos para AgentMail, Khan, Deep Research e Notes. O schema de edição exposto pelo serviço informa tipo, rótulo, obrigatoriedade, restrições, valor atual e se o campo é sensível; a TUI não interpreta JSON arbitrário do servidor como formulário executável.

Para credenciais, suportar inicialmente **arquivos privados montados como somente leitura**, como no bench. A TUI mostra e valida path, modo, existência e legibilidade pelo UID/GID esperado quando configurado, mas nunca lê nem renderiza o conteúdo. Um resolver de segredos por chave será uma extensão separada. Escritas e auditoria não incluem valores de credenciais ou payloads de tools.

### 3.3 Regra única de disponibilidade

Uma tool do servidor `s` é publicada e pode ser chamada no contexto `p` apenas se:

```text
installed(s)
AND activated(s)
AND imagePresentAndMatching(s)
AND (
  scope(s) = global AND validGlobalConfig(s)
  OR scope(s) = local AND p is registered AND p in allowedProjects(s)
     AND validProjectConfig(s, p)
)
AND tool in allowedTools(effectiveConfig(s, p))
AND currentOperatorPolicyAllows(s, p, tool)
```

`activated: true` sem configuração válida aparece como **“Ativado · configuração pendente”**, sem tools expostas. Para local, uma lista vazia ou um projeto sem configuração também resulta em indisponibilidade. `allowedTools: []` é válido e não expõe tools; a TUI permite “liberar todas as tools descobertas” somente como ação explícita. Nunca usar `capabilities` como allowlist. A validação de imagem e configuração ocorre antes da conexão; autorização, escopo e allowlist são reavaliados imediatamente antes de **cada** chamada, para que desativação e retirada de projeto neguem chamadas mesmo se a sessão ainda tiver uma definição em cache.

| Estado | Projeto A listado | Projeto B não listado | Contexto sem projeto |
|---|---:|---:|---:|
| Global, ativado e configurado | Sim | Sim | Sim, quando MCP global é carregado |
| Local, ativado e configurado em A | Sim | Não | Não |
| Instalado, `activated=false` | Não | Não | Não |
| Ativado, configuração inválida/ausente | Não | Não | Não |

Em colisão entre `cfg.mcp` do usuário e uma instalação Positronic, registrar aviso e **não apresentar a entrada do usuário como servidor gerenciado**. A integração deve preservar a precedência atual de `cfg.mcp`, mas as telas e o gate não podem atribuir a ela falsamente o estado Positronic. Colisões entre IDs de instalações são rejeitadas.

### 3.4 Transições e exclusão

1. **Instalar imagem local:** selecionar ID/tag local na TUI; inspecionar a imagem; cadastrar com `activated=false`, escopo inicial escolhido mas sem projeto liberado; não iniciar container nem publicar tools.
2. **Ativar/desativar:** alterar o gate com revisão e auditoria. Ativar uma configuração incompleta é permitido como intenção, com estado pendente visível; desativar nega chamadas imediatamente e desconecta clientes afetados.
3. **Configurar como global:** exigir uma configuração global válida antes da disponibilidade. Mudança `local → global` mostra o aumento de alcance, exige confirmação específica, **não promove** mounts ou credenciais de um projeto para todos e só entra em vigor após salvar uma configuração global revisada. Desabilitar o alcance antigo durante a troca.
4. **Configurar como local:** adicionar/remover projetos no inventário e configurar cada um no seu arquivo. Mudança `global → local` começa com `allowedProjects: []` e sem cópia automática da configuração global; o operador libera cada projeto. Remover um projeto da lista nega chamadas imediatamente naquele projeto, sem remover dados ou imagem.
5. **Atualizar imagem:** selecionar novo ID local, conferir o ID exato e validar configuração/tools antes de publicar a nova revisão; preservar o estado anterior em falha. A TUI mostra projetos afetados.
6. **Excluir servidor:** confirmação tipada com ID, prévia dos projetos afetados e escrita auditada. Desativar, revogar acesso, desconectar sessões, remover o registro e arquivar configs Positronic com backup recuperável. **Não** executar `docker image rm`, apagar arquivos montados ou segredos. Remover uma imagem do Engine, se vier a ser oferecido, terá ação separada e checagem de referências.

Arquivos são gravados atomicamente com modo `0600`; diretórios privados, `0700`. O lock cobre leitura, validação, revisão, escrita e publicação do novo estado. Substituir o lock por diretório atual por mecanismo com liberação após morte do processo (ou recuperação demonstrada de lock órfão), com timeout e erro visível. Não afirmar transação atômica entre filesystem e Docker; preservar último estado válido e registrar falha de reconexão por projeto.

## 4. Superfícies e autorização

### Serviço e CLI

O pacote `@positronic/mcp-docker` expõe operações tipadas de inventário (`list/inspect/installLocal/updateImage/delete`), ativação (`activate/deactivate`), configuração (`global.show/save`, `local.show/save`), projetos (`allow/revoke`), descoberta de tools, prévia de acesso por projeto e estado efetivo. Mutação passa por **um serviço de domínio** compartilhado por CLI, HTTP e TUI; handlers não editam JSON diretamente. O broker conserva o fluxo `stdio` e o controle de mounts/rede. `pull` só se aplica a referência remota; imagens locais usam `inspect` e `--pull=never`.

Criar comandos CLI equivalentes para operação, teste e recuperação (`mcp server list|inspect|install-local|activate|deactivate|configure|allow-project|revoke-project|update-image|delete|preview`). Os comandos operacionais aceitam apenas o inventário v2.

### Autorização administrativa HTTP e TUI

A TUI existente usa HTTP via `api.request`; portanto, todas as mutações exigem um **gate administrativo real no servidor**. O middleware atual aceita tokens bearer remotos e pode aceitar requests sem credencial quando não há autenticação configurada; nenhum desses casos prova autoridade de operador. Implementar uma credencial aleatória de operador, separada dos tokens de sessão remota, guardada fora do repositório com modo `0600`; o servidor valida essa credencial e atribui o papel `operator-admin`. A TUI local recebe a credencial por um canal do launcher restrito ao usuário do host; a TUI remota solicita entrada explícita, mantém o valor só em memória e o envia em header nas rotas administrativas. Não colocar a credencial em URL, log, estado compartilhado da TUI ou resposta de endpoint comum. O roteador precisa reconhecer e distinguir esse papel **antes** do middleware que hoje trata bearer remoto. Rejeitar requests sem credencial mesmo em localhost, validar autorização **no serviço e na rota**, exigir `revision` e confirmação para exclusão e aumento de alcance. Se o canal administrativo falhar, a TUI mostra o motivo e nega a ação; isso não conta como entrega das mutações. Testar `401/403` antes de qualquer chamada ao serviço, inclusive com bearer remoto válido.

Endpoints de leitura tipados expõem inventário, configuração **sem conteúdo secreto**, projetos atribuídos, status efetivo e erros. Endpoints de escrita tipados correspondem às operações do serviço; não usar `confirm: true` como substituto de autenticação. Gerar novamente o cliente HTTP após alterar o contrato. CLI e TUI aplicam as mesmas regras de domínio e auditoria; a TUI não dispara `docker` por shell local.

### TUI `/mcp`

Reorganizar a rota em **Overview, Installed, Global, Local e Discover**. A rota `/mcp-legacy` e a visão Legacy foram removidas. `Discover` exibe a futura fonte de repositório e o motivo de estar indisponível; `Install local image` fica em Installed. Os aliases antigos `/mcp-catalogs` e `/mcp-profiles` mostram aviso/redirecionamento, sem apresentar Docker profiles como estado ativo.

Fluxos obrigatórios na TUI:

- Selecionar uma imagem do Engine ou informar um ID; inspecionar metadados, instalar **desativado** e ver o novo registro.
- Alternar ativação; distinguir `disabled`, `pending configuration`, `ready`, `error` e `image missing`.
- Editar os campos reais de cada servidor: imagem/ID, rede, lista de mounts, opção somente leitura, tools e metadados; validar por campo, apresentar prévia do comando **sem dados sensíveis** e salvar com revisão. Para Local, selecionar um projeto registrado por busca ou path/ID, liberar ou revogar e editar sua configuração específica.
- Alternar Global/Local com prévia de alcance; exigir confirmação tipada para `local → global` e para exclusão. Exibir quais projetos serão afetados e o resultado de reconexão.
- Excluir o servidor do Positronic pela TUI, com confirmação, sem apagar imagem ou dados. Oferecer recuperação a partir do backup enquanto durar a janela definida.
- Mostrar tools efetivamente disponíveis no projeto corrente, a origem da configuração, o último erro de validação e estado de auditoria. Mostrar estado vazio útil em Discover, sem botões que prometam instalação remota.

Preservar navegação por teclado, estados de loading/erro, foco e comportamento compacto da TUI atual. Após mutação, atualizar as listas, detalhes e status da sessão; não depender de reiniciar o aplicativo para observar revogação.

## 5. Plano de execução e gates

### E0 — Decisão e contrato

- [x] Escrever ADR 0004-ter: broker Positronic como executor, classes Global/Local, imagem local por ID, F3 fora do caminho de invocação; marcar 0004-bis como substituída e atualizar `positronic/AGENTS.md`.
- [x] Retirar o inventário v1 e as ativações antigas; preservar os dados montados e os arquivos privados para reinstalação.
- [x] Definir schemas v2, matriz de estados acima, nomes de capabilities e contrato de autorização administrativa; ajustar o plano F5/TUI para não contradizer a decisão.

**Gate:** contrato v2 e decisão de reinstalação limpa registrados antes de alterar o runtime.

### E1 — Imagem local e caminho mínimo do agente

- [x] Implementar `local-image` com ID `sha256` completo e `pinned-image` por RepoDigest, inspeção do Engine e `docker run --pull=never`. Testar identidade de imagem divergente e digest ausente.
- [x] Implementar leitura v2, instalação com `activated=false`, configuração Global/Local e composição efetiva por projeto no `activeConfigs`.
- [x] Fazer smoke `initialize`, `tools/list` e uma chamada real com imagem construída localmente, **sem push**. Confirmar que instalação desativada e local não atribuído não iniciam container.

**Gate:** pelo menos um servidor local funciona do registro à chamada, sem Docker MCP plugin nem catálogo OCI. Esta etapa destrava os testes; as demais fecham a gestão completa.

### E2 — Estado, autorização e ciclo de vida

- [x] Implementar transições, `allowedProjects`, configurações por projeto, revisões, lock recuperável, backup e exclusão recuperável.
- [x] Envolver descoberta e chamada de tools num ponto de autorização comum, incluindo `McpCatalog.convertTool`, code mode e demais caminhos encontrados por busca. Conferir ativação, classe, projeto, configuração, imagem e tool em cada chamada; negar se o estado não puder ser lido.
- [x] Integrar auditoria durável de allow/deny, mutação e resultado, sem argumentos, respostas ou conteúdo de credenciais.
- [x] Atualizar o estado MCP consultado pelo agente após mudanças e fazer o gate conferir cada chamada; testes cobrem revogação e desativação durante sessão sem reiniciar o processo.

**Gate:** teste de dois projetos prova Global em ambos, Local só no projeto liberado, retirada e desativação durante sessão, e nenhuma chamada via code mode contorna a regra.

### E3 — Interfaces completas

- [x] Entregar CLI e contratos HTTP tipados para todas as operações; criar gate `operator-admin` com testes de bearer comum e request sem credencial.
- [x] Reorganizar `/mcp` e implementar as ações de gestão da seção 4, incluindo edição de mounts e exclusão, com confirmação e revisão.
- [x] Adicionar `Discover` como extensão sem instalação remota; adaptar aliases e atualizar docs geradas/templates de operação.

**Gate:** instalação, ativação, configuração Global/Local, liberação/revogação de projeto e exclusão são feitas de ponta a ponta **pela TUI**, sem edição manual de JSON e sem CLI obrigatória para essas ações.

### E4 — Encerramento dos caminhos v1 e F5

- [x] Remover o inventário e as ativações v1 dos quatro servidores e excluir suas quatro imagens Docker para reinstalação limpa.
- [x] Remover migrador, promoção, rollback v1, fallback de invocação e endpoint/rota Legacy do backend e da TUI.
- [x] Exigir inspeção de imagem, descoberta de tools e revisão explícita da allowlist na instalação v2.
- [x] Retirar Docker MCP do caminho de invocação do agente, manter as superfícies F5 como legado de leitura e atualizar a capability gerada e as skills/templates. Nenhum profile Docker de terceiros é apagado.

**Gate:** o inventário v1 não é aceito, não há rota Legacy nem referência ao plugin `docker mcp` no caminho de invocação do agente. Os quatro servidores serão reinstalados e validados pelos fluxos Global/Local pertinentes no aceite operacional.

## 6. Verificação e critérios de aceite

Testes focados por pacote, seguindo [`positronic/AGENTS.md`](../../AGENTS.md), sem rodar a suíte da raiz:

```bash
cd source/opencode
bun test packages/positronic-mcp-docker/test/
bun test packages/opencode/test/server/httpapi-positronic-mcp.test.ts
bun test packages/opencode/test/server/httpapi-authorization.test.ts
bun test packages/tui/test/feature-plugins/positronic/mcp-*.test.ts packages/tui/test/feature-plugins/positronic/mcp-*.test.tsx
```

Adicionar testes focados de CLI, TUI e invocação onde o contrato novo for implementado. Executar typecheck focado com `./positronic/scripts/positronic-typecheck.sh` a partir da raiz. Testes devem cobrir rejeição v1, conflitos de revisão, lock órfão, permissões, Global/Local, exclusão, auth administrativa, descoberta/chamada/code mode e falhas de auditoria. O smoke Docker usa `POSITRONIC_HOME` e projetos temporários, sem tocar no registry pessoal do operador.

Aceite operacional, registrado com evidências sem segredos:

1. **Smoke de domínio aprovado:** imagem criada localmente, sem push e sem `RepoDigest`, instalada desativada e depois chamada por `initialize`, `tools/list` e chamada real. O fluxo visual completo pela TUI ainda precisa de aceite manual.
2. Um servidor Global configurado aparece em dois projetos registrados; um servidor Local aparece e responde apenas no projeto explicitamente liberado. O mesmo servidor Local pode ter mounts e credenciais **diferentes** em dois projetos liberados.
3. Desativar, revogar projeto ou retirar uma tool durante sessão impede a próxima chamada, inclusive via code mode; ausência de configuração ou imagem resulta em erro visível, não em fallback para tag ou pull.
4. AgentMail, Khan, Deep Research e Notes passam novamente por chamadas reais com seus mounts, rede e permissões; pelo menos um é testado com ID de imagem local sem registry. Não copiar credenciais ou dados privados para o repositório.
5. Toda mutação é possível na TUI por operador autenticado. Bearer remoto comum e request anônima recebem `401/403` sem alterar estado. Exclusão remove registro/acesso, conserva imagem e dados, e permite rollback documentado.
6. Com plugin `docker mcp` e Docker Desktop ausentes, todos os cenários acima continuam funcionando. Nenhum catálogo OCI Positronic precisa existir.

## 7. Rollback e limites

Em erro de schema, imagem, mount, auditoria ou reconexão, manter a última configuração efetiva v2 válida para chamadas **já permitidas**, mas aplicar imediatamente revogações explícitas; sinalizar qualquer discrepância de sessão na TUI. Backups recuperáveis pertencem ao estado v2; restauração de registro v1 é rejeitada. Imagens, volumes, arquivos montados e profiles Docker alheios não são alterados pelo rollback v2.

Este plano define “100% funcional” para **instalações locais no Engine atual e administração pela TUI**. Distribuição via repositório, catálogo OCI, OAuth do Toolkit e portabilidade entre hosts terão plano e aceite próprios quando forem priorizados.

## 8. Histórico

- **2026-10-01:** plano criado a partir da decisão de priorizar imagens locais e das classes Global/Local definidas pelo operador.
- **2026-10-01:** implementados schema v2, broker local, autorização Global/Local, migração reversível, CLI, API autenticada por credencial de operador, TUI de gestão e fluxo Discover reservado. ADR 0004-ter e documentação relacionada atualizadas.
- **Verificado:** `bun typecheck` no workspace `source/opencode`; 26 testes de managed MCP; 21 testes de catálogo/code mode; 14 testes HTTP/auth; 17 testes da TUI; gerador de documentação em `--check`; smoke de imagem local sem push; smoke temporário de migração/chamadas dos quatro servidores; API local retorna `200` em leitura e `401` em mutação sem token.
- **2026-10-01:** após o pedido de reinstalação limpa, removidos os quatro registros v1, suas ativações e imagens Docker. Removidos também o migrador, a promoção, o rollback v1 e a rota Legacy. Dados montados e arquivos privados foram preservados.
- **Pendente para aceite operacional:** reconstruir/reinstalar os quatro servidores e percorrer instalação, edição, atribuição Global/Local e exclusão pela TUI real; revisar as allowlists descobertas antes da ativação.
