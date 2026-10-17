# Issue 0012 - Memory Navigator perde o contexto do projeto nas requests

| Campo | Valor |
|---|---|
| Status | Corrigida no workspace; sem commit ou push |
| Severidade | Alta - interface Memory Navigator indisponivel no fluxo testado pelo operador |
| Aberto em | 2026-10-12 |
| Projeto | alternative-positronic |
| Componente | Transporte HTTP da TUI, selecao de projeto e Memory Navigator |
| Origem | Teste manual do operador apos a refatoracao Memory Navigator |

## Sintoma observado

Ao abrir `/memory-navigator` e tentar uma acao, o operador recebe:

```text
Navigator status is unavailable. Retry after reconnecting. · Shift+R to retry
No graph operation yet
connecting · project unavailable
```

O operador relatou o mesmo resultado em todos os projetos testados.
A mensagem acima e uma falha secundaria: uma acao tentou acessar o status
que nao havia sido carregado. Ela nao comprova uma falha de conexao.

## Evidencias confirmadas

### Transporte HTTP sem contexto

Em [context/sdk.tsx](../../../source/opencode/packages/tui/src/context/sdk.tsx),
o cliente SDK recebe `props.directory`, mas o helper `request` apenas combina
headers e chama fetch. Nao acrescenta o diretorio da TUI na URL ou nos headers.

O adaptador de plugins expoe esse helper como `api.request`. O
[cliente Memory Navigator](../../../source/opencode/packages/tui/src/feature-plugins/positronic/memory/api.ts)
usa esse caminho para status, leitura do grafo, operacoes e settings.

Uma reproducao com o `SDKProvider` real e fetch de observacao confirmou:

| Chamada | Query `directory` | Header `x-opencode-directory` |
|---|---|---|
| `sdk.request("/experimental/positronic/memory/navigator/status")` | Ausente | Ausente |
| `sdk.client.path.get()` | `/tmp/registered-project` | Ausente |

O [roteamento HTTP](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/middleware/workspace-routing.ts)
resolve o diretorio por query, header ou `process.cwd()`, nessa ordem.
Sem os dois primeiros, o projeto consultado depende do diretorio do servidor.
Isso tambem pode direcionar uma leitura a outro projeto registrado, em vez
de produzir apenas uma falha visivel.

### Projeto aberto nao significa contexto ativo

A TUI observada foi iniciada com argumento `/home/bill`; o diretorio do
processo tambem foi confirmado como `/home/bill`.

Em [projects/layout.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/layout.tsx),
abrir um projeto persiste seu estado aberto e atualiza a selecao da listagem.
Essa acao nao troca o diretorio da sessao/TUI.

Assim, preservar apenas o diretorio inicial nao basta para usar Memory
Navigator no contexto global: e necessario um fluxo explicito de selecao
de projeto registrado. Nao inferir que qualquer projeto marcado como aberto
e automaticamente o projeto ativo.

O [storage Memory](../../../source/opencode/packages/opencode/src/positronic/memory/project-storage.ts)
exige uma capsula de projeto registrada. Rejeitar um contexto global sem
capsula e comportamento correto; nao remover essa protecao como workaround.

### Erro original substituido por mensagem generica

Em [memory/workspace.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/memory/workspace.tsx),
`recover` registra a falha da leitura inicial e retorna `undefined`.
Ao executar uma acao, `run` limpa o erro; `perform` ou `toggleDream` encontra
status ausente e gera a mensagem generica de reconexao.

Isso oculta a causa original e sugere uma recuperacao que pode nao resolver
o problema de contexto.

## Lacuna dos testes atuais

- Os testes de workspace TUI substituem `api.request` por respostas prontas
  de um projeto fixo, sem passar pelo `SDKProvider`.
- Os testes HTTP enviam explicitamente `x-opencode-directory`.
- Os testes do cliente Navigator verificam paths e payloads, mas nao a
  propagacao de contexto pelo transporte real.

Esses testes aprovados nao cobrem a ligacao TUI -> transporte -> projeto
resolvido pelo servidor. As revisoes anteriores nao detectaram essa lacuna.

## Comportamento esperado

