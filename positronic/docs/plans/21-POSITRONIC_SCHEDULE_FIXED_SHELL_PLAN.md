# Plano 21 — Comandos fixos de shell agendados

**Planejado.** Executar um comando fixo aprovado por horário, intervalo ou cron sem chamada ao modelo. O primeiro cenário gera um relatório determinístico numa Location de fixture. Depende do supervisor e dos resultados duráveis do [Plano 20](20-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md). Reusa a autorização e o histórico de `/schedule`, inclusive as distinções de recibo consolidadas pelo [Plano 16](16-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md). [OpenCode PR #65186](https://github.com/anomalyco/opencode/pull/65186) · [Ajustes upstream #65217](https://github.com/anomalyco/opencode/pull/65217) · [SHA b7f0b90dc03c](https://github.com/anomalyco/opencode/commit/b7f0b90dc03cd2c1ecc594c8160b91027d916a33)

## Contrato

- Aprovar a revisão exata da ação com comando armazenado, shell efetivo, projeto, Location, diretório canônico e prazo. Alteração que mude a execução invalida a aprovação aplicável. Exibir esses dados na edição e autorização existentes. O comando é literal em relação aos campos da agenda, sem substituição a partir de eventos, prompts ou respostas.
- Verificar política, revogação e identidade do diretório imediatamente antes do spawn. Documentar como a fronteira lida com mudança de caminho ou symlink. O processo tem a autoridade do usuário nativo e pode alcançar Engine, rede e arquivos que esse usuário alcança. A decisão registrada autoriza o comando com essa autoridade nos termos da política.
- Reservar um único slot ativo por agenda e criar o job com identidade estável derivada da execução. Registrar sobreposição como ocorrência pulada, com motivo. Estabelecer prazo rígido, cancelar pelo dispatcher e preservar código de saída, recorte de saída e estado terminal.
- Persistir intenção antes do spawn. Reconciliar por ID de run e job após resposta perdida. Um run interrompido com possíveis efeitos e sem desfecho comprovável fica incerto para revisão e conserva seu recibo.

## Implementação

1. Adicionar ação discriminada ao Markdown, à validação e ao fingerprint da agenda. Evoluir leitura e escrita de forma aditiva e manter fingerprints legados válidos para ações anteriores. Adotar gatilhos por tempo no primeiro recorte.
2. Integrar ao dispatcher com claim da execução, reserva por agenda e verificação de política junto ao lançamento. Adaptar o supervisor do Plano 20 a um owner de agenda e run, com privilégios de observação e cancelamento limitados ao escopo.
3. Integrar CLI, TUI, histórico, saída truncada e cancelamento no fluxo existente. Mostrar autorização obsoleta, revogação, sobreposição, timeout e incerteza. Atualizar a ADR de autorização e a documentação do novo tipo.

[Autorização de agenda](../../../packages/positronic-schedule/src/authorization.ts) · [Dispatcher](../../../packages/positronic-schedule/src/dispatcher.ts) · [ADR 0020](../decisions/0020-schedule-run-authorization.md) · [ADR 0055](../decisions/0055-trusted-host-docker-access.md)

## Verificação e recuperação

- Exercitar comando e diretório aprovados, edição e revogação concorrentes, diretório alterado, Location divergente, saída grande, exit não zero e timeout com descendentes. Usar fixture protegida por um efeito local fácil de contar.
- Disparar duas ocorrências simultâneas e interromper antes e depois de spawn. Demonstrar um único lançamento, tratamento do slot após restart e reconciliação de status sem repetir o efeito. Conferir contagem zero de chamadas ao modelo para a ação.
- Rodar testes focados de agenda, CLI e supervisor. Na desativação, recusar novos lançamentos dessa ação, permitir reconciliar ou cancelar jobs existentes e preservar definições e histórico.

## Registro de execução

Pendente. Registrar comando de fixture, fingerprint, política efetiva, resultados de concorrência e recuperação.
