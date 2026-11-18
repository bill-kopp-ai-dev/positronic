# Issue 0035 — Fluxos slash de projetos operam sem tools autoritativas do registry

> **Revisão de 2026-11-17 — direção nativa ([ADR 0057](../decisions/0057-native-agent-runtime.md)):** Os handlers de Projects existem no checkout e foram verificados em fixture, mas o fluxo completo na instalação permanece pendente. A qualificação de destino deve cobrir a release nativa e sua autoridade local; os resultados históricos da instalação Docker não qualificam automaticamente essa integração.

| Campo | Valor |
| --- | --- |
| Status | **Aberta — critérios funcionais demonstrados em fixture em 18/11/2026; qualificação da instalação/release nativa pendente (Plano 3)** |
| Severidade | **Alta** — comandos de navegação podem falhar ou apresentar estado incompleto sem consultar o registry que deveria ser a fonte de verdade |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-13 |
| Componentes | Registro de capabilities `experimental.positronic.project.*`, exposição de tools MCP/agent, templates de `/project-open` e `/projects-list`, contexto global de projetos, leitura do Journal por projeto |
| Relações | [ADR 0007 — Projects registry](../decisions/0007-projects-registry.md); [guia de slash commands](../guides/slash-commands.md); [capabilities de Project registry](../capabilities/project.md) |

## Resumo

As pendências estão no [plano funcional ativo](../plans/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md); o [registro consolidado 0035/0036](../plans/closed/POSITRONIC_ISSUE_0036_PROJECT_COMMANDS_AND_RUNTIME_PLAN.md) foi encerrado administrativamente; execução e evidências anteriores estão no [plano 0035 arquivado](../plans/deprecated/POSITRONIC_ISSUE_0035_PROJECT_SLASH_REGISTRY_PLAN.md). Os dois comandos agora são adaptados antes do modelo na instância que possui `Projects.Service`: listagem usa `restore() → list()` e abertura usa `restore() → info() → open(projectKey)`. `open` requer `ServerAuth.LocalOperator`; attach HTTP comum falha fechado. A integração foi verificada em fixture isolada com listener HTTP real, seleção, falhas e Journal separado. A issue permanece aberta até a qualificação da instalação nativa, inclusive da autoridade local e dos fluxos na TUI; nenhuma release ativa foi alterada.

Os fluxos de conversa `/project-open <name>` e `/projects-list` foram instruídos
a usar as capabilities autoritativas de Projects, mas essas tools não estavam
disponíveis ao agente nesta sessão. A ausência não foi tratada como falha
operacional clara: o agente não conseguiu consultar nem abrir o projeto e, no
fluxo seguinte, apresentou um inventário derivado do contexto global como se
fosse resultado da listagem do registry.

O efeito observável é uma navegação inconsistente: um projeto visível no
contexto pode não ser resolvível pela ação de abrir; a listagem pode omitir
campos ou refletir estado diferente do registry; e o operador não recebe um
erro de integração acionável. A causa mais provável está na exposição ou
seleção das tools para o agente/servidor MCP, não na ausência do contrato no
código-fonte. Isso permanece hipótese até comparar a API gerada, o registro de
tools do processo em execução e a configuração que alimenta esta sessão.

## Evidência observada

| Evidência | Resultado |
| --- | --- |
| Instrução `/project-open /home/bill/Projects/percival-osm` | Pedia `experimental.positronic.project.info` e, após resolver, `experimental.positronic.project.open`; ambas não estavam disponíveis como tools invocáveis nesta sessão. Nenhuma consulta nem abertura ocorreu. |
| Resposta de bloqueio | Identificou a ausência das capabilities e pediu `/projects-list`, mas não obteve a mensagem de erro do registry, pois não houve chamada ao registry. |
| Instrução `/projects-list *` | Pedia `experimental.positronic.project.list`, mas a tool também não estava disponível. A resposta construiu uma tabela com os projetos do contexto da sessão, não com um resultado verificado da chamada ao registry. |
| Dados insuficientes no fallback | O contexto enumerava nomes, display names e trust, além de `active`; não continha `createdAt` nem prova de que cada item vinha da execução atual de `registry.list()`. O campo `opened` foi inferido de `none` global, e `created` ficou indisponível. |
| Contrato de código | `packages/positronic-projects/src/registry.ts` declara `list` e `info` como capabilities para `operator, agent`; declara `open` para `operator`. `positronic/docs/capabilities/project.md` documenta os três contratos. |
| Exposição HTTP no código | `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts` registra OpenAPI identifiers `experimental.positronic.project.list`, `.info` e `.open` (linhas 842–904). Isso prova definição na fonte, não que o servidor/bridge conectado à sessão os expõe como tools. |
| Argumento `*` | A resposta aceitou o argumento de listagem e prosseguiu com o fallback. A instrução do comando especificava que `/projects-list` não recebe argumentos e que `*` deve ser reportado como erro. |
| Estado do repositório | Checkout observado em `alternative-positronic`; HEAD `fd9b94f25a` (`fix(docker): recover OCI leases after device remapping`), sem alterações prévias reportadas por `git status --short`. |

