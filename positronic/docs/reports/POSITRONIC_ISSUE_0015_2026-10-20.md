# Issue 0015 — execução e validação

> **Direção atual.** A [ADR 0057](../decisions/0057-native-agent-runtime.md)
> define o agente nativo como alvo. Ownership e lifecycle MCP continuam relevantes. Os resultados e o estado do host são históricos; a integração nativa atual ainda precisa de qualificação.
> MCPs e Percival preservam suas arquiteturas Docker; a transição do agente está pendente.

> **Atualização de 2026-11-08:** a issue foi [encerrada](../issues/closed/0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md) após a decisão de substituir o aceite nativo pela operação Docker. O [plano arquivado](../plans/closed/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md) registra o escopo e os limites; o texto abaixo preserva o estado de 2026-10-20.

- **Data:** 2026-10-20 UTC.
- **Base:** `8d2955ff15a94fbca1a50c6783e685c98c4e4072`, produto `main`.
- **Estado:** correções implementadas e implantadas; stop/start, crash/recovery e attach aprovados no host. Reboot real
  e percurso humano W.b/F3.0.1 continuam pendentes.
- **Decisão:** [ADR 0046](../decisions/0046-mcp-execution-ownership.md).
- **Operação/rollback:** [runbook nativo](../../../docs/guides/native-broker.md).

## Diagnóstico confirmado

A fixture reproduziu um container stdio vivo após SIGKILL do CLI Docker e
`Client.close()` no transporte antigo. Isso prova a lacuna de cleanup; a
origem/remoção dos avulsos históricos continua inconclusiva sem seus eventos.
Os nomes aleatórios da issue não estavam presentes no baseline atual.

Os oito containers preexistentes foram preservados. Os seis `percival-mcp-*`
são geridos pelo broker nanobot, com labels `percival.mcp-docker.*`; não são
serviços Compose individuais nem órfãos por terem `restart=no`. A investigação
do produto vizinho confirmou seu fluxo reconcile/start, sem modificá-lo.
EXPOSE não prova HTTP/publicação, imagem não identifica uma conexão e imagem
local por SHA não exige registry privado. Os totais históricos da issue são
inconsistentes; nenhuma remoção de “sete avulsos” foi inventada.

## Correções entregues

O broker publica ownership privado antes de `docker create`, recebe CID e só
então abre `docker start --attach --interactive`. O transporte fecha o CLI e
confere a remoção no Engine por labels e CID. IDs opacos de HOME, contexto e
instalação distinguem conexões legítimas; UUID não altera descrição desejada.
Uma conexão não é singleton por imagem. Engine divergente, dono ambíguo ou
create sem CID confirmado preservam evidência; não há prune/coleta global.

Descoberta HTTP/CLI compartilha o transporte, prazo de 30 s e diagnóstico de
cleanup. Refresh/trocas são serializados por instância. A primeira comparação
de refresh agora usa o mesmo formato das seguintes, evitando reconexão
desnecessária. `serve` usa FileLock para excluir outro servidor na HOME e
reconcilia donos mortos antes de abrir o listener.

As fixtures encerram transportes, removem instalações mesmo após erro e
verificam zero containers próprios, inclusive parados. O smoke real isola
HOME, vault Notes e workspace Khan. Evidência parcial é preservada em falha.
Runbook, comandos de status e política de rede foram reconciliados.

## Verificação

| Ensaio | Resultado | Evidência |
|---|---|---|
| Capability MCP | 39 testes, 0 falhas | `execution`, `managed` e `service`, Bun 1.3.14 |
| Aplicação | 42 testes, 0 falhas | lifecycle, HTTP MCP, autorização e serve, fora do sandbox |
| Tipos | opencode e capability aprovados | `bun run typecheck` nos respectivos packages |
| Repro/contramedidas adversariais | 11 cenários aprovados, zero sobras | [JSON](issue-0015-2026-10-20/adversarial.json) |
| Broker compilado | concorrência, refresh, disable/delete, dupla autoridade, SIGKILL/restart | [JSON](issue-0015-2026-10-20/broker.json) |
| F3.0.1 | 3 runs sequenciais + 2 concorrentes; 4/4 IDs em cada | JSONs `fixture-1` a `fixture-5` no diretório de evidências |
| Percival real | 4/4; 3 calls e 2 mudanças de refreshKey por servidor; zero sobras | [JSON](issue-0015-2026-10-20/percival.json) |
| Launcher nativo | health autenticado, recusa hash inválido/dupla autoridade, stop/start e retorno ao hash válido | smoke isolado no host |
| Compose | up idempotente, health autenticado, persistência, restart após crash, stop manual | [JSON](issue-0015-2026-10-20/compose.json) |
| Catálogo | regenerado, verify aprovado; replay isolado sem conflitos | [replay sem conflitos](issue-0015-2026-10-20/replay.json), famílias MCP/CLI/HTTP/build |
| Documentação de capabilities | check aprovado | sem mudança de Protocol/HttpApi público; geração SDK não aplicável |

