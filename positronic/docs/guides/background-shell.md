# Shell em segundo plano no V2

O `bash` V2 encerra o processo quando `timeout` vence. Continuação existe só com `background: true` e `deadline` juntos. `deadline` é o prazo absoluto, no máximo 30 minutos. Nesse caminho, `timeout` é só a espera interativa.

O ID do job é o tool-call. O dono é a sessão que lançou o comando, na Location em que ele correu. `shell_job` lê esse ID. `shell_job_cancel` pede o cancelamento. Outra sessão ou outra Location recebe recusa, sem a saída e sem o comando.

Estados: `reserved`, `running`, `completed`, `error`, `cancelled`, `uncertain`.

Quando o estado é `uncertain`, o operador vê: "A execução pode ter tido efeito e não será relançada."

O término grava uma vez o resultado no registro ligado a esse tool-call. Ler de novo não cria outro registro. O término não acorda o runner e não admite uma entrada. A sessão segue quando o dono, ou uma entrada já admitida, der o próximo passo. A continuação de goal não espera esse job.

Na abertura do servidor, uma reserva sem spawn continua `reserved`. Um job `running` que este processo não lançou abre como `uncertain` e não é sinalizado nem relançado. Parar uma sessão encerra só os jobs `running` dessa sessão. Com o caminho optante desligado, chamadas novas voltam ao `timeout` que encerra o processo. Jobs que já estavam `running` continuam legíveis e canceláveis.
