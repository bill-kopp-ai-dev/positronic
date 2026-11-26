# Guia de comandos da TUI Positronic

Referência dos comandos que você digita depois de `/` na TUI. Cada comando
pertence a uma de três famílias, e a distinção importa para o que acontece
quando você o executa.

A [ADR 0057](../../positronic/docs/decisions/0057-native-agent-runtime.md) define a execução
nativa do agente como alvo. Este guia descreve a superfície de comandos, não
comprova que cada fluxo já foi qualificado na futura instalação nativa; durante
a transição, os comandos operam sobre o servidor da implantação configurada.

- **Comandos de tela** (27) abrem uma interface. O resultado é imediato e
  reversível — você navega, olha, e volta com `esc`.
- **Comandos de conversa** (23) enviam um prompt para o agente. O agente
  interpreta e executa, com o tempo que levar.
- **Comandos de sessão** (12) só existem com uma sessão aberta.

Digite `/` na tela inicial para ver a lista completa.

---

## Projetos

O projeto tem três estados que não devem ser confundidos: o destino local da
próxima sessão na Home, a seleção efetiva da conversa atual e a seleção
global persistida do operador. A TUI rotula esses estados separadamente.

### `/projects-navigator`

Abre o navegador de projetos. É a forma principal de ver, abrir e fechar
projetos. Não é um comando de conversa — o painel abre direto. A lista dá
destaque primeiro à seleção efetiva da rota: o vínculo da conversa no Chat
ou o destino explícito da próxima sessão na Home. A seleção global do
operador aparece em seção própria como persistida; o cursor apenas inspeciona.

No Chat, Enter primeiro vincula o projeto à conversa e só depois abre o
mesmo projeto na seleção global. Na Home, a abertura global confirmada é
refletida no destino local. Se uma etapa confirmar e a seguinte falhar, o
painel mostra o resultado parcial e permite reconciliar/repetir somente o
que ainda não foi confirmado.

Atalho: `ctrl+shift+p`

### `/projects-list`

Lista deterministicamente os projetos do registry da instância ativa; não
consulta o modelo nem usa o contexto da sessão como fallback. Não aceita
argumentos ou flags. A resposta preserva summaries e entradas de capsule
ilegível (`projectRoot` e `issue`); a seleção efetiva da sessão continua sob a
precedência da ADR 0007.

### `/project-open`

Abre deterministicamente um projeto por nome, chave ou caminho absoluto, na
interface local do operador. Attach HTTP comum é recusado; o modelo não recebe
uma tool para realizar essa mutação. A resposta separa a confirmação da seleção
persistida do operador da leitura autorizada de Journal. A seleção efetiva de
uma sessão já associada a outra capsule pode continuar diferente.

Exemplo: `/project-open cevap-unesp`

Com uma sessão aberta, a seleção é enviada para o `sessionID` atual com revisão
esperada e request ID idempotente. O histórico permanece na mesma sessão e a
localização efetiva muda somente após confirmação durável. Se a sessão estiver
ocupada, a revisão estiver obsoleta ou a cápsula estiver indisponível, o comando
preserva o texto para retry e mostra o erro; não marca sucesso pelo nome enviado.
Se o placement for confirmado mas a cápsula ficar indisponível, ou o Journal
falhar depois do commit, a TUI informa o resultado parcial sem desfazer a
seleção. Na Home, o comando prepara o destino da próxima sessão e não escreve
a seleção global; essa escrita deliberada ocorre ao confirmar Enter no Navigator.

### `/project-close`

Fecha a seleção efetiva atual. Em uma sessão aberta, grava a seleção durável
explícita (`global`) no mesmo `sessionID`, mantendo histórico e localização
HOME; na Home, apenas limpa o destino da próxima sessão. O comando não aceita
argumentos e não apaga a seleção global persistida do operador. O fechamento
não é reaberto pelo fallback dessa seleção.

### `/project-create`

Cria um projeto novo e configura o brief de P&D de forma interativa, em
conversa com o agente.

### `/projects-clone`

Clona um repositório e o configura como projeto de P&D do Positronic.

### `/project-delete`

Apaga permanentemente o diretório de um projeto e tudo dentro dele.
**Não há como desfazer.** Use com cuidado.

---

## Journal e Memory

### `/journal-navigator`

Abre o Journal. Navegador com a lista de notas e o modo de manutenção.

Atalho: `ctrl+shift+j` — o alias `/journal` também funciona

### `/journal-add`

Pede ao agente que escreva uma nota no Journal. Você escreve o texto, ele
redige a nota no formato certo.

Exemplo: `/journal-add decidi usar Bun 1.4.2 por causa do bug de resolução de .txt`

### `/journal-read`

Lê notas do Journal.

Aceita: `--target name/key/global`, `--text`, `--note`, `--cursor`, `--limit`

Exemplo: `/journal-read --limit 5`

### `/memory-care`

Revisa, de forma conversacional, a manutenção do Journal e da Memory.

### `/memory-navigator`

Abre o navegador de Memory.

Atalho: `ctrl+shift+e`

---

## Objetivos e rotinas

### `/goal-workshop`

Abre a oficina de Goal. Serve para criar ou editar o objetivo da sessão. A oficina mostra o opt-in de continuação e o estado visível, e não dispara revisão ao abrir. Os limites do piloto estão em `positronic/docs/guides/goal-continuation.md`.

Atalho: `ctrl+shift+g`

### `/goal`

Cria ou edita o objetivo da sessão ativa, por conversa.

### `/schedule-workshop`

