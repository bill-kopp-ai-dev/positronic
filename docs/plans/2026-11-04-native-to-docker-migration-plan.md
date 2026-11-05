# Migração do Positronic nativo para Docker

- **Data:** 2026-11-04.
- **Estado:** etapas 1 e 2 concluídas; candidata nativa aprovada por Bill como base de comportamento para a etapa 3.
- **Owner e operador:** Bill Kopp, único decisor.
- **Execução técnica:** Codex.
- **Destino:** esta máquina, atualmente operada com o launcher `positronic` e
  `positronic-broker-native.service`.
- **Registro principal desta migração:** este plano. O [Stage-2](2026-10-27-stage-2-remediation-plan.md)
  conserva o histórico de remediações, builds e operações anteriores.

## Objetivo e regras de execução

Migrar o agente para uma imagem Docker persistente, preservando seus dados e
capacidades. Ao final, o agente e todos os seus servidores MCP habilitados
iniciam junto com a máquina; digitar `positronic` abre a TUI conectada ao
agente em Docker. Fechar a TUI não encerra o agente nem os MCPs.

O plano foi criado antes da execução. Bill autorizou a execução da etapa 1 em
2026-11-04; essa instrução cobre o build, backup, instalação e verificações
locais descritos abaixo. As demais etapas aguardam suas instruções e os
resultados previstos, reutilizando a autorização dentro do escopo solicitado. O escopo é local;
publicação de imagens e implantação em VPS não são necessárias para concluí-lo.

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
  e [F6.3](../../positronic/docs/plans/POSITRONIC_F6_0_EXECUTION_PLAN.md)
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

- [ ] Definir o mapa de estado e acesso: HOME do processo, `POSITRONIC_HOME`,
  projetos, sessões, journal, memória, skills, bancos, configurações e arquivos
  de credenciais. Preservar referências existentes ou fornecer tradução explícita
  de paths. Definir UID/GID e permissões sem mudar todo o HOME pessoal.
- [ ] Implementar a integração OCI dos MCPs com o gestor Positronic existente.
  Formalizar em ADR o contrato da ponte/executor antes da implementação:
  autenticação, operações, stdio, paths do host, ownership e recuperação.
  Reutilizar componentes adequados, sem tratar a API do Percival como se fosse
  a do Positronic e sem montar o socket Docker irrestrito no agente.
- [ ] Preservar por MCP a imagem fixada, ativação, escopo, projetos, allowlists,
  referências de secrets, mounts e perfis de recursos/prazos. Usar interfaces
  suportadas e revisões do gestor para ajustes de configuração.
- [ ] Implementar o caminho de inicialização/reconciliação dos MCPs habilitados
  sem depender de uma TUI ou da primeira chamada de ferramenta. Contemplar
  contextos Global/Local sem criar instâncias duplicadas ou ampliar seus escopos.
- [ ] Preparar o launcher de teste e o destino definitivo do comando `positronic`.
  A TUI deve conectar ao servidor em Docker com versão compatível, autenticação,
  diretório de projeto e capacidades administrativas locais funcionando.
  Não iniciar outra autoridade do agente sobre a mesma HOME ao abrir a TUI.
- [ ] Construir a imagem canônica da revisão escolhida, com os pins OCI próprios,
  versão e image ID completos. Não presumir que o pin Bun nativo seja o pin OCI.
  Verificar os deltas de empacotamento, segurança e runtime pertinentes ao novo
  artefato; decisões restritas a uma imagem antiga não são transferidas por tag.
- [ ] Validar inicialmente com estado isolado persistente, incluindo TUI,
  inferência configurada, recriação de container, shutdown e recuperação. Validar
  a ponte MCP por handshake, descoberta e chamadas seguras dos servidores.
- [ ] Preparar o Compose candidato em caminhos persistentes, com configuração
  e secrets privados, imagens fixadas, health, rede, mounts e recursos adequados
  a esta máquina. Não depender de arquivos de implantação em `/tmp`.
- [ ] Preparar o uso dos dados existentes: parar o escritor nativo, obter backup
  consistente e verificar compatibilidade. Preservar os originais ou usar o estado
  existente por mounts explícitos; nenhuma migração ou conversão implícita.
- [ ] Iniciar a candidata Docker e confirmar o servidor, os MCPs e o acesso pela
  TUI. Entregar a Bill o comando exato do launcher de teste e a forma de retorno.

O servidor nativo pode continuar disponível durante os testes isolados. Para
testes com o mesmo estado real, ele precisa estar parado. Copiar bancos em uso
sem um mecanismo consistente de backup não constitui preparação do estado.

### Testes de Bill e ajustes

- [ ] Bill testa a imagem candidata nos mesmos moldes da etapa 2, incluindo
  retomada de sessões, acesso aos projetos/dados e uso dos MCPs pela TUI.
