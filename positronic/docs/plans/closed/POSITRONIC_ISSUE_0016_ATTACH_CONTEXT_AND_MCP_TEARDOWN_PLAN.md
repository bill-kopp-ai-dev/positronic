# Plano da issue 0016 — Contexto explícito no attach e descarte dirigido de instâncias MCP

- **Status:** executado em 2026-10-20; correção implementada, release instalada e validação técnica no host aprovada. [Relatório](../reports/POSITRONIC_ISSUE_0016_2026-10-20.md).
- **Data:** 2026-10-20.
- **Issue:** [0016 — attach usa diretório do host e retém contexto MCP](../issues/0016-positronic-attach-defaults-to-host-cwd-and-retains-mcp-context.md).
- **Base inspecionada:** `cb6f864f568cbc0791c4d08b9d0af067edf5d1ab`, branch `main`, checkout inicialmente limpo.
- **Fases:** regressões de runtime/fixtures em F3; correção da ponte nativa existente em F4.F3/F4.F4, sob a ADR 0046. Sem dependência do executor F5.
- **Elaboração original:** inspeção estática e planejamento. O operador posteriormente autorizou executar o plano; resultados da implementação, testes e operação estão no relatório vinculado e no adendo de execução ao final.

## 1. Avaliação e solução recomendada

A causa descrita na issue corresponde ao código atual. O launcher sem
argumentos chama a ação `attach`; o wrapper muda para `Path.home()` e não
envia `--dir`. `AttachCommand` deixa `directory` indefinido nessa situação,
e o roteamento HTTP usa `process.cwd()` do servidor como fallback. A unit
nativa e o wrapper de `serve` também usam o HOME da conta como cwd.

O diretório do shell não é transmitido implicitamente pela rede: o fallback
decisivo ocorre no servidor. Mudar somente o cwd do cliente não garante o
resultado. A solução é transmitir o contexto em todas as requisições do
attach pelo caminho já suportado, `--dir`.

Existem dois problemas relacionados, com entregas próprias:

1. **Escolha do contexto:** o attach cotidiano precisa usar explicitamente
   o campo privado `home` da configuração nativa. Nesta instalação esse
   valor é `/home/bill/.positronic`. `projects=/home/bill` define a base de
   projetos e não seleciona a instância padrão.
2. **Retenção de recursos temporários:** quem cria um contexto exclusivo
   de teste precisa descartá-lo explicitamente e verificar o cleanup no
   Engine e nos registros de execução. Fechar o cliente não encerra o
   estado MCP do servidor compartilhado.

O cache de instâncias tem lifecycle explícito. A retenção após detach pode
ser necessária para outros clientes, sessões e trabalho do servidor. A
correção proposta não introduz descarte automático ao fechar qualquer TUI,
TTL de instâncias ou coleta por ausência de sessões persistidas.

**Resultado esperado:** attaches padrão convergem para uma única instância
na HOME Positronic configurada; diretórios explícitos continuam utilizáveis;
fixtures liberam seus contextos mesmo após a TUI sair; o conjunto indevido
já existente recebe remediação dirigida.

## 2. Evidências e pontos de intervenção

