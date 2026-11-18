# Issue 0031 — Publicação de código pelo executor host

| Campo | Valor |
| --- | --- |
| Issue | [0031 — agente OCI não consegue publicar código](../../issues/closed/0031-agent-cannot-publish-to-remote-vcs.md) |
| Estado | **Concluído — C1–C9 atendidos; issue 0031 resolvida e implantação OCI verificada** |
| Owner e único decisor | Bill Kopp |
| Atualizado em | 2026-11-06 |
| Base analisada | `535cdc74e79ff307ffa5d6e5683c64f8bf92d6a2`, checkout inicialmente limpo |
| Autorização | Bill solicitou executar este plano em 2026-11-06 e confirmou SSH GitHub já configurado no host. Implementação, testes e preparação operacional autorizados uma vez; decisão D1 foi apresentada separadamente por alterar a proibição literal da issue |
| Registro técnico principal | Este documento; registrar aqui a execução futura e suas evidências |

## 1. Resultado pretendido e recomendação

Permitir que o agente OCI publique commits existentes em repositório e branch
explicitamente permitidos, por uma operação tipada do executor host. As
credenciais permanecem no host; o agente recebe diagnóstico e recibo que ligam
os OIDs locais à atualização remota. Nenhum shell, caminho, URL ou argv de
transporte é fornecido pelo cliente.

**Recomendação:** adotar o caminho 1 da issue, estendendo a ponte privada da
[ADR 0054](../../decisions/0054-oci-mcp-executor.md). Instalar SSH no container
resolveria apenas uma camada; montar chaves ampliaria o acesso a credenciais.
Um broker de tokens introduziria uma infraestrutura que esta correção não
precisa. A adoção da proposta fica para a autorização de execução do plano,
sem exigir novas aprovações para cada pacote ou teste já abrangido.

Este é um incremento operacional da instalação OCI existente, relacionado à
F5.0, sem encerrar distribuição geral ou F6.0. A issue 0030 trata de smoke de
imagens e pode avançar independentemente. Não vincular publicação Git a uma
receita Docker, servidor MCP ou existência de imagem construída.

## 2. Diagnóstico e base verificada

A evidência da issue demonstra ausência de transporte SSH e de credencial no
container. Rede e integridade local funcionaram no diagnóstico original. O
push posterior pelo operador reforça que o bloqueio era o canal OCI→remoto;
não comprova disponibilidade atual de uma credencial em um serviço systemd.
Os SHAs e contagens de ahead/behind daquele momento são históricos. Esta
análise não repetiu comandos remotos nem inspecionou secrets da instalação.

| Evidência no checkout | Consequência para a solução |
| --- | --- |
| `packages/positronic-mcp-docker/src/executor.ts`: socket autenticado, dispatcher tipado, `capabilities`, operações de manutenção; nenhuma operação Git | Reutilizar autenticação e transporte, acrescentando um domínio VCS separado |
| `packages/positronic-mcp-docker/src/maintenance.ts`: policy privada, receitas, jobs e identidade projeto/receita/sessão/requestId | Reutilizar padrões de validação e persistência; recibos atuais são mutáveis durante o job, não satisfazem sozinhos o recibo final imutável |
| `Policy` atual contém somente `stateDirectory` e `recipes`, rejeitando campos extras | Um campo `publishes` não funciona hoje; definir compatibilidade explicitamente, sem exigir receitas de imagem para Git |
| Snapshot de manutenção desativa hooks/fsmonitor e evita status/diff por filtros executáveis | Git sobre checkout gravável pelo OCI também é uma fronteira de execução no host |
| `packages/opencode/src/cli/cmd/positronic-mcp-docker.ts` e `packages/positronic-mcp-docker/src/bridge.ts` | Há caminho CLI→ponte existente; não é necessário um novo servidor ou endpoint HttpApi |
| `.githooks/pre-push` executa Bun e o wrapper de typecheck do projeto | Preservar os checks existentes sem executar código gravável pelo agente num processo com credenciais do host |
| `packages/positronic-global-agent/src/service.ts` registra identidade/harness; gerador de capabilities já conhece `mcp-docker/src/service.ts` | Não inserir uma capability VCS fictícia no Global Agent apenas para gerar documentação |

Referências locais: [manutenção 0026–0028](./POSITRONIC_ISSUES_0026_0028_REMEDIATION_PLAN.md),
[migração OCI](../../../../docs/plans/2026-11-04-native-to-docker-migration-plan.md),
[contrato Docker](../../guides/docker-runtime.md) e [instruções Positronic](../../../AGENTS.md).

### Correções em relação ao rascunho anterior

- `ls-remote` seguido de `push` comum não demonstra comparação atômica com a
  ref esperada pelo pedido; um escritor pode atuar entre as chamadas.
- `origin/main` local pode estar desatualizado. Status deve observar a ref
  remota autorizada e indicar timestamp, indisponibilidade ou resultado incerto.
- Expiração/revogação de credencial e branch protection não são sempre
  recuperáveis autonomamente. Expor a ação necessária sem prometer renovação
  automática ou contornar a política do provedor.
