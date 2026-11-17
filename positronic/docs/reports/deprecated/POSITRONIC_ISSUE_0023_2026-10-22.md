# Issue 0023 — Ciclo de vida da prova F4.0

> **Registro histórico arquivado.** Este relatório documenta a prova histórica F4.0 do agente em container.
> A [ADR 0057](../../decisions/0057-native-agent-runtime.md) define o agente nativo
> como alvo; os resultados abaixo não qualificam a futura release nativa. O
> deployment Docker existente mantém seus próprios procedimentos até o corte.

- Data: 2026-10-22; horários abaixo em UTC.
- Plano aprovado: [execução](../../plans/closed/POSITRONIC_ISSUE_0023_PROOF_LIFECYCLE_PLAN.md).
- Decisão: [ADR 0048](../../decisions/0048-proof-lifecycle.md).
- Escopo: correção do harness e classificação da tentativa histórica, sem novo
  corte, pausa, stop/start de workloads ou poweroff.

## Auditoria histórica

Tentativa: `proof-20261021T213615359124Z`. `prepared.json` legado foi alterado
pelo upgrade original e seu `at` representa a preparação inicial, não a última
atualização. O diagnóstico inicial da issue foi corrigido; sua versão anterior
permanece no Git, revisão `fbcc3c6c4b66a5688240a169ea46e01aa6687446`.

| Evento | UTC |
| --- | --- |
| Preparação | 2026-10-21 22:05:44 |
| P1–P4 / before-boot | 2026-10-21 22:20:48 |
| Observação P5 antes de start manual | 2026-10-21 22:41:48 |
| P5/P6 finalizados | 2026-10-21 22:42:14 |
| P7 finalizado | 2026-10-22 00:32:21 |
| Commit `a2a8ad3652` | 2026-10-22 00:55:38 |

A preparação precede o commit em aproximadamente 2h50; P7 também o precede.
O hash selado do helper corresponde ao blob no pai desse commit; o conteúdo
que estava no checkout durante o diagnóstico corresponde ao blob nele. O diff
corrige umask/modos de `build_upgrade`. A edição de bytes causa divergência;
criar um commit, por si só, não altera os bytes executados.

A auditoria automatizada voltou a conferir P1/P2 (health, autenticação,
UID/GID, mounts e ausência de socket), comparações P3/P4/P6/P7, boot novo,
InvocationID, ativação anterior a multi-user.target e identidade/start do
container observado versus readiness. P7 registra preservação durável,
backup/restore verificado e health final. O [relatório original](.././POSITRONIC_F40_2026-10-21.md)
contém o atestado do operador de poweroff e religamento físico. O helper não
infere poweroff apenas a partir do boot ID.

Os quatro archives foram novamente lidos integralmente para calcular SHA-256;
todos coincidem com `accepted.json` e `snapshot-summary.json`. Os recibos
registram restore estável e SQLite aprovado (14 bancos verificados e dois
arquivos vazios preservados no domínio state, em cada corte).

| Corte/domínio | SHA-256 atual = captura = aceite |
| --- | --- |
| Inicial / state | `89b6b73337f069b9536ddc3a1f94daff0ab9b42f39a1f346bbbb976e2eb7b355` |
| Inicial / process-home | `629b67010401a72ca0d8509e6dce4b1655bee26154c26c58a62507e6e1f9efdb` |
| Upgrade / state | `9d1bba11a83a56d82e76f3c614d6c0cccc6c5e385411b4bd1cb973f54d11668d` |
| Upgrade / process-home | `629b67010401a72ca0d8509e6dce4b1655bee26154c26c58a62507e6e1f9efdb` |

Não houve nova extração nem abertura dos bancos restaurados nesta auditoria.
A conclusão combina integridade atual dos archives com os recibos históricos
de restore/SQLite e o atestado já registrado. Não é nova prova de restore,
equivalência semântica de bancos ou nova homologação de versões.

**Resultado histórico:** P1–P7/G-4.0-B preservados. Reboot e retorno de writers
posteriores impedem continuar aquele corte; não revogam seu aceite histórico
nem demonstram corrupção dos backups. Não há razão material para repetir F4.0.2
apenas para corrigir seu ponteiro ativo.

## Observação operacional atual

Observação em 2026-10-22 15:12 UTC, sem start/restart:

- Unit core ausente (`LoadState=not-found`, estado residual `failed`), sem
  habilitação e **nenhum container** com label do projeto `positronic-core`.