| Fonte no checkout | Comportamento confirmado | Consequência para o plano |
| --- | --- | --- |
| `positronic/scripts/positronic-native-install.py` | Gera `positronic` com três caminhos: sem argumentos → ação `attach`; primeiro argumento é diretório → `attach --dir`; demais argumentos → ação `cli` | Exercitar o launcher realmente gerado e preservar o despacho dos comandos CLI |
| `positronic/scripts/positronic-serve-native.py` | Carrega `home` privado e absoluto, faz `os.chdir(Path.home())` e monta attach sem default de diretório | Resolver o default a partir de `config["home"]`, já validado, e enviar `--dir` explícito |
| `packages/opencode/src/cli/cmd/attach.ts` | Apenas `--dir` produz `directory`; diretórios locais são resolvidos por `chdir`; destinos não existentes localmente são repassados | Reutilizar a API existente; não mudar o attach upstream para todos os consumidores |
| `packages/opencode/src/server/routes/instance/httpapi/middleware/workspace-routing.ts` | Fallback é query `directory`, header `x-opencode-directory`, depois cwd do servidor; sessão/workspace podem determinar outro destino | Verificar o diretório efetivo por `/path`, além de conferir argv; separar retomada de sessão de attach novo |
| `packages/opencode/src/project/instance-store.ts` | Cache por diretório resolvido; entradas compartilhadas são reutilizadas; `disposeDirectory` e `dispose` executam os disposers | Repetir attach no mesmo diretório deve reutilizar recursos; descarte deve atingir somente o contexto de teste |
| `packages/opencode/src/mcp/index.ts` | Estado MCP por instância; inicialização conecta configurações habilitadas; finalizer fecha os clientes | Reutilizar o finalizer existente antes de alterar lifecycle MCP |
| `packages/opencode/src/server/routes/instance/httpapi/handlers/instance.ts` e `lifecycle.ts` | `POST /instance/dispose` marca a instância para teardown pelo middleware após produzir a resposta; falhas podem ser apenas registradas | Resposta `true` não comprova remoção de containers; aguardar e verificar o resultado externo |
| `packages/positronic-mcp-docker/src/execution.ts` | Registros incluem hash da HOME, hash do contexto, instalação, UUID, CID, Engine e identidade Linux; recovery preserva donos vivos/ambíguos | O broker vivo precisa fechar a instância; `recover-runs` não substitui esse descarte |
| `tests/integration/mcp-local-image-smoke/lifecycle.ts` | `assertFixtureClean` verifica toda a HOME e chama recovery; falhas de leitura de registros são atualmente convertidas em lista vazia | Usar verificação por contexto em testes que compartilham HOME; não aceitar erro de leitura como prova de ausência |
| `positronic/scripts/positronic-native-build.py` e installer | Release contém cópia do wrapper e da unit; instalação aponta para diretório identificado pelo hash do binário | Mudança no checkout exige nova candidata e atualização explícita da instalação |

O registro da issue demonstra dois conjuntos de seis MCPs sob o mesmo PID.
Isso explica por que filtrar apenas pelo processo ou pela imagem não separa
os contextos. Zero sessões em `/home/bill` também não comprova que não
existam clientes ou operações em andamento nesse diretório.

## 3. Contratos da correção

### 3.1 Seleção do diretório

- **Ação nativa `attach`, sem `--dir`:** acrescentar exatamente um `--dir`
  com a HOME Positronic absoluta obtida de `config["home"]`. Reutilizar o
  campo existente evita criar duas fontes de verdade para esta instalação.
- **Diretório explícito:** tem precedência sobre o default. Cobrir
  `--dir <valor>` e `--dir=<valor>`, sem opções duplicadas introduzidas pelo
  wrapper. Valor vazio ou ausente deve falhar claramente, sem voltar ao cwd.
- **Diretório local relativo:** resolver em relação ao cwd original do
  chamador, antes do `chdir` comum do wrapper. O launcher já reconhece
  `positronic ./projeto`; resolver depois do `chdir` pode selecionar outro
  caminho ou falhar. Não expandir `~` literal arbitrariamente.
- **Caminhos com espaços:** manter como um elemento de argv; não montar
  comandos por concatenação ou shell adicional.
- **Outras opções:** preservar `--mini`, sessão, continuação, fork e demais
  argumentos suportados. Reconhecer opções de diretório somente antes de
  `--`; opções malformadas ou ambíguas não podem selecionar silenciosamente
  um contexto diferente. Validar o comportamento com o parser real.
- **Superfície pública:** `positronic`, `positronic /caminho` e comandos CLI
  existentes mantêm seu despacho. O attach bruto encaminhado pela ação
  `cli`, como `positronic attach <url> --dir <destino>`, conserva o contrato
  upstream, inclusive caminhos remotos. Não inventar suporte a
  `positronic --dir ...` sem decisão explícita de interface.
- **Falha de configuração:** ausência, permissões inválidas ou HOME
  inválida continuam falhando no preflight; não usar cwd/HOME da conta
  como fallback silencioso.

