# Operação Memory + Dream

Este guia descreve o contrato global aprovado na [ADR 0022](decisions/0022-global-memory-evidence.md)
e validado na [MG6](reports/POSITRONIC_MEMORY_GLOBAL_MG6_2026-10-13.md).
Os contratos gerados estão em [Memory](capabilities/memory.md) e
[Dream](capabilities/dream.md); os testes estão no [TEST-GUIDE](../../TEST-GUIDE.md#memory-navigator).

## Storage e configuração

Há um único grafo lógico em `$POSITRONIC_HOME/memory`, escolhido pelo servidor.
O HOME e o backend são capturados no startup. Graphify é o padrão; SQLite é
uma opção explícita. Não há failover, migração automática entre backends nem
importação dos grafos/checkpoints experimentais por projeto. Uma leitura sem
storage publicado não cria arquivos. Artifacts incompatíveis bloqueiam a
inicialização e permanecem intactos para análise explícita.

A configuração autoritativa é o `opencode.json` global do servidor/HOME; a
configuração por projeto não troca o backend. Mudanças de configuração exigem
reiniciar o processo. Dream e recall começam desligados; suas opções incluem
limites de idade, sessões, duração, análise, nós e caracteres. Consulte
`positronic memory status` para o backend, diagnóstico e estado efetivos.

## Proveniência, fontes e Dream

Projeto, sessão e global identificam a origem da evidência, não locais de
storage. O servidor resolve a proveniência e autorização. Cada suporte mantém
sua evidência e revisão; conteúdos compartilhados são projetados somente a
partir de suportes autorizados. Filtros de projeto reduzem leituras autorizadas
e não alteram a autoridade nem o alvo global das mutações.

Dream coleta sessões registradas e autorizadas, respeitando idade, atividade,
watermark, fairness e budgets configurados. Não lê nem importa checkpoints
Dream antigos por projeto. Propostas seguem pelo Skill Workshop; o conteúdo
consolidado continua sendo evidência não confiável. Recall lexical é opt-in,
limitado e falha de modo aberto, omitindo referências quando indisponível.

## CLI

```bash
positronic memory status
positronic memory query --text 'deploy' --project-key PROJECT_KEY
positronic memory get NODE_ID
positronic memory traverse NODE_ID --depth 1
positronic memory upsert deploy-checklist --origin-scope project \
  --file checklist.txt --if-absent
positronic dream status
positronic dream enable --target global --expected-revision SETTINGS_REVISION
positronic dream runs
positronic dream suggestions
```

CLI/HTTP leem o mesmo storage do HOME servidor, mesmo quando o cwd muda. A
chave de projeto em uma consulta é apenas filtro de leitura autorizado.
`memory upsert` cria suporte manual no grafo global; `--origin-scope` registra
se a evidência vem de uma origem de projeto ou global. Origem global exige
`--i-understand-this-is-global` e pedido explícito. Revisões são opacas; copie
o token retornado para `--expected-revision`. Use `--if-absent` ao criar, ou
releia a evidência e forneça a revisão esperada ao editar.

Delete/recreate são mutações globais, mesmo quando a tela está filtrada.
Exigem Policy/grant administrativo, revisão e as frases exatas
`DELETE GLOBAL MEMORY` ou `RECREATE GLOBAL MEMORY`. Não use essas operações
para resolver uma leitura vazia ou limitada.

## Memory Navigator

`/memory-navigator` é a entrada humana para Memory e Dream; `Ctrl+Shift+E`
também abre a tela. O Navigator lê status e grafo do servidor autenticado.
Pode abrir sem projeto local; `p` filtra origens autorizadas e `/` busca. O
overview mostra até 15 nós/20 relações e separa cobertura autorizada, total
filtrado e subgrafo visível. Abrir a tela não inicializa storage nem dispara
LLM.

A tela abre em List. `j/k` ou setas selecionam; `v` alterna List/Graph, com
o grafo centrado no item selecionado. Terminais estreitos ou baixos apresentam
as relações em texto. Enter/Tab abre inspeção; Tab alterna Content, Sources e
Technical. Content mostra o conteúdo e relações por nomes; Sources apresenta
contribuições como citações; Technical reúne IDs, revisões e metadados.
Esc volta à navegação antes de fechar a rota. ↑↓ e PgUp/PgDn rolam a inspeção.

`i` abre cobertura, datas, backend e limites; `?` abre ajuda organizada.
`x` limpa busca e filtro de origem. O rodapé mostra ações conforme a tela e
o tamanho do terminal. Ausência de memória, grafo vazio e filtro sem resultados
recebem mensagens e ações próprias.

`c` cria, `u` atualiza, `d` exclui e `r` recria o grafo inteiro; `Space`
altera a preferência Dream global com CAS. A tela mostra fontes e orçamento
antes do trabalho. Confirmações de delete/recreate permanecem globais,
independentemente do filtro. Polling e refresh preservam uma única requisição
pendente por tipo e descartam respostas atrasadas ao fechar a tela.
As confirmações mostram duração legível e limites por análise; PgUp/PgDn
rola a revisão em terminais pequenos. Fingerprints continuam no protocolo,
sem ocupar o texto da confirmação. As frases de confirmação global são as
mesmas descritas acima.

## Recuperação e limites

Operações e publicações são duráveis, idempotentes e protegidas por CAS e lock.
Falhas após análise reutilizam o plano persistido sem duplicar efeitos. Locks
remotos ou de proprietário não verificável permanecem bloqueados; idade do
arquivo não prova abandono. Se a resposta indicar `auditFailed`, confira a
revisão salva antes de tentar novamente.

O corte preserva grafos locais antigos e outros dados; não garante rollback por
checkout de uma versão antiga. O contrato foi validado em Graphify e SQLite,
incluindo clientes HTTP locais autenticados e restart do processo. Docker com
volume persistente fica para depois da primeira versão estável do agente.
