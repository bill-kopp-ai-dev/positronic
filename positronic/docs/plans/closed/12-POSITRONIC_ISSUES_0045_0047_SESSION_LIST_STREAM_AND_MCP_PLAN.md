# Plano 12 — Lista no projeto aberto, texto ao vivo sem repetição e um container MCP global

**Encerrado em 2026-11-24.** Três defeitos observados em 2026-11-23 na release
instalada `0.1.0-native.fc28a14c09b5.2dcf5b2f17ec`. A correção começou no
checkout e nos testes de pacote, e a release instalada foi qualificada pelo
procedimento do Plano 3. Não reenviar prompts já admitidos, não reescrever o
histórico da sessão de heartbeat `ses_ea6b920d8ffevhkZXO1qigyp20` e não apagar
containers operacionais para provar o diagnóstico. A etapa 7 só troca o
intervalo da definição global.

| Issue | Sintoma | Correção deste plano |
| --- | --- | --- |
| [0045](../../issues/closed/0045-session-list-stays-on-global-instance.md) | Com Percival OSM aberto, `/sessions` ainda lista o projeto `global` | A lista e o sync usam o diretório do destino visível |
| [0046](../../issues/closed/0046-streaming-markdown-repeats-spans-until-text-ends.md) | O corpo ao vivo repete trechos até a parte fechar | Texto comum enquanto a parte cresce; markdown uma vez ao fechar |
| [0047](../../issues/closed/0047-managed-mcp-container-duplicated-per-client-context.md) | Cada diretório de cliente sobe outra cópia dos MCP `scope: "global"` | Uma execução viva por `(home, servidor)` global, com holders |
| Heartbeat global | A definição ativa dispara a cada 30 min e cada ciclo manda ~300 mil tokens | Quatro execuções por dia, uma a cada seis horas |

A 0045 e a 0047 nascem do mesmo fato: o destino `selection: "project"` troca
o diretório da instância
(`packages/opencode/src/positronic/project-context.ts`). São correções
separadas. Ajustar o cliente da TUI não impede o servidor de adquirir MCP no
diretório do projeto. Descartar a instância do projeto não apaga o destino
persistido da sessão, então o próximo turno recria o segundo conjunto.

## Fora deste plano

- A ordenação por `time.updated` da etapa 3 do Plano 11 permanece. A ausência
  das sessões de Percival OSM é filtro de instância, não coluna congelada.
- Não alterar o runner, a projeção nem o OpenTUI 0.4.5 para a 0046. O texto
  gravado de `msg_2083d2b78001yNx7CkFWBieHrT` já está íntegro.
- Servidor `scope: "local"` continua com uma execução por diretório. A config
  local depende do diretório (`packages/positronic-mcp-docker/src/managed.ts`).
- Não reabrir o Plano 5 (catálogo MCP novo) nem o Plano 6 (distribuição da
  skill). A skill `mcp-docker-workflow` só recebe o parágrafo da regra de
  contagem que a 0047 passar a cumprir.
- `notes` e `khan-calendar` em `not-started` continuam linha de base. Não são
  o sintoma da duplicação.
- Memória permanece nos Planos 3 e 8. O turno preso da 0043 foi encerrado no
  Plano 11, em 2026-11-24.

## Ordem

A etapa 1 é só TUI e pode ir primeiro. A etapa 2 é o cliente de sessão. A
etapa 3 é o executor MCP e não espera a etapa 2. A etapa 4 amarra os testes
e a frase da skill. A etapa 5 qualifica em fixture. A etapa 6 é a instalação,
só depois da autorização. A etapa 7 é a definição do heartbeat e não espera
as outras: é configuração do HOME, não código da release.

## 1. Pintar a resposta incompleta como texto comum