## Análise e hipótese de causa

Há duas superfícies distintas que precisam ser reconciliadas:

1. **Capacidades do produto:** o código define operações de registry e rotas
   HTTP/OpenAPI correspondentes. As anotações e docs geradas indicam invocação
   por agente para leitura/listagem e somente operador para `open`.
2. **Tools efetivas do agente:** o conjunto de tools recebido nesta sessão não
   inclui chamadas de projeto, nem um mecanismo disponível para consultar a
   lista de tools/capabilities do servidor de runtime. O agente portanto não
   pode provar se a lacuna vem de publicação da API, bridge MCP, filtro de
   permissões, conexão/versão do servidor ou montagem do harness da sessão.

Essa diferença entre contrato e toolset runtime é a causa imediata comprovada.
Uma divergência de deployment/configuração é plausível, mas ainda não está
localizada. Não há evidência suficiente para concluir que `registry.list()` ou
`registry.info()` estejam defeituosos no código. Também é preciso conferir a
semântica de autorização de `open`: o contrato documenta `operator`, o que é
coerente com a ação solicitada pelo operador, porém a sessão precisa expor essa
operação ao agente em contexto delegado de comando sem ampliar a autoridade de
chamadas arbitrárias.

O segundo defeito é de fallback e apresentação. Quando a fonte autoritativa
falha ou não está disponível, o agente deve reportar essa condição, não
substituí-la silenciosamente por uma enumeração de contexto injetado. O
contexto global é útil para orientação, mas não fornece necessariamente datas,
estado atual do registry, nem confirmação de resolução por path. O esquema de
saída pedido por `/projects-list` excedeu os dados disponíveis; a resposta
deveria ter preservado a indisponibilidade em vez de aparentar uma listagem
completa.

Por fim, a instrução sobre argumentos foi perdida: `*` não foi validado antes
da execução. Isso é um defeito independente de parser/roteamento do slash
command e deve ter teste próprio, mesmo que a tool de listagem esteja
restabelecida.

## Impacto

- O operador não consegue abrir um projeto por nome, chave ou caminho via o
  fluxo instruído, ainda que a capability exista na fonte.
- A ausência de resolução oficial impede obter erro fiel de projeto inválido e
  impede confirmar path, trust e display name da cápsula.
- A listagem pode dar aparência de completude usando dados de bootstrap
  desatualizados ou sem timestamps; o operador pode escolher um identificador
  que já não corresponde ao registry.
- Falha de leitura/abertura é mascarada como limitação temporária do agente,
  sem diagnóstico de servidor, grant, versão ou toolset.
- A interpretação de `*` como entrada aceitável viola o contrato explícito de
  que o comando não recebe argumentos.
- Uma falha equivalente pode afetar outros fluxos que dependam das mesmas
  capabilities de Projects e o acesso subsequente a Journal por projectKey.

## Investigação proposta

1. Capturar em runtime as tools/capabilities anunciadas pelo servidor conectado
   ao agente, sem inferir disponibilidade a partir do OpenAPI na fonte.
2. Comparar com `experimental.positronic.project.list`, `.info`, `.open` e
   `.opened` na API publicada, e com o bridge que as converte em tools
   invocáveis; registrar versão/identidade do servidor e filtros de autorização.
3. Exercitar a rota e o tool adapter em sessão real: listagem inclui todos os
   campos documentados; info resolve nome, key e caminho absoluto; open executa
   somente no contexto de comando autorizado e persiste/retorna a seleção
   esperada.
4. Verificar a semântica do estado aberto no contexto global versus seleção
   efetiva da sessão, à luz da precedência documentada na ADR 0007 §6. Não
   converter `active` global em afirmação sobre outro escopo sem evidência.