- [ ] Codex registra o resultado informado e corrige os problemas indicados;
  reconstrói/reimplanta a candidata quando o ajuste exigir nova imagem.
- [ ] Bill informa quando o comportamento Docker está satisfatório para uso
  permanente. Sua palavra encerra os testes manuais desta etapa.

**Saída:** candidata Docker aprovada por Bill, com persistência, TUI, integração
dos MCPs e procedimento de retorno preparados. Um container apenas `running`
ou um teste de TUI sem modelo não concluem esta etapa.

## 4. Tornar a implantação Docker permanente e iniciar no boot

**Responsável técnico:** Codex. **Reboot real:** coordenado com Bill.

- [ ] Promover a candidata aprovada, conservando a identidade da imagem testada.
  Se uma mudança exigir reconstrução, verificar o delta e devolver a Bill os
  comportamentos afetados para teste, sem reiniciar toda a campanha por rotina.
- [ ] Configurar a inicialização do Docker e da stack no boot, tomando o Percival
  em `/home/bill/Projects/nanobot` como referência operacional. Verificar paths,
  mounts e disponibilidade do estado antes do início; a implantação deve subir
  sem login no terminal ou abertura da TUI.
- [ ] Usar Compose para o agente e eventual executor/broker, com dependências,
  restart e reconciliação apropriados. O gestor Positronic permanece responsável
  pelos MCPs; Compose não deve disputar o lifecycle dos mesmos containers.
- [ ] Garantir que todos os MCPs habilitados da instalação iniciem e conectem
  automaticamente. Não ativar servidores desabilitados por inferência; se houver
  algum, informar Bill para definir seu destino.
- [ ] Desabilitar o início automático do serviço nativo e confirmar que há uma
  única autoridade. Manter a release e a configuração anteriores para retorno.
- [ ] Fazer `positronic` abrir a TUI do servidor Docker permanente, inclusive
  quando chamado a partir de um diretório de projeto. Fechar e reabrir a TUI
  deve preservar o servidor, os MCPs e o estado.
- [ ] Validar parada, reinício e recuperação do agente/executor e dos MCPs sem
  afetar containers Percival, apagar dados ou repetir efeitos remotos incertos.
- [ ] Coordenar um reboot real com Bill. Após o boot, conferir agente e todos os
  MCPs habilitados antes de abrir a TUI; depois Bill confirma o uso habitual.
  O relato de Bill basta para a parte manual; não há entrega de anexos.
- [ ] Deixar um procedimento de atualização e rollback com imagens, configuração
  e estado compatíveis. Alterações de schema e dados produzidos após o corte
  precisam ser consideradas; voltar a imagem não desfaz uma migração de dados.

**Saída:** Docker é o modo operacional permanente; agente e MCPs sobem com a
máquina e `positronic` continua sendo o comando cotidiano.

## 5. Atualizar a documentação, especialmente o README

**Responsável:** Codex.

- [ ] Atualizar o [README.md da raiz](../../README.md) para apresentar Docker
  como modo operacional implantado, com pré-requisitos, preparação do estado,
  inicialização, comando `positronic`, acesso por projeto e persistência.
- [ ] Documentar autenticação e referências a secrets sem valores; distinguir
  abrir a TUI, fechar a TUI, parar a stack e remover dados.
- [ ] Incluir operação no boot, status/health, MCPs, atualização de imagem,
  backup, rollback e diagnóstico básico, com comandos conferidos na instalação.
- [ ] Atualizar os guias de runtime/native/MCP e as instruções do repositório
  afetadas. Explicar o papel do modo nativo após a migração e reconciliar as
  referências F5/F6 com o que efetivamente foi implementado.
- [ ] Ligar o Stage-2 e os resumos a este registro, mantendo o histórico datado.
  Corrigir links e exemplos operacionais alterados; evitar relatórios duplicados.
- [ ] Conferir os comandos/documentos afetados e `git diff --check`.

**Saída:** a documentação descreve a instalação real e permite operar, atualizar
e recuperar o agente sem depender da conversa de implantação.

## Acompanhamento

| Etapa | Estado | Resultado / observações |
|---|---|---|
| 1. Atualização local | Concluída | Candidata `0.1.0-native.fa1da06fd1a7.dirty.61e2d07ff646` instalada; health, MCPs, TUI e backup conferidos. |
| 2. Testes locais por Bill | Aguardando Bill | Candidata entregue pelo comando habitual `positronic`; aguardar relato. |
| 3. Deploy e testes Docker | Pendente | Inclui a integração OCI dos MCPs e o relato de Bill. |
| 4. Implantação permanente | Pendente | Inclui inicialização de agente/MCPs e reboot real. |
| 5. Documentação | Pendente | README e operação alinhados ao resultado implantado. |

Ao executar, registrar aqui somente versões/identidades necessárias à operação,
resultados técnicos resumidos, relatos de Bill e problemas ainda abertos. Não
exigir um pacote de comprovação dos testes manuais.