Abre a oficina de agendamentos.

Atalho: `ctrl+shift+s`

### `/schedule-add`

Cria uma rotina durável: por cron, por intervalo, ou uma única vez.

Exemplo: `/schedule-add todo dia as 9 revisar as metricas`

### `/schedule-list`

Lista as rotinas duráveis e quando cada uma roda em seguida.

Atalho: `/schedule` (alias no servidor)

### `/schedule`

Atalho de digitação para `/schedule-list`. Use se preferir o nome curto.

### `/schedule-pause`

Pausa uma rotina durável.

---

## Operação do agente

### `/agent-harness`

Abre o Agent Harness: identidade global do agente e contexto do projeto.

Atalho: `ctrl+shift+a`

### `/agent-stats`

Abre o painel de leitura Agent Stats. As abas `1 Agent`, `2 MCP` e `3 Projects`
mostram o consumo de memória do agente, as instâncias MCP visíveis e o
inventário de projetos. Nenhuma tecla envia prompt nem troca o projeto da
sessão. `Enter` mede só o projeto selecionado. `Space` pausa a amostragem da aba
Agent ou MCP. `Esc` volta à rota de origem. O pico do kernel e o máximo
amostrado são números diferentes; uma métrica ausente aparece como `—`.
A qualificação instalada deste painel ainda não foi feita.

### `/heartbeat-monitor`

Abre o monitor de heartbeat.

Atalho: `ctrl+shift+h`

### `/heartbeat`

Gerencia o heartbeat global do agente.

### `/skills`

Lista as Skills instaladas. É o equivalente de leitura do
`/skill-workshop`, que abre a oficina de edição.

### `/skill-workshop`

Abre a oficina de Skills, para criar, editar e revisar.

Atalho: `ctrl+shift+k`

### `/skill-list`

Lista as Skills globais e locais instaladas.

### `/skill-show`

Mostra o `SKILL.md` de uma Skill global ou local.

### `/skill-create`

Redige uma nova Skill para revisão. Atalho de conveniência para o
workshop.

### `/skill-edit`

Edita uma Skill local no lugar, ou prepara a atualização de uma global.

### `/skill-delete`

Apaga uma Skill local, ou prepara a remoção de uma global.

---

## Servidores MCP

Os servidores MCP continuam em containers Docker. Sua gestão e disponibilidade
dependem do Engine e da configuração da instância ativa, inclusive no alvo nativo.

### `/mcp-navigator`

Abre o gerenciador de servidores MCP: instalar, remover, ligar e desligar.

Atalho: `ctrl+shift+m`

> Antes eram `/mcp`, `/mcp-catalogs` e `/mcp-profiles`. Os dois últimos
> só abriam a mesma tela. Agora há um comando só. Consulte a
> [ADR 0050](../../positronic/docs/decisions/0050-slash-command-surface.md).

### `/mcps`

Liga e desliga servidores MCP sem sair do chat.

---

## Sessão

Só aparecem quando há uma sessão aberta.

### `/share`

Gera um link público da sessão.

### `/unshare`

Revoga o link público.

### `/rename`

Muda o título da sessão.

### `/fork`

Cria uma nova sessão a partir do ponto atual.

### `/timeline`

Mostra a linha do tempo da sessão.

### `/compact`

Resume a sessão para liberar contexto.

Atalho: `/summarize`

### `/undo`

Desfaz a última alteração de mensagem.

### `/redo`

Refaz o que foi desfeito.

### `/timestamps`

Mostra ou esconde os carimbos de hora nas mensagens.

### `/thinking`

Mostra ou esconde o raciocínio do modelo.

### `/copy`

Copia a última mensagem para a área de transferência.

### `/export`

Exporta a sessão.

---

## Navegação e sessão nova

### `/sessions`

Lista as sessões para trocar.

### `/new`

Começa uma sessão nova.

### `/diff`

Abre o visualizador de diferenças.

---

## Ambiente

### `/agents`

Troca o agente.

### `/models`

Troca o modelo. Digite `/mo` como atalho.

### `/variants`

Troca a variante do modelo, quando o modelo tem variantes.

### `/connect`

Conecta um provedor de modelo.

### `/status`

Mostra o status atual: modelo, projeto, sessão e servidores.

### `/debug`

Mostra informação de debug.

### `/editor`

Abre o editor.

### `/move`

Move a sessão para outro diretório de projeto.

### `/init`

Guia a criação do `AGENTS.md` de um projeto. O agente pergunta o que o
projeto faz e escreve o arquivo com as convenções acordadas.

### `/review`

Revisa alterações de código. Aceita `commit`, `branch` ou `pr`; sem
argumento, revisa o que está por commitar.

---

## Sistema

### `/themes`

Troca o tema.

### `/help`

Ajuda.

### `/exit`

Sai do aplicativo. O atalho `/q` também sai.

---

## Notas

- **A ordem é alfabética**, não por utilidade.
- **Alguns comandos mudam de significado com o contexto.** `/share` só
  existe com sessão aberta; `/workspaces` só aparece com
  `OPENCODE_EXPERIMENTAL_WORKSPACES` ligado.
- **Prompts de servidores MCP não aparecem na lista.** São para o agente
  usar, não para você digitar. Continuam disponíveis para o ACP e a CLI.
- **Um nome pode existir em dois lugares.** Se a TUI e o servidor têm um
  comando com o mesmo nome, o da TUI ganha. É o caso de
  `/projects-navigator`, `/agent-harness` e `/schedule-workshop`.
