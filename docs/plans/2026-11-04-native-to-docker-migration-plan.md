# Migração do Positronic nativo para Docker

> **Registro histórico:** os resultados e o estado de implantação descritos abaixo são datados. Consulte o [índice de planos](../../positronic/docs/plans/README.md) e identifique a instalação antes de qualquer operação.

- **Data:** 2026-11-04.
- **Estado:** etapas 1–5 concluídas em 2026-11-05; auditoria e limpeza de imagens antigas concluídas no mesmo dia.
- **Owner e operador:** Bill Kopp, único decisor.
- **Execução técnica:** Codex.
- **Destino:** esta máquina, operada em Docker pelas units
  `positronic-docker.service` e `positronic-docker-executor.service`; o launcher
  `positronic` abre a TUI. A instalação nativa permanece disponível para retorno.
- **Registro principal desta migração:** este plano. O [Stage-2](closed/2026-10-27-stage-2-remediation-plan.md)
  conserva o histórico de remediações, builds e operações anteriores.

## Objetivo e regras de execução

Migrar o agente para uma imagem Docker persistente, preservando seus dados e
capacidades. Ao final, o agente e todos os seus servidores MCP habilitados
iniciam junto com a máquina; digitar `positronic` abre a TUI conectada ao
agente em Docker. Fechar a TUI não encerra o agente nem os MCPs.

O plano foi criado antes da execução. Bill autorizou a etapa 1 em 2026-11-04;
em seguida, suas instruções explícitas autorizaram as etapas 2–5 dentro dos
escopos descritos abaixo. O escopo é local; publicação de imagens e
implantação em VPS não são necessárias para concluí-lo.

**A palavra de Bill é suficiente para os testes manuais.** Nas etapas 2 e 3,
Bill testa e informa se está aprovado ou quais problemas precisam de ajuste.
Não serão exigidos anexos, screenshots, gravações, logs, relatórios de teste,
assinaturas ou repetição de aceite em outro documento. Codex registra neste
plano apenas o resultado informado e os ajustes necessários.

As verificações técnicas de Codex cobrem build, integridade, compatibilidade,
saúde, persistência e recuperação pertinentes ao que mudou. Não substituem os
testes de Bill nem criam uma segunda aprovação humana. Resultados aplicáveis
de código e artefatos inalterados devem ser reutilizados.

Preservar credenciais, dados, permissões, backups e identidade dos artefatos.
Nenhum servidor nativo e Docker pode escrever simultaneamente no mesmo estado.
Não alterar a instalação do Percival ou seus MCPs como parte desta migração.

## Ponto de partida

- O uso cotidiano é nativo; o checkout não é automaticamente a versão instalada.
- A imagem OCI disponível `positronic:dev-59454d137259` é anterior às mudanças
  posteriores de Session V2/MCP. Não é a candidata final desta migração.
- O [Compose de referência](../../positronic/compose/core.compose.yml) inicia
  `server`, usa estado persistente e `restart: unless-stopped`. Sua existência
  não comprova integração dos MCPs nem inicialização completa no boot.
- A execução MCP atual é vinculada ao host. A ponte entre agente OCI e Docker
  precisa ser implementada e validada, preservando um único gestor do estado.
- [ADR 0046](../../positronic/docs/decisions/0046-mcp-execution-ownership.md)
  e [F6.3](../../positronic/docs/plans/deprecated/POSITRONIC_F6_0_EXECUTION_PLAN.md)
  são referências para ownership, executor e stdio; o mínimo necessário à
  migração será tratado na etapa 3, sem exigir toda a App Store F6.

## 1. Atualizar a versão local para a candidata mais recente

**Responsável:** Codex.

- [x] Conferir a instalação, versão, serviço, saúde, projetos, opt-ins e MCPs
  efetivamente usados, incluindo divergências entre pins e containers ativos.
- [x] Definir a revisão mais recente de `main` a testar e identificar alterações
  locais que integrem a candidata. Preservar trabalhos preexistentes e evitar
  incluir mudanças alheias à migração silenciosamente.
- [x] Construir uma release nativa pelo script canônico, com o Bun fixado pelo
  próprio script e saída exclusiva fora do checkout. Conferir versão e build.
- [x] Preservar a release anterior e um backup compatível do estado e da
  configuração; verificar a forma de retorno antes de substituir a instalação.
- [x] Em momento sem trabalho ativo do agente, instalar a candidata mantendo
  HOME, projetos, configuração e opt-ins existentes. Reiniciar o serviço e
  orientar Bill a fechar e reabrir a TUI, para carregar a nova versão.
- [x] Confirmar versão instalada, serviço, saúde e conexões MCP após a troca;
  entregar a candidata a Bill para uso pelo comando habitual `positronic`.

**Saída:** candidata nativa instalada e funcional, com versão identificada e
possibilidade de retorno. Isso inicia os testes da etapa 2.

### Registro da etapa 1 — 2026-11-04

Bill solicitou executar esta etapa na conversa. `git fetch origin main`
confirmou `HEAD = origin/main = fa1da06fd1a7ee5abca0708d2bcae5a31af027c3`.
O checkout continha alterações preexistentes no Stage-2, na fixture
`positronic/tests/mcp-profile-qualification.ts` e este plano ainda não
versionado. Foram preservadas e incluídas no registro de entradas do build;
o delta da fixture acrescenta workload sintético de Calendar e não integra
o runtime compilado. Não havia outras alterações de runtime na candidata.
Nenhum commit ou push foi solicitado ou executado.

| Identidade | Valor |
|---|---|
| Candidata instalada | `0.1.0-native.fa1da06fd1a7.dirty.61e2d07ff646` |
| SHA-256 do executável | `7f787351fe8db1070d342c4d6db454fad843f6456f27ea01745cdf68e5f7e37b` |
| Source tree do build | `61e2d07ff64680ace759b523302c6dcf93bff379118a09e77f0a242aa84e0d33` |
| Release persistente | `/home/bill/.local/share/positronic/native/7f787351fe8db107` |
| Release anterior preservada | `/home/bill/.local/share/positronic/native/739367e0fdedbcfd` |
| Versão anterior | `0.1.0-native.bd995793dd91.dirty.f761aa703550` |
| Backup persistente | `/home/bill/.local/state/positronic/backups/issue-0015-20261104T232503Z-c7fb2e` |

Build canônico com Bun **1.4.2**, versão conferida antes da execução, em saída
nova `/tmp/positronic-native-candidate-20261104-step1`. Versão, hash do
executável e registros `build.json`/`build-record.json` conferidos. O registro
completo das 7.494 entradas foi preservado em `candidate-build-record.json`
no backup; `build.json` acompanha a release instalada. O sufixo `dirty`
identifica os deltas locais descritos acima. A atualização documental deste
registro é posterior ao build e não muda a identidade do executável.