`TextPart` em `packages/tui/src/routes/session/index.tsx` usa
`<markdown streaming={true}>`. Cada `session.next.text.delta` troca o
conteúdo. No OpenTUI 0.4.5 a troca reconstrói o buffer estilizado e o
realce do markdown incompleto o substitui de novo. As capturas de 08:49:21
e 08:49:23 são esse buffer. `session.next.text.ended` grava a frase inteira
e a repetição some. O raciocínio usa
`<code streaming={true} filetype="markdown">`.

- [x] Enquanto a mensagem do assistente não tiver `time.completed` e a parte
      de texto for a última, desenhar `part.text` num bloco de texto comum,
      sem o componente `markdown`.
- [x] Quando a mensagem terminar, ou quando a parte deixar de ser a última
      porque chegou uma ferramenta ou outro trecho, renderizar o markdown
      uma vez, com `streaming={false}`.
- [x] Aplicar a mesma regra ao raciocínio que hoje passa markdown em streaming.
- [x] Teste de componente no pacote `packages/tui`: a parte cresce em dois
      deltas sem repetir o trecho, o fechamento produz o markdown da frase
      final, e uma parte de texto já fechada seguida de ferramenta usa
      markdown. Sem chamada paga. Rodar o teste e `bun typecheck` a partir
      de `packages/tui`.

Checkout, 2026-11-23: `StreamingAnswer` e `StreamingReasoningBody` em
`packages/tui/src/routes/session/streaming-part.tsx` escolhem texto comum
enquanto `assistantPartStillStreaming` é verdadeiro. `bun test
test/component/streaming-part.test.tsx` e `bun typecheck`, ambos a partir
de `packages/tui`, passaram. O frame do texto aberto contém a frase
acumulada uma vez. O fechamento e a parte que deixa de ser a última montam
`MarkdownRenderable` com `streaming` falso e o conteúdo final. O raciocínio
aberto fica em `TextRenderable` e, ao fechar, em `CodeRenderable` com
`streaming` falso. A release instalada continua com o código anterior até a
etapa 6.

## 2. Pedir `/sessions` no diretório do destino visível

O cliente fixa o diretório na montagem de `SDKProvider`
(`packages/tui/src/app.tsx`, `packages/tui/src/context/sdk.tsx`).
`DialogSessionList` chama `session.list` com esse cliente
(`packages/tui/src/component/dialog-session-list.tsx`). `/project-open` e o
navigator mudam o destino da sessão e o caminho do prompt. A lista continua
na instância com que a TUI nasceu. Sem `directory`, o servidor responde pelo
projeto `global` (`/home/bill`, worktree `/`).

A sessão da rota entra no resultado mesmo quando a API devolve outro
projeto. Por isso a captura das 08:21 mostra o heartbeat, as linhas `ping`
e uma sessão nova de Percival OSM. Com
`directory=/home/bill/Projects/percival-osm`, `roots=true` e
`scope=project`, a API já devolve as sessões desse projeto, ordenadas por
`time.updated`, entre elas `ses_8dea1bd509de462d9edc439aa8b49a62` (07:54) e
`ses_0817b722a2e94280` (23:32 de 22/11).

- [x] Fazer a carga de sessões do sync e a query de `/sessions` enviarem o
      diretório do destino visível, o mesmo diretório com que a sessão do
      projeto é criada.
- [x] Quando o operador troca de projeto sem reiniciar a TUI, atualizar o
      diretório que o cliente envia. O valor preso na montagem de
      `SDKProvider` não acompanha `/project-open` nem o navigator.
- [x] Se a lista do destino ainda não respondeu ou falhou, não mostrar as
      linhas de outro projeto como se fossem as do destino. A sessão aberta
      pode continuar em destaque, separada desse resultado.
- [x] Estender `packages/tui/test/component/dialog-session-list.test.ts`:
      Home sem destino pede o escopo global; depois de abrir um projeto, a
      query leva o diretório desse projeto; ao voltar, o diretório do
      projeto sai. Não alterar sessões operacionais.
- [x] Rodar esse teste e `bun typecheck` a partir de `packages/tui`.

