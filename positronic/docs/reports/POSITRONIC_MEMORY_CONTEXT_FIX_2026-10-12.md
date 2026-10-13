# Correção do contexto de projeto — issue 0012

Data: 2026-10-12. Implementação no workspace, sem commit ou push.
Referência: [issue 0012](../issues/0012-memory-navigator-loses-project-context.md).

## Diagnóstico e estratégia executada

O teste `sdk-request.test.tsx`, com o `SDKProvider` real, falhou antes da
correção: GET e POST não tinham `directory`; ambos receberam `null` na query.
O SDK tipado enviava o diretório, confirmando a diferença entre os transportes.
A TUI global não corresponde a uma cápsula registrada, e o estado aberto de
`/projects` não define o projeto ativo. A mensagem genérica de reconexão também
substituía o erro inicial ao tentar ações sem status.

1. Corrigir o helper HTTP compartilhado para enviar o diretório da TUI em
   query codificada, mantendo parâmetros existentes e contexto explícito por
   query/header, autenticação, headers, método, body e signal.
2. Oferecer `p` para escolher projetos registrados no servidor, com `j/k` e
   `Enter`. Usar a raiz retornada pelo registry e exibir chave/raiz que o
   servidor confirma no status. O servidor revalida cápsula e autorização.
3. Dar lifecycle próprio ao workspace de cada projeto. Troca/fechamento aborta
   requisições e descarta valores/erros atrasados; status, grafo, polling,
   operações e settings compartilham a mesma query. O worker pode já ter
   recebido a requisição, mas a resposta não altera a tela atual.
4. Preservar o diagnóstico original e impedir ações sem status carregado.
   Revalidar CAS e confirmação contextual com a suíte HTTP existente.
5. Auditar consumidores do transporte e atualizar contrato do plugin, guia,
   ADR 0021, plano e issue.

`createWorkerFetch` foi extraído sem mudar sua serialização para que o teste
de integração execute o mesmo adaptador usado pela CLI. A integração conecta
esse adaptador ao app real do servidor; o caso remoto passa pelo listener HTTP
real. A fronteira RPC é exercitada pela serialização, sem criar uma thread no
teste. O smoke interativo usa a TUI com seu worker real.

## Verificação

Comandos executados a partir dos respectivos pacotes:

```bash
# packages/tui
bun typecheck
bun test test/cli/tui/sdk-request.test.tsx \
  test/feature-plugins/positronic/memory-context.test.tsx \
  test/feature-plugins/positronic/memory-workspace.test.tsx \
  test/feature-plugins/positronic/memory-api.test.ts \
  test/feature-plugins/positronic/memory-flows.test.tsx --timeout 30000 --only-failures
bun test test/feature-plugins/positronic test/cli/tui/sdk-request.test.tsx --timeout 30000 --only-failures

# packages/opencode
bun typecheck
bun test test/server/httpapi-positronic-memory.test.ts --timeout 30000 --only-failures
POSITRONIC_MEMORY_TEST_BACKEND=sqlite bun test test/server/httpapi-positronic-memory.test.ts
bun test test/server/httpapi-positronic-memory.test.ts -t 'real SDKProvider' --timeout 30000

# packages/plugin
bun typecheck
```

| Verificação | Resultado |
|---|---|
| TUI focada: transporte, seleção, grafo, confirmações e erros | 17 testes passaram |
| HTTP completo, backend Graphify | 14 testes passaram |
| HTTP completo, backend SQLite | 14 testes passaram |
| SDKProvider/servidor real com subdiretório `São Paulo`, HTTP e worker | Passou nos dois backends; GET/POST consultam o projeto da TUI com servidor em outro cwd |
| Dois projetos com IDs iguais e conteúdo distinto | Status e subgrafos permaneceram isolados |
| Respostas atrasadas de grafo/polling e erro de status | Ignoradas após seleção do outro projeto; sinais anteriores abortados |
| Operação com chave de outro projeto | Rejeitada com 403 pelo servidor |
| Falta de cápsula, autorização, storage e conexão | Erros preservados; ações sem status não fazem mutações |
| Typecheck dos pacotes afetados | Passou |
| Suíte ampliada Positronic TUI | 311 passaram, 1 falhou em Schedule |

A falha ampliada é `schedule detail shows stale approval and the
reauthorization step`: o teste espera `positronic schedule authorize mail`,
enquanto o componente mostra outra orientação. Foi reproduzida isoladamente.
O teste renderiza a apresentação de Schedule com API simulada e não passa pelo
helper modificado; arquivos de Schedule não foram alterados. Essa falha impede
de declarar a suíte ampliada inteiramente aprovada.

Uma tentativa SQLite foi bloqueada pelo sandbox ao abrir o listener (`EPERM`).
A execução fora do sandbox passou com os 14 testes.

## Auditoria de consumidores

| Consumidor | Resultado da auditoria |
|---|---|
| Memory Navigator | Todas as requests usam o contexto escolhido; confirmação e CAS continuam no payload |
| Projects, journal e identity em `routes.tsx` | Registry/chaves explícitas continuam sob autoridade do servidor; query e path de arquivo são preservados |
| Skills/Workshop | Contexto local passa a usar o diretório da TUI; queries `scope`, `name` e `projectPath` são preservadas |
| MCP managed | Contexto de instalação consulta o diretório da TUI; token de operador e payloads continuam preservados |
| Goal | Middleware mantém a autoridade da sessão sobre o default de diretório |
| Schedule | Query de histórico mantém `limit`; payloads e semântica de agendamento não mudam |
| Heartbeat | Middleware resolve explicitamente o estado global, mesmo com a query de diretório |

A integração com o SDKProvider também verificou tree, file e listas de skills
global/local com a query adicionada: todos responderam 200. Nenhum consumidor
existente define override de diretório que o helper sobrescreva.

## Smoke interativo

TUI real iniciada por `bun src/index.ts <diretório-global-temporário>` em tmux,
120×40, com registry e runtime próprios sob `/tmp`, memória SQLite e
coordinator automático desativado. Dois projetos sintéticos foram criados por
CLI com `--skip-bootstrap --skip-git`. Nenhum dado do operador foi alterado.

O fluxo foi conduzido por teclas reais e inspeção das capturas: abrir
`/memory-navigator`, observar erro global, pressionar `p`, selecionar A,
pressionar `p`, selecionar B e reduzir para 80×24. A chave e raiz mudaram para
o projeto escolhido; ambos permaneceram com grafo ausente e sem operação.
Ao encerrar, cada `.positronic/memory` continha apenas `coordinator.json`, sem
geração publicada ou operação de grafo. O runtime e a sessão tmux foram encerrados.

Capturas:

- [Contexto global](./memory-context-2026-10-12/global-tui-120x40.txt)
- [Seleção de projetos registrados](./memory-context-2026-10-12/selector-tui-120x40.txt)
- [Projeto A](./memory-context-2026-10-12/project-a-tui-120x40.txt)
- [Projeto B após troca](./memory-context-2026-10-12/project-b-tui-120x40.txt)
- [Projeto B em 80×24](./memory-context-2026-10-12/project-b-tui-80x24.txt)

O log de bootstrap da TUI também registrou `Cannot replace
system-context-extension with positronic-memory-tools`; a tela e o fluxo do
Navigator funcionaram apesar desse erro independente. Ele não foi investigado
nesta correção. Não houve chamada LLM paga, validação em outro host ou smoke
com dados reais. A inspeção via tmux não substitui aceite final pelo operador.