A mudança fica na ponte nativa. O fallback HTTP global e o cwd de `serve`
não precisam mudar para satisfazer o contrato. Requisições novas do attach
devem carregar o diretório explícito nas superfícies HTTP e de eventos
usadas pela TUI. Na retomada de sessão, preservar a autoridade de
sessão/workspace já prevista pelo servidor.

### 3.2 Descarte de contextos de teste

- O fixture registra antes da conexão: endpoint, Engine/contexto Docker,
  HOME, diretório absoluto da instância, ID da run do teste e inventário
  inicial sanitizado. O diretório temporário é exclusivo da run.
- A finalização bloqueia novas requisições do cliente desse contexto,
  encerra/aguarda a TUI e solicita, por cliente HTTP independente e
  autenticado, `POST /instance/dispose?directory=<diretório codificado>`.
- O descarte não inclui query de workspace nem rota de sessão que possa
  redirecionar para outra instância. Header e query nunca podem divergir.
- Não consultar novamente `/mcp` ou `/path` do contexto descartado para
  comprovar ausência: essas rotas podem recriá-lo. Verificar containers,
  registros, eventos de descarte e estado observado dentro do teste.
- A verificação usa HOME **e** contexto, com UUID/CID e instalação para
  conferir os objetos. No Engine, cobrir containers ativos e parados.
  Leitura inacessível, JSON inválido, Engine indisponível ou identidade
  ambígua são falha observável, nunca contagem zero.
- `assertFixtureClean` pode continuar oferecendo o aceite de HOME inteira
  para fixtures que a possuem exclusivamente. Para HOME compartilhada,
  implementar um verificador por contexto reutilizando a identidade
  existente; não apagar registros ou remover containers de outros contextos.
- Recovery automático mantém a política da ADR 0046. Se o dono morreu,
  pode completar o cleanup; se está vivo, a instância deve executar seu
  finalizer. Não acrescentar opção que force a morte de donos vivos.
- Cleanup roda em sucesso, falha de assertion, timeout e interrupção
  capturável do cliente. Morte do driver por SIGKILL exige um finalizador
  externo ou roteiro de recovery baseado no manifesto preservado; não
  prometer que `finally` cobre esse caso.
- Prazo inicial proposto: até 60 s para descarte e verificação por contexto,
  ajustado pelas medições e pelo orçamento existente de 15 s por execução.
  Ao expirar, retornar falha e preservar manifesto, registros e HOME.

### 3.3 Preservação e arquitetura

`opencode serve` continua sendo a autoridade. O plano não migra HOME,
altera registry/perfis, desativa instalações MCP, modifica a organização de
projetos ou concede opt-ins. Nanobot, Percival e outros contextos ficam
fora do conjunto de remoção. Não usar prune, remoção por imagem/prefixo,
`/global/dispose` ou restart do broker como teardown de uma fixture.

Registrar a seleção padrão e a distinção entre detach e dispose em adendo
à ADR 0046 antes de implementar. Se fontes incorporadas forem alteradas,
atualizar também a ADR da família correspondente e regenerar o catálogo
com `positronic-fork.py`. Não criar novo schema de storage ou dependência
Effect para esta correção. Protocolo HTTP existente é suficiente.

## 4. Execução por etapas

### I16.0 — Fixar baseline e desenho

**Entregas:** baseline sanitizado e adendo de decisão.

1. Confirmar revisão, checkout e planos F3/F4; ler instruções locais dos
   arquivos que serão alterados e ADRs 0037/0038/0042/0044/0046 aplicáveis.
2. Registrar o despacho atual do launcher e sua release efetiva; distinguir
   wrapper do checkout de wrapper instalado, binário e manifesto de build.
3. Em consulta operacional futura, identificar autoridade, Engine e
   conjuntos por HOME/contexto/run/CID. Não publicar senha, token,
   perfis, env de containers ou stdout bruto com credenciais.
4. Formalizar `config.home` como default e teardown restrito ao contexto
   exclusivo. Atualizar ADR 0046; registrar eventual diff incorporado na
   família apropriada. A execução foi autorizada pelo operador após a elaboração do plano.