- Publicar um OID imutável não exige worktree limpo: arquivos dirty não entram
  no push. Informar a distinção e nunca commitar, resetar ou limpar implicitamente.
- Rollback de publicação não deve usar `reset --hard` e force push. Corrigir
  conteúdo por novo commit de revert, dentro do escopo autorizado.
- Testes devem rodar dos diretórios dos pacotes. A qualificação externa usa
  branch de teste, não `main`.

## 3. Contrato proposto

### 3.1 Policy e identidade do repositório

Criar policy VCS privada e opcional, carregada pelo executor host, independente
estruturalmente da policy de manutenção. Proposta de variável:
`POSITRONIC_EXECUTOR_VCS_POLICY_FILE`. Sem arquivo, operações VCS indisponíveis;
as operações MCP e de imagens conservam seu comportamento.

A policy contém `stateDirectory` e repositórios identificados por ID estável:
`project`, `repository`, `hostRoot`, URL canônica do destino, refs completas
permitidas, transporte e referência host ao perfil de autenticação, além dos
limites de tempo, objetos/bytes, concorrência e retenção. Referências de
credenciais nunca aparecem em capabilities ou recibos públicos. `main` só é
permitida quando configurada explicitamente; não há wildcard ou grant implícito.

O host ancora paths por realpath, ownership e permissões; policy, estado e
área de transporte ficam fora dos binds acessíveis ao agente. Recusar symlinks
ou metadados Git que escapem do root aprovado, incluindo gitdir/commondir e
alternates não autorizados. Suporte a linked worktrees precisa de validação
explícita; não seguir seus apontadores automaticamente. `origin` é apenas um
rótulo de exibição: `pushurl`, `insteadOf`, configuração local ou alterações
em `.git/config` não podem substituir o destino definido pelo host.

### 3.2 Pedido e superfícies

Envelope estrito proposto para `vcs-publish`:

```text
version, project, repository, ref (refs/heads/...),
expectedRemoteOid, targetOid, sessionID, requestId
```

Somente OIDs completos do formato do repositório, sem resolver `HEAD` de novo
após admissão. Rejeitar campos extras, paths, URLs, opções, tags, exclusão e
criação de refs nesta primeira versão. As branches de teste serão criadas
previamente no preparo autorizado. O host verifica existência do commit e
ancestralidade `expectedRemoteOid → targetOid` sobre objetos congelados.

`sessionID` é origem declarada, não autenticação nem autorização. O ator
comprovado é a identidade da ponte/implantação, associada ao UID host; o
recibo mantém separados esses dois conceitos. A policy limita a autoridade
da ponte e a permissão de shell da sessão continua sendo aplicada no agente.

CLI proposto, integrado ao grupo `positronic mcp` existente:

```text
positronic mcp vcs capabilities
positronic mcp vcs status --project <id> --repository <id> --branch <branch>
positronic mcp vcs publish --project <id> --repository <id> --branch <branch> \
  --expected-remote <oid> --commit <oid> --session <id> --request-id <id> [--dry-run]
positronic mcp vcs status --job <id>
```

`status` remoto retorna OIDs observados e ahead/behind quando ambos os grafos
estão disponíveis; caso contrário, indica a limitação, sem inventar zero.
`--dry-run` valida policy, objetos e acesso remoto, mas não reserva a ref nem
garante sucesso futuro. Não cria admissão de publicação nem altera refs remotas.
A consulta remota pode atualizar apenas o cache privado host.

### 3.3 Concorrência: resolver antes do executor de produção

O contrato exige **fast-forward e comparação atômica da ref esperada**.
Um lock host serializa pedidos locais, mas não controla outros escritores.
Mesmo que o remoto avance para um ancestral de `targetOid`, o pedido antigo
precisa falhar com `remote-ref-changed`.