Checkout, 2026-11-23: `sessionListFilter` entra em `session.list` do sync e
do diálogo quando o destino explícito é um diretório. `/project-open`, o
navigator e `/project-close` atualizam esse diretório pelo sinal do destino,
sem recriar `SDKProvider`. Enquanto a lista do destino não chega, o diálogo
mostra só a sessão aberta. `bun test test/component/dialog-session-list.test.ts`
e `bun typecheck`, ambos a partir de `packages/tui`, passaram. A leitura na
release instalada continua para a etapa 5 ou 6.

Critério de aceite da issue, verificado na etapa 5 ou 6 conforme o ambiente:
com Percival OSM selecionado, a lista inclui as sessões de 2026-11-22 e da
manhã de 2026-11-23, ordenadas por `time.updated`; o heartbeat e as linhas
`ping` só aparecem no destino global; a sessão aberta não é o único
registro do projeto.

## 3. Uma execução viva para cada servidor MCP global

`MCP.refreshManaged` roda o comando com `cwd = InstanceState.directory`.
O registro grava `context: homeIdentity(contextDirectory)` e o label
`io.positronic.context` (`packages/positronic-mcp-docker/src/execution.ts`).
Cada acquire cria `crypto.randomUUID()` e não reaproveita a execução
equivalente de outro contexto (`executor.ts`). Para `scope: "global"` a
config efetiva não usa o diretório do cliente, então os dois `docker run`
são iguais. A captura `docker2.png` mostra quatro pares: `osm`,
`agentmail`, `weather` e `deep-research`. Contexto Home
`5c9e98ce905e…` em `/home/bill/.positronic`; contexto de projeto
`83aa9274d486…` em `/home/bill/Projects/percival-osm`, adquirido às
12:39:26Z na sessão `ses_6e8672a29ddb4e4e9ee81a688a8f8da5`.

- [x] Quando o servidor efetivo é global, procurar uma execução viva para
      `(home, servidor)` e ligar o cliente a ela em vez de criar outro run.
      Quando o servidor é local, manter uma execução por contexto.
- [x] Tratar a posse como conjunto de holders. O fechamento de um cliente não
      remove o container dos demais. A execução encerra quando o último
      holder fecha. As verificações de identidade passam a validar o
      conjunto, e o cleanup continua checando identidade, Engine e labels
      antes de remover.
- [x] O label `io.positronic.context` e a auditoria registram os contextos
      que compartilham a execução, para distinguir “vários clientes no mesmo
      container” de “vários containers para o mesmo servidor”.
- [x] Não usar como correção permanente as mitigações de coincidir os dois
      diretórios (`/project-close` ou `opencode attach --dir` no projeto).
      A próxima troca de destino recria o segundo conjunto.

A alternativa de fixar o contexto técnico sempre no HOME e usar o diretório
do cliente só para resolver config local fica de reserva. Só adotá-la se a
contagem de holders não couber no lease atual sem um segundo dono. Registrar
a escolha nesta etapa antes de implementar o caminho reserva.

Escolha, no checkout em 2026-11-23: a contagem de holders cabe no lease
atual. O processo que segura `lease.flock` continua o único dono (`nonce`,
pid, device, inode). Cada cliente é um holder nesse lease, não um segundo
dono. O caminho reserva não foi implementado. Para `scope: "global"`,
`ManagedServers.execution` reaproveita a execução viva da mesma chave
`(home, servidor, comando)`. O primeiro acquire sobe o container e segura o
stdin do PID 1; os demais holders entram com `docker exec` no mesmo
container. `scope: "local"` continua uma execução por acquire, com a config
do diretório. O label `io.positronic.context` fica com o primeiro contexto,
porque o Docker não altera labels depois do create; o registro `contexts` e
a auditoria `shared-execution` listam os contextos que entraram. Fechar um
holder tira só esse cliente. O último holder é quem passa pelas checagens de
identidade, Engine e labels e remove container e registro. A leitura na
release instalada e os testes novos do executor ficam para as etapas 4 e 6.

## 4. Testes do executor e a frase da skill

