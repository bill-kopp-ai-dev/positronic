# Issue 0016 — Attach do Positronic usa o diretório do host e mantém um contexto MCP extra

| Campo | Valor |
| --- | --- |
| Status | **Corrigida e implantada** em 2026-10-20 — attach explícito, teardown isolado e validação automatizada no host aprovados; [relatório](../reports/POSITRONIC_ISSUE_0016_2026-10-20.md) |
| Severidade | Média-alta — cada contexto inesperado inicia seis containers MCP e os mantém até descarte explícito ou encerramento do broker |
| Componentes | `positronic/scripts/positronic-serve-native.py`; launcher instalado por `positronic/scripts/positronic-native-install.py`; `packages/opencode/src/cli/cmd/attach.ts`; `packages/opencode/src/server/routes/instance/httpapi/middleware/workspace-routing.ts`; `packages/opencode/src/server/routes/instance/httpapi/middleware/instance-context.ts`; `packages/opencode/src/project/instance-store.ts`; `packages/opencode/src/mcp/index.ts` |
| Contexto pretendido nesta instalação | `/home/bill/.positronic` |
| Contexto criado indevidamente | `/home/bill` |
| Relação | Complementa a [Issue 0015](./0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md). A 0015 cobre ownership e recuperação de containers após crash; esta issue cobre a seleção e retenção de uma instância HTTP/MCP criada por attach no diretório errado. |

## Resumo

O attach nativo sem argumentos não fixa o diretório da instância. O wrapper
`positronic-serve-native.py` muda o diretório de trabalho do processo cliente
para `Path.home()` e invoca `opencode attach` sem `--dir`. Nesta instalação,
isso faz a rota HTTP escolher `/home/bill` como diretório padrão, embora o
único contexto pretendido pelo operador seja `/home/bill/.positronic`.

Ao consultar MCP nesse contexto, o OpenCode cria uma instância separada e
conecta os seis servidores gerenciados. Encerrar o cliente TUI não descarta a
instância no servidor compartilhado: o `InstanceStore` a mantém em cache e os
containers continuam ativos. O resultado observado foi um segundo conjunto de
seis containers MCP em `/home/bill`, além dos seis do contexto pretendido.

## Evidências da investigação

- O broker permaneceu ativo no PID `361628`; os doze registros MCP estavam em
  estado `acquired` e apontavam para esse mesmo processo.
- Os labels e registros de ownership agrupavam os doze containers em dois
  diretórios de contexto: `/home/bill` e `/home/bill/.positronic`, com os mesmos
  seis IDs de servidor em cada grupo.
- A listagem de sessões retornou zero sessões para `/home/bill` e uma sessão
  salva para `/home/bill/.positronic`. O operador confirmou que somente o
  segundo diretório é pretendido.
- O smoke de attach que antecedeu a observação iniciou
  `/home/bill/.local/bin/positronic` com `cwd='/home/bill'`, sem argumentos, e
  encerrou a TUI com Ctrl-C. O wrapper não fornece `--dir` nesse caminho.
- A configuração nativa define `projects=/home/bill`, mas isso não torna a
  raiz do HOME do operador um contexto desejado para o attach Positronic.

## Causa raiz confirmada

1. `positronic-native-install.py` gera um launcher sem argumentos que chama a
   ação `attach` sem passar um diretório.
2. A ação `attach` em `positronic-serve-native.py` herda o comportamento comum
   do wrapper, que executa `os.chdir(Path.home())` antes do `execve`.
3. `AttachCommand` só define o diretório quando recebe `--dir`; sem essa opção,
   a requisição não inclui `directory`.
4. `defaultDirectory()` em `workspace-routing.ts` usa o cabeçalho/query da
   requisição ou, como fallback, `process.cwd()` do servidor. O servidor foi
   iniciado em `/home/bill`, então essa chamada carrega o contexto indesejado.
5. `InstanceContextMiddleware` chama `store.load()` para cada diretório.
   `InstanceStore` guarda entradas em cache sem limite de capacidade e as
   descarta por chamadas explícitas de lifecycle ou no encerramento do servidor.
6. O estado MCP é escopado ao diretório. Ao consultar as ferramentas, o
   `MCP` conecta cada servidor gerenciado naquele contexto e cria seis
   containers adicionais. O detach da TUI não chama o endpoint
   `/instance/dispose`.

O encerramento do cliente está funcionando; o comportamento que deixa recursos
extras é a combinação de um diretório padrão implícito no attach com a retenção
da instância correspondente no servidor compartilhado.

## Reprodução mínima

1. Com o serviço nativo ativo e os seis MCPs do contexto pretendido conectados,
   iniciar o launcher Positronic sem argumentos a partir de `/home/bill`.
2. Deixar a TUI carregar e consultar a lista de ferramentas MCP; não é preciso
   criar uma sessão persistida.
3. Encerrar a TUI com Ctrl-C.
4. Observar seis novos containers Positronic com contexto `/home/bill`. Eles
   permanecem ativos e têm registros de ownership associados ao PID vivo do
   broker.

## Comportamento esperado

- O launcher nativo sem argumentos anexa explicitamente ao contexto pretendido
  desta instalação, `/home/bill/.positronic`, sem depender do diretório de
  trabalho do shell, do wrapper ou do servidor.
- Um attach com `--dir` continua respeitando o diretório informado.
- Iniciar e encerrar um smoke que usa um contexto temporário libera somente os
  MCPs pertencentes a esse contexto, sem interromper os MCPs do contexto
  pretendido nem os containers Nanobot/Percival.
- Repetir o attach no mesmo contexto não cria um segundo conjunto de seis
  containers.
- Os registros de execução e labels continuam sendo usados para verificar a
  propriedade antes de qualquer remoção. Não se usa prune amplo do Docker.

## Critérios de aceite

- [x] O caminho de attach padrão passa um `--dir` explícito vindo da
  configuração de instalação, com `/home/bill/.positronic` como valor nesta
  instalação, ou usa outro mecanismo explícito que produza o mesmo contexto.
- [x] Um teste do launcher a partir de um diretório de trabalho diferente
  confirma que a instância criada continua sendo `/home/bill/.positronic`.
- [x] Um teste de integração com diretório temporário confirma que o teardown
  do fixture remove todos e somente os containers próprios desse contexto,
  inclusive após o cliente TUI encerrar.
- [x] A conexão persistente no contexto pretendido permanece funcional durante
  o teardown do contexto temporário.
- [x] O teste verifica zero registros pendentes e zero containers próprios do
  contexto temporário depois do cleanup; falhas retêm evidências para recovery.
- [x] A validação automatizada no host do operador confirma seis containers
  gerenciados no contexto pretendido e nenhum conjunto ativo em `/home/bill`.
  O aceite humano W.b é separado desta verificação técnica.

## Limites

Esta issue não altera a configuração de projetos do operador, não migra o
`POSITRONIC_HOME`, não encerra containers de Nanobot/Percival e não muda a
política de recovery de ownership da Issue 0015. A correção deve descartar
apenas a instância temporária criada pelo attach/teste, com diretório e
ownership confirmados.