Antes da troca, health era saudável e as consultas de sessões V2 ativas e
status legado estavam vazias. O serviço foi parado antes do backup e da
instalação. O installer canônico preservou configuração, launcher, unit,
dados OpenCode, MCP, identidade, journals, Journal state e memória, usando
backup SQLite com verificação de integridade. O complemento `supplemental/`
preserva também AGENTS, agents, global-skills, goals, heartbeats, schedules,
Dream, bancos da raiz e `runtime/state`; caches e diretórios temporários
não foram migrados. O backup ocupa aproximadamente 8,8 GiB lógicos.

Foram mantidos `POSITRONIC_HOME=/home/bill/.positronic`, projetos sob
`/home/bill/Projects`, configuração
`/home/bill/Projects/alternative-positronic/positronic/opencode.example.jsonc`,
porta local 4096, referências privadas de credenciais, contexto/Engine Docker
e `POSITRONIC_JOURNAL_OKF=1`. Serviço permanece habilitado e `Linger=yes`,
sem alteração da política de inicialização. Os 15 diretórios de projetos
observados permanecem iguais; o item `pblabs-mcp-index` já apresentava uma
pendência de cadastro antes da troca e não foi reparado nesta etapa.

Os seis MCPs estão ativados em escopo global, sem assignments locais. Todos
os containers Positronic anteriores já correspondiam aos pins abaixo,
inclusive OSM; a divergência registrada no Stage-2 §35 não persiste. A nova
release passou a exigir o registro explícito de autorização de imagens
locais, ausente na instalação antiga. Para preservar as capacidades
existentes, os mesmos IDs foram conferidos no Engine e autorizados pelo
CLI `mcp server authorize-local`, relendo a revisão antes de cada mudança
(revisão final **6**). Não houve mudança de imagem, ativação, escopo, mounts,
secrets, allowlists ou perfis de recursos/prazos.

| MCP | Image ID preservado |
|---|---|
| AgentMail | `sha256:49112692cbdc13103f8338899f18eb17bdd0a43b68b141ba8a2110aea098a83d` |
| Khan Calendar | `sha256:7363f2322dd274ae0a9c71d837b6b4ba6dc88d26704715b74be8737f99a2511d` |
| Deep Research | `sha256:55e0cec23cf185fd753e2023d7f608eb381107d97458eb4294a7c68d9dec8990` |
| Notes | `sha256:c1f36791f649c50c74c7f90e02708d1f415b114500bcfcfc5bb0626a2a6ac050` |
| Weather | `sha256:680872039a8f530f7feb53610478087c5271d5a5aec451c1f668f799e0e8a0ee` |
| OSM | `sha256:67cbd63c83a231e5a98cb9a12ae28de115a8685dc906ba2d9eb320270d2ae5ff` |

Após a instalação: versão do launcher e health correspondem à candidata,
serviço ativo, descoberta `initialize`/`tools/list` passou para os seis
servidores, e `/mcp` reconciliou todos como `connected`, com observação
gerenciada `ready`. Há uma instância persistente por MCP com o pin esperado.
Os avisos sobre containers Percival legados já existiam na baseline: indicam
containers alheios ao gestor Positronic. Os containers Percival conservaram
IDs, imagens e horários de início; nenhuma operação de gestão foi realizada
neles.

O comando instalado `positronic` abriu e renderizou a TUI em PTY, sem enviar
prompt, e encerrou normalmente com Ctrl-C. Serviço e conexões MCP permaneceram
saudáveis após o fechamento. Isso verifica o launcher e a tela inicial; o uso
com modelo, ferramentas e fluxos habituais fica para os testes de Bill na
etapa 2. A reabertura dos três bancos OpenCode do backup retornou `ok` no
check SQLite. `git diff --check` e a conferência de whitespace deste plano
também passaram. Os resultados técnicos ficam em `candidate-verification.json` e a
baseline em `migration-baseline.json`, ambos no backup privado.

**Retorno preparado:** o backup contém `rollback.py`, a rotina de snapshot
usada pelo installer e as configurações anteriores. Com o agente sem trabalho
ativo e as TUIs fechadas, executar:

```sh
python3 /home/bill/.local/state/positronic/backups/issue-0015-20261104T232503Z-c7fb2e/rollback.py
```

O procedimento para o serviço, verifica a liberação da HOME, conserva os
dados posteriores à candidata em `post-candidate-<timestamp>/`, restaura o
estado e a configuração anteriores, recarrega a unit e inicia a release
anterior com health. Seu código foi revisado e a sintaxe conferida; a
restauração destrutiva não foi ensaiada sobre o estado real. O rollback
recupera o snapshot anterior; dados novos ficam preservados separadamente,
sem promessa de reconciliação automática. A release anterior permanece com
seu hash original.

**Entrega:** fechar qualquer TUI já aberta e iniciar novamente com
`positronic`. A próxima ação é Bill testar a candidata e informar aprovado
ou problemas na etapa 2; nenhuma etapa Docker foi iniciada.

## 2. Testar a candidata local e corrigir os problemas indicados

**Testes manuais:** Bill. **Correções e verificações técnicas:** Codex.

- [x] Bill usa a candidata e avalia seus fluxos habituais: conversa com modelo,
  TUI, projetos, sessões, ferramentas, MCPs e capacidades que utiliza.
- [x] Registrar o relato de Bill: aprovado ou problemas a corrigir. O relato
  pode ser feito diretamente na conversa, sem formulário ou anexos.
- [x] Para cada problema indicado, Codex investiga, corrige e executa somente
  as verificações pertinentes. Se necessário, reconstrói e reinstala a release.
- [x] Bill testa os ajustes e informa se a candidata local está satisfatória.

**Resultado — 2026-11-05:** Bill informou que os servidores MCP estão
conectados e funcionais e declarou a candidata local satisfatória para
prosseguir. Há bugs conhecidos em alguns servidores, mas estão fora do escopo
deste teste; foram diagnosticados e organizados em issues nos projetos
correspondentes. Nenhum deles foi tratado como bloqueador desta etapa. A
candidata `0.1.0-native.fa1da06fd1a7.dirty.61e2d07ff646` fica aprovada como
base de comportamento para a etapa 3. Não houve correções ou rebuild nesta
etapa.

**Saída:** etapa 2 concluída por decisão de Bill. A etapa 3 pode preparar e
testar a candidata Docker, mantendo os limites e verificações próprios dela.

## 3. Implantar e testar a imagem candidata

**Implementação e deploy:** Codex. **Testes manuais e resultado:** Bill.

### Preparação técnica e deploy

- [x] Definir o mapa de estado e acesso: HOME do processo, `POSITRONIC_HOME`,
  projetos, sessões, journal, memória, skills, bancos, configurações e arquivos
  de credenciais. Preservar referências existentes ou fornecer tradução explícita
  de paths. Definir UID/GID e permissões sem mudar todo o HOME pessoal.
- [x] Implementar a integração OCI dos MCPs com o gestor Positronic existente.
  Formalizar em ADR o contrato da ponte/executor antes da implementação:
  autenticação, operações, stdio, paths do host, ownership e recuperação.
  Reutilizar componentes adequados, sem tratar a API do Percival como se fosse
  a do Positronic e sem montar o socket Docker irrestrito no agente.