- Requests dos plugins preservam o contexto de diretorio da TUI, tanto no
  servidor embutido via worker quanto na conexao HTTP remota.
- O Navigator identifica claramente o projeto consultado.
- Quando a TUI estiver no contexto global, o operador pode selecionar
  explicitamente um projeto registrado antes de ler ou operar sua memoria.
- A selecao vale para status, grafo, polling, operacoes e settings.
- Abrir um projeto no registry nao e confundido com trocar o contexto ativo.
- Falhas de contexto, autorizacao, storage e conexao permanecem distinguiveis.
- Abrir o Navigator ou selecionar um projeto nao inicia consolidacao.

## Escopo de correcao

1. Corrigir propagacao de contexto no helper HTTP compartilhado da TUI,
   preservando autenticacao, headers, metodo, body e signal.
2. Definir selecao explicita de projeto no Navigator para o contexto global,
   usando projetos registrados e respeitando a autoridade do servidor.
3. Alinhar todas as requests do Navigator ao mesmo projeto selecionado;
   impedir que respostas atrasadas de outro projeto substituam a tela atual.
4. Preservar o diagnostico original quando status nao estiver disponivel,
   sem substitui-lo por uma recomendacao generica de reconexao.
5. Auditar consumidores de `api.request` para regressoes de roteamento.
6. Atualizar o plano Memory Navigator e contratos/documentacao afetados
   quando a correcao for implementada.

Nao alterar dados existentes, migrar storage ou criar grafos para mascarar
a falha. Nao relaxar isolamento entre projetos, autorizacao, CAS ou
confirmacao contextual das operacoes destrutivas.

## Reproducao e criterios de aceite

- [x] Reproduzir a ausencia de contexto com `SDKProvider` real.
- [x] Testar GET e POST preservando diretorio, autenticacao, body e signal.
- [x] Cobrir diretorios com espacos e caracteres nao ASCII.
- [x] Confirmar contexto correto no transporte via worker e HTTP remoto.
- [x] Servidor e TUI em diretorios diferentes consultam o projeto da TUI.
- [x] Contexto global oferece selecao explicita de projeto registrado.
- [x] Dois projetos com dados distintos nao misturam status, grafo ou polling.
- [x] Trocar projeto nao permite aplicar resposta atrasada do anterior.
- [x] Status indisponivel mantem a causa original visivel.
- [x] Negacao de permissao, projeto nao registrado e storage indisponivel
      continuam sendo erros explicitos.
- [x] Abrir/selecionar permanece somente leitura; operacoes exigem acao explicita.
- [x] Smoke interativo via tmux reproduz o fluxo relatado e confirma a correcao
      em projetos temporarios; aceite final do operador ainda nao realizado.

## Correcao e evidencias

O helper compartilhado preserva o diretorio por query codificada. `p` abre o
seletor de projetos registrados; `j/k` e `Enter` escolhem o contexto do
Navigator. Troca/fechamento encerra o lifecycle anterior e descarta respostas
atrasadas de status, grafo, polling e acoes. A causa original de status ausente
continua visivel quando o operador tenta uma acao.

Evidencias, auditoria de consumidores, comandos e limites:
[relatorio da correcao](../reports/POSITRONIC_MEMORY_CONTEXT_FIX_2026-10-12.md).
Testes focados e typechecks passaram. A suite ampliada TUI tem uma falha
independente de texto de Schedule, reproduzida isoladamente e registrada no
relatorio. Dados existentes nao foram alterados; nao houve migracao nem chamada
LLM paga. Implementacao ainda sem commit/push.

## Referencia

- [Plano Memory Navigator](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md).

## Historico

| Data | Evento |
|---|---|
| 2026-10-12 | Sintoma relatado pelo operador; perda de contexto reproduzida com SDKProvider real e sem alteracao de dados. |
| 2026-10-12 | Issue aberta; correcao ainda nao implementada. |
| 2026-10-12 | Transporte corrigido, selecao explicita por `p`, isolamento de lifecycle e diagnostico preservado. Testes com SDKProvider/servidor real, dois backends e smoke interativo via tmux concluidos; evidencias no relatorio. |