Os testes do pacote já cobrem `homeIdentity` e o lease de um dono em
`packages/positronic-mcp-docker/test/execution.test.ts`. Estender esse
pacote, sem o Engine operacional.

- [x] Dois acquires do mesmo servidor global, em diretórios distintos,
      resultam numa execução e num container.
- [x] Fechar um holder mantém container e registro. Fechar o último remove
      os dois, depois das checagens de identidade, Engine e labels.
- [x] Dois acquires de um servidor local, em diretórios distintos, continuam
      em execuções separadas, cada uma com a config do seu diretório.
- [x] Rodar a suíte afetada e o typecheck a partir de
      `packages/positronic-mcp-docker`.
- [x] Atualizar `positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md`
      no ponto que manda contar cada container ativo: multiplicidade
      legítima é servidor local por diretório, ou vários holders no mesmo
      container global. Dois containers idênticos do mesmo servidor global
      são duplicação. Não reescrever o restante da skill. A cópia instalada
      no HOME não é atualizada por este plano.

No checkout, em 2026-11-23, `packages/positronic-mcp-docker/test/execution.test.ts`
cobre os dois acquires globais, o holder que permanece e o último que remove,
e o par local com a config de cada diretório. O Docker é um executável falso
no PATH do teste; o Engine operacional não entra. `bun test test/execution.test.ts`
e `bun typecheck` passaram a partir de `packages/positronic-mcp-docker`. A
frase de contagem foi atualizada só no template da skill. A cópia no HOME e a
leitura na release instalada continuam fora desta etapa.

## 5. Qualificar em fixture

- [x] Fixture de TUI, sem HOME operacional e sem chamada paga: abrir um
      projeto muda o diretório da lista; voltar ao global restaura o escopo
      global; um turno com LLM falso mostra o texto acumulado sem trechos
      repetidos e, ao fechar a parte, o markdown da frase final.
- [x] Fixture do executor MCP, com recursos de nome único e limpeza só desses
      recursos: um servidor global atende dois diretórios com um container;
      o local permanece separado; o último holder é quem remove.
- [x] Registrar neste plano o que o fixture mostrou e o que ficou para a
      release instalada. Não descartar os containers MCP que já servem a
      máquina. Não reenviar o trabalho da sessão
      `ses_6e8672a29ddb4e4e9ee81a688a8f8da5`.

No checkout, em 2026-11-23, a fixture da TUI está em
`packages/tui/test/fixture/plan12-qualification.test.tsx`. O destino de
projeto faz `session.list` sair com `directory` desse projeto e
`scope=project`. Limpar o destino tira esse diretório e a requisição volta
ao diretório em que a TUI subiu. A frase `fixture-span-plan12 holds **once**`
cresce num bloco de texto, uma vez, e ao fechar vira `MarkdownRenderable`
com `streaming` falso. Não houve chamada paga nem uso do HOME operacional.
`bun test test/fixture/plan12-qualification.test.tsx` e `bun typecheck`
passaram a partir de `packages/tui`.

A fixture do executor está em
`packages/positronic-mcp-docker/test/plan12-qualification.test.ts`. Ela sobe
uma imagem `FROM scratch` só dessa corrida, no Engine local, com HOME em
diretório temporário e backend `direct`. Dois acquires globais ficam na
mesma execução; fechar um holder deixa o container; fechar o último apaga
container e registro. Dois acquires locais ficam em execuções e containers
distintos, cada um com o contexto do seu diretório. A limpeza remove só os
containers com o label `io.positronic.fixture` dessa corrida e a imagem
criada por ela. Os containers que já servem a máquina continuaram presentes.
`bun test test/plan12-qualification.test.ts` e `bun typecheck` passaram a
partir de `packages/positronic-mcp-docker`.

A release instalada continua com o cliente e o executor anteriores. As linhas
de Percival OSM, o heartbeat na lista global, o corpo ao vivo na TUI aberta
e os containers MCP duplicados que já existem ficam para a etapa 6. A sessão
`ses_6e8672a29ddb4e4e9ee81a688a8f8da5` não foi reenviada.