**Saída:** fontes de configuração e alvos de cleanup inequívocos; nenhuma
necessidade de nova API ou mudança geral no cache.

### I16.1 — Criar regressões isoladas para o wrapper e launcher

**Arquivos propostos:** `positronic/tests/native-attach-test.py` e fixture
de executável capturador; pontos mínimos de geração no installer, se necessários.

1. Montar conta/HOME de teste, config e arquivos privados temporários. Um
   executável de fixture real registra argv e cwd, e possui hash compatível
   com o preflight. Isso exercita o `execve` do wrapper em subprocesso.
2. Exercitar o launcher produzido pelo código do installer. Não duplicar
   seu template no teste. Se necessário, extrair a renderização pura
   compartilhada com o installer, mantendo-a pequena. O teste não executa
   `systemctl`, `loginctl`, instalação nem backup no HOME real; trocar
   apenas `HOME` não isola o supervisor de usuário do UID atual.
3. Mostrar a falha atual a partir de dois cwd distintos: ausência de
   diretório explícito no attach padrão. Cobrir a regressão de caminho
   relativo separadamente.
4. Cobrir default, diretório absoluto/relativo/com espaços, sintaxes de
   `--dir`, opções adicionais, erro de diretório, preflight inválido e
   passthrough CLI. Conferir que senha não aparece no argv ou relatório.

**Saída:** regressões comportamentais demonstram o bug antes da correção;
teste do launcher verifica argumentos recebidos pelo processo executado.

### I16.2 — Corrigir o default do attach nativo

**Arquivos principais:** `positronic/scripts/positronic-serve-native.py` e,
somente se necessário para geração/testabilidade, `positronic-native-install.py`.

1. Capturar o cwd do chamador antes de mudá-lo.
2. Na ação `attach`, reconhecer diretório explícito, resolver caminhos
   locais relativos corretamente e injetar `--dir <config.home>` quando
   ausente. Conservar os argumentos restantes sem introduzir duplicação.
3. Não alterar os caminhos `serve`, `health` e `cli` por consequência.
4. Executar a matriz I16.1 e revisar o comando final com parser/artefato
   real, incluindo attach com `--mini` e `--dir` explícito.

**Saída:** o diretório escolhido independe dos cwd do cliente e do servidor;
o dispatcher continua encaminhando os comandos existentes corretamente.

### I16.3 — Exercitar instâncias compartilhadas e corrigir o teardown

**Arquivos principais:** novo driver
`tests/integration/mcp-local-image-smoke/attach-context.ts`,
`tests/integration/mcp-local-image-smoke/lifecycle.ts` e regressões existentes
em `packages/opencode/test/server/httpapi-instance-context.test.ts`,
`test/project/instance.test.ts` e `test/mcp/lifecycle.test.ts`, quando aplicável.

1. Iniciar uma autoridade real em HOME isolada e porta livre, com registry
   sintético de seis instalações MCP locais. Não importar credenciais,
   registry nem imagens privadas do operador para a fixture.
2. Usar dois diretórios na mesma HOME: **A**, o default configurado, e
   **B**, temporário e exclusivo. Manter um cliente de A conectado e
   comprovar uma chamada de ferramenta antes, durante e depois do cleanup B.
3. Executar attach pelo wrapper/launcher candidato em PTY, com cwd externo
   e distinto do cwd de `serve`. Confirmar `/path.directory`, carregamento
   MCP e encerramento real da TUI com Ctrl-C.
4. Repetir attach em A, inclusive dois clientes simultâneos: após estabilizar
   conexões, os mesmos seis recursos devem ser reutilizados. Fechar um
   cliente não encerra o outro nem a autoridade.
5. Conectar B explicitamente, inicializar seus MCPs, encerrar sua TUI e
   demonstrar a retenção antes do teardown. Descartar B conforme §3.2 e
   verificar zero containers próprios e zero registros de B em qualquer estado.
6. Conferir que CIDs/runs de A permaneceram e a chamada persistente funciona;
   registros de A podem continuar `acquired`. Repetir B três vezes com novos
   diretórios e executar duas fixtures B/C concorrentes, cada qual com
   finalização exclusiva.
