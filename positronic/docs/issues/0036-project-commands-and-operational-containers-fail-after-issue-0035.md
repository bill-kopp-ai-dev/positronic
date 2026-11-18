# Issue 0036 — Comandos de projetos falham; incidentes históricos do runtime Docker

> **Revisão de 2026-11-17 — direção nativa ([ADR 0057](../decisions/0057-native-agent-runtime.md)):** O escopo pendente é funcional e continua aplicável ao agente nativo: parser, autoridade local, registry e TUI. Os itens de Compose, naming e lifecycle do container do agente abaixo são registro histórico da implantação Docker, não requisitos da arquitetura alvo; MCPs e Percival continuam em Docker. A qualificação nativa não foi realizada.

| Campo | Valor |
| --- | --- |
| Status | **Aberta — critérios funcionais demonstrados em fixture em 18/11/2026; validação funcional na release nativa instalada pendente (Plano 3)** |
| Severidade | **Alta** — navegação de projetos falha no uso real e a qualificação deixa containers candidatos concorrentes, incluindo um unhealthy |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-13 |
| Componentes | Comandos slash de Projects, TUI/local operator routing, Projects registry/capsules, implantação Docker/qualificação candidate, naming e lifecycle de containers |
| Relações | [Issue 0035](./0035-project-slash-flows-run-without-authoritative-registry-tools.md); [ADR 0007 — Projects registry](../decisions/0007-projects-registry.md); [plano funcional ativo](../plans/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md); [registro anterior](../plans/closed/POSITRONIC_ISSUE_0036_PROJECT_COMMANDS_AND_RUNTIME_PLAN.md) |

## Resumo

Após a execução do plano 0035, os comandos `/projects-list` e `/project-open` continuam falhando na interface usada pelo operador. As capturas mostram `invalid-input` para `/projects-list` e `operator-required` para `/project-open`. O resultado de listagem fornecido pelo operador inclui projetos válidos e uma entrada com cápsula ausente em `/home/bill/Projects/pblabs-mcp-index/.positronic/project.json`.

A inspeção do Docker em 2026-11-13 também encontrou o projeto Compose `positronic-real-candidate`, com `agent-1` saudável, `availability-1` em execução e um container one-off `agent-run-*` unhealthy. Seus nomes não seguem o contrato operacional descritivo aprovado (`positronic-agent-server-1` e `positronic-mcp-reconciler-1`; o separador é hífen, não underscore). Há ainda serviços MCP `positronic-mcp-*` e serviços do Percival com nomes `nanobot-*`/`percival-*`; a coexistência não prova duplicação ou propriedade incorreta e deve ser analisada por labels, configuração e conexões antes de qualquer intervenção.

O objetivo atual desta issue é restaurar e qualificar os fluxos reais de Projects na release nativa. A reconciliação do runtime Docker candidato descrita abaixo é histórica; MCPs e Percival continuam usando Docker. A issue não autoriza remoções, reinícios ou alterações de estado operacional por inferência.

## Evidências

| Evidência | Resultado |
| --- | --- |
| `screenshot-2026-11-13_20-36-09-foot.png` | `/projects-list` retorna `[invalid-input] /projects-list does not accept arguments or flags` |
| `screenshot-2026-11-13_20-36-25-foot.png` | `/project-open` retorna `[operator-required] ... available only from the local operator interface` |
| Resposta real de `projects-list` fornecida pelo operador | Registro retornou projetos estruturados e uma entrada `issue` para cápsula ausente de `pblabs-mcp-index`; a resposta contém `summary`/`issue` junto de `projectRoot` |
| `screenshot-2026-11-13_20-41-08-tile.png` | `positronic-real-candidate-agent-1` healthy, `agent-run-fb83f5e42056` unhealthy e `availability-1` em execução |
| `docker ps` e labels consultados nesta investigação | Os três containers usam o Compose project `positronic-real-candidate`, config em `~/.local/share/positronic/docker-candidate/real-21278654838f/compose.json`; o `agent-run` tem `com.docker.compose.oneoff=True` |
| Containers adicionais | Existem containers MCP `positronic-mcp-*` e Percival `nanobot-*`/`percival-*`; falta determinar se há sobreposição funcional ou qual grupo atende a instância ativa |
| Saúde do one-off e launcher | O `agent-run-*` herdava o healthcheck do servidor, mas executava apenas `opencode attach` em container separado; o probe consultava localhost sem servidor. A reprodução foi encerrada sem one-off persistente. A opção `--no-healthcheck` não é suportada pelo Compose instalado e foi removida do launcher |
| Mapa/ownership P2 | `positronic-real-candidate` é a implantação ativa da unit Docker; seis MCPs Positronic estão `ready`; containers Nanobot/Percival têm labels e Compose próprios e foram preservados |

## Problema e hipóteses

