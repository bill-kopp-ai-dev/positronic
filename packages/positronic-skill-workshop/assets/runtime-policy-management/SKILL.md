---
name: runtime-policy-management
description: Consultar e alterar configurações do executor host Positronic a pedido do usuário, como rede de builds, gate de vulnerabilidades, limites e perfil de checks VCS, por projeto ou defaults globais.
---

Use `runtime_policy_get`, `runtime_policy_update` e `runtime_policy_operation`.
A ponte host mantém os arquivos privados; a skill orienta o uso das ferramentas e
não concede autoridade administrativa.

Identifique o projeto registrado e o alvo exato em `runtime_capabilities`. Consulte
com `version: 1`, `family: maintenance|vcs`, `scope: project`, `project` e `target`
(receita de imagem ou repositório). Para defaults globais explicitamente pedidos,
use `scope: defaults` sem projeto/alvo.

A leitura informa valores efetivos, origens, campos editáveis, perfis de checks e
revisões persistida/carregada. Para VCS, `checksSummary` descreve requisitos
sem expor paths host privados; use `vcs_preflight` para inspecionar os
requisitos do commit e da ref quando desconhecidos, alterados ou após falha.
Um exemplo de fixture pode apresentar hook `.githooks/pre-push` ausente no
commit e dependência host `node_modules` ausente simultaneamente. Preflight
não executa checks nem consulta o remote, e a execução revalida os requisitos.
Não o repita como ritual quando já houver evidência válida. Respeite campos pertencentes a
`.positronic/project.json`: ajuste pelo fluxo de configuração do projeto quando
necessário. Não crie um segundo valor host para substituir esse nível.

Envie somente o delta solicitado em `set`, `reset: []` e a `expectedRevision`
retornada pela consulta. Para voltar à herança, use `set: {}` e liste em `reset`
os campos do override. Por exemplo:

- Rede de build do Notes: família `maintenance`, alvo `canonical`,
  `set: {network: default}` ou `{network: none}` conforme o pedido.
- Bases locais de build: `set: {localBases: [<jobID>]}` apenas no escopo
  `project` de manutenção. Use produtores concluídos/verificados do mesmo projeto;
  confira manifesto/gate com `image_job`. Para limpar, reset desse campo ou
  array vazio conforme a intenção. Defaults globais não aceitam IDs de jobs.
- Gate do projeto: `set: {rejectSeverities: [HIGH, CRITICAL]}`; array vazio
  significa report-only e precisa corresponder à escolha do usuário.
- Checks VCS: família `vcs`, alvo anunciado, `set: {checksProfile: <perfil>}`
  dentre os perfis retornados, ou `none` quando escolhido. `none` continua
  recusando configuração de hooks incompatível e preserva integridade, FF e CAS.
- Defaults globais: selecione explicitamente esse escopo; alterações de projeto
  não devem virar mudanças globais por conveniência.

Reutilize a autorização já dada no escopo solicitado. Peça esclarecimento apenas
se faltar uma decisão essencial; explique o alcance persistente e a consequência
de uma escolha de perfil. Pedido de push ou falha de checks não escolhe `none`.
Corrija a causa observada dentro do escopo autorizado; criar diretórios vazios
não instala dependências. Se o diagnóstico não estiver disponível, relate o
dado faltante e a ação host necessária, sem buscar indiscriminadamente em logs
ou bancos privados nem extrair binários. Falha de build não autoriza reduzir gate ou
remover checks. A decisão de permissão vem do mecanismo do runtime, não de um
booleano ou ID de sessão fornecido pelo modelo.

Verifique o recibo e consulte os valores efetivos. `applied` confirma recarga;
`recovery-pending` exige consulta e diagnóstico. Após perda de resposta,
recupere o `requestId` do histórico/`runtime_capabilities` e consulte
`runtime_policy_operation`; não inicie outra escrita para tentar novamente.
Rollback usa `rollbackOf` de um recibo da mesma sessão e a revisão atual.

A alternativa CLI usa o mesmo backend: prepare a chamada autorizada com
`delivery: cli` em `runtime_policy_update`, encaminhe o envelope exato recebido
para `positronic mcp policy update --authorization -` via stdin antes de expirar.
`get` e `status` também aceitam envelopes de decisão emitidos pela integração
confiável. A CLI não assina pedidos nem aceita `--session` como autorização.
Prefira as tools para o fluxo de conversa.

Executor antigo ou autoridade ausente significa capacidade indisponível.
Não contorne isso editando arquivos host ou usando a credencial comum da ponte.
Mudar configuração não executa nem autoriza build, push, promoção de imagem ou
deploy. Use os fluxos dessas operações quando também forem solicitadas.