7. Injetar falha após conexão, timeout e interrupção do cliente. Engine
   indisponível deve produzir falha de cleanup com evidência preservada;
   após retorno, concluir por descarte da instância ou recovery permitido.
8. Remover a conversão indiscriminada de erros de leitura em sucesso no
   verificador utilizado. Registro ilegível/inválido deve impedir aceite.
9. Caso o finalizer atual não libere B, corrigir a lacuna demonstrada no
   lifecycle da aplicação com regressão focada. Não presumir necessidade
   de alterar `InstanceStore` ou `MCP` antes desse resultado.

**Saída:** teste real demonstra isolamento por contexto, reutilização e
cleanup após saída da TUI, mantendo A utilizável em todo o teardown B/C.

### I16.4 — Documentar e validar a candidata

**Entregas:** documentação, catálogo quando aplicável e artefato fixado.

- Atualizar `positronic/docs/guides/native-broker.md` com default vindo de `home`,
  precedência de diretório e semântica de detach/dispose.
- Atualizar `TEST-GUIDE.md` e o roteiro de attach/smoke para sempre registrar
  o contexto e finalizar fixtures. Evitar smokes ad hoc na HOME do operador.
- Executar os checks do §5 com a candidata e produzir relatório sanitizado
  em `positronic/docs/reports/POSITRONIC_ISSUE_0016_<data>.md`.
- Construir release nova com `positronic-native-build.py`, Bun fixado e
  diretório de saída novo. Conferir wrapper empacotado, versão, sourceTree,
  hash e o comando emitido. Reexecutar o smoke de attach com essa release.
- Manter imutável a release instalada anterior. O installer recusa destino
  de release já existente; colisão deve interromper o rollout, sem sobrescrita.

**Saída:** candidata revisável e reproduzível, com regressões aprovadas e
procedimento de instalação/rollback preparado.

### I16.5 — Remediar o contexto indevido e atualizar a instalação

**Dependências:** candidata aprovada; execução e atualização autorizadas pelo
operador, com janela operacional para o restart exigido pelo installer.

1. Capturar baseline atual por contexto. O alvo da issue é `/home/bill`,
   mas confirmar seu conjunto atual e ausência de trabalho/clientes que
   precisem dele. Contagem de sessões isoladamente não basta. Encerrar
   clientes que possam recriá-lo durante a intervenção.
2. Pelo broker vivo, solicitar descarte somente dessa instância com
   diretório explícito. Aguardar zero containers/registros desse contexto.
   Conferir preservação do conjunto `/home/bill/.positronic` e dos
   containers Nanobot/Percival, com chamada funcional no contexto pretendido.
3. Se houver falha, conservar registros e diagnosticar ownership/Engine;
   não apagar arquivos, forçar recovery de dono vivo ou escalar para prune.
   Qualquer remediação por CID deve revalidar os registros/labels e ter
   alvo explícito; interrupção do broker é uma operação distinta.
4. Registrar backup privado e estado anterior da instalação conforme o
   installer vigente. Parar a autoridade apenas na janela de atualização,
   verificar encerramento dos recursos próprios e instalar a release nova
   preservando os mesmos paths, configuração, credenciais e opt-ins.
   Reutilizar o estado de enable/linger, sem habilitações adicionais.
5. Verificar launcher, config e unit apontando para a release aprovada;
   `daemon-reload`, start e health autenticado conforme o procedimento nativo.
6. Abrir `positronic` sem argumentos a partir de `/home/bill` e de outro
   diretório. Confirmar o contexto pretendido pela TUI/HTTP, seis MCPs
   conectados, chamada funcional e nenhuma execução em `/home/bill`.
7. Encerrar e repetir o attach: conservar um único conjunto de seis no
   contexto pretendido. Repetir a validação com diretório explícito apenas
   em contexto exclusivo acordado e finalizar seu teardown.
8. Registrar o aceite do operador e as contagens verificadas. Esta issue
   não fecha reboot real, W.b, G2 ou gates gerais de F4/F5.