## 6. Release instalada, só com autorização

Quando Bill autorizar a instalação, usar o procedimento de release nativa
do Plano 3: Bun 1.4.2, diretório de build novo, parar o serviço, instalar
com o HOME, os projetos e a config OpenCode já configurados, subir o
serviço e abrir uma TUI nova. Uma TUI já aberta continua com o código
carregado.

Na máquina, depois dessa instalação:

- [x] Com Percival OSM selecionado, `/sessions` lista as sessões desse
      projeto, com a das 07:54 acima da das 23:32 de 22/11, e sem o
      heartbeat. No destino global, o heartbeat volta e as sessões de
      Percival OSM saem.
- [x] Um turno novo mostra o corpo crescente sem repetição e o markdown
      legível ao fechar. Não reenviar um prompt já admitido para produzir
      esse turno.
- [x] Dois diretórios clientes deixam um container por servidor global. O
      conjunto duplicado que já existe não é apagado por este plano até
      essa instalação estar no ar e o acquire novo passar a reutilizar a
      execução viva. A remoção do conjunto antigo usa a rota suportada de
      descarte, confere Engine, dono e labels, e para se a posse estiver
      ambígua.

Na máquina, em 2026-11-23, a release instalada passou a
`0.1.0-native.ca37a60ee1c6.c0c9cd3754c3`, commit `ca37a60ee1c6`, árvore
limpa, Bun 1.4.2. O build ficou em `/tmp/positronic-native-20261123T153135Z`.
O backup da release anterior é
`/home/bill/.local/state/positronic/backups/native-b9p34bzn`. HOME, projetos,
config OpenCode, perfil Docker e `POSITRONIC_JOURNAL_OKF=1` permaneceram.
Health ficou `healthy` com essa versão. O MCP seguiu degradado só por
`khan-calendar` e `notes` em `not-started`; agentmail, deep-research, weather
e osm ficaram ready.

Uma TUI nova, encerrada ao fim da leitura, mostrou essa versão. No destino
global, `/sessions` trouxe o heartbeat e `ping`, sem título de Percival OSM.
Com Percival OSM aberto, o diálogo trouxe sessões desse projeto, entre elas
a das 07:54 (`ses_8dea1bd509de462d9edc439aa8b49a62`) e a avaliação mais
recente, e não trouxe o heartbeat. A das 23:32 de 22/11
(`ses_0817b722a2e942809b830e37fd8538a3`) ficou abaixo da janela visível. A
lista pedida com o diretório do projeto ordena a das 07:54 antes dela. Nenhuma
sessão estava em execução e nenhum prompt foi admitido por essa leitura.

Na segunda instalação, em 2026-11-24, a release passou a
`0.1.0-native.2740b3136177.aa9cb39e1b95`, commit `2740b3136177`, árvore
limpa, Bun 1.4.2, no build `/tmp/positronic-native-20261124T210756Z`, com
backup em `/home/bill/.local/state/positronic/backups/native-vsh9yxht`. O
HOME, os projetos, a config OpenCode, o perfil Docker e
`POSITRONIC_JOURNAL_OKF=1` permaneceram. O serviço ficou `active` com
`NRestarts=0`, `positronic --version` reportou a nova versão e o health
respondeu `healthy`. O MCP manteve os quatro servidores globais `ready` e os
mesmos dois em `not-started`.

O turno novo do item do corpo ao vivo foi qualificado nessa release, com o
modelo real. A sessão `ses_2438906cc72e46b38abce39de42ec40a` produziu a
mensagem `msg_20f788467001Tj2Y2zpQSjfaOp`, com o texto `I'll run that
command.` e a chamada `bash` concluída no mesmo turno. O texto persistido
está íntegro: `msg_20f7896850017t946KAI3FATVZ` guarda `Output line:` seguido
do bloco cercado com `positronic-opcheck-183029-TOOL`. As capturas
`/tmp/positronic-operational-screen-183029.log` e
`/tmp/positronic-operational-screen3-184855.log` não contêm a assinatura do
defeito 0046: nenhuma palavra duplicada ou triplicada, onde o relato original
mostrava `a a a` e `HEADHEADHEAD`. Nenhum prompt foi reenviado; a sessão foi
nova e o prompt foi admitido uma única vez.