- Ponte nativa `active/enabled`, sem marcador/drop-in de hold e com linger.
- MainPID e UID conferidos contra o binário nativo fixado por SHA-256 no config;
  Engine corresponde ao pin e health autenticado passou na porta nativa.
- Versão observada: `0.1.0-native.a2a8ad36520a.dirty.c146bd2f9769`. O binário é
  identificado pelo hash privado configurado; não se atribui build limpo a ele.
- Os seis containers Percival mantêm IDs, restart policies e estado running
  do baseline da tentativa. Nenhum foi parado ou reiniciado nesta execução.

Isso prova a disponibilidade observada agora. Não prova boot sem login,
invocação MCP após boot ou percurso humano W.b. Esses aceites permanecem
independentes na issue 0015. Não houve nova revisão retroativa de schema para
um binário que já estava operando; a reconciliação observa essa devolução.

## Implementação

- `seal --commit` cria nova tentativa e bundle a partir dos blobs Git de um
  checkout limpo. Confere os bytes e inclui pause/resume no manifesto. A unit,
  Compose, snapshot e observador usam o bundle; env é próprio da tentativa.
- Estados consultáveis por `status`, encerramentos `complete`/`cancel`, recibo
  terminal e ponteiro atômico com histórico e recuperação de falha parcial.
- Tentativas legadas não avançam pelo helper novo; podem ser auditadas e
  encerradas. Tentativa encerrada não volta a setup/preflight/upgrade.
- `prepared.json` novo não é reescrito por upgrade. A transição registra os
  estados anterior/posterior e preserva os inputs executáveis.
- Pause/resume usa baseline nativo específico da tentativa e confere config e
  binário. Devolução exige core parado/desabilitado e sem container residual,
  compatibilidade explícita antes de iniciar nativo, exclusividade, health e
  conferência dos containers pelo baseline. Progresso parcial é preservado.
- Host já devolvido é reconciliado por observação. Cancelamento sem autoridade
  conserva hold e permite recuperação posterior pelo bundle, sem reabrir prova.
- Runbook passou a documentar fechamento, recuperação e baseline novo, sem
  remoção manual do ponteiro ou resselamento de inputs antigos.

Nenhuma fonte incorporada de upstream, Protocol/HttpApi, dependência ou lock
foi alterado; regeneração de SDK/catálogo e typecheck de packages não se aplicam.

## Validação e limites

- 27 testes Python passaram, executados em `positronic/`: filesystem/Git reais
  em diretórios temporários, com adapters executáveis para fronteiras Docker e
  systemd. Incluem bundle/checkout, manifesto/env/symlink, ponteiro interrompido,
  fechamento e nova tentativa, transição de upgrade, archive corrompido, boot
  inconsistente, writers concorrentes, unit ausente com container residual e
  pause/resume com baseline próprio/config alterado.
- Três testes Bun do comparador offline passaram (15 expectativas, Bun 1.4.2).
- `systemd-analyze verify` da unit renderizada: exit 0.
- Sintaxe Python e `git diff --check`: aprovados.

Os adapters não são um ensaio de boot Docker/systemd. Nenhuma nova prova P1–P7,
imagem, instalação de unit ou desligamento foi executado. Para homologar outra
versão/topologia, usar commit/bundle novos e janela operacional própria.
A aprovação do plano 0023 autoriza esses testes isolados; os capítulos F3
anteriormente diferidos pela ADR 0047 continuam em seu escopo registrado.

## Encerramento operacional

Concluído em **2026-10-22 15:19:36 UTC** pelo fluxo `complete`, usando o
relatório original com o atestado humano de poweroff. Resultado `completed`,
autoridade `native`, health autenticado e auditoria histórica aprovados.
`closed.json` e `native-reconciled.json` ficam privados junto à tentativa;
o ponteiro agora registra `state: idle`, `path: null` e a última tentativa.
Seu conteúdo anterior foi preservado em `pointer-history/`.

Os **15 recibos JSON originais** da raiz da tentativa foram comparados por
SHA-256 antes/depois e permaneceram idênticos. Archives foram novamente
conferidos pela conclusão. Nenhum checkpoint, preparação ou backup foi
resselado/apagado; nenhum serviço/container foi reiniciado.

**Issue 0023 resolvida.** A etapa 6 operacional permanece separada na issue
0015, aguardando definição de janela e atuação humana para boot com MCP/W.b.
Esse requisito vem da ADR 0046 e do plano F4.0; o agente não desligou o host
como parte da correção. A solicitação de janela foi apresentada ao operador.