O teardown B/C e a remediação dirigida têm como requisito preservar A.
O restart para instalar a release implica indisponibilidade breve e deve
ser registrado separadamente, com a janela e o resultado de recuperação.

## 5. Matriz de verificação e comandos planejados

| Caso | Evidência exigida |
| --- | --- |
| Default a partir de dois cwd, com servidor em terceiro cwd | Um `--dir` no argv; `/path.directory` igual à HOME configurada; nenhum contexto nos cwd incidentais |
| HOME configurada com outro nome/path em fixture | Default acompanha `config.home`; nenhum `/home/bill/.positronic` fixado no código |
| Diretório explícito absoluto, relativo e com espaços | Diretório efetivo correto; default não sobrepõe a escolha |
| `--dir` vazio/sem valor e preflight inválido | Falha clara; nenhuma conexão no diretório fallback |
| Continuação, sessão, `--mini` e passthrough CLI | Argumentos conservados; sessão/workspace seguem regras existentes; caminhos remotos do CLI bruto preservados |
| Reattach e attaches simultâneos no mesmo contexto | Mesmo conjunto de seis CIDs/runs após estabilização; cliente remanescente funcional |
| Ctrl-C da TUI B e descarte explícito | Processo cliente saiu; broker vivo; zero containers ativos/parados e zero registros de B ao final |
| A persistente enquanto B/C são finalizados | CIDs/runs de A preservados e ferramenta funcional antes, durante e depois |
| Falha, timeout, registro ilegível e Engine indisponível | Cleanup tentado; falha reportada sem falso zero; evidências preservadas e recovery posterior verificável |
| Três runs consecutivas e duas concorrentes | Zero sobras de cada contexto; nenhuma run remove recursos de outra |
| Rollout no host | Seis MCPs no contexto pretendido; zero em `/home/bill`; conjunto alheio preservado; aceite do operador registrado |

Comandos abaixo são para a **futura implementação**, executados a partir
dos diretórios indicados. Os novos drivers ainda serão criados. Definir
previamente endpoint/HOME/Engine exclusivos e paths de evidência privados.

```bash
# cwd: raiz — somente regressão Python isolada, sem systemd/estado real
python3 positronic/tests/native-attach-test.py

# cwd: packages/opencode
bun test test/cli/tui/attach.test.ts test/server/httpapi-instance-context.test.ts test/server/httpapi-instance.test.ts test/project/instance.test.ts test/mcp/lifecycle.test.ts
bun typecheck

# cwd: packages/positronic-mcp-docker
bun test test/execution.test.ts test/managed.test.ts
bun typecheck
bun ../../tests/integration/mcp-local-image-smoke/attach-context.ts

# cwd: raiz — quando houver alterações em fontes gerenciadas
python3 positronic/scripts/positronic-fork.py catalog
python3 positronic/scripts/positronic-fork.py verify
python3 positronic/scripts/positronic-fork.py replay --directory /tmp/positronic-issue-0016-replay

# cwd: raiz — checks de arquitetura/documentação, antes de commit
bun run check:arch
bun run docs:capabilities:check
git diff --check
```

Não executar testes Bun na raiz. Rodar typecheck dos packages efetivamente
alterados e consumidores afetados; preservar uma identidade Effect/lock.
Se uma mudança adicional atingir o Protocol ou Server HttpApi público,
reavaliar o escopo e gerar Client em `packages/client` com `bun run generate`.
Não editar fontes geradas manualmente. Esta solução usa a API existente e
não exige regeneração por padrão.

## 6. Rollback e condições de parada

- Interromper o rollout se contexto, HOME, hash da candidata ou identidade
  do Engine divergirem do baseline; nenhum fallback para outro deployment.
- Falha de teardown impede aceite e remoção da HOME do fixture. Manter
  manifesto, registros e relatório sanitizado; recuperar pelo contrato da
  ADR 0046 após restabelecer as condições necessárias.
- Se A perder conexão/recursos ao descartar B, suspender a promoção e
  corrigir o isolamento. Não aceitar reiniciar tudo como prova de cleanup.