Antes da primeira troca havia um container por servidor global, não um par
duplicado. O executor em `real-c97b2ffa6d3a` era o binário de 14/11, sem o
código de compartilhamento. Ele foi recompilado com Bun 1.4.2, o binário
anterior foi salvo no backup da release, e o serviço do executor reiniciou. A
recuperação do lease morto substituiu os quatro containers. O acquire do
diretório `/home/bill/Projects/percival-osm` entrou nessas execuções. Não
houve posse ambígua nem `docker rm` manual.

Na release de 2026-11-24, os quatro servidores globais
(`positronic-mcp-osm-77c25f9d23f7`, `positronic-mcp-agentmail-15016020f86c`,
`positronic-mcp-deep-research-29c8b0589a26` e
`positronic-mcp-weather-0ac8e71018a7`) seguem com um container cada. Cada
registro em `mcp/executions/` traz o mesmo conjunto de três holders e três
contextos, com o label `io.positronic.context` no primeiro contexto. Não há
container duplicado do mesmo servidor global na máquina.

## 7. Heartbeat global quatro vezes por dia

A definição em `$POSITRONIC_HOME/heartbeats/heartbeat.md` está ativa com
`every_ms: 1800000` (30 minutos) desde 2026-10-03, revisão 1. Com o servidor
no ar, as reservas caem a cada 1800–1805 s. Cada ciclo, na sessão interna
`ses_ea6b920d8ffevhkZXO1qigyp20` e no modelo MiniMax-M3, envia cerca de
300 mil tokens de contexto. O custo gravado nas mensagens fica em torno de
US$ 0,18 no turno principal e, quando há o seguimento em cache, mais cerca
de US$ 0,04. Nas 24 horas anteriores a esta etapa isso foi US$ 2,35 em 30
respostas; desde 2026-10-20 a sessão acumula US$ 71,19. A saída é de dezenas
de tokens. O piso do código continua 60 segundos
(`packages/positronic-heartbeat/src/schema.ts`); seis horas cabem nesse piso.
Não há mudança de código nem de capability gerada.

- [x] Pela rota suportada, `positronic heartbeat set --every 6h`, gravar
      `every_ms: 21600000` na mesma definição global. O prompt permanece o
      texto já gravado: ler `HEARTBEAT.md` se existir, usar
      `heartbeat_inspect` e, sem trabalho pendente, responder `HEARTBEAT_OK`
      nesta sessão interna.
- [x] Não reescrever linhas da sessão, o histórico em `heartbeats.sqlite` nem
      o id `ses_ea6b920d8ffevhkZXO1qigyp20`. A próxima reserva fica a seis
      horas da troca; não disparar uma corrida extra para provar o intervalo.
- [x] Confirmar em `positronic heartbeat status` e na definição que o
      intervalo é 21600000 ms, que a definição segue habilitada e que o
      histórico anterior permanece. Quatro execuções por dia é o teto com o
      servidor no ar o dia inteiro; um período com o processo parado não
      gera rajada de recuperação.

No HOME operacional, em 2026-11-23, `positronic heartbeat set --every 6h`
gravou `every_ms: 21600000` em `hb_global`. O comando suportado exige
`--prompt` e incrementa a revisão; o texto enviado foi o que já estava na
definição, e a revisão passou de 1 para 2. `created_at` e o prompt ficaram.
`execution_session_id` continua `ses_ea6b920d8ffevhkZXO1qigyp20`. No momento
da troca o histórico seguia com 815 sucesso e 6 falha, sem linha nova. A
definição permanece habilitada. `next_run_at` era o instante da troca mais
21600000 ms. Nenhuma corrida extra foi disparada. Não houve mudança de código.