5. Revisar os templates/skills dos slash commands para exigir chamada
   autoritativa, propagar erro do registry sem paráfrase destrutiva e falhar
   explicitamente quando a tool não estiver disponível.
6. Validar argumentos do `/projects-list` antes de solicitar a tool; rejeitar
   qualquer token não vazio e explicar que o comando não aceita flags/args.
7. Assegurar que a tabela só exponha `created` quando houver `createdAt`
   retornado pela listagem, e que a coluna `opened` represente o escopo definido
   pelo contrato, não uma inferência do XML de contexto.

## Critérios de resolução

**Registro de qualificação em fixture — 18/11/2026** (checkout `a7c620bc52`, Bun 1.4.4, sem
alterar runtime operacional). Parser TUI aprovado (`packages/tui/test/component/prompt/commands.test.ts`,
4 testes: quoting, `<chave>`, delimitador não fechado com token único, rejeição de múltiplos
argumentos, whitespace de `/projects-list`, `/project-close` sem alvo). Fluxos TUI aprovados
(`project-selection-regression`, `session-project`, browse/detail/route/bindings — inclui
`registry-unavailable` e `journal-failure-after-open`). Servidor aprovado
(`packages/opencode/test/server/httpapi-project-slash.test.ts`, 6 testes com listener HTTP real).
`@positronic/projects` 145 testes; `bun typecheck` limpo em TUI/opencode. Limite mantido: a
fixture não monta o componente `Prompt` com digitação real; parser puro + dispatch coberto
indiretamente. A qualificação da instalação/release nativa segue pendente (Plano 3 sem
qualificação registrada; release instalada `7f787351` de 04/11 anterior ao delta).

- [x] O runtime do agente anuncia e permite invocar as tools de Projects
      requeridas pelos fluxos; a diferença entre API publicada e tools
      invocáveis está explicada e coberta por verificação de integração.
      *(demonstrado em fixture — 18/11/2026)*
- [x] `/project-open <name|key|absolute-path>` chama `info` e depois `open` sem
      resolver por uma chamada separada; erros do registry são apresentados
      literalmente quando a resolução falha. *(demonstrado em fixture — 18/11/2026)*
- [x] A autorização de `open` permanece limitada ao comando/ator de operador e
      é verificada no runtime, sem tornar a capability indisponível ao fluxo
      delegado autorizado. *(demonstrado em fixture: remoto → 400
      `operator-required`; HTTP autenticado não lê/altera placement — 18/11/2026)*
- [x] `/projects-list` chama `list` e renderiza os dados retornados; não usa a
      lista do contexto global como substituto silencioso. *(demonstrado em fixture — 18/11/2026)*
- [x] Sem tool/servidor disponível, ambos os comandos distinguem claramente
      indisponibilidade de tool, negação de permissão, erro do registry e
      projeto inexistente; a resposta não afirma ter consultado o registry.
      *(demonstrado em fixture: `invalid-input`, `operator-required`, erro
      literal do registry, `registry-unavailable` no Navigator — 18/11/2026)*
- [x] `/projects-list *` (e qualquer outro argumento) retorna erro de uso e
      informa que o comando não aceita argumentos; a listagem não é executada.
      *(demonstrado em fixture: `*`, `--all`, `name`, `\n*\n` → 400 — 18/11/2026)*
- [x] A tabela mostra `name`, `display name`, `trust`, `opened` e `created`
      somente a partir de campos autoritativos, com representação explícita de
      valores ausentes quando aplicável. *(demonstrado em fixture: campos do
      registry + ISO de `createdAt`; cápsulas ilegíveis como aviso separado — 18/11/2026)*
- [x] Testes de integração exercitam tool discovery, listagem, resolução por
      path, abertura autorizada, falhas de transporte/autorização e argumentos
      inválidos do slash command. *(demonstrado em fixture — 18/11/2026;
      a qualificação na release nativa instalada permanece pendente do Plano 3)*

## Fora de escopo

- Alterar o layout do registry ou migrar cápsulas/journals.
- Tratar contexto global ou arquivos locais como substituto durável do registry.
- Ampliar trust/permissões do projeto para contornar indisponibilidade de
  tools.
- Silenciar ou reescrever a mensagem de erro do registry em caso de nome,
  key ou caminho não resolvido.