- [x] Preservar por MCP a imagem fixada, ativação, escopo, projetos, allowlists,
  referências de secrets, mounts e perfis de recursos/prazos. Usar interfaces
  suportadas e revisões do gestor para ajustes de configuração.
- [x] Implementar o caminho de inicialização/reconciliação dos MCPs habilitados
  sem depender de uma TUI ou da primeira chamada de ferramenta. Contemplar
  contextos Global/Local sem criar instâncias duplicadas ou ampliar seus escopos.
- [x] Preparar o launcher de teste e o destino definitivo do comando `positronic`.
  A TUI deve conectar ao servidor em Docker com versão compatível, autenticação,
  diretório de projeto e capacidades administrativas locais funcionando.
  Não iniciar outra autoridade do agente sobre a mesma HOME ao abrir a TUI.
- [x] Construir a imagem canônica da revisão escolhida, com os pins OCI próprios,
  versão e image ID completos. Não presumir que o pin Bun nativo seja o pin OCI.
  Verificar os deltas de empacotamento, segurança e runtime pertinentes ao novo
  artefato; decisões restritas a uma imagem antiga não são transferidas por tag.
- [x] Validar inicialmente com estado isolado persistente, incluindo TUI,
  inferência configurada, recriação de container, shutdown e recuperação. Validar
  a ponte MCP por handshake, descoberta e chamadas seguras dos servidores.
- [x] Preparar o Compose candidato em caminhos persistentes, com configuração
  e secrets privados, imagens fixadas, health, rede, mounts e recursos adequados
  a esta máquina. Não depender de arquivos de implantação em `/tmp`.
- [x] Preparar o uso dos dados existentes: parar o escritor nativo, obter backup
  consistente e verificar compatibilidade. Preservar os originais ou usar o estado
  existente por mounts explícitos; nenhuma migração ou conversão implícita.
- [x] Iniciar a candidata Docker e confirmar o servidor, os MCPs e o acesso pela
  TUI. Entregar a Bill o comando exato do launcher de teste e a forma de retorno.

O servidor nativo pode continuar disponível durante os testes isolados. Para
testes com o mesmo estado real, ele precisa estar parado. Copiar bancos em uso
sem um mecanismo consistente de backup não constitui preparação do estado.

### Registro da preparação da etapa 3 — 2026-11-05 (antes do aceite/corte)

Bill autorizou implementar e implantar esta etapa na conversa. Essa autorização
cobre a migração local descrita; não cobre publicação nem a etapa 4. A decisão
sobre riscos residuais vinculados a imagens anteriores não é transferida
implicitamente. **Até este registro, o serviço nativo permanece a autoridade
do estado real; nenhum corte ou backup de corte foi executado.**

A revisão escolhida é `89a09675190e8349496f3c4150b7243edcae513e`
(`main`, dois commits documentais posteriores à candidata nativa aprovada).
Foram preservados os deltas preexistentes no Stage-2 e na fixture de
qualificação MCP. O build registra esses deltas e as alterações desta etapa;
não houve commit nem push.

| Artefato | Identidade |
|---|---|
| Versão OCI candidata | `0.1.0-dev.89a09675190e.dirty.371d790c8d88` |
| Image ID completo | `sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760` |
| Tag local informativa | `positronic:dev-89a09675190e-dirty-371d790c8d88` |
| Bun OCI | `1.3.14`, bases amd64 fixadas pelos digests do Dockerfile; não o pin nativo 1.4.2 |
| Executor extraído da mesma imagem, SHA-256 | `bee999e2abffdb894f22df0b78d6cd6573cf6e9f15d75ec7ea134bcfe87545ce` |
| Compose real preparado, ainda não iniciado | `/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/compose.json` |
| Porta de teste preparada | `127.0.0.1:4196`; servidor interno 4096 |
| Operação persistente preparada | `operate.py`, `deployment.json`, `executor-policy.json` e `evidence/build-record.json` no mesmo diretório privado |

#### Estado, acesso e autoridade

| Estado/acesso | Mapeamento explícito |
|---|---|
| HOME do processo | Diretório privado `process-home` da implantação montado em `/home/bill`; UID/GID numéricos `1000:1000`. Não é um bind do HOME pessoal inteiro. |
| POSITRONIC_HOME | `/home/bill/.positronic`, bind no mesmo path, somente após parar o escritor nativo e obter backup consistente. Sem conversão ou cópia implícita de bancos. |
| Sessões, credenciais V2, identidade, journals, Journal state, memória, goals, schedules, skills | Permanecem sob o mesmo POSITRONIC_HOME. Ambos os builders usam canal `positronic-oci`; o banco corrente é `runtime/data/opencode/opencode-positronic-oci.db`, sem selecionar um banco novo por inferência. |
| Projetos e cápsulas | `/home/bill/Projects` montado no mesmo path; POSITRONIC_PROJECTS permanece `/home/bill`. |
| Configuração OpenCode | Referência existente `positronic/opencode.example.jsonc`, acessível pelo bind de Projects. XDG data/config/state/cache e TMPDIR permanecem sob `POSITRONIC_HOME/runtime`. |
| Dados externos de Notes/Calendar | Binds explícitos dos dois diretórios `f3-0-1-*-20261020T172539Z` já usados, conservando paths, UID/GID e modos. Incluídos no procedimento de backup antes do corte. |
| Secrets MCP | Mesmas referências e mounts dos seis perfis, sem valores em argv/logs/documentação. O executor reconstrói os comandos a partir do gestor. |
| Senha HTTP | Arquivo privado 0600 da implantação, conteúdo da referência nativa existente; mount `/run/secrets/server_password`. |
| Ponte Docker | Socket Unix privado e token por arquivo; nenhum socket do Engine ou CLI Docker no agente. Policy de comandos do host fica fora dos mounts do agente. |

Contrato formalizado antes da implementação na [ADR 0054](../../positronic/docs/decisions/0054-oci-mcp-executor.md),
com atualização da família [ADR 0042](../../positronic/docs/decisions/0042-mcp-skills.md)
e regeneração/verificação do catálogo auditado. O executor reutiliza
`ManagedServers`/`Executions`, confere policy do host **e** perfil atual, e
mantém ownership/Engine/CID/recuperação no namespace do host. A policy não
amplia mounts/imagens por uma edição do inventário dentro do agente.
Allowlists e revisões continuam sob o gestor; mudanças de comando além da policy
exigem reconfiguração deliberada do executor no host.

Um companion autenticado consulta/reconcilia os contextos Global e as
atribuições Local habilitadas, sem TUI nem primeira chamada de ferramenta.
A instalação real tem seis Global e nenhuma atribuição Local. Não há
ativação inferida nem uso de API Percival. O launcher preparado usa a mesma
imagem e credencial do servidor, transmite o diretório do projeto e apenas
faz attach; o comando habitual ainda não foi promovido para Docker.
Units de executor usadas no ensaio são transitórias; Compose usa `restart: no`
nesta etapa. Não foram alterados enable/linger ou política de boot do nativo.

