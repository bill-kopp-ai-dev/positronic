# Plano 18 — Comandos fixos de shell agendados

**PRIORITÁRIO.** Executar um comando fixo aprovado por horário, intervalo ou cron sem chamada ao modelo. O primeiro cenário gera um relatório determinístico numa Location de fixture. A execução depende do supervisor e dos resultados duráveis do Plano 17. A agenda reusa a autorização e o histórico de `/schedule`, com o contrato de recibos estabelecido na primeira entrega do Plano 15. [Plano 15 — Agenda V2](15-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md) · [Plano 17 — Shell V2](17-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md) · [OpenCode PR #65186](https://github.com/anomalyco/opencode/pull/65186) · [Ajustes upstream #65217](https://github.com/anomalyco/opencode/pull/65217) · [SHA b7f0b90dc03c](https://github.com/anomalyco/opencode/commit/b7f0b90dc03cd2c1ecc594c8160b91027d916a33)

## Análise de relevância e prioridade

Comandos fixos agendados permitem automatizar tarefas determinísticas e recorrentes sem custo nem variabilidade de uma chamada ao modelo. A infraestrutura de `/schedule` já oferece grants limitados à execução, autorização vinculada à revisão da definição e histórico durável; esta feature estende esses mecanismos a uma ação de shell.

O risco decorre da autoridade do comando: mesmo fixo, ele executa com os privilégios do usuário do serviço e pode alcançar arquivos, rede e, dependendo do ambiente, o Docker Engine. A aprovação deve cobrir a revisão exata do comando, shell, projeto, Location, diretório canônico e prazo; qualquer alteração relevante invalida a aprovação, e política e identidade do diretório precisam ser verificadas imediatamente antes do spawn. Um resultado ambíguo após queda deve permanecer incerto, sem replay automático.

O custo é considerável: evolução do formato e fingerprint das agendas, integração com dispatcher e interfaces, além de supervisão, cancelamento e recuperação de processos. Por isso, a implementação depende da qualificação do supervisor durável do [Plano 17](17-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md). O piloto deve permanecer numa Location de fixture e executar um comando inofensivo e fácil de verificar.

O piloto usa a aprovação da revisão no fluxo existente de agenda. Para operação recorrente, escolher uma tarefa determinística cuja entrada, efeito esperado e autoridade possam ser registrados na definição.

## Contrato

- Aprovar a revisão exata da ação com comando armazenado, shell efetivo, projeto, Location, diretório canônico e prazo. Determinar o ambiente permitido e quais valores de configuração fazem parte da revisão, sem persistir segredos no histórico. Alteração que mude a execução invalida a aprovação aplicável. Exibir os parâmetros de execução na edição e autorização existentes. O comando é literal em relação aos campos da agenda, sem substituição a partir de eventos, prompts ou respostas.
- Verificar política, revogação e identidade do diretório imediatamente antes do spawn. Documentar como a fronteira lida com mudança de caminho ou symlink. O processo tem a autoridade do usuário nativo e pode alcançar Engine, rede e arquivos que esse usuário alcança. A decisão registrada autoriza o comando com essa autoridade nos termos da política.
- Reservar um único slot ativo por agenda e criar o job com identidade estável derivada da execução. Registrar sobreposição como ocorrência pulada, com motivo. Estabelecer prazo rígido, cancelar pelo dispatcher e preservar código de saída, recorte de saída e estado terminal. Um pedido de cancelamento mantém o slot até confirmar que o processo parou.
- Persistir intenção antes do spawn. Reconciliar por ID de run e job após resposta perdida. Um run interrompido com possíveis efeitos e sem desfecho comprovável fica incerto para revisão e conserva seu recibo. Se a própria presença do processo continuar incerta, bloquear novo lançamento daquela agenda até reconciliar o slot.

## O que o Plano 17 já permite referenciar

Sem dispatcher neste plano. O checkout já qualificou, na
[ADR 0058](../decisions/0058-v2-background-shell.md):

- o ID do job é reservado antes do spawn e não muda;
- os estados são `reserved`, `running`, `completed`, `error`, `cancelled` e
  `uncertain`;
- reserva sem spawn não vira `running` na reabertura;
- spawn sem prova de término abre como `uncertain` e não é relançado nem
  sinalizado por um PID relido;
- o tipo de dono `schedule` existe no recibo e ainda não tem produtor.

O Plano 18 liga agenda e run a esse ID. Não redefine o ciclo do processo.

## Implementação

1. Adicionar ação discriminada ao Markdown, à validação e ao fingerprint da agenda. Reusar a estratégia de versionamento do Plano 15. Registrar o fingerprint da ação fixa no fluxo de aprovação existente, inclusive quando não houver grants de ferramentas de sessão. A política aplicável continua decidindo o lançamento. Adotar gatilhos por tempo no primeiro recorte.
2. Integrar ao dispatcher com claim da execução, reserva por agenda e verificação de política junto ao lançamento. Adaptar o supervisor do Plano 17 a um owner de agenda e run, com privilégios de observação e cancelamento limitados ao escopo.
3. Integrar CLI, TUI, histórico, saída truncada e cancelamento no fluxo existente. Mostrar autorização obsoleta, revogação, sobreposição, timeout e incerteza. Atualizar a ADR de autorização e a documentação do novo tipo.

[Autorização de agenda](../../../packages/positronic-schedule/src/authorization.ts) · [Dispatcher](../../../packages/positronic-schedule/src/dispatcher.ts) · [ADR 0020](../decisions/0020-schedule-run-authorization.md) · [ADR 0055](../decisions/0055-trusted-host-docker-access.md)

## Verificação e recuperação

- Exercitar comando e diretório aprovados, edição e revogação concorrentes, diretório alterado, Location divergente, saída grande, exit não zero e timeout com descendentes. Usar fixture protegida por um efeito local fácil de contar.
- Disparar duas ocorrências simultâneas e interromper antes e depois de spawn. Demonstrar um único lançamento, tratamento do slot após restart e reconciliação de status sem repetir o efeito. Testar a mudança de ação de prompt para comando fixo, com fingerprint anterior recusado. Conferir contagem zero de admissões de prompt e de chamadas ao modelo para a ação.
- Rodar testes focados de agenda, CLI e supervisor. Na desativação, recusar novos lançamentos dessa ação, permitir reconciliar ou cancelar jobs existentes e preservar definições e histórico.

## Registro de execução

Pendente. Registrar comando de fixture, fingerprint, política efetiva, resultados de concorrência e recuperação.