1. O handler determinístico de `/projects-list` rejeita argumentos, mas a interface/fluxo do operador pode estar anexando conteúdo ao comando, ou o parser pode estar transmitindo whitespace/argumentos inesperados. O requisito de UX e a forma exata de invocação precisam ser verificados na TUI instalada.
2. `/project-open` requer `ServerAuth.LocalOperator`, mas a ação iniciada pelo operador aparentemente chega ao handler pelo fluxo de sessão comum sem essa prova. A TUI precisa fornecer uma ação local confiável que não possa ser forjada pelo modelo/payload de sessão.
3. O registro devolve cápsulas inválidas como itens `issue`, misturadas com summaries válidos. A apresentação pode induzir o operador a tratar erro de configuração como projeto selecionável; o comportamento deve ser explícito e estável.
4. O Compose candidate pode ser um deployment de qualificação esperado, mas seus nomes contradizem o padrão esperado e o `agent-run` unhealthy pode indicar execução órfã, falha de healthcheck ou fixture ainda ativa. Labels e diretório temporário mostram sua origem, porém não bastam para decidir remoção.
5. Há múltiplos grupos de containers com prefixos distintos. Precisamos mapear serviço ativo, conexões MCP e ownership antes de afirmar duplicação ou alterar estado.

## Impacto

- O operador não consegue concluir a navegação pelos comandos que foram corrigidos no plano 0035.
- A mensagem de erro não orienta claramente qual superfície/entrada do operador deve ser usada.
- Entradas inválidas do registro reduzem a confiança na listagem e na resolução de projetos.
- Containers candidate com nomes inesperados dificultam reconhecer a instância ativa; um container unhealthy em execução pode confundir diagnóstico e consumo de recursos.
- Limpeza precipitada pode interromper agente, MCPs, dados ou serviços de outro projeto.

## Critérios de resolução

**Registro de qualificação em fixture — 18/11/2026** (checkout `a7c620bc52`, Bun 1.4.4, sem
alterar runtime operacional). Parser TUI qualificado (`commands.test.ts`): `/projects-list`
com whitespace colapsado (`/projects-list   ` → sem argumentos), rejeição de argumentos em
`/project-close`, identificadores de `/project-open` com aspas/`<chave>`. Servidor qualificado
(`httpapi-project-slash.test.ts` com listener HTTP real): listagem autoritativa com cápsula
inválida classificada em aviso separado (não como projeto selecionável), rejeição de
argumentos, `operator-required` remoto vs. sucesso local, resolução por nome/chave/caminho,
404 de inexistente, Journal indisponível sem reversão da abertura. Fluxos TUI qualificados
(`project-selection-regression`, `session-project`): ação local de abertura, reconciliação de
resposta perdida, `journal-failure-after-open` e `registry-unavailable` distintos. A validação
na release nativa instalada segue pendente: o Plano 3 não tem qualificação registrada e a
release instalada `7f787351` (04/11) é anterior ao delta de comandos.

- [x] A TUI operacional envia `/projects-list` sem argumento acidental e apresenta a lista autoritativa; entradas inválidas são claramente classificadas e não oferecidas como projetos selecionáveis. *(demonstrado em fixture — 18/11/2026)*
- [x] A ação local do operador para `/project-open <name|key|absolute-path>` alcança o fluxo autorizado e abre o projeto; chamadas arbitrárias de sessão/agent continuam negadas. *(demonstrado em fixture: interceptação local na TUI + remoto → 400 `operator-required` — 18/11/2026)*
- [x] São cobertos nome, chave, caminho, entrada inexistente, capsule inválida e erros de Journal sem mascarar o resultado da abertura. *(demonstrado em fixture — 18/11/2026; a qualificação na release nativa instalada permanece pendente do Plano 3)*
- [x] A configuração Compose candidate e os containers associados têm naming conforme o padrão aprovado: deployment `positronic`, serviços `agent-server`/`mcp-reconciler`, containers `positronic-agent-server-1`/`positronic-mcp-reconciler-1`. A configuração anterior foi preservada para rollback e a imagem antiga removida somente após confirmar ausência de referências.
- [x] A causa do `agent-run` unhealthy foi identificada com evidência sanitizada e seu lifecycle foi resolvido de modo seguro.
- [x] A instância Positronic ativa, seus MCPs conectados e quaisquer runtimes Percival coexistentes estão mapeados sem duplicação ambígua; nenhum container alheio foi removido ou reiniciado.
- [x] A limpeza autorizada removeu somente imagens Positronic sem containers dependentes e aliases redundantes; a TUI one-off unhealthy foi preservada por estar ativa e será tratada por lifecycle/healthcheck específico, sem interromper a sessão.
- [x] Build/instalação foram feitos pelo procedimento correspondente ao deployment Docker vigente, com backup/rollback documentados; bootcheck, versão, health e seis MCPs passaram. O smoke final da TUI permanece em P3.
- [x] Issue 0035 e esta issue são atualizadas com os resultados, preservando histórico e evitando duplicar relatórios. *(realizado em 18/11/2026 — resultados por issue registrados nas duas issues e no Plano 1 E3)*

## Referências

- [Plano funcional ativo](../plans/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) e [registro anterior 0036](../plans/closed/POSITRONIC_ISSUE_0036_PROJECT_COMMANDS_AND_RUNTIME_PLAN.md)
- [Issue 0035 — fluxos slash e registry](./0035-project-slash-flows-run-without-authoritative-registry-tools.md)
- Capturas em `/home/bill/Pictures/Screenshots/screenshot-2026-11-13_20-36-09-foot.png`, `screenshot-2026-11-13_20-36-25-foot.png` e `screenshot-2026-11-13_20-41-08-tile.png`