#### Verificações e ajustes do ensaio

- 67 testes do pacote MCP, typecheck do pacote e do OpenCode, 25 testes
  afetados de lifecycle/API/redação MCP e `check:arch` passaram. Os dois testes
  do executor também passaram no Bun OCI 1.3.14, incluindo socket abandonado.
- O smoke OCI canônico passou seus 20 grupos no primeiro build de trabalho:
  autenticação, seed/assets, permissões, isolamento, CLI, upgrades bloqueados,
  scaffold, skills, SQLite, shutdown e recriação. Não é um teste de inferência.
  Os deltas posteriores são verificados no fixture persistente com a candidata
  final; não se declara equivalência automática por tag.
- O fixture persistente fica em
  `/home/bill/.local/share/positronic/docker-candidate/isolated-c282b953b178`.
  O sufixo do diretório identifica sua criação; **a imagem corrente está em
  deployment.json** e foi atualizada para o image ID final acima. Os seis pins e cinco perfis completos foram reproduzidos por
  `ManagedServers`; Weather usou perfil diagnóstico com `weather_get_status`
  e limites padrão. Os seis perfis reais permanecem preservados no estado
  original e na policy preparada. O fixture usa diretórios sintéticos
  para Notes/Calendar e referências privadas copiadas para o fixture. Não usam
  os dados externos reais para escrita concorrente.
- Initialize, tools/list, chamada segura `weather_get_status`, observação no
  Engine, rejeição de argv privilegiado, cleanup por desconexão, close
  idempotente e expiração de aquisição sem attach passaram pela ponte.
- Uma inferência real MiniMax-M3.1-Flash e a TUI pareada com Agent Harness/
  Global Rules passaram no fixture anterior à atualização final; os resultados
  finais de seis MCPs e recuperação serão registrados abaixo ao terminar.
- Corrigidas duas diferenças reais do Bun 1.3.14: RPC mantém a escrita aberta
  até a resposta; socket abandonado pode retornar ENOENT, aceito somente com
  inode/tipo/dono conferidos e inalterados. O transporte de discovery transmite
  o ambiente da ponte ao subprocesso, inclusive quando o chamador não o fornece.
- No HOME sintético, auth.json legado não conecta sozinho o inventário V2.
  A credencial MiniMax foi conectada pela API V2 suportada; isso não foi feito
  no estado real, cujas conexões já existem. A credencial administrativa nova
  foi inicializada pela fronteira HTTP, que recusou a credencial incorreta.
- O DNS do roteador falhou para api.minimax.io também no host; 1.1.1.1 e
  8.8.8.8 responderam. Override DNS fica somente no Compose candidato.
  Nenhuma configuração global do host/Docker/Percival foi alterada.
- Builds intermediários falharam por 503 do snapshot e um download/extraction
  de 7zip-bin; nenhum foi promovido. O build final completou com lockfile
  congelado e conferido, bootstrap do pacote CA assinado, HTTPS para os demais
  downloads e APT com retries internos desativados. As bases Bun não trazem CA.

#### Segurança da candidata e decisão pendente antes do corte

Scan Trivy atualizado em 2026-11-05 sobre o **image ID final**: 0 Critical,
55 High, 101 Medium, 125 Low, 7 Unknown; 155 IDs distintos. O scanner reconhece
os pacotes Debian, não as dependências JavaScript embutidas no executável.
O scan não é apresentado como aprovação de risco nem como ausência de falhas.

O probe da imagem final confirmou UID/GID 1000, todas as capabilities zeradas,
NNP=1, rootfs read-only no perfil, fstab sem entradas, ausência da CLI curl,
Perl/dash/tar legado sem execução direta, `/bin/sh` em Bash, Git com TLS mínimo
1.2 e SQLite 3.53.0 embutido; o executável principal liga apenas libc/libm/
libpthread/libdl. As condições técnicas dos grupos do Stage-2 §19.1/§23.2
foram confrontadas com este perfil e consumidores: não transferem seus aceites.
Os quatro CVEs util-linux exigem privilégios/mounts ausentes; não foram
classificados como corrigidos.