O Bun padrão do host é 1.4.2. Foi extraído Bun 1.3.14 da imagem local fixada
`sha256:621f249399228db47cf34611ee662585e77e015250ed29d5d0932b2d3282f0b0`
para os aceites. A primeira tentativa de testes HTTP nesse Bun encontrou
bind bloqueado pelo sandbox; o rerun liberado passou. Isso não foi tratado
como regressão do produto.

O primeiro teste adversarial revelou remoção assíncrona do Engine depois de
stop/rm: o finalizador passou a aguardar ausência por prazo global. O teste
de crash revelou que uma tentativa única de FileLock não permitia adquirir
após recuperar o lock; passou a usar o retry existente. O teste operacional
revelou falso conflito por TIME_WAIT no preflight Python; SO_REUSEADDR corrige
esse caso, mantendo a recusa de listener ativo. As revisões intermediárias
foram substituídas após os ensaios.

O check de whitespace das fontes passou. `git diff --check` sem filtro
aponta os espaços obrigatórios de linhas de contexto vazias dentro do patch
MCP gerado; esses marcadores foram preservados e validados pelo replay.
A unit instalada também passou em `systemd-analyze --user verify`.

## Artefato e rollout

O [registro do build](issue-0015-2026-10-20/native-build.json) identifica um
**artefato de trabalho** com delta não commitado, fixado por hash, versão e
manifesto privado de inputs. Não é release homologada F4.

- Versão: `0.1.0-native.8d2955ff15a9.dirty.2192147fbecf`.
- SHA-256: `ec5c89985b6dda90c90046668d6ee7eedfc3df98867fcd0f5fb5b7fd5c03163e`.
- Fontes no instante do build: `2192147fbecf453a196a4de557bda2516912b9e3a8613e04a7b6e1a1e163361f`.
- Logs/manifesto completo: `/tmp/positronic-i15-native-ready/`.
- Unit: `positronic-broker-native.service`, loopback `127.0.0.1:4096`.
- HOME/UID mantidos: `/home/bill/.positronic`, UID/GID 1000.
- Config efetiva mantém o path do launcher anterior; Journal OKF conserva o
  opt-in já existente. Perfis, identidade e política não são semeados novamente.

A instalação cria backup privado dos domínios afetados, usando backup SQLite
e `integrity_check`. O [registro inicial](issue-0015-2026-10-20/install-initial.json)
preserva o caminho do backup com launcher original e `Linger=no`. O
[registro final](issue-0015-2026-10-20/install.json) identifica a revisão atual
e seu backup da revisão intermediária. Senha/token, env e payloads não integram
os anexos públicos.

## Resultado operacional final

[Verificação no host](issue-0015-2026-10-20/operational.json): serviço enabled,
`Linger=yes`, health autenticado na versão esperada, seis MCPs `connected`,
seis containers próprios ativos no mesmo contexto e zero execuções pendentes.
Stop removeu todos os containers próprios; start adquiriu IDs novos; SIGKILL
do processo principal foi recuperado pelo systemd e ownership antigo removido.
Registry e perfis ficaram byte a byte iguais; os oito containers anteriores
seguiram em execução com os mesmos IDs.

[Attach técnico](issue-0015-2026-10-20/attach.json): a TUI instalada renderizou
em PTY, saiu com código 0 e deixou o mesmo PID do serviço ativo. Isso não
preenche a revisão humana da allowlist ou o percurso W.b.

Uma medição intermediária encontrou doze conexões no mesmo processo. Isso
não foi classificado automaticamente como vazamento: a contagem foi validada
por estabilidade e cleanup dirigido. Após os ciclos finais há seis conexões,
com hash de contexto correspondente a `/home/bill`. A metadata nova permite
atribuir instância e instalação sem publicar paths/perfis em labels.

## Limites e encerramento

O Compose ensaiado usa a candidata OCI F3.8 em HOME nova UID 10001, sem socket
Docker. MCP no core OCI permanece indisponível até F5. O ensaio de Compose
não migra a HOME atual nem encerra F4.F3/F4.F4, G2 ou Memory/Docker.

Boot sem login exige unit enabled e linger, mas a prova após reboot real
continua pendente de janela do operador, porque afeta também nanobot e a
sessão gráfica. O percurso humano TUI W.b permanece exclusivo do operador.
Ausência dos avulsos históricos torna sua remediação não aplicável à amostra;
prevenção e recuperação foram exercitadas em recursos próprios identificados.

A issue só deve ser fechada depois do aceite pós-reboot e da revisão humana
aplicável, registrando presença da autoridade e cleanup, em vez de reiterar
o critério histórico incorreto de ausência após boot.