Rechecagem em 2026-11-24: a definição segue com `every_ms: 21600000`,
revisão 2, habilitada, `created_at` e `execution_session_id` preservados. O
histórico agora tem 792 linhas — 786 sucesso e 6 falha — das quais 789 são da
revisão 1 e 3 da revisão 2. As três execuções da revisão 2 foram as previstas
para a nova janela; nenhuma corrida extra foi disparada. `next_run_at` é
`2026-11-24T23:06:48.639Z`, isto é, o último run real mais 21600000 ms.

## Reconciliação documental — 2026-11-24

As issues 0045–0047 foram movidas para `issues/closed/` após seus critérios
funcionais de release/fixture serem conferidos. A parte de texto ao vivo da
0046 foi conferida na release instalada em 2026-11-24: a qualificação do Plano
11 produziu um turno novo com o modelo real, e as capturas não trazem a
assinatura de repetição do defeito. O item da etapa 6 foi marcado e a 0046
passou a "Encerrada". A configuração do heartbeat 6h foi verificada no HOME.

A 0047 mudou de "Aberta na release instalada" para "Encerrada" depois que os
quatro servidores globais foram conferidos na release vigente, com um
container por servidor e o mesmo conjunto de holders e contextos em cada
registro. A 0045 deixou de citar a release de 23/11 e aponta para a vigente.

## Critérios de conclusão

- [x] Os critérios implementados no checkout/fixture foram marcados nas issues
      0045–0047 com ambiente e evidência. A verificação instalada da 0046 foi
      feita em 2026-11-24 e o item correspondente da etapa 6 está marcado.
- [x] Nenhuma ADR nova é necessária. A mudança do contrato de posse do
      container global está registrada como adendo na
      [ADR 0046](../../decisions/0046-mcp-execution-ownership.md), que descreve o
      dono único do lease com múltiplos holders no escopo global e a
      execução por diretório no escopo local. O intervalo de seis horas é
      escolha do operador sobre a definição já publicada; o mínimo de 60
      segundos não muda.
- [x] A definição global do heartbeat está em 21600000 ms e a sessão interna
      não foi reescrita.

## Dívida de teste da suíte da TUI — 2026-11-24

A suíte da TUI tinha 14 falhas antes do plano 11 corrigir a ligação de
submit da colagem. Onze vinham de um único ponto cego: a mudança que fez
`/sessions` seguir o destino visível passou a chamar
`sync.session.setListDirectory` na rota Home, e os mocks de sync dos testes
da rota Home seguiam sem `session`, o que derrubava o efeito na montagem. Os
mocks agora usam `partialSync` em
`packages/tui/test/fixture/sync-mock.ts`.

Restam três falhas, todas com a mesma causa: a refatoração que adiou o
bootstrap secundário moveu a requisição `projects/opened` e o descarte do
indicador do plugin `routes` para o plugin `project-indicator`, e três
testes ainda esperam o comportamento antigo.

- `packages/tui/test/feature-plugins/positronic/journal-route.test.tsx`:
  espera `projects/opened` na lista de requisições; o plugin `routes` não
  emite mais essa requisição.
- `packages/tui/test/feature-plugins/positronic/plugin-api-fixtures.test.ts`:
  espera que `plugin.tui` registre um descarte em `api.lifecycle.onDispose`;
  nenhum plugin usa mais essa API, e o descarte vive no store do
  indicador.

A correção é de teste: montar o plugin `project-indicator` nesses testes ou
esperar o comportamento adiado. Fica registrada aqui porque a área é deste
plano; a suíte fica em 845 pass e 3 fail até essa correção.

## Limitações observadas — 2026-11-24

Duas limitações foram observadas na release instalada e ficam registradas aqui
sem alterar o resultado dos critérios.