O novo `CVE-2026-109518` exige retry não-zero durante download APT de pacotes,
conforme o [Debian](https://security-tracker.debian.org/tracker/CVE-2026-109518).
A candidata configura `Acquire::Retries=0` antes dos downloads de pacote no
builder/runtime. Retentativas externas limpam archives/partial antes de um
processo APT novo; o probe final confirmou o valor 0. A versão APT continua
3.0.3, portanto o finding permanece no scanner; isto é mitigação, não correção.
O finding zlib `CVE-2026-76844` traz metadados agregados de zlib/webpack; a
referência upstream fornecida pelo scanner altera `gz_write` e identifica
CVE-2026-85091. Não foi acrescentado consumidor gzwrite pelo delta desta
etapa. A disposição permanece limitada aos consumidores distribuídos já
triados, sem alegar segurança de scripts/FFI arbitrários do usuário.

**Há 17 riscos residuais antes aceitos somente para outro image ID. Bill
aceitou-os para esta candidata na decisão registrada abaixo.** Não podem ser convertidos em aceite por
Codex. A proposta concreta é reutilizar as disposições técnicas abaixo para
este image ID e perfil restrito, mediante decisão de Bill, ou tratar os
componentes antes do corte:

| Componente/caminho | Riscos residuais para decidir |
|---|---|
| Expat, helper Git WebDAV | `CVE-2026-118370`, `CVE-2025-66382`, `CVE-2026-115506`: XML remoto hostil pode provocar corrupção/crash ou consumo de CPU; helper continua disponível ao shell. |
| ncurses/infocmp | `CVE-2025-6141`, `CVE-2025-69720`: processamento de terminfo hostil. |
| coreutils/diffutils | `CVE-2025-5278`, `CVE-2026-56391`, `CVE-2026-56392`, `CVE-2026-53910`: dados/opções construídos em sort/uniq/unexpand/diff3. |
| libcurl/netrc e login | `CVE-2026-8926`, `CVE-2026-3184`: combinação netrc/credenciais e contexto PAM_RHOST; não há serviço de login exposto. |
| GnuTLS usado pelo Git | `CVE-2026-67693`, `CVE-2026-88647`, `CVE-2026-88648`, `CVE-2026-95184`, `CVE-2026-95209`, `CVE-2026-95210`: validação de certificados/hostname/usages; tracker Debian mantém versão vulnerável, embora upstream os conteste. |

Dezesseis desses IDs aparecem no scan; CVE-2026-95209 permanece no registro
por não ser correto tratar sua ausência do scanner como correção. A referência
é o [Stage-2 §23](closed/2026-10-27-stage-2-remediation-plan.md#23-disposições-finais-e-fechamento-de-a-005-2026-11-04),
com as condições atuais acima, e não uma autorização geral de futuras imagens.

**Próxima ação técnica independente:** concluir o ensaio dos seis MCPs e a
recuperação da imagem final. **Corte do estado real:** depende da disposição
desses riscos; depois requer janela sem sessões ativas, serviço nativo parado,
backup consistente e verificação do retorno. Não foi antecipada a etapa 4.

#### Resultado final do ensaio isolado e preparação persistente

Na imagem final `sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760`:

- Os seis MCPs chegaram automaticamente a `ready`/`connected`, antes de abrir
  a TUI. Cada um passou por initialize, tools/list e chamada diagnóstica:
  `weather_get_status`, `mail_get_version`, `khan_get_status`,
  `research_get_sources`, `notes_get_status` e `osm_get_status`. Research
  retornou o erro de negócio esperado para ID inexistente; não foi executada
  uma pesquisa real nem efeitos remotos mutantes.
- MiniMax-M3.1-Flash respondeu `OCI_INFERENCE_OK` em conteúdo de assistant da
  Session V2, sem erro e com drain encerrado; o check não confunde o texto do
  prompt com a resposta. A TUI da mesma imagem abriu Home/Agent Harness/Global
  Rules e encerrou com status 0. Um primeiro ensaio TUI sobrepôs o teste de
  falha do servidor; foi descartado e refeito com servidor estável e drenagem
  do PTY durante encerramento.
- SIGKILL do executor e do agente, recriação, Compose down/up, integridade
  SQLite e reconexão automática dos seis MCPs passaram. A projeção da sessão
  concluída permaneceu idêntica; não houve replay do provedor. A correção de
  socket abandonado foi exercitada no executor extraído da candidata final.
- O vault Notes sintético precisou da ACL restrita do UID **65532** da imagem,
  conforme o vault real existente. Nenhuma ACL do vault real ou HOME pessoal
  foi alterada. A cópia do fixture não é uma migração do vault.
- O fixture foi encerrado: containers, network e executor transitório parados;
  nenhum CID ou registro de execução do seu HOME sobrou. Dados/evidências
  persistentes foram preservados. Os seis MCPs nativos continuam `ready` e
  health permanece na release nativa aprovada. IDs/imagens dos oito containers
  Percival/nanobot conferem com o inventário inicial desta etapa; não foi
  comparado StartedAt ao snapshot da etapa 1, pois pertence a outro boot.

O diretório real preparado contém `test-tui` e `return-to-native`, ainda sem
atalho global ou promoção do comando habitual. O teste `test-tui --version`
confirmou a versão pareada, sem iniciar servidor. `operate.py` conserva as
operações de backup/start/attach/rollback; rollback normal para a stack,
confere a liberação de ownership e inicia o nativo original. Se ownership não
for verificável, recusa a troca e exige diagnóstico, sem remover locks à força.
O backup de corte **ainda não foi criado** e nenhum script de retorno foi
executado sobre os dados reais.

Compose foi validado por `docker compose config --quiet`, com todos os binds
existentes, UID/GID 1000, imagem fixada, rootfs read-only, cap-drop ALL, NNP e
senha por arquivo. XDG/TMPDIR têm paths explícitos sob o estado. No Compose
real, a atualização de catálogo de modelos mantém o default nativo; somente o
fixture desativou fetch para controle do ensaio. O hash do executor extraído
foi conferido. Build record, log, image inspect, Trivy e resumos dos testes
foram copiados para `real-fa4c69797ff0/evidence/`, em diretório privado;
a operação preparada não depende dos scripts temporários usados no ensaio.

Os acréscimos documentais posteriores ao build não alteram a identidade da
imagem. Capability docs foram atualizadas pelo gerador e verificadas; o
README operacional e a promoção permanente continuam na etapa 5/4.

**Decisão de Bill — 2026-11-05:** na conversa, Bill declarou: “Sim, eu
aceito esses 17 riscos. Pode prosseguir.” O aceite abrange os 17 CVEs
individualizados acima para o image ID
`sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760`
e o perfil restrito descrito, autorizando o corte local da etapa 3. Esta
instrução é suficiente, sem nova assinatura ou confirmação. Não é aceite
para imagens futuras nem conclusão dos testes manuais de Bill.

### Corte real e entrega da candidata — 2026-11-05

O aceite de Bill acima foi aplicado à **mesma imagem**, sem rebuild nem troca
de digest. A candidata Docker passa a ser a autoridade do estado real durante
os testes da etapa 3. `positronic-broker-native.service` está **parado**;
enable/linger e o launcher nativo não foram modificados. A etapa 4 não foi
antecipada.

**Backup consistente:**
`/home/bill/.local/state/positronic/backups/docker-step3-20261105T134342Z`.
Antes da parada, `/api/session/active` e `/session/status` estavam vazios;
health e os seis MCPs estavam prontos. O serviço foi parado antes do snapshot.
Foi reutilizado o mecanismo canônico de backup SQLite, com integrity_check,
para o estado, runtime data/config/state, configurações nativas, launcher,
unit e diretórios externos de Notes/Calendar. Modos e ACLs de diretórios
foram preservados no backup. Runtime cache/tmp não integram o snapshot.
A baseline desta janela está em `evidence/cutover-baseline.json`, privada.

**Deploy:** Compose persistente `real-fa4c69797ff0/compose.json`, porta
`127.0.0.1:4196`, executor extraído da imagem aprovada e policy de comandos do
host. HOME/projetos/configuração, Journal OKF e referências de credenciais
seguem o mapa acima. Os dados originais são usados pelos binds declarados;
não houve movimentação de HOME nem conversão implícita. A comparação SQL de
sqlite_schema do banco ativo com o backup pré-corte confirmou schema idêntico.

**Verificações após o corte:**

- Health reporta `0.1.0-dev.89a09675190e.dirty.371d790c8d88`. Os 15 projetos
  correspondem à baseline. A página de 50 IDs de sessões preservou os mesmos
  IDs; três projeções históricas foram abertas com sucesso. O banco é o mesmo
  arquivo persistente, com o schema pré-corte preservado.
- Os seis MCPs chegaram automaticamente a `ready`/`connected`. Discovery real
  passou: AgentMail 24 ferramentas, Calendar 12, Research 5, Notes 12,
  Weather 9 e OSM 11. Imagens, ativação, escopos, assignments e hashes de todos
  os perfis/autorização/inventário permaneceram iguais. Ao fim das fixtures,
  há uma instância por servidor Global no contexto persistente.
- **Inferência real no fluxo já usado pela TUI:** MiniMax-M3.1-Flash respondeu
  `OCI_INFERENCE_OK`; em seguida o modelo executou `weather_get_status`, recebeu
  resultado completed e continuou com `OCI_TOOL_OK`. Nenhuma configuração de
  autenticação foi alterada e não foram executadas ações remotas mutantes.
- O teste separado de Session V2 recusou o modelo por ausência de conexão
  MiniMax no inventário V2 do estado real. O arquivo legado auth.json não cria
  essa conexão automaticamente. Essa tentativa ficou como sessão técnica sem
  execução de provedor; não foi convertida em aprovação V2. A autenticação
  existente foi preservada e o teste bem-sucedido usou a mesma API da TUI.
  O ensaio isolado anterior continua comprovando V2 com conexão explicitamente
  configurada no fixture. Não foi feita migração de credenciais para V2.
- A TUI pareada abriu Home/Agent Harness/Global Rules nos dados reais, tanto
  no contexto global quanto com diretório explícito do projeto deste repo.
  Encerrou com status 0; servidor e MCPs permaneceram saudáveis. O contexto de
  projeto usado somente como fixture foi descartado por `/instance/dispose`
  com diretório explícito e sem trabalho ativo; o contexto global permaneceu.
- IDs, imagens **e StartedAt** dos containers Percival/nanobot conferem com a
  baseline capturada imediatamente antes deste corte. Nenhuma operação de
  gestão foi dirigida a eles.

**Comando de teste instalado**, sem substituir o comando habitual:

```sh
positronic-docker-test
```

Pode ser chamado de dentro de um projeto sob `/home/bill/Projects`, ou com o
seu diretório como primeiro argumento. Usa a imagem do servidor e a senha por
arquivo; não inicia outra autoridade. Fechar a TUI mantém o agente e os MCPs.
Bill deve fechar TUIs nativas antigas e usar este launcher para a avaliação.
`positronic` continua sendo o launcher nativo até a etapa 4; não é o comando
de teste desta entrega.

**Retorno ao nativo**, com TUIs fechadas e sem sessões trabalhando:

```sh
/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/return-to-native
```

O script recusa trabalho ativo, para a stack e o executor, confere o hash da
release nativa preservada e a liberação de ownership, e inicia o serviço
nativo original. Usa o estado preservado, sem apagar dados produzidos durante
o teste. O schema atual é compatível conforme a comparação acima. Este retorno
normal está preparado/revisado; não foi executado um roundtrip sobre os dados
reais apenas para repetir o ensaio de shutdown já concluído. Se a candidata
estiver inacessível ou o lock não for verificável, o script recusa o retorno;
preservar o estado e diagnosticar ownership antes de qualquer restauração.
O snapshot pré-corte permanece disponível para recuperação dirigida, sem
prometer reconciliação automática de dados posteriores.

Resumos e scripts dos checks ficam em `real-fa4c69797ff0/evidence/`:
`real-preservation-check.json`, `real-inference-check.json`, `tui-check.json`,
`tui-project-check.json`, `schema-compatibility.json` e `delivery-check.json`.
São evidências técnicas privadas; Bill não precisa produzir anexos nem logs.
A inicialização definitiva no boot e a promoção de `positronic` continuam na
etapa 4, após o teste de Bill. Nenhum commit ou push foi executado.

**Entrega técnica da etapa 3 concluída.** O resultado dos testes manuais de
Bill está registrado abaixo.

### Testes de Bill e ajustes

- [x] Bill testa a imagem candidata nos mesmos moldes da etapa 2, incluindo
  retomada de sessões, acesso aos projetos/dados e uso dos MCPs pela TUI.
- [x] Codex registra o resultado informado e corrige os problemas indicados;
  reconstrói/reimplanta a candidata quando o ajuste exigir nova imagem.
- [x] Bill informa quando o comportamento Docker está satisfatório para uso
  permanente. Sua palavra encerra os testes manuais desta etapa.

**Resultado — 2026-11-05:** Bill informou que testou a imagem candidata
conforme esta seção e declarou: “ela está aprovada!”. Não indicou problemas a
corrigir. A etapa 3 está concluída; a etapa 4 permanece pendente.

**Saída:** candidata Docker aprovada por Bill, com persistência, TUI, integração
dos MCPs e procedimento de retorno preparados. Um container apenas `running`
ou um teste de TUI sem modelo não concluem esta etapa.

## 4. Tornar a implantação Docker permanente e iniciar no boot

**Responsável técnico:** Codex. **Reboot real:** coordenado com Bill.

- [x] Promover a candidata aprovada, conservando a identidade da imagem testada.
  Se uma mudança exigir reconstrução, verificar o delta e devolver a Bill os
  comportamentos afetados para teste, sem reiniciar toda a campanha por rotina.
- [x] Configurar a inicialização do Docker e da stack no boot, tomando o Percival
  em `/home/bill/Projects/nanobot` como referência operacional. Verificar paths,
  mounts e disponibilidade do estado antes do início; a implantação deve subir
  sem login no terminal ou abertura da TUI.
- [x] Usar Compose para o agente e eventual executor/broker, com dependências,
  restart e reconciliação apropriados. O gestor Positronic permanece responsável
  pelos MCPs; Compose não deve disputar o lifecycle dos mesmos containers.
- [x] Garantir que todos os MCPs habilitados da instalação iniciem e conectem
  automaticamente. Não ativar servidores desabilitados por inferência; se houver
  algum, informar Bill para definir seu destino.
- [x] Desabilitar o início automático do serviço nativo e confirmar que há uma
  única autoridade. Manter a release e a configuração anteriores para retorno.
- [x] Fazer `positronic` abrir a TUI do servidor Docker permanente, inclusive
  quando chamado a partir de um diretório de projeto. Fechar e reabrir a TUI
  deve preservar o servidor, os MCPs e o estado.
- [x] Validar parada, reinício e recuperação do agente/executor e dos MCPs sem
  afetar containers Percival, apagar dados ou repetir efeitos remotos incertos.
- [x] Coordenar o reboot real com Bill e verificar agente, executor e todos os
  MCPs habilitados antes de abrir a TUI.
- [x] Bill confirma o uso habitual depois do reboot. Seu relato basta para a
  parte manual; não há entrega de anexos.
- [x] Deixar um procedimento de atualização e rollback com imagens, configuração
  e estado compatíveis. Alterações de schema e dados produzidos após o corte
  precisam ser consideradas; voltar a imagem não desfaz uma migração de dados.

**Saída:** Docker é o modo operacional permanente; agente e MCPs sobem com a
máquina e `positronic` continua sendo o comando cotidiano.

### Promoção permanente — 2026-11-05, reboot e uso habitual validados

A candidata foi promovida sem rebuild. Image ID e versão permanecem
`sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760` e
`0.1.0-dev.89a09675190e.dirty.371d790c8d88`. A decisão de risco de Bill
continua limitada a este digest e perfil.

Docker Engine e `docker.socket` estão habilitados e ativos no systemd do
sistema; o user manager de Bill está ativo com `Linger=yes`. Foram instaladas e
habilitadas no `default.target` as units:

| Unit | Responsabilidade e recuperação |
|---|---|
| `positronic-docker-executor.service` | Executor persistente, guardado por `flock`, com `Restart=on-failure`; valida Engine, policy e token file antes de servir. |
| `positronic-docker.service` | Exige e ordena após o executor; `docker compose up -d --wait`; `ExecStartPost` aguarda health/version e todos os MCPs ativados prontos; `ExecStop` usa `compose down --timeout 60`, sem remover volumes/dados. |

Os dois serviços Compose usam `restart: unless-stopped`, conservando a imagem
por digest, mounts, portas loopback, usuário, rootfs read-only, `cap_drop`, NNP
e secrets por arquivo. A stack inicia o reconciliador depois da health do
agente; os seis MCPs continuam geridos exclusivamente pelo gestor Positronic,
fora do lifecycle do Compose. O inventário consultado tem seis servidores,
todos `activated=true`, escopo Global e sem atribuições locais; não há servidor
desabilitado a decidir.

O `positronic-broker-native.service` está inativo e desabilitado para boot. A
release, unit, configuração e estado nativos continuam preservados. O launcher
`~/.local/bin/positronic` agora faz attach à TUI Docker com diretório corrente
do projeto; o script anterior foi preservado como `positronic-native`, e o
procedimento `return-to-native` restaura o launcher e o boot nativo depois de
parar a stack. O rollback foi revisto para verificar primeiro que não há
sessões ativas, parar Docker, validar o serviço nativo e só então restaurar o
launcher. Não foi executado contra os dados reais.

Antes das reinicializações, `/api/session/active` e `/session/status` estavam
vazios. `positronic --version` mostrou a versão da imagem. A TUI abriu pelo
launcher dentro de `alternative-positronic`, carregou o projeto correto e foi
fechada com Ctrl-C; o agente e os MCPs continuaram ativos. Depois foram
reiniciadas a unit da stack e a unit do executor. Após cada ciclo, o health e o
bootcheck confirmaram os mesmos seis MCPs (`agentmail`, `khan-calendar`,
`deep-research`, `notes`, `weather`, `osm`) como `ready` e conectados. Os IDs,
imagens e `StartedAt` dos containers Nanobot/Percival conferem com a baseline
do corte; nenhuma operação de lifecycle foi dirigida a eles. `docker compose
config --quiet` passou para a configuração promovida.

**Coordenação de Bill — 2026-11-05:** Bill informou que reiniciará a máquina
manualmente e solicitou atualizar este plano, commitar as alterações da etapa e
publicá-las em `main` antes do reboot. Codex não executará o reboot. Essa
instrução não representa confirmação de que ele já ocorreu.

Após o reboot manual, antes de abrir a TUI, Codex verifica as units, a ausência
do escritor nativo e o bootcheck de health/version e dos seis MCPs:

```sh
systemctl --user status positronic-docker.service positronic-docker-executor.service --no-pager
systemctl --user is-enabled positronic-broker-native.service
systemctl --user is-active positronic-broker-native.service
python3 /home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/operate.py bootcheck /home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0
```

O resultado esperado do serviço nativo é `disabled`/`inactive`; esses comandos
retornam status não zero nessas condições. As units Docker devem estar ativas,
e o bootcheck deve mostrar a versão aprovada e os seis MCPs prontos.

**Prova pós-reboot — 2026-11-05:** as duas units Docker iniciaram neste boot
(executor às 13:53:29 -03; stack saudável às 13:53:42 -03). O bootcheck da
unit passou e reportou a versão `0.1.0-dev.89a09675190e.dirty.371d790c8d88`
e os seis MCPs ativados como prontos e conectados: `agentmail`,
`khan-calendar`, `deep-research`, `notes`, `weather` e `osm`. O serviço nativo
retornou `disabled` e `inactive`. `docker ps` mostrou a imagem aprovada
`sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760`,
o agente saudável, reconciliador e seis containers MCP; as capturas enviadas
por Bill mostram esse conjunto em execução. Também continuaram ativos os oito
containers Nanobot/Percival (gateway, broker e seis servidores); IDs e imagens
correspondem aos do corte, e nenhuma operação foi dirigida a eles. A TUI ainda
foi aberta depois do reboot pelo comando habitual `positronic`. Bill informou
que o launcher criou o container cliente e exibiu a TUI `<positronic>` com a
opção de continuar a sessão existente. A confirmação encerra o teste manual da
etapa 4.

## 5. Atualizar a documentação, especialmente o README

**Responsável:** Codex.

- [x] Atualizar o [README.md da raiz](../../README.md) para apresentar Docker
  como modo operacional implantado, com pré-requisitos, preparação do estado,
  inicialização, comando `positronic`, acesso por projeto e persistência.
- [x] Documentar autenticação e referências a secrets sem valores; distinguir
  abrir a TUI, fechar a TUI, parar a stack e remover dados.
- [x] Incluir operação no boot, status/health, MCPs, atualização de imagem,
  backup, rollback e diagnóstico básico, com comandos conferidos na instalação.
- [x] Atualizar os guias de runtime/native/MCP e as instruções do repositório
  afetadas. Explicar o papel do modo nativo após a migração e reconciliar as
  referências F5/F6 com o que efetivamente foi implementado.
- [x] Ligar o Stage-2 e os resumos a este registro, mantendo o histórico datado.
  Corrigir links e exemplos operacionais alterados; evitar relatórios duplicados.
- [x] Conferir os comandos/documentos afetados e `git diff --check`.

**Saída:** a documentação descreve a instalação real e permite operar, atualizar
e recuperar o agente sem depender da conversa de implantação.

## Acompanhamento

| Etapa | Estado | Resultado / observações |
|---|---|---|
| 1. Atualização local | Concluída | Candidata `0.1.0-native.fa1da06fd1a7.dirty.61e2d07ff646` instalada; health, MCPs, TUI e backup conferidos. |
| 2. Testes locais por Bill | Concluída | Candidata nativa aprovada por Bill em 2026-11-05, conforme registro da etapa 2. |
| 3. Deploy e testes Docker | Concluída | Candidata Docker aprovada por Bill em 2026-11-05, conforme registro da etapa 3. |
| 4. Implantação permanente | Concluída | Reboot real confirmado; units Docker, versão, executor e seis MCPs prontos; nativo `disabled`/`inactive`; Bill confirmou que `positronic` abriu a TUI Docker e ofereceu continuar a sessão existente. |
| 5. Documentação | Concluída | README, runbooks Docker/nativo e instruções atualizados para a implantação local e os limites F5/F6; comandos e diff conferidos. |

Ao executar, registrar aqui somente versões/identidades necessárias à operação,
resultados técnicos resumidos, relatos de Bill e problemas ainda abertos. Não
exigir um pacote de comprovação dos testes manuais.

## Auditoria e limpeza de imagens locais — 2026-11-05

Bill solicitou auditar e remover imagens antigas dos servidores MCP e do agente
Positronic, mantendo a imagem mais atualizada. O inventário foi cruzado por
image ID com todos os contêineres ativos/parados antes da remoção. Foram
removidas 33 imagens sem contêiner dependente: seis versões/candidatas antigas
do agente Positronic (quatro builds de 2026-11-05, `positronic:dev-59454d137259`
e `positronic:iac-diagnostic-*`) e 27 imagens de teste ou versões antigas MCP
(Deep Research 14, Calendar 3, AgentMail 5, OSM 3, Notes 1 e smoke 1). Também
foi removido o alias `positronic-stage2/base-research` de um digest antigo
mantido sob a tag Percival porque ainda está em uso.

A única imagem/tag do agente Positronic que permanece é a candidata aprovada
`positronic:dev-89a09675190e-dirty-371d790c8d88`, image ID
`sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760`.
As seis imagens MCP habilitadas e conectadas no Positronic foram preservadas:

| MCP | Image ID ativo |
|---|---|
| AgentMail | `sha256:49112692cbdc13103f8338899f18eb17bdd0a43b68b141ba8a2110aea098a83d` |
| Khan Calendar | `sha256:7363f2322dd274ae0a9c71d837b6b4ba6dc88d26704715b74be8737f99a2511d` |
| Deep Research | `sha256:55e0cec23cf185fd753e2023d7f608eb381107d97458eb4294a7c68d9dec8990` |
| Notes | `sha256:c1f36791f649c50c74c7f90e02708d1f415b114500bcfcfc5bb0626a2a6ac050` |
| Weather | `sha256:680872039a8f530f7feb53610478087c5271d5a5aec451c1f668f799e0e8a0ee` |
| OSM | `sha256:67cbd63c83a231e5a98cb9a12ae28de115a8685dc906ba2d9eb320270d2ae5ff` |

Os contêineres ativos não foram reiniciados nem alterados. Três digests MCP
mais antigos continuam no Engine porque contêineres Percival ativos ainda os
usam: Deep Research `sha256:52dc1bed7a890c04a188eb5f82ca0fa945479c22030a7b615cc7f0c019e83652`,
AgentMail `sha256:ccf56dbe83f91efb1411f381b5de17d4a9673721b58584212d52f74deb87196c`
e Calendar `sha256:0c4d7b334fc5a1c949019ffa466489e352fc67a69132eb95c99739461afea49d`.
Removê-los exigiria atualizar esses contêineres, o que não fez parte da limpeza.
Os demais contêineres Nanobot/Percival, volumes e cache BuildKit também foram
preservados.

**Verificação final:** `docker system df` reportou 52 imagens, 12 em uso, e
16 contêineres ativos. O `bootcheck` confirmou a versão aprovada e os seis MCPs
como prontos/conectados. Nenhuma imagem ativa foi removida.

## Nomes explícitos da stack — 2026-11-05

Bill solicitou que os dois contêineres da stack indiquem sua função no nome.
O projeto Compose passou a `positronic` e as chaves internas foram nomeadas
`agent-server` e `mcp-reconciler`, produzindo `positronic-agent-server-1` e
`positronic-mcp-reconciler-1`. Não foi configurado `container_name`: o launcher
usa `docker compose run` para o cliente TUI, que precisa continuar criando
contêineres temporários com nome próprio. A URL interna do reconciliador e a
referência do launcher foram atualizadas para o serviço `agent-server`.

Antes da troca, as sessões ativas estavam vazias, os nomes e a rede Compose
novos estavam livres e a configuração candidata passou `docker compose config
--quiet`. Foram preservadas cópias privadas de `compose.json` e `operate.py`
em `evidence/compose-before-descriptive-names.json` e
`evidence/operate-before-descriptive-names.py`. A unit foi parada normalmente,
os dois contêineres antigos foram substituídos, e a unit voltou a iniciar com
sucesso. O Compose passou a validação; o one-off `agent-server version` e o
bootcheck passaram na versão aprovada e nos seis MCPs. Estado final observado:
`positronic-agent-server-1` saudável na porta `127.0.0.1:4196` e
`positronic-mcp-reconciler-1` em execução. Executor e contêineres MCP não foram
recriados.

## Reconciliação da policy MCP Notes — 2026-11-09

O inventário Positronic estava na revisão 22 e fixava Notes em
`sha256:6c1640ce8d0c823186858dcc04b7e793a997cf301ae4680f1c00d0b30cf3a7dd`,
mas a policy estática do executor ainda autorizava o comando anterior com
`sha256:c1f36791f649c50c74c7f90e02708d1f415b114500bcfcfc5bb0626a2a6ac050`.
O executor exige igualdade do comando completo com o perfil salvo, então a
aquisição falhava antes do handshake. Weather também tinha um pin mais recente
no inventário que na policy.

Com zero sessões Positronic ativas, a policy foi regenerada a partir do
inventário e dos perfis atuais. Só os comandos de Notes e Weather mudaram
(label de geração e image ID); os outros quatro comandos permaneceram iguais.
A cópia anterior está em
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/evidence/executor-policy-before-notes-refresh-20261109T185232Z.json`.
O executor foi reiniciado, Notes e Weather reconectados pelo manager, e a
verificação autenticada confirmou os seis MCPs com configuração e runtime
`ready`.

O container Notes do Percival continua separado e ainda executa
`sha256:c1f36791f649c50c74c7f90e02708d1f415b114500bcfcfc5bb0626a2a6ac050`.
O candidato offline `sha256:6c1640ce…` está qualificado e presente no Engine,
mas a promoção no Percival permanece pendente da ação pelo seu WebUI elevado;
não se alterou o registry nem o broker do Percival.

## Correção do metadado `dirty` do snapshot MCP — 2026-11-10

A sessão do projeto `percival-notes-mcp` identificou que o executor marcava
`dirty: true` para uma árvore commitada limpa que contém `AGENTS.md` na raiz.
O snapshot exclui `AGENTS.md` do manifesto de contexto por política, mas o
cálculo anterior comparava o tamanho da árvore Git inteira ao número de itens
capturados. A correção em
`packages/positronic-mcp-docker/src/maintenance.ts` filtra da árvore os mesmos
caminhos privados excluídos e compara os conjuntos de caminhos capturados e
rastreados, preservando `dirty: true` para alterações e exclusões reais.

Regressão em
`packages/positronic-mcp-docker/test/maintenance.test.ts`: build com
`AGENTS.md` rastreado e entradas de contexto commitadas retorna `dirty: false`;
alterar um `Dockerfile` rastreado retorna `dirty: true`. `bun test --timeout
30000 test/maintenance.test.ts` passou (10 testes).

**Estado de execução:** esta correção está no código-fonte e verificada em
teste, mas não foi implantada no serviço host nesta sessão: `systemctl` não está
disponível neste ambiente, portanto não foi possível construir/instalar uma
release host nem reiniciar `positronic-docker-executor.service`. Não afirmar
que o executor já em execução usa o código corrigido até concluir o deploy e
verificar um novo recibo de build.

**Notas MCP:** o `positronic mcp server show notes` confirma a imagem candidata
mais recente `sha256:0c8fdf75…` ativa e pinada na revisão 25, com a fixture F3
isolada. Isso é o estado do MCP global do Positronic, não evidência de promoção
em um deployment Percival ou de produção com vault de usuário. O harness
`scripts/docker-ci-conformance.py` também permanece pendente; a bateria MCP e a
suíte do produto aprovadas não substituem essa verificação definida como gate.
