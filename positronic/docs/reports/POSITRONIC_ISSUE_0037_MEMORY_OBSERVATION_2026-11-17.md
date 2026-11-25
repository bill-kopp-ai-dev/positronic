# Issue 0037 — observações de memória do servidor Docker em 17/11/2026

> **Direção atual.** A [ADR 0057](../decisions/0057-native-agent-runtime.md)
> define o agente nativo como alvo. Esta observação do agente em Docker permanece evidência para a investigação de memória. A causa dos OOMs segue aberta e a execução nativa não foi qualificada por esta medição.
> MCPs e Percival preservam suas arquiteturas Docker; a transição do agente está pendente.

Registro consolidado das observações operacionais antes e depois do reboot.
O registro técnico principal, incluindo marcos e identificadores detalhados,
está no [plano de memória, seção 7](../plans/closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md#7-observação-operacional-de-0037--2026-11-17).
Horários abaixo são UTC; horário local de São Paulo é UTC−3. Valores em MiB
são amostras pontuais, não máximos ou médias, salvo indicação explícita.

## Resultado

Dois OOMs foram confirmados no cgroup de 5 GiB. Após o reboot, duas tasks
foram concluídas com o servidor em execução. Cerca de dez minutos após a
saída da TUI, às 20:47:27 UTC, o servidor caiu novamente. O processo
`opencode` tinha 4,74 GiB de RSS anônimo, e a thread nativa `fff-scan`
encontrou o limite durante um page fault de arquivo. A origem da memória
acumulada segue aberta. Os dois principais alvos de investigação são o
ciclo de vida dos índices FFF por Location e a repetição de histórico e
diffs no runner V1.

## Identidade e método

- Engine `unix:///var/run/docker.sock`, ID `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`.
- Servidor `a1f23e33d6b7eb9cd056cac7b107d091cea9a8d93faa09584edc2d53f4c4ae24`,
  imagem `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`,
  versão `0.1.0-dev.bd0fc500bba6`, commit indicado pela imagem
  `bd0fc500bba673b81e7a6c3ae2f9fec691523078`. A proveniência do build não
  foi reexecutada nesta observação.
- Limite do servidor 5 GiB, swap do cgroup desabilitado e restart Docker `no`.
  Após reboot, boot ID `4cc0cef3-5b51-4942-a731-b26cc5ba1903`; nova execução
  iniciou às 18:51:26.625, com PID `opencode` 3111. O CID é reutilizado;
  `FinishedAt` anterior não corresponde ao término da execução atual.
- Coletor externo de leitura, a cada 10 s, com cgroup, PSI, CPU, processos e
  memória do host; FDs e `smaps_rollup` a cada minuto. A primeira amostra
  pós-reboot, 18:55:53.706, ocorreu 4 min 27 s após o start: não cobre o boot
  inicial. A ausência da TUI não comprova que todas as sessões estejam ociosas.
- Não houve reinício pelo observador, alteração de limites, envio de prompt,
  aquisição MCP ou replay da operação interrompida. As ações na TUI foram
  realizadas e informadas por Bill; exceto onde indicado, seus horários exatos
  não foram medidos. As amostras próximas podem incluir atividades adjacentes.

## Ocorrência anterior ao reboot

Durante uso real, o servidor atingiu o limite e, às 18:43:49, o kernel registrou
`CONSTRAINT_MEMCG` e matou `opencode`, que tinha 4.666.508 KiB de RSS anônimo.
Docker registrou exit 137, `OOMKilled=true`, às 18:43:50.386 e zero restarts.
`docker-buildx` acionou a alocação que encontrou OOM; isso não prova que ele
tenha causado o acúmulo anterior. A sessão observada utilizava persistência V1;
o efeito de qualquer operação em andamento no momento do crash permanece
incerto. Não foi feita continuação automática.

O registro anterior contém série e limites da investigação. Artefatos privados
foram preservados em `/home/bill/.local/state/positronic-diagnostics/0037-20261117T181920Z`;
SHA-256 de `samples.jsonl` `480fe55077cc199f811f02e36c7bceb723a3c23f68f4c6be5c8798aa0adac94e`
e de `kernel-oom.txt` `eb8a078f3f2bef35aa49b08350aae69fc4d6d27dee1a598d7b70e01456bd02c6`.

## Teste após reboot

| Marco e amostra UTC | Cgroup servidor | Anônima | Arquivo | Slab recuperável | RSS opencode KiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pré-TUI, 18:55:53 | 5.005,0 | 998,0 | 2.816,1 | 1.170,4 | 1.065.364 |
| Projeto aberto informado, 19:00:53 | 5.120,0 | 1.526,9 | 2.408,8 | 1.151,9 | 1.543.524 |
| Próximo ao início da primeira task, 19:03:03 | 5.119,9 | 2.007,8 | 1.895,4 | 1.181,4 | 1.997.308 |
| Próximo à conclusão da primeira task, 19:29:03 | 5.119,8 | 3.012,3 | 882,5 | 1.185,6 | 3.042.516 |
| Compactação concluída informada, 19:30:43 | 5.116,1 | 3.019,9 | 873,8 | 1.183,1 | 3.050.956 |
| Próximo ao início da segunda task, 19:32:23 | 5.077,4 | 3.113,2 | 855,2 | 1.067,8 | 3.146.368 |
| Próximo à conclusão da segunda task, 20:36:13 | 5.119,9 | 4.310,8 | 177,1 | 586,1 | 4.333.260 |
| Após saída da TUI, 20:37:43 | 5.119,8 | 4.422,8 | 201,5 | 452,5 | 4.486.960 |
| Acompanhamento posterior, 20:41:53 | 5.120,0 | 4.303,9 | 142,4 | 629,2 | 4.364.764 |
| Última amostra em execução, 20:47:23 | 5.119,9 | 4.656,1 | 19,5 | 398,9 | 4.725.892 |

A TUI iniciou às 18:59:02.499 e deixou de ser encontrada entre 20:37:03 e
20:37:13. Seu consumo em cgroup era 608,5 MiB perto da conclusão da segunda
task; tem cgroup separado do servidor. A compactação foi informada como
concluída antes de 19:30:50; a comparação pontual próxima não mostra redução
líquida relevante da anônima, mas não isola o efeito da operação. A saída da
TUI tampouco produziu redução imediata comprovada no servidor.

Na amostra de 20:41:53, a execução ainda estava `running`, `OOMKilled=false`,
com `oom=0` e `oom_kill=0` no cgroup e PSI `full avg60=1,32%`. O contador
`max=15027622` registra encontros com o limite, não quantidade de OOMs.
Cache de arquivo e slab recuperável fazem parte do cgroup e não são heap JS;
RSS e anônima tampouco distinguem alocações JS de nativas. Os valores oscilam
e não permitem prever o instante de eventual queda.

O kernel confirmou o OOM às 20:47:27, quatro segundos após a última
amostra em execução. Docker registrou `OOMKilled=true` e exit 137 às
20:47:28.079. Entre a primeira amostra sem TUI e a última em execução,
`opencode` consumiu em média 1,91 núcleo de CPU. Os dois incidentes
tiveram alocadores distintos no gatilho (`docker-buildx` e `fff-scan`) e
a mesma vítima com RSS anônimo dominante. A análise detalhada do código
e os testes que distinguem as hipóteses estão no
[plano de memória, seção 7.10](../plans/closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md#710-oom-pós-tui-e-análise-de-código--1711-2047-utc).

## MCPs e capturas

As capturas mostram seis MCPs Positronic após boot e outros seis iniciados às
19:02:51, um par por servidor, com mesma imagem por par. Os labels indicam
mesmo owner e instância, mas dois contextos distintos: o primeiro coincide com
o hash do HOME, o segundo não. Isso é consistente com Locations global e de
projeto; não comprova duplicação indevida nem qual ação acionou a aquisição.
Os MCPs têm cgroups próprios. Os 12 clientes Docker filhos do servidor foram
observados, mas não há evidência de que os MCPs expliquem o crescimento do
servidor. As capturas mostram discovery, não necessariamente uso de tools.

O painel exibiu mensagens antigas de reconciliação incompleta; as últimas
linhas identificadas no log eram anteriores à nova execução do reconciliador.
Containers em execução e logs históricos não comprovam prontidão atual de MCP.

## Evidência e próximos passos

A coleta pós-reboot terminou às 20:47:34. As 670 observações, incluindo a
terminal, e os metadados foram preservados em
`/home/bill/.local/state/positronic-diagnostics/0037-20261117T185553Z`.
O timeout de oito segundos no `docker ps` às 19:53:11 consta de
`errors.jsonl`. O plano registra hashes e a janela de observação.

O primeiro ensaio proposto compara o backend FFF ao ripgrep com
`OPENCODE_DISABLE_FFF=1`, em fixture com a mesma imagem. Em paralelo ao
perfil nativo, medir bytes e alocações do histórico e dos diffs por turno
V1. A issue segue aberta até demonstrar a causa e o efeito da correção sob
carga comparável.