**O compositor desenha o corpo sem espaços.** Na tela, o corpo do assistente
aparece como `I'llrunthatcommand.Outputline:` em vez de `I'll run that
command. Output line:`. A causa está na coluna do compositor, que escreve o
texto sem os separadores, e não no componente `markdown`: o texto persistido no
banco tem os espaços corretos, e `msg_20f7896850017t946KAI3FATVZ` guarda
`Output line:` seguido do bloco cercado. O defeito 0046 era a repetição de
trechos, não a ausência de espaços, e a repetição não aparece. A correção
deste plano não trata a coluna do compositor.

**O intervalo do heartbeat não é uniforme.** Sob a revisão 2, as três execuções
observadas caíram com gaps de 6,90 h e 12,96 h, não de 6 h exatos. A reserva é
recalculada a partir do `last_run` real, não do horário previsto: a
reinstalação da release de 2026-11-24 parou e subiu o serviço, e o run
agendado para as 04:09 UTC só foi reservado às 11:06 UTC, quando o servidor
voltou. `next_run_at` passou a ser o último run mais 21600000 ms. O efeito
prático é o mesmo que o critério previa — um período com o processo parado não
gera rajada de recuperação, e houve uma única execução por janela, sem
acúmulo — mas o número de execuções por dia pode ficar abaixo de quatro
quando o servidor não está no ar o dia inteiro. Para a cota de custo, vale o
contagem real de execuções, não a nominal.

## Resultado final — 2026-11-24

Os três defeitos estão corrigidos no checkout, cobertos por teste de
componente ou fixture, e conferidos na release instalada
`0.1.0-native.2740b3136177.aa9cb39e1b95`:

- A lista de sessões segue o diretório do destino visível, e a ordenação por
  `time.updated` dentro da lista pedida se confirma no produto.
- O corpo ao vivo não repete trechos, e o markdown da frase final fica
  legível ao fechar.
- Um servidor MCP `scope: "global"` tem uma execução viva por
  `(home, servidor)`, com um dono de lease e múltiplos holders; o escopo local
  continua com uma execução por diretório.
- O heartbeat global passou de 30 minutos para seis horas, sem reescrever a
  sessão interna nem o histórico.

O contrato publicado de posse do container global mudou e está registrado no
adendo da [ADR 0046](../../decisions/0046-mcp-execution-ownership.md).

Continua fora do alcance deste plano: a dívida de três falhas da suíte da TUI
registrada acima, e a ausência de espaços na coluna do compositor.

## Observação operacional da release instalada — 2026-11-24

Na release `0.1.0-native.2740b3136177.aa9cb39e1b95`, instalada na máquina
operacional pelo procedimento do Plano 3, a lista de sessões aberta pelo
paleta de comandos mostrou a sessão V2 do turno no grupo “Today”, acima da
atividade mais antiga. A ordenação da lista V2, corrigida no Plano 11, se
confirma no produto instalado.

Dois comportamentos vigentes ficam registrados para o operador e para quem
usar a release:

- A sessão nova da implantação abre sem provedor selecionado, e o compositor
  mostra `No provider selected`. O operador precisa escolher um modelo em
  `/models` antes do primeiro prompt; sem isso o primeiro envio não é
  admitido. Não é defeito deste plano, é o estado atual do produto.
- O compositor da TUI mantém o texto enviado e desabilita a entrada enquanto
  o modelo trabalha. Um prompt digitado durante o turno não substitui o
  anterior: o texto precisa ser limpo antes do envio seguinte.

O typecheck de `packages/opencode` também falhava desde `d4a79df2db`, já
publicado em `origin/main`: as fixtures que substituem o acquire real
continuavam devolvendo a forma anterior do contrato de execução
compartilhada. As duas fixtures foram alinhadas com `holder`, `joined` e
`contexts`, sem mudança de contrato, e o adendo ficou na
[ADR 0042](../../decisions/0042-mcp-skills.md). O hook de pre-push, que roda o
typecheck de todos os pacotes, estava barrando o push por causa disso.