A documentação de [git push](https://git-scm.com/docs/git-push) oferece lease
com OID esperado explícito. Ela também permite atualizações não fast-forward;
portanto, lease sozinho não satisfaz o contrato. A proposta prática é estudar
lease exato **somado a ancestralidade obrigatória sobre objetos privados
congelados**, sem opção de force para o cliente e sem possibilidade de
reescrita. Porém, isso usa uma flag chamada `--force-with-lease`, conflitante
com a proibição literal de “force de qualquer tipo” da issue.

**D1 aprovada por Bill em 2026-11-06:** após a recomendação técnica, Bill
solicitou seguir com ela e executar as ações necessárias para concluir o plano
e fechar a issue. Permitir `--force-with-lease=<ref>:<OID esperado>` interno
exclusivamente como CAS, com ancestralidade fast-forward obrigatória sobre
objetos privados e sem force na API. Reescrita de histórico permanece proibida.
Essa decisão autoriza a qualificação local/real e implantação previstas neste
plano, sem nova aprovação por pacote ou push dentro do grant de teste.

A saída de P0 deve incluir a primitiva escolhida e um teste com outro escritor
entre observação e atualização. Sem essa prova, C6 permanece não atendido.

### 3.4 Isolar objetos e transporte com credenciais

Separar duas atividades: validar/congelar objetos locais sem credenciais e
publicar a partir de um repositório bare privado do host. Não executar `git
push` diretamente sobre o checkout gravável pelo OCI com o ambiente do
operador. Copiar apenas objetos necessários, conferir integridade e guardar
refs privadas por pedido para evitar GC durante a operação. Recusar fonte
incompleta e limitar tamanho/tempo. Não copiar configurações, hooks, templates,
alternates ou helpers do checkout para a área privada.

O processo de transporte usa executáveis fixos, ambiente mínimo e configuração
host confiável. SSH deve ser não interativo, com verificação de host key e
sem forwarding de agente para o container; HTTPS só com helper host aprovado.
Nenhum prompt interativo, token em URL/argv ou fallback para autenticação no OCI.
A configuração Git permite selecionar executáveis, inclusive
[core.sshCommand](https://git-scm.com/docs/git-config#Documentation/git-config.txt-coresshCommand);
validar apenas o schema do pedido não elimina essa via de execução.

Preservar os hooks e checks do projeto. Em P0 definir como executar o
`pre-push` existente no ambiente sem secrets, vinculando resultado ao
`targetOid`, e como a etapa de transporte exige essa evidência. Não usar
`--no-verify` como atalho nem aceitar um booleano “checks passaram” do cliente.
Reusar resultados válidos para os mesmos artefatos/ambiente. O processo com
credenciais não executa scripts provenientes do checkout. Se o projeto exigir
hook dependente de credencial, essa compatibilidade precisa de desenho explícito.

### 3.5 Persistência, auditoria e resultado incerto

Identidade durável: `(project, repository, sessionID, requestId)`. A admissão
persiste payload canônico e hash da policy antes da escrita remota. Retry
exato retorna o mesmo trabalho; mesma identidade com outro payload produz
`request-conflict`. Serializar por repositório/ref, inclusive entre processos
host, e revalidar policy vigente antes do efeito. Alteração de grant não pode
reativar automaticamente um trabalho admitido sob policy anterior.

Estados mínimos: `admitted → validating → publishing → succeeded/failed/uncertain`.
Persistir intenção antes do push. Timeout, perda de resposta ou restart após
o envio não significam falha remota. Consultar status/reconciliar antes de
qualquer novo efeito; não reenviar automaticamente um push incerto.

O recibo terminal é criado atomicamente uma única vez, fora dos mounts OCI,
com ID/hash, projeto/repositório/ref, expected OID, target OID, OIDs observados,
lista de commits (ou manifesto paginado com hash), identidade do ator,
sessão declarada, policy hash, timestamps e resultado do transporte. Imutável
significa não sobrescrito pela aplicação, não proteção contra root/owner host;
não introduzir assinatura criptográfica sem contrato de distribuição.

Remote já em `targetOid` sem recibo prévio significa **estado já satisfeito**,
não prova de que este pedido publicou. Se o push respondeu sucesso e outro
escritor avançou depois, registrar a observação posterior separadamente.
Reconciliação de um resultado incerto gera evento/artefato adicional ligado
ao original; não inventar atribuição do push com base apenas no OID atual.

O log privado host é a fonte canônica. Espelhar um resumo por ID/hash na
trilha `logs/audit.jsonl` do gestor com o mecanismo existente, prevendo falha
e deduplicação desse espelho. Perder o espelho não pode causar novo push.
Guardar somente metadados necessários; limitar saídas e não expor stderr,
mensagens arbitrárias de hooks remotos ou subjects de commit por padrão.
Ao atingir limite de retenção, recusar novas admissões ou arquivar explicitamente;
não apagar a identidade de retries válidos silenciosamente.

### 3.6 Diagnósticos e recuperação

| Código proposto | Ação esperada |
| --- | --- |
| `unknown-repository`, `policy-denied` | Corrigir identificadores/grant; sem fallback para URL livre |
| `remote-ref-changed` | Observar remoto e formar novo pedido após reconciliar commits |
| `non-fast-forward` | Reconciliar histórico no fluxo normal de desenvolvimento; nunca forçar |
| `request-conflict` | Reutilizar payload original ou uma nova identidade para outra intenção |
| `authentication-failed` | Informar que o perfil host precisa de reparo; não inferir expiração só por exit code |
| `credential-expired` | Emitir somente quando houver evidência específica; requer renovação host se não houver mecanismo existente |
| `remote-rejected` | Explicar proteção/permissão quando identificável; não contornar regras remotas |
| `transport-unavailable`, `timeout`, `result-uncertain` | Consultar estado durável e remoto; retry só conforme o estado confirmado |
| `source-invalid`, `checks-failed`, `capacity` | Corrigir fonte/checks ou aguardar capacidade; sem alteração remota |

## 4. Etapas de execução e entregáveis

| Etapa | Trabalho | Saída verificável |
| --- | --- | --- |
| P0 — fechar contrato | Resolver D1 e a execução dos checks sem secrets; validar compatibilidade de credenciais com serviço não interativo quando autorizado; escolher primitiva CAS com prova de corrida | Decisões registradas aqui, revisão da ADR 0054; nenhuma concessão implícita |
| P1 — policy e protocolo | Criar módulo VCS no pacote existente, loader privado, schemas estritos, capabilities resumidas, cliente bridge e erros tipados no dispatcher | Instalações antigas continuam sem VCS; requests inválidos recusados antes de efeitos |
| P2 — operação host | Congelar objetos, checks vinculados ao OID, isolamento do transporte, ancestralidade, CAS, locks, limites e journal de intenção | Publicação FF comprovada no bare local; divergência e concorrência recusadas |
| P3 — recibo e CLI | Implementar idempotência/reconciliação, auditoria, status, dry-run e comandos propostos | Agente distingue sucesso, no-op e incerteza; retry exato conserva identidade |
| P4 — regressões e documentação | Cobrir testes abaixo; atualizar ADR, contrato OCI, instruções de uso e fonte do gerador de capabilities | Checks do delta passam; catálogo de fontes incorporadas atualizado se aplicável |
| P5 — qualificar e implantar | Quando autorizado, preparar branch real, verificar baseline, instalar candidato OCI e executor compatível, executar pelo agente e reler remoto | Evidência real e rollback da instalação; issue fechada só após os critérios |

Arquivos previstos: `packages/positronic-mcp-docker/src/vcs.ts` (novo),
`executor.ts`, `bridge.ts`, `service.ts`, testes do mesmo pacote,
`packages/opencode/src/cli/cmd/positronic-mcp-docker.ts`, documentação OCI e
ADR 0054. Confirmar integração com a interface do serviço antes de nomear a
capability; preferir o domínio existente `experimental.positronic.mcp.*` se a
API ficar nesse pacote. Não criar namespace `agent.vcs` sem produtor real.
Atualizar `scripts/generate-capabilities-docs.ts` e gerar os documentos;
nunca editar `docs/capabilities/` manualmente.

Alterações em fontes incorporadas seguem `positronic/scripts/positronic-fork.py`,
regeneração do catálogo e ADR na família pertinente. Preservar uma identidade
Effect/lock domain e os limites Schema/Core/Protocol/Server. Esta solução
via CLI/ponte não requer mudar HttpApi; caso isso mude, gerar o Client pelo
comando prescrito em vez de editar código gerado.

## 5. Validação proporcional

### Testes automatizados com Git real e remotos bare temporários

- Policy ausente/antiga; campos extras; repo/ref não permitidos; opções,
  URLs e paths injetados; symlinks, gitdir externo e source inválida.
- Primeiro FF em branch existente: remoto e recibo apontam ao OID solicitado;
  worktree dirty não é incluída nem alterada. Nenhuma outra ref muda.
- Remoto divergente e rollback de histórico recusados, inclusive quando a
  primitiva CAS conseguiria tecnicamente fazê-los.
- Escritor concorrente antes da negociação e durante o push: ref alterada
  causa conflito, inclusive quando continua ancestral do target. Lock local
  não substitui essa prova.
- Retry após sucesso/restart; payload conflitante; remoto já em target por
  outro ator; falha entre admissão/push/recibo/auditoria e resposta perdida.
- Configuração maliciosa de hooks, helper, SSH, URL rewrite e remote helper:
  usar sentinela inofensiva para provar que código do checkout não executa
  no contexto com credenciais. Preservar a execução dos checks requeridos
  no contexto sem secrets e provar que falha nesses checks impede publicar.
- Limites de bytes/commits, timeout, lock entre processos, policy revogada,
  ausência de ferramentas/credencial e saída remota contendo secret sintético.
- Dry-run sem escrita remota/admissão; status observa remoto atualizado;
  falha de auditoria não repete push; recibo final não é sobrescrito.
- Regressões de autenticação/protocolo da ponte e manutenção MCP existente.

Comandos a ajustar aos testes adicionados, sempre a partir dos pacotes:

```sh
cd /home/bill/Projects/alternative-positronic/packages/positronic-mcp-docker
bun test test/vcs.test.ts test/executor.test.ts test/maintenance.test.ts
bun typecheck
```

Do diretório `packages/opencode`, executar os testes pertinentes de parsing/
roteamento CLI que forem adicionados e `bun typecheck`. Da raiz, somente os
checks de documentação/arquitetura e o script de catálogo pertinentes:

```sh
bun run docs:capabilities
bun run docs:capabilities:check
python3 positronic/scripts/positronic-fork.py catalog
python3 positronic/scripts/positronic-fork.py verify
bun run check:arch
```

Os comandos acima descrevem a validação de implementação; resultados efetivos
ficam no registro de execução abaixo.

### Qualificação real, somente no escopo operacional autorizado

1. Reler serviços, imagem/digest, configuração e sessões ativas. Preservar
   HOME/projetos, grants, credenciais e os seis MCPs da baseline; não aplicar
   o procedimento de instalação nativa à implantação Docker atual.
2. Preparar uma branch de teste existente em repositório explicitamente
   permitido, a partir de baseline conhecida. Criar commit inofensivo e
   registrar OIDs/checks. Não usar `main` para o smoke.
3. Pelo agente OCI, consultar capabilities/status, executar dry-run e publicar
   o OID exato. Conferir remotamente a ref, recibo e vínculo de auditoria.
4. Repetir o mesmo pedido, exercitar rejeição de branch não permitida e uma
   corrida controlada; não escrever fora do grant. Relançar o cliente/TUI
   quando necessário para usar a nova imagem.
5. Registrar candidato e executor usados, resultados e limites neste plano.
   Limpeza da branch remota usa o preparo operacional autorizado, fora da
   API de publicação, que não oferece exclusão de refs.

## 6. Critérios de conclusão

- [x] C1 — Agente OCI publica commits existentes por operação tipada host,
      sem intervenção por push dentro do grant já configurado.
- [x] C2 — Credenciais e execução de código do projeto ficam separadas;
      nenhum secret atravessa mounts, protocolo, recibos ou logs públicos.
- [x] C3 — Destino/ref vêm da policy; nenhuma entrada livre de shell/argv,
      force/reescrita, tag, exclusão ou criação de ref pelo cliente.
- [x] C4 — Recibo terminal imutável liga intenção, faixa de commits, ator,
      policy, OIDs e timestamps; espelho de auditoria é reconciliável.
- [x] C5 — Retry exato é idempotente e falhas têm recuperação específica;
      manutenção humana de credenciais é declarada quando indispensável.
- [x] C6 — CAS é comprovado contra escritor externo; FF e proibição de
      reescrita permanecem obrigatórios. D1 resolvida sem ambiguidade.
- [x] C7 — Crash/resposta perdida não geram push automático nem atribuição
      falsa; estado já satisfeito e resultado incerto são explícitos.
- [x] C8 — Status/dry-run refletem observação real, limites e defasagem;
      checks existentes continuam exigidos para o OID publicado.
- [x] C9 — ADR 0054, capabilities geradas, catálogo e instruções refletem a
      implementação; testes locais passam e smoke real em branch de teste
      é registrado antes de fechar a issue.

Os nove critérios da issue estão cobertos por C1 (autonomia), C2 (secrets),
C3 (policy), C4 (recibo/auditoria), C5 (diagnóstico), C6–C7 (concorrência e
idempotência) e C9 (ADR e aceites local/real). D1 e a limitação de renovação
de credenciais exigem conciliar a redação da issue durante a implementação.

## 7. Desativação e recuperação

Desabilitar o grant VCS impede novas admissões e novos efeitos ainda não
iniciados. Um push em voo pode já ter sido aceito; consultar/reconciliar
antes de declarar desativação concluída. Preservar recibos, identidades,
objetos de trabalhos incertos e os demais serviços MCP.

Reverter a instalação usa os artefatos/configurações anteriores preservados,
com versões compatíveis de executor e cliente. Retirar o novo loader da
configuração do serviço ao voltar para executor antigo; não deixar variável
ignorada aparentando aplicar grants. Não apagar credenciais nem migrar HOME.

Uma publicação concluída não é desfeita por rollback do software. Para corrigir
conteúdo, preparar um commit de revert e publicar por FF quando autorizado.
Não resetar a worktree do operador ou reescrever a ref remota.

## 8. Registro desta análise

| Data | Registro |
| --- | --- |
| 2026-11-06 | Rascunho preexistente revisado após solicitação de Bill. Analisados issue, instruções, plano 0026–0028, migração OCI, ADR 0054, executor, manutenção, ponte, CLI, hooks e gerador de capabilities. Consultada documentação oficial Git sobre lease, configuração e protocolo de push. Nenhum comando remoto Git, teste de runtime, implementação ou publicação executado. |

## 9. Execução autorizada — 2026-11-06

Bill autorizou executar o plano e informou o acesso GitHub via SSH já existente.
Nenhuma chave foi criada, copiada para OCI ou exposta em logs. Leitura real com
`git ls-remote` em ambiente mínimo, `ssh -F /dev/null`, BatchMode,
StrictHostKeyChecking e a identidade existente confirmou `origin/main` no
OID da base analisada. O serviço não precisa de configuração SSH interativa.

### P0 — contrato e limites da implementação

- **D1 continua pendente:** foi apresentada a pergunta para autorizar lease
  interno exclusivamente como CAS com ancestralidade FF obrigatória.
  Implementação da primitiva preparada; nenhuma publicação por ela nem teste
  que a execute ocorreu enquanto a resposta está pendente.
- Hooks rodam no host com bubblewrap (`/usr/bin/bwrap`), namespaces de usuário,
  PID e rede isolados, capabilities removidas, novo HOME e ambiente mínimo.
  Monta-se somente `/usr` para ferramentas/bibliotecas, Bun explicitamente
  configurado, snapshot do commit e diretórios `node_modules` declarados,
  estes somente para leitura, com descritores ancorados e `--ro-bind-fd`
  para impedir troca por symlink entre validação e montagem. O hash do hook
  é capturado antes da execução; não se lê seu path após código não confiável.
  Não se monta HOME pessoal, SSH, socket da ponte,
  Engine ou diretórios privados de transporte. Saída arbitrária é limitada e
  descartada do protocolo público. O hook recebe os OIDs exatos via stdin.
- Projetos sem hook podem ter `checks.type=none`, concessão host explícita.
  Nesse caso a validação recusa `pre-push` presente, `core.hooksPath` ou
  includes no config local; não desativa hooks existentes silenciosamente.
- Transporte inicial: SSH GitHub usando key/known_hosts host e, opcionalmente,
  socket do agente SSH referenciado na policy; local bare para fixtures.
  HTTPS não foi implementado. Worktrees externos, shallow e alternates são
  recusados. Status informa OID remoto e timestamp com grafo indisponível;
  não calcula ahead/behind a partir de refs locais potencialmente antigas.
- Staging copia somente arquivos regulares da base de objetos, sob quotas,
  ignorando metadados auxiliares e temporários reconhecidos. Git fsck e
  ancestralidade usam essa cópia sem configs/refs substitutas do checkout.
  Apenas o pack alcançável pelo target segue para transporte e checks
  independentes. Limites também conferem tamanho expandido da árvore.
- Há um único owner VCS por stateDirectory com flock e um trabalho mutante
  por vez. Cada operação remota toma flock por destino/ref; o kernel libera
  locks de processos mortos. Comandos têm prazo e saída limitados. Recibos
  têm limite de retenção sem descarte automático de identidades.
  Recibos comportam até 10.000 commits e até 64 observações por job.
- Reinício finaliza admissão/validação interrompida como falha e intenção de
  publicação como incerta, sem reenviar. Recibo final é instalado por hardlink
  create-if-absent e fsync; status nunca publica terminal antes desse arquivo.
  Reconciliação adiciona observação, preserva recibo e não atribui autoria
  pelo OID atual. Novo efeito na mesma ref exige observação de tip diferente
  do expected original de cada job incerto e usa esse novo OID. Remoto ainda
  igual ao expected mantém bloqueio para investigação; não autoriza resend. Espelho no audit.jsonl usa ID/hash para deduplicação em
  eventual crash entre append e marcador; não oferece exactly-once no log.

### P1–P4 — implementação e validação parcial

Implementados módulos VCS/schema/cliente no pacote MCP, policy opcional
`POSITRONIC_EXECUTOR_VCS_POLICY_FILE`, integração do executor, CLI
`positronic mcp vcs`, fachada Effect e capability no domínio MCP existente.
CLI não recebe URL, path, SSH argv, force, criação ou exclusão de ref.
Nenhuma alteração de HttpApi ou dependência runtime foi necessária.

Testes reais, sem mocks do Git, cobrem policy, source config maliciosa,
isolamento, dirty worktree, dry-run, source inválida, quotas, grants revogados,
recuperação sem replay e reconciliação imutável. Testes CLI exercitam a ponte
Unix autenticada e rejeitam opções de transporte fornecidas pelo cliente.
Foram executados:

| Verificação | Resultado |
| --- | --- |
| VCS com Git real, sem invocar lease | 10 testes passaram, 3 testes de publicação/CAS deliberadamente não executados enquanto D1 está pendente |
| Executor + manutenção existentes | 6 testes passaram; incluem autenticação, VCS ausente, recovery de socket, snapshots e manutenção |
| CLI VCS + snapshots de help | 2 testes passaram; o snapshot muda somente as duas linhas do novo comando `mcp vcs` |
| Typecheck | `bun typecheck` passou nos pacotes MCP e OpenCode |
| Documentação e catálogo | `docs:capabilities:check`, `positronic-fork.py verify`, `check:arch`, links adicionados e `git diff --check` passaram; novos fontes adicionados ao índice para a verificação auditada, sem commit |
| Bun OCI 1.3.14 | Os mesmos 10 testes VCS sem lease passaram fora do sandbox do Codex; dentro dele essa versão recebe EPERM ao escrever nos pipes. Nenhum teste externo usa GitHub ou push do executor |
| Build do executor | Compilação de trabalho com Bun 1.3.14 passou: 213 módulos. Não é release instalada nem substitui a candidata OCI exigida em P5 |
| Dry-run completo no repositório real | Passou em 65.015 ms, com leitura SSH GitHub, objetos completos, snapshot do OID `535cdc74e79ff307ffa5d6e5683c64f8bf92d6a2`, 51 binds de dependências e execução do pre-push/typecheck canônico sem credenciais. `checksSha256=9b9c9fc0d31076fb30a574ec9981574cb5aed8a373441beb869715c61a698098`, sem admissão nem escrita remota; fixture privada removida após o teste |

Capacidades e ADRs 0037/0042/0054 atualizadas. Regeneração do catálogo precisa
neutralizar somente preferências de apresentação Git do operador, sem editar
sua configuração: `GIT_CONFIG_COUNT=3`, chaves `diff.mnemonicPrefix=false`,
`diff.algorithm=myers`, `diff.noprefix=false` no ambiente do helper. Isso evita
ruído em famílias não alteradas. Nenhum commit, push ou troca de runtime foi
executado. As três provas de publicação/concorrência e o smoke em branch real
continuam pendentes da decisão D1, não presumidos pelo sucesso do dry-run.

### Baseline operacional anterior à alteração

- Imagem ativa: `sha256:48c15b4621ddb43487179ce9e8e1b2feb10eb07ace434e346c48e4c4dd8c5e63`,
  versão `0.1.0-dev.21ee67468b09.dirty.c1061781aa30`.
- Docker é a autoridade; unit nativa não foi ativada. Nenhum serviço foi parado
  ou substituído durante a preparação.
- O servidor já estava em restart loop: `MCP cleanup-pending; run mcp server
  recover-runs before starting`. O registro host
  `8b2edbde-74f5-4287-a5ae-51f22027afb5` não tem CID nem processo vivo e
  pertence ao boot anterior. O daemon Docker iniciou no boot atual e não
  lista container com a label desse run. O recovery existente mantém
  conservadoramente tombstones sem CID; nenhum registro foi apagado ou
  desconsiderado para contornar essa proteção.
- Reconciliador e seis MCPs Percival estavam presentes; a falha do servidor é
  condição prévia, não regressão atribuída a esta implementação. A implantação
  real depende de tratar esse registro preservando ownership e backup.

**Próximos passos:** resposta D1; executar testes de publicação/CAS e
qualificação isolada/real em branch de teste. Recuperação do runtime existente
precisa ser resolvida antes da promoção, preservando a baseline acima.

## 10. Conclusão de D1 e qualificação — 2026-11-06

Bill aprovou a recomendação de lease exato interno com FF obrigatório e pediu
executar as ações necessárias para concluir o plano e fechar a issue. A suíte
completa passou no Bun OCI 1.3.14: **19 testes, 100 assertions**, incluindo
publicação, retry/restart, corrida antes da negociação e corrida no servidor
após a negociação. O remoto bare conserva a ref do escritor concorrente em
ambos os casos, sem reescrita. As pendências de D1 registradas em §9 são
históricas e ficam resolvidas por esta autorização.

Preparação operacional: recuperação limitada do tombstone de boot anterior,
com backup, prova de daemon reiniciado e ausência de recurso/processo dono;
build OCI por fonte identificada; branch GitHub de teste exclusiva; grants
VCS explícitos para alternative-positronic e percival-weather-mcp. Resultados
efetivos e identidades serão acrescentados aqui, sem presumir implantação.

### Recuperação e primeiro smoke OCI

O tombstone `8b2edbde-74f5-4287-a5ae-51f22027afb5` foi arquivado com backup
em `~/.local/share/positronic/docker-candidate/real-fa4c69797ff0/backups/issue-0031-20261106T124726Z`.
Conferidos machine/HOME/Engine, boot anterior, PID ausente, daemon do boot
atual e ausência de CID/container por label antes e após a parada das units.
Nenhum container alheio foi removido e os guards de recovery não mudaram.
A primeira tentativa de start retornou não-zero, mas a política de restart
existente recuperou as units; verificação posterior confirmou servidor saudável
e os seis MCPs prontos na imagem anterior, sem mudança de startup policy.

O build limpo `2dc1debbab099077a1281f1535fee016755e9e49` produziu
`sha256:201b2456fe1df94a1c1dd967da19aae6cceda5f8807f6fcf2a26198537028e39`.
O smoke isolado criou a branch `vcs-smoke-20261106` no OID remoto
`535cdc74e79ff307ffa5d6e5683c64f8bf92d6a2` e detectou timeout da ponte: o
prazo de admissão do cabeçalho (10 s) encerrava um dry-run legítimo longo.
Não houve publicação pela API nessa tentativa. A correção separa o prazo
VCS autenticado (dry-run 1 h, demais operações 60 s) da admissão do cabeçalho.
Uma regressão com relógio/socket reais mantém a resposta por mais de 10 s.
A candidata corrigida será reconstruída; a primeira imagem não será promovida.

## 11. Encerramento e implantação verificada — 2026-11-06

**C1–C9 atendidos.** A autorização de Bill e D1 estão em §10. As etapas
P0–P5 foram concluídas; os estados pendentes anteriores são histórico da
execução. A renovação de credenciais continua sendo responsabilidade do
operador quando necessária; não há promessa de renovação automática.

### Artefato implantado

| Identidade | Valor |
| --- | --- |
| Fonte do build | `a43725456da2` (commit de correção após `2dc1debbab09`) |
| Versão instalada | `0.1.0-dev.a43725456da2` |
| Imagem OCI | `sha256:7a2aa8a9ee49fee03dc7cefa83dbd20a94890cceb80065ee3872db20104a6e21` |
| Executor extraído da mesma imagem | SHA-256 `174849a493ad53b2141c454b17a0a40135f98bdab5bc504b8fc83b644304d77d` |
| Build | `/tmp/positronic-0031-build-final`; registro/log/inspect copiados para `~/.local/share/positronic/docker-candidate/real-fa4c69797ff0/evidence/` |
| Backup anterior à promoção | `~/.local/share/positronic/docker-candidate/real-fa4c69797ff0/backups/issue-0031-release-20261106T130705Z` |

A regressão de socket passou: admissão do cabeçalho continua em 10 s, VCS
autenticado tem seu prazo e a conexão volta a consumir EOF após a resposta,
sem reter sockets pausados até o timeout. **20 testes / 101 assertions**
passaram no Bun 1.3.14, incluindo essa espera real de mais de 10 s. Typechecks
MCP/OpenCode passaram; o wrapper também confirmou os 22 pacotes. CLI/help,
capabilities geradas e catálogo preservam os resultados válidos do delta.

### Qualificação real por OCI sem rede e sem credenciais Git

O CLI da candidata executou com `--network none`, rootfs read-only, UID do
operador, capabilities removidas e apenas HOME de teste e ponte privada
montados. O executor host usou a chave SSH existente, fora do container.

- Branch exclusiva `vcs-smoke-20261106`, criada previamente no remoto a partir
  de `535cdc74e79ff307ffa5d6e5683c64f8bf92d6a2`; três commits vazios de teste
  não alteraram refs, índice ou worktree local do produto.
- Capabilities, status e dry-run completos passaram. Publicado por FF o commit
  `2c0a1ce446f4ab461cc6c0e338a695258e3562d8`.
- Job `6c62426d62e2164c252aac6e8c4d7b89cac8dab016bf1392e4a79ded8af8295f`,
  recibo SHA-256 `c34a4ce39adacecfbe50bf13488f3f5b7cac1ff5e754c10b0c1e01dd9c28fa30`.
  Retry exato e reinício real do executor preservaram ID e hash do recibo.
  Audit host contém o mesmo ID/hash.
- Main foi recusada pelo grant isolado, que permitia somente a branch de teste.
- Segundo pedido pretendia publicar `7450d1577c353c643a9335286b7d05b96831c472`.
  Após observar o OID esperado e durante checks, outro escritor publicou
  `0b6a0ed04c390f5a12c56e244f70ab051cde98a2`, ainda ancestral do target.
  Job `d295de4a25c54a671608d73d1e496184b39a9cab291ebec6bb1896b57473e289`
  terminou com `remote-ref-changed`; releitura SSH confirmou que a ref
  permaneceu no commit do outro escritor. O primeiro recibo não mudou.
- Branch de teste removida pelo preparo operacional após conferir OID final;
  recibos, auditoria e `results.json` permanecem privados em
  `~/.local/share/positronic/issues/0031/qualification/`.

### Instalação atual

Antes da parada, ambas as APIs de atividade retornaram vazio e todos os seis
MCPs estavam prontos. Backup frio preservou MCP, dados do OpenCode, configuração,
identidade, journals, memória e demais estados, excluindo caches/ferramentas
inalterados. HOME, projetos, config OpenCode, opt-in Journal e startup policy
continuaram os mesmos. Apenas imagem, executor e policy VCS opt-in mudaram.
A primeira partida da unit retornou não-zero, e o restart existente completou
o boot; a verificação final foi executada explicitamente após ficar saudável.

- `positronic --version` pelo launcher habitual: `0.1.0-dev.a43725456da2`.
- Servidor saudável; executor e stack ativos, nativo permanece inativo.
- Inventário comparado à baseline sem alterações; AgentMail, Calendar,
  Deep Research, Notes, Weather e OSM conectados/prontos. Containers Nanobot
  e Percival alheios conservaram IDs, imagens e StartedAt.
- Policy privada `vcs-policy.json` e estado `vcs-state` ficam ao lado da
  implantação, fora de HOME/Projects/bridge montados. Drop-in systemd
  `0031-vcs.conf` aponta para essa única policy.
- Grants permanentes: projeto/repositório `alternative-positronic` e
  projeto `weather` / repositório `percival-weather-mcp`, ambos somente
  `refs/heads/main`. Primeiro exige o pre-push isolado; segundo foi
  configurado explicitamente sem hook, sujeito à detecção de hook novo.
- Status dos dois remotos pelo CLI OCI passou; main do produto permaneceu
  em `535cdc74e79ff307ffa5d6e5683c64f8bf92d6a2`, sem publicação do código
  do produto neste trabalho. Os commits de implementação/encerramento são locais.
- Registro operacional privado: `evidence/issue-0031-deployment.json`,
  build record vigente e `evidence/issue-0031-backup.json` no diretório da
  implantação. `vcs-release-operations.py rollback` restaura imagem/executor
  e remove o loader VCS ao voltar para versão antiga, exigindo sessões ociosas.
  Não depende de `/tmp`, não restaura bancos implicitamente nem apaga recibos.

O rollback não precisou ser acionado nesta promoção; o backup e o helper
permanecem disponíveis. Não foi necessário reboot ou migração de HOME.

Não há pendência técnica da issue 0031. Grafo ahead/behind indisponível, HTTPS,
fontes shallow/linked worktrees, criação/exclusão de refs na API e recuperação
de credenciais continuam fora do contrato inicial explicitado em §9. Isso
não declara encerramento das fases gerais F5/F6 nem da issue 0030.
