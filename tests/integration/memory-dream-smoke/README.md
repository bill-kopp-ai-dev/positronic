# Smoke Memory + Dream entre processos

Executar da raiz do superproject, com dependências do fork instaladas:

```bash
bun tests/integration/memory-dream-smoke/run.ts
bun tests/integration/memory-dream-smoke/run.ts --sqlite
```

O driver cria HOME, POSITRONIC_HOME, XDG e dois projetos temporários. Executa a
CLI real e `serve --pure`, disputa uma revisão por CLI/HTTP, reinicia o servidor
e renderiza o Memory Navigator em outro processo com HOME vazio. O cliente TUI
consulta somente HTTP, comprova que a abertura é read-only, mede 120×40 e 80×24
e persiste o toggle Dream pela API do projeto. A submissão retorna 202 durável e
o retry conserva runID; audit não contém conteúdo de nós.

O resultado informa o diretório `/tmp/positronic-memory-smoke-<backend>-*`, com
`evidence.json`, `tui-120x40.txt` e `tui-80x24.txt`. Dados são sintéticos. O driver
não herda chaves de providers, não faz chamadas LLM pagas e encerra seus servidores
em `finally`. Cada processo cliente tem deadline de 20 segundos.

A consolidação de sessões reais até Memory/Workshop e o cancelamento por disposição
de instância são verificados separadamente em
`packages/opencode/test/dream-runtime.test.ts`, nos dois backends, com LLM fixture.
`dream-pipeline.test.ts` injeta falhas após commit e staging para demonstrar replay.
Os testes de prompt V1 e runner V2 demonstram recall em chamadas de provider reais
com providers simulados. Esta separação conserva a observação dos efeitos sem
usar credenciais ou transcripts pessoais.

Este smoke usa loopback, processos e HOMEs separados na mesma máquina.
Não comprova transporte cross-host, firewall, proxy ou distribuição do cliente.