- Se a nova instalação falhar, parar a candidata e restaurar os ponteiros,
  launcher, config e unit anteriores sob autoridade parada, conforme o
  backup. Fazer daemon-reload e health da release anterior. Não restaurar
  bancos por cima de escritores ativos nem reverter dados sem necessidade.
- Restaurar o launcher antigo reintroduz o default defeituoso: até nova
  correção, o workaround operacional é attach com `--dir` absoluto explícito.
- O descarte da instância indevida remove recursos transitórios; não apaga
  sessões persistidas. Um cliente antigo ainda ativo pode recriá-la, portanto
  conferir ausência após encerrar esses clientes e repetir o percurso corrigido.

## 7. Critérios de encerramento

- [x] Adendo de decisão registra default `config.home` e lifecycle explícito.
- [x] Launcher gerado e wrapper repassam diretório correto a partir de cwd distinto.
- [x] Diretório explícito e comandos CLI existentes mantêm o comportamento esperado.
- [x] Artefato real confirma o diretório HTTP; testes não se limitam a inspecionar texto.
- [x] Reattach/simultaneidade no mesmo contexto conservam um único conjunto MCP.
- [x] Contexto temporário é descartado após a TUI sair, inclusive em falhas capturáveis.
- [x] Zero containers e zero registros do contexto temporário, com erros de leitura/Engine tratados como falha.
- [x] Cliente persistente no contexto A funciona durante e após cleanup de B/C.
- [x] Recovery conserva a política da issue 0015; evidências de falha são retidas.
- [x] Catálogo, ADRs, checks e documentação correspondem aos arquivos alterados.
- [x] Nova release instalada explicitamente; rollback de ponteiros exercitado em isolamento.
- [x] Verificação automatizada no host do operador confirma seis MCPs no contexto pretendido e nenhum conjunto em `/home/bill`. Aceite humano W.b permanece separado.
- [x] Relatório vinculado à issue registra resultados e mantém os gates externos pendentes.

## 8. Referências

- [Issue 0016](../issues/0016-positronic-attach-defaults-to-host-cwd-and-retains-mcp-context.md).
- [Plano da issue 0015](./POSITRONIC_ISSUE_0015_BROKER_BOOT_AND_MCP_LIFECYCLE_PLAN.md) e [relatório](../reports/POSITRONIC_ISSUE_0015_2026-10-20.md).
- [ADR 0046 — ownership MCP e ponte nativa](../decisions/0046-mcp-execution-ownership.md).
- [ADR 0037 — CLI](../decisions/0037-cli-commands.md), [ADR 0038 — HTTP/SDK](../decisions/0038-http-sdk.md), [ADR 0042 — MCP/skills](../decisions/0042-mcp-skills.md) e [ADR 0044 — build](../decisions/0044-build-support.md).
- [Plano F3](./POSITRONIC_F3_EXECUTION_PLAN.md), [plano F4](./POSITRONIC_F4_EXECUTION_PLAN.md#f4f3--boot-integration-modo-serviço) e [operação da ponte nativa](../native-broker.md).
- Código e testes indicados em §2 e §4, inspecionados na revisão-base registrada no cabeçalho.

## 9. Adendo de execução — 2026-10-20

I16.0–I16.5 foram executadas. A correção ficou no wrapper nativo; os
finalizers e o endpoint de descarte existentes foram suficientes. O driver
de integração usa o web handler HTTP de produção em uma autoridade Bun
isolada e o artefato nativo para seus clientes TUI; o probe conserva a
referência ao cliente MCP de A no mesmo runtime. Esse desenho evita criar
uma segunda árvore de serviços somente para observar a conexão persistente.

O descarte dirigido do contexto antigo ocorreu antes da atualização, com
broker vivo e os seis CIDs de A preservados. O installer depois parou a
autoridade, fez backup e instalou a release `14c6dffb4d2cc224`. O launcher
instalado foi validado a partir de `/home/bill`, `/tmp` e por caminho relativo.
Detalhes, hashes, evidências e limites estão no relatório vinculado. Nenhuma
fonte incorporada foi alterada; `positronic-fork.py verify` confirmou o catálogo
existente. Os comandos e etapas prospectivos acima são preservados como roteiro
da execução e referência para regressões futuras.
