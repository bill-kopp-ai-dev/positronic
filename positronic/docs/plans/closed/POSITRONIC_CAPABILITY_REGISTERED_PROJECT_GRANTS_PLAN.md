# Grants automáticos para projetos registrados

| Campo | Valor |
| --- | --- |
| Estado | Concluído em 2026-11-08; P0–P6 e critérios C1–C17 qualificados; release ativa `0.1.0-dev.43b38ff5cc1b` |
| Owner e único decisor | Bill Kopp |
| Base documental | `e2c5dd3219c400caa0292d0466060937c90b865b`; checkout limpo antes desta alteração documental |
| Decisão registrada | Bill determinou que o agente tenha grants para atuar em qualquer repositório registrado como projeto, conforme o registro consumido pelo `/projects-navigator` |
| Autorização desta tarefa | Bill autorizou executar este plano. A decisão funcional abrange os projetos registrados sem aprovação por projeto; publicação, promoção e remoção reais continuam condicionadas à intenção concreta exigida por cada operação |
| Ampliação aprovada em 2026-11-07 | Bill aprovou integrar configuração operacional ao `/project-create` e `/projects-clone`, gestão pelo `/projects-navigator`, diagnóstico compartilhado e qualificação do ciclo completo; esta revisão registra o delta aprovado |
| Fase | Incremento operacional relacionado à F5.0; não encerra F5.0 nem antecipa o gestor geral da F6.0 |
| Registro técnico principal | Este documento; registrar execução, decisões de implementação, evidências e pendências aqui |

## 1. Problema e resultado esperado

O registro de Projects e as policies do executor host descrevem conjuntos
diferentes. O Navigator encontra projetos por suas cápsulas válidas, mas VCS
e manutenção de imagens exigem entradas adicionais em arquivos host privados.
O operador pode registrar um projeto e o agente continuar incapaz de publicar
ou construir sua imagem porque a segunda lista não foi atualizada.

O caso concreto é Notes: a descoberta anunciou apenas a receita Weather. O
scan consultado cobria uma imagem diferente do pin ativo de Notes. O agente
identificou corretamente o limite, mas não tinha um caminho para produzir a
evidência solicitada. A observação está no
[plano de descoberta e tools](./POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md#limitação-de-cobertura-por-projeto-observada-após-a-implantação--2026-11-06).
Essas identidades são evidência histórica; reler o pin e os grants antes da
execução, sem assumir que continuam iguais.

**Contrato pretendido:** todo projeto válido do registro usado pelo Navigator
recebe automaticamente os grants padrão de VCS e manutenção de imagens. O
cadastro constitui a concessão de alcance; não há segunda autorização manual
nem cópia da lista de projetos em policies de domínio. Permissões efetivas da
sessão, grants explícitos de schedules e restrições sobre recursos continuam
sendo aplicados a cada operação.

Uma operação pode exigir insumos técnicos: um repositório Git, um remoto
compatível, uma credencial host disponível ou um Dockerfile. Ausência desses
insumos deve produzir diagnóstico de configuração ou operação não aplicável,
sem alegar que falta conceder novamente o projeto. Projetos sem Git continuam
válidos no Navigator; operações VCS ficam não aplicáveis nesses projetos.

O agente global deve operar sobre qualquer projeto registrado explicitamente
selecionado na chamada, sem exigir abrir esse projeto na TUI. Uma sessão de
projeto também pode selecionar outro projeto quando suas permissões permitem.
Projeto aberto, diretório corrente e projeto autorizado são conceitos distintos.

**Ampliação do resultado esperado:** criação, clone e manutenção devem usar o
mesmo contrato de configuração operacional. `/project-create` e
`/projects-clone` deixam o projeto válido e apresentam as operações prontas e
os insumos ausentes; `/projects-navigator` permite consultar e corrigir sua
configuração durante toda a vida do projeto. Projetos existentes recebem o
mesmo diagnóstico, preservando seus dados e exceções. Configuração incompleta
de uma operação não impede o cadastro nem exige novo aceite de grant.

## 2. Base técnica e dependências

| Fonte | Estado relevante e mudança planejada |
| --- | --- |
| [`registry.ts`](../../../../packages/positronic-projects/src/registry.ts), `owners()`/`owner()` | Introspecção de identidades sem estatísticas de apresentação; ponto inicial para seleção compartilhada |
| [`paths.ts`](../../../../packages/positronic-projects/src/paths.ts) e `capsule.ts` | Registry em `$POSITRONIC_PROJECTS/Projects`, validação da cápsula e identidade derivada do path; preservar contratos e identidades existentes |
| [`access.ts`](../../../../packages/opencode/src/positronic/runtime/access.ts) | Resolve projetos e filtra permissões, mas imagens dependem da lista de receitas e há fallback entre identificadores; unificar a resolução e eliminar aceitação de identidade divergente |
| [`runtime-client.ts`](../../../../packages/positronic-mcp-docker/src/runtime-client.ts) | Descoberta com cache e schema tipado; acrescentar grants derivados e aplicabilidade por alvo |
| [`vcs-schema.ts`](../../../../packages/positronic-mcp-docker/src/vcs-schema.ts), `vcs.ts` | Policy enumera repositórios, remotos, refs, autenticação e checks; derivar repositórios do registro e preservar CAS/recibos |
| [`maintenance.ts`](../../../../packages/positronic-mcp-docker/src/maintenance.ts) | Receita mistura grant, parâmetros de build, paths e `serverId` obrigatório; separar os conceitos e adicionar scan de imagem existente |
| [`executor.ts`](../../../../packages/positronic-mcp-docker/src/executor.ts), `bridge.ts` | Autoridade host e protocolo autenticado; validar seleção antes de efeitos e versionar mudanças incompatíveis |
| [`managed.ts`](../../../../packages/positronic-mcp-docker/src/managed.ts) | Ownership, inventário, autorização de imagens e perfis de execução; resolver relação projeto/servidor sem inferência por nome |
| [`runtime.ts`](../../../../packages/opencode/src/tool/runtime.ts), `positronic/runtime/tools-v2.ts` | Percursos nativos legado e V2; ambos precisam de paridade |
| [`qualify.py`](../../../../tests/integration/runtime-capabilities/qualify.py) | Harness existente; estender para múltiplos projetos, cadastro dinâmico e scan independente de build |
| [`capsule.ts`](../../../../packages/positronic-projects/src/capsule.ts), `registry.ts` e `clone.ts` | Reusar schemas, criação/clone, análise somente leitura e adapters de atualização; acrescentar metadados técnicos e diagnóstico sem duplicar remoto, grant ou credenciais |
| [`positronic-projects.ts`](../../../../packages/opencode/src/cli/cmd/positronic-projects.ts) e templates `project-create.txt`/`projects-clone.txt` | Reusar fase determinística e bootstrap; incluir configuração operacional e resultado por capacidade no percurso realmente disponível ao agente |
| [`project-bootstrap`](../../../../packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md) | Preservar propósito, restrições e texto autoral; integrar configuração operacional, retomada e diagnóstico de insumos ausentes |
| [`projects/layout.tsx`](../../../../packages/tui/src/feature-plugins/positronic/projects/layout.tsx) | Reusar Navigator Solid/OpenTUI, seleção, leitura/edição da cápsula e controle de conflitos; acrescentar visão Capacidades e ações estruturadas |

Referências: [ADR 0007 — Projects](../../decisions/0007-projects-registry.md),
[ADR 0054 — executor OCI](../../decisions/0054-oci-mcp-executor.md),
[ADR 0043 — fronteiras](../../decisions/0043-core-boundary.md),
[contrato OCI](../../../../docs/guides/docker-runtime.md),
[issue 0028](../../issues/closed/0028-oci-agent-cannot-maintain-container-image-lifecycle.md),
[issue 0030](../../issues/closed/0030-host-executor-cannot-verify-the-built-container-runtime.md) e
[plano 0031](./POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md).

Atualizar ADRs 0007/0054 e a família pertinente antes de mudar seus contratos,
sem criar um novo aceite humano para a decisão funcional registrada acima.
`@positronic/mcp-docker` já depende de `@positronic/projects`; reutilizar essa
direção, sem importar aplicação/TUI no executor nem criar outro domínio Effect.

## 3. Escopo e invariantes

Inclui resolução compartilhada de projetos; grants derivados para todos os
projetos válidos; VCS e imagens; scan/SBOM de imagem existente vinculada ao
projeto; descoberta/contexto/tools/CLI; migração compatível; evidência com
múltiplos projetos e preparo de implantação/rollback.
Inclui também a configuração operacional nas rotas de criação/clone e a
gestão dos projetos existentes pelo Navigator, dentro dos mesmos limites host.

As nove tools nativas devem ser preservadas quando compatíveis. `image_scan`
usa o mesmo sistema de jobs e recuperação para scan de imagem existente. Não
disfarçar rebuild como rescan:
imagem nova não comprova o estado de vulnerabilidades do pin anterior.

Continuam fora deste incremento o shell/argv Docker genérico, acesso ao socket
Engine pelo agente, cópia de credenciais para OCI, deploy arbitrário de apps,
gerência geral GitHub, force-push implícito, prune/remoção de volumes e migração
de HOME. O harness de execução de containers da issue 0030 é um trabalho
separado: scan e SBOM não equivalem a verificação funcional de runtime.

### 3.1 Concessão, configuração e permissão

| Dimensão | Autoridade e contrato |
| --- | --- |
| Pertencimento ao registro | Mesma semântica do Projects: diretório válido, cápsula válida e path canônico dentro da raiz configurada; órfãos são diagnosticados, sem grants |
| Grant de domínio | Perfil padrão host aplicável automaticamente aos projetos registrados; overrides apenas para exceções necessárias, sem allowlist duplicada |
| Parâmetros de operação | Defaults suportados e metadados técnicos do projeto; não podem conceder novos mounts, secrets, privilégios ou endpoints de autenticação |
| Permissão de sessão | Política efetiva atual, incluindo denies; cadastro não converte `ask` em `allow` nem sobrescreve regras restritivas |
| Schedule | Somente os grants explícitos do run; registro do projeto não autoriza operações adicionais da automação |
| Recurso gerenciado | Ownership, referências, revisões e perfis host continuam necessários para autorização de imagem, pin, promoção e remoção |
| Intenção do operador | Grant torna a ação possível; publicação/deploy/removal continuam dependentes da solicitação e dos contratos vigentes |

O registro atual é uma descoberta por diretório/cápsula, não um ledger de
aprovação criptográfica. Documentar essa realidade: com a regra solicitada,
tornar um diretório um projeto válido dentro da raiz concedida passa a
habilitar os grants padrão. Não inventar um segundo cadastro privado para
reintroduzir aprovação por projeto. P0 deve verificar todos os caminhos de
criação/clone/edição de cápsulas e suas permissões para tornar essa consequência
explícita, mantendo as restrições existentes sobre cadastro e acesso ao disco.

## 4. Arquitetura proposta

### 4.1 Resolvedor de projetos e grants

Implementar uma seleção leve em `@positronic/projects`, reutilizando
`owner()`/`owners()` e a validação existente. Se esses métodos já satisfizerem
o contrato, estendê-los apenas no necessário. Nenhuma descoberta de grant
deve percorrer tree/journal/stats da apresentação do Navigator.

O resolvedor de grants no executor compõe essa seleção com defaults host e
configuração da operação. VCS, manutenção, descoberta e a camada RuntimeAccess
usam o mesmo contrato de identidade, cada qual no seu placement. Não manter
um snapshot independente de projetos como autoridade permanente.

Internamente, separar: identidade do projeto, seleção do repositório, perfil
de operação resolvido, grant efetivo e revisão/fingerprint das entradas. Uma
mudança em um projeto não deve invalidar jobs históricos de todos os outros.

### 4.2 Identidade e tradução host/OCI

- Receber identidade do projeto e identificadores de operação; resolver roots
  no servidor. Nunca aceitar `hostRoot` arbitrário vindo do modelo.
- Preservar os `projectKey` atuais, journals, memória e cápsulas. Como o key
  atual deriva do path, roots diferentes no host e OCI não têm necessariamente
  o mesmo hash. A configuração do deployment deve declarar uma tradução de
  raízes inequívoca, validada pelo host, sem reidentificar projetos existentes.
- Para receitas dinâmicas de imagem, `registeredProjects.projectRootTranslation`
  mapeia um prefixo canônico `hostRoot` para um prefixo OCI absoluto `agentRoot`.
  Todos os projetos registrados devem estar sob o prefixo host; sem tradução,
  mantém-se a igualdade histórica dos roots. O resolvedor compõe o sufixo do
  projeto no host e não aceita roots fornecidos pelo modelo.
- Validar concordância entre key, nome e raiz quando mais de um é informado.
  Nome de repositório, recipe ID e `serverId` não substituem identidade de projeto.
- Recusar symlinks nas raízes, escapes, ambiguidades, cápsulas inválidas e
  repositórios externos. P0 deve definir suporte explícito a worktrees e
  repositórios aninhados; o caso base é o repositório da raiz do projeto.
- Reler elegibilidade antes de admitir e antes de iniciar efeitos. Congelar
  contexto de build e objeto Git conforme os contratos atuais. Detectar
  substituição de diretório entre validação e uso; definir checks de identidade
  do filesystem e limites dessa proteção na implementação.

Registro novo deve ser reconhecido automaticamente na próxima resolução;
remoção ou invalidação bloqueia novos efeitos. Fechar o projeto na TUI não
revoga seus grants. Trocar o projeto ativo não muda o alvo de um job admitido.

### 4.3 Policy host: defaults e exceções

Introduzir uma versão explícita de policy para grants de projetos registrados.
Ela contém raízes/tradução do deployment, defaults de operações, perfis de
autenticação e limites. Domínios existentes podem continuar em arquivos
separados, mas compartilham o resolvedor e não enumeram novamente todos os
projetos. Evitar novo daemon ou arquivo com valores duplicados.

#### Perfis nomeados de autenticação GitHub

Autenticação é identidade de transporte Git no host, distinta da autoria já
gravada nos commits. O executor não cria commits. O perfil padrão solicitado
para remotes sob `github.com/bill-kopp-ai-dev` é `github-bill-kopp-ai-dev`;
esse handle seleciona uma configuração SSH local, não uma chave ou segredo.

A policy VCS aceita uma coleção host-only de perfis nomeados `{ id, revision,
githubOwners, authentication }`. `authentication` contém somente o tipo e
referências privadas de arquivo/socket já suportadas (`keyFile`,
`knownHostsFile`, `agentSocket`); valores de chave não são lidos para a policy,
registrados em recibos/logs, enviados ao agente ou copiados para OCI. O selector
`{ type: "profile", id }` pode ser usado no default de projetos registrados e
em entradas estáticas legadas durante a migração.

Seleção efetiva, em ordem única:

1. `authenticationByProject[project]`, somente como exceção explícita;
2. `authenticationByOwner[githubOwner]`, derivado do remote origin fixado;
3. o `authentication` default. Se esse valor for um perfil, seu conjunto
   `githubOwners` também precisa conter o owner normalizado do remoto.

Quando `authenticationByOwner` contém entradas, owner desconhecido não cai no
perfil default; o projeto não recebe grant VCS. Um override de projeto também
precisa referenciar um perfil que permita o owner real. Configurações antigas
com `authentication` SSH direta permanecem legíveis; não habilitam seleção de
perfis e conservam a compatibilidade anterior até migração deliberada.

Forma da configuração nova (paths são referências host-only; valores ilustram
o contrato e não representam paths instalados):

```jsonc
{
  "authenticationProfiles": [
    {
      "id": "github-bill-kopp-ai-dev",
      "revision": "key-r1",
      "githubOwners": ["bill-kopp-ai-dev"],
      "authentication": {
        "type": "ssh",
        "keyFile": "/host-private/ssh/key-reference",
        "knownHostsFile": "/host-private/ssh/known_hosts"
      }
    },
    {
      "id": "github-company",
      "revision": "key-r1",
      "githubOwners": ["company-github-owner"],
      "authentication": {
        "type": "ssh",
        "keyFile": "/host-private/ssh/company-key-reference",
        "knownHostsFile": "/host-private/ssh/known_hosts"
      }
    }
  ],
  "registeredProjects": {
    "authentication": { "type": "profile", "id": "github-bill-kopp-ai-dev" },
    "authenticationByOwner": { "bill-kopp-ai-dev": "github-bill-kopp-ai-dev" },
    "authenticationByProject": { "special-project": "github-company" }
  }
}
```

Os outros campos técnicos obrigatórios de `registeredProjects` continuam
presentes na policy completa. Para rotacionar a identidade do owner sem editar
projetos, instalar o perfil novo e trocar apenas o valor do mapeamento de owner;
para rotacionar a chave da mesma conta, atualizar o arquivo/revisão do perfil.

`revision` nomeia a versão operacional do vínculo entre identidade e refs de
credencial. Mudança de chave, conta ou paths exige atualização explícita dessa
revisão. O grant resolvido fixa `id` e `revision`; ambos entram no hash de
policy do recibo. Uma mudança enquanto um job aguarda invalida o grant antigo
antes do próximo efeito. Rotação: instalar um novo profile/revision no host,
confirmar identidade e acesso com operações somente de leitura, trocar o
mapeamento de owner atomicamente, manter a versão anterior durante a janela de
rollback e removê-la quando os jobs antigos tiverem terminado. Nunca fazer
fallback automático para outra conta.

Instalações antigas permanecem no modo legado até migração deliberada do
deployment. No modo novo, todos os projetos válidos recebem defaults sem
edição de policy por inclusão de projeto. Overrides preservam exceções e
denies reais; a migração deve mostrar quais restrições antigas eram apenas
seleção estática de projeto e quais são restrições explícitas de operação.
Entrada antiga omitida não vira um deny implícito no modelo novo.

Não gravar credenciais ou poderes host em cápsulas editáveis pelo agente.
Metadados técnicos do repositório podem parametrizar uma operação já concedida
dentro de limites host; não alteram esses limites.

### 4.4 VCS para qualquer repositório registrado

Derivar automaticamente o repositório da raiz do projeto. Selecionar remoto
e perfil de autenticação host pelo owner GitHub do remote e pelos overrides
explícitos de projeto, com escopo de destinos permitido pelo owner. Esse escopo deve aceitar novos repositórios
registrados compatíveis sem acrescentar entradas por projeto. Não exigir uma
lista host de cada URL para recriar o bloqueio atual.

Fixar URL normalizada, ref, OIDs, perfil e revisão na admissão. Alterar
`origin` ou trocar o mapeamento não redireciona um pedido já admitido; mudança
de grant invalida o job ainda não iniciado. Recusar transportes/protocolos
não suportados e endpoints fora do escopo de credencial. Não copiar secrets,
renovar credenciais automaticamente ou aceitar opções Git livres.

Preservar checks/pre-push aplicáveis e a precedência das regras de branches.
Defaults não devem negar `main` apenas para impor um PR: Bill usa publicação
direta autorizada com hooks e FF/CAS. Branches protegidas por regra explícita
continuam protegidas; force-push e alterações destrutivas não são inferidos.
Preservar deduplicação, locks, recibos e reconciliação sem reenvio.

### 4.5 Imagens e receitas técnicas

Separar `ProjectGrant` de receita de build. Aplicar perfil padrão a qualquer
projeto registrado com Dockerfile suportado; overrides descrevem somente
necessidades técnicas como versão, build args e plataforma. Levantar os
projetos reais em P0 para definir defaults que não construam artefatos com
versão ou argumentos incorretos. Campo obrigatório ausente deve ser explicado
como configuração de build, não ausência de grant.

Build/scan/SBOM não precisam de `serverId`. Tornar a associação MCP opcional
nessas fases. Projetos que não são servidores MCP também devem construir e
acompanhar imagens. Para autorizar uso pelo gestor, exigir associação
verificada entre projeto, servidor e perfil existente; nunca inferir ownership
porque dois nomes coincidem. Preservar as operações atuais de promoção e CAS.

Adicionar scan/SBOM por image ID imutável já existente, vinculado ao projeto
por recibo de build ou associação verificada com o inventário gerenciado.
Permitir o pin existente sem recibo de build novo quando essa associação for
comprovada. Não aceitar tags mutáveis como identidade final nem inspecionar
imagens arbitrárias de outros owners. Inventário global atual pode exigir
explicitar a relação projeto/servidor; levantar e modelar isso em P0.

O recibo de scan registra image ID, versão do scanner, identidade/data da base
de vulnerabilidades quando fornecidas pelo scanner, gate, findings, hashes de
scan/SBOM e timestamps. Resultados repetidos não sobrescrevem scans anteriores;
scan novo usa nova intenção, retry consulta o mesmo job. Zero findings vale
para aquela imagem e aquela execução. Novo scan não autoriza nem promove a
imagem automaticamente.

Manter contexto limitado, exclusão de secrets/estado, recusa de symlinks,
timeouts, concorrência, cancelamento, logs privados e recibos atuais. Remoção
exige identidade atribuída ao projeto, autorização/intenção aplicável e ausência
de referências, inclusive de outros projetos; Docker continua sem `force`.

### 4.6 Descoberta, recuperação e interface

Anunciar por projeto: registro válido, grants, aplicabilidade/configuração,
permissão efetiva e saúde observada, com timestamp. `available` do domínio
não substitui o estado do alvo. Para Notes, o diagnóstico precisa mostrar se
pode construir e se pode escanear o pin, identificando um insumo ausente.

O limite atual de receitas anunciadas não pode tornar projetos além do limite
inoperáveis. Usar consulta direcionada/paginação ou seleção equivalente;
resumo de contexto permanece limitado e a tool informa truncamento/continuação.
Não consultar remotos/Engine a cada projeto só para listar grants.

Cache não é autoridade para efeitos. Revogação é verificada pelo host, mesmo
com anúncio em cache. O resolvedor é compartilhado, mas permissões de sessões
não entram em cache comum. Preservar disponibilidade de turnos sem a ponte.

Histórico e recibos anteriores continuam consultáveis para auditoria após
remoção do projeto ou mudança de perfil, com autorização adequada; consultar
histórico não concede novo efeito. Separar cancelamento seguro de trabalho
existente da concessão de novos trabalhos. Não reenviar operações incertas.

O Navigator continua usando o Projects real e passa a oferecer a visão
Capacidades e a gestão descritas em §4.8, sem botão de aprovação por projeto.
As tools nativas, CLI e V1/V2 precisam concordar. Se o HttpApi público mudar,
gerar clientes; não editar diretórios gerados à mão.

### 4.7 Configuração operacional em criação, clone e manutenção

Reusar as duas fases existentes: operação determinística no serviço Projects
e bootstrap adaptativo pela skill `project-bootstrap`. A regra de grants
automáticos vale assim que a cápsula é válida no registro; não introduzir
estado de ativação ou cadastro de aprovação adicional.

O contrato de configuração distingue:

| Informação | Fonte e uso |
| --- | --- |
| Identidade, propósito, trust e regras do projeto | Cápsula existente, atualizada pelos adapters; preservar a hierarquia de permissões e denies |
| Remoto origin, owner GitHub, branch e HEAD | Estado Git observado; não manter uma cópia configurável como autoridade na cápsula |
| Parâmetros técnicos de build | Defaults host e metadados opcionais validados do projeto, como Dockerfile relativo, versão e argumentos admitidos pelo perfil; precedência e limites definidos em P0 |
| Associação MCP | Referência técnica opcional no projeto, confirmada contra ownership e inventário host antes de autorizar scan/gestão; coincidência de nomes não comprova vínculo |
| Perfil de autenticação e limites de execução | Policy host; expor somente identidade pública/handle e revisão necessários ao diagnóstico, sem paths privados de credenciais |
| Prontidão por operação | Resultado calculado do registro, configuração, policy host, permissão efetiva e saúde observada; não persistir como novo grant |

Reusar e estender os schemas da cápsula somente no necessário. P0 define a
forma versionada mínima dos metadados técnicos, sua precedência em relação
a defaults/exceções host e quais campos cada adapter aceita. Projeto não
pode ampliar rede, mounts, secrets, endpoints, privilégios ou limites host.
Não interpretar comandos inferidos do repositório como checks host aprovados.
Metadados ausentes conservam os defaults suportados e a compatibilidade das
cápsulas atuais. Acrescentar adapter de metadados para eliminar a escrita
direta de `project.json` hoje permitida à skill para display name/description.
Atualizações validadas devem ser atômicas, detectar conflitos por revisão/CAS
e preservar campos e texto autoral não envolvidos na alteração.

Compor um diagnóstico compartilhado a partir dos resolvedores existentes,
sem dependência de Projects sobre o executor ou a TUI. Por operação, informar
registro válido, grant disponível, aplicabilidade, configuração faltante,
permissão efetiva e saúde, com fonte/revisão e timestamp. Distinguir falta de
remoto/Dockerfile, perfil host incompatível, deny da sessão e ponte indisponível;
indisponibilidade não comprova ausência de grant. Diagnósticos de sessão não
entram em cache global e o host sempre revalida antes de efeitos.

Comportamento das rotas:

- `/project-create`: preservar a criação da cápsula e o contrato atual de Git
  fail-open, mas informar quando Git não ficou pronto. Sem origin ou Dockerfile,
  concluir o cadastro e indicar a operação não configurada/não aplicável.
  Configurar apenas parâmetros úteis ao projeto, reutilizando respostas e
  defaults conhecidos; não criar remoto, Dockerfile ou integração por inferência.
- `/projects-clone`: preservar validação, falhas e limpeza existentes; reusar
  `clone-analyze` e acrescentar diagnóstico operacional após o clone. Anunciar
  remoto/owner, perfil compatível e configuração de imagens. Owner sem perfil,
  como o caso observado `fabiopolli`, mantém VCS indisponível com causa explícita,
  sem fallback de identidade e sem bloquear as demais operações aplicáveis.
  Conteúdo clonado e comandos inferidos não autorizam efeitos nem ampliam trust.
- Ambas: fornecer resultado determinístico também quando o bootstrap interativo
  for pulado; manter sugestões inferidas identificadas e confirmar escolhas
  materiais ainda desconhecidas conforme o contrato da skill. Ausência de insumo
  operacional não desfaz cadastro concluído. Falha ou interrupção do bootstrap
  permite retomar na cápsula existente, sem recriar/clonar nem repetir commits.

Configurar ou inspecionar não executa push, build, scan, promoção ou remoção.
Esses efeitos continuam nos fluxos específicos e sob intenção autorizada.
Preservar os canais suportados: hoje criação/clone/análise exigem CLI local no
host do projeto; os templates devem reconhecer o placement OCI real e não
inventar endpoint HTTP ou acesso ao host. A implementação deve qualificar esse
percurso no launcher e fornecer erro acionável quando o adapter faltar.

### 4.8 Navigator como superfície de gestão de capacidades

Adicionar visão **Capacidades** ao projeto selecionado, preservando árvore,
instruções, policy e journal. Mostrar VCS, build/scan e associação gerenciada
por operação, consumindo o mesmo diagnóstico de §4.7. A lista pode resumir
pendências; detalhes e refresh são direcionados, sem sondar remoto/Engine para
todos os projetos a cada navegação. Operações não aplicáveis são estados válidos.

Oferecer ações para revisar configuração técnica, editar parâmetros admitidos,
consultar trust/regras, atualizar diagnóstico e retomar bootstrap. Usar os mesmos
adapters de criação/clone, com validação e tratamento de conflitos; o editor
existente continua disponível para conteúdo autoral. A UI explica o impacto
de uma alteração de permissão ou configuração sem exigir confirmação adicional
para ajustes comuns já autorizados. Projeto selecionado é o alvo da gestão;
abrir/fechar outro projeto não transfere permissões nem altera jobs admitidos.

Para autenticação, mostrar o perfil resolvido pelo owner e o motivo de uma
incompatibilidade. Seleção excepcional de perfil existente, quando necessária,
altera somente a referência na policy host por canal local confiável, validando
owner, revisão e autorização do operador. Não disponibilizar gravação genérica
de policy host ao modelo ou às rotas HTTP de arquivos do projeto. Se esse canal
não estiver disponível, indicar a ação host exata; edição da cápsula não supre
essa autorização. Instalação/rotação de credenciais segue §4.3.

Aplicar o diagnóstico aos projetos vigentes sem rebootstrap obrigatório,
reescrita em massa ou mudança de keys. Reparos são direcionados aos campos
necessários; configuração do projeto não é nova allowlist de grant.

## 5. Etapas de execução

### P0 — Fechar contratos e inventariar a cobertura

- [x] Mapear o registro efetivamente usado pelo Navigator e o correspondente
  host: paths, cápsulas, nomes, keys, Git, remotos, Dockerfiles, versões e
  relação com servidores MCP. Não coletar conteúdo de credenciais.
- [x] Comparar os projetos registrados com grants VCS/imagens atuais e registrar
  a diferença neste plano; separar órfãos e operações não aplicáveis.
- [x] Conferir criação/clone, trust, denies, schedules, sessões globais e os
  percursos reais V1/V2; registrar a consequência de cadastro como concessão.
- [x] Definir defaults de build/VCS, tradução host/OCI, associação MCP e
  compatibilidade de protocolo/policy. Decisões rotineiras cabem à implementação;
  registrar conflito material com a decisão de Bill se algum aparecer.
- [x] Fechar schemas versionados de configuração operacional e diagnóstico de
  §4.7, incluindo precedência, campos técnicos editáveis, CAS e restrições host.
- [x] Mapear adapters e permissões de criação/clone/manutenção no placement
  real do launcher; especificar o canal local confiável para exceções de perfil,
  sem ampliar implicitamente o acesso HTTP ou o poder da cápsula.
- [x] Atualizar ADRs 0007/0054 e contratos afetados antes das mudanças estruturais.

**Saída:** contrato verificável, inventário sanitizado e mapa de migração.

#### Decisões fechadas em P0 — 2026-11-07

- **Registro e identidade:** o Navigator e o resolvedor usam o mesmo registro
  de diretórios diretos sob `$POSITRONIC_PROJECTS/Projects`. Projeto elegível
  exige cápsula válida; `projectKey` continua sendo derivado do path canônico.
  Diretório órfão, symlink, path externo ou cápsula inválida não recebe grant.
  `trust`, regras e denies ficam em `policy.json` e continuam avaliados por
  sessão/alvo; cadastro não converte `ask` em `allow`. Criação e clone são
  operações de operador dos adapters Projects; nenhum schedule ganha grant
  implícito. V1 e V2 reavaliam permissão e alvo antes da tool/efeito.
- **Configuração de VCS:** remote, owner, branch e HEAD são lidos do Git, nunca
  copiados para a cápsula. Defaults de destino/ref e limites vêm da policy host;
  perfil nomeado host seleciona autenticação por owner, com override de projeto
  somente em policy host e sem fallback entre identidades. Owner sem perfil ou
  remote/protocolo sem suporte deixa VCS sem grant aplicável. Checks não são
  inferidos do conteúdo: `checks: none` só é aceito sem hook/configuração de
  hook; hooks existentes exigem o perfil host de checks isolado. `main` pode
  ser publicado diretamente com FF/CAS quando a policy permite; force-push não
  é introduzido. `/projects-clone` trata a URL explicitamente fornecida como
  destino de leitura; para transporte autenticado, a execução resolve o mesmo
  perfil host pelo owner antes de acessar o remote. Se o placement não dispõe
  desse adapter host ou não há perfil compatível, não tenta `git` com identidade
  implícita/fallback; informa a ação local necessária. Clones públicos continuam
  sem credencial.
- **Build e scan:** policy host fornece uma receita comum com Dockerfile
  `Dockerfile`, contexto igual à raiz do projeto, plataforma explícita do perfil
  (o perfil atual é `linux/amd64`), rede, timeouts, limites e gate de scan.
  Builds dinâmicos não exigem servidor MCP. Projeto sem Dockerfile tem build
  não aplicável, mas ainda pode escanear imagem existente se houver ID imutável
  e vínculo host verificável. Args, mounts, rede, secrets, comandos e limites
  não são editáveis na cápsula. A associação `project`/`serverId` é apenas
  referência técnica: só o inventário managed host pode confirmá-la; igualdade
  de nome não prova ownership. Root translation é policy do deployment; sem
  mapeamento explícito vale a igualdade host/OCI já configurada.
- **Cápsula operacional versionada:** manter `project.json` schema v1 e
  acrescentar, quando necessário, `operations: { schemaVersion: 1, image?:
  { dockerfile?: string, context?: string, platform?: "linux/amd64" |
  "linux/arm64" }, managedServerId?: string }`. É um patch estrito e opcional;
  ausente equivale aos defaults host. Paths são relativos POSIX, sem `..`,
  resolvidos pelo host sob a raiz canônica e recusados se escaparem ou usarem
  symlink. `managedServerId` é só uma indicação sujeita à verificação host.
  Não há overrides de remoto, auth/profile, checks, build args, comandos,
  network, mounts, secrets, recurso, timeout, severidade, endpoint ou identidade.
  Campos desconhecidos/versões desconhecidas falham fechados, mas não tornam
  inválidas cápsulas v1 sem `operations`.
- **Diagnóstico versionado:** resposta compartilhada `diagnosticVersion: 1`,
  calculada (não persistida) e por operação. Cada item contém `state`
  (`ready`, `not_applicable`, `needs_configuration`, `denied`, `unknown`),
  `reason`, `sources`/revisions, `missingInputs`, permissões efetivas e
  timestamp. `unknown` é obrigatório para bridge/policy indisponível e não pode
  ser apresentado como grant ausente. O resumo pode ser cacheado/paginado, mas
  não inclui dados de sessão em cache global; efeito sempre recarrega os
  resolvedores host e a permissão atual.
- **CAS e edição:** adapters recebem `expectedHash` SHA-256 do conteúdo exato
  lido; escrita usa lock host entre processos, compara hash dentro do lock,
  grava temporário privado, fsync e rename atômico. O adapter de mtime atual
  permanece compatível durante migração, mas não qualifica CAS multiprocesso.
  Preservar campos não envolvidos e conteúdo autoral. `policy.json` continua
  em adapter separado de permissões; nunca editar policy host por arquivo da
  cápsula.
- **Canal de exceção de perfil:** somente comando administrativo executado
  localmente no host, sob o UID dono e a policy privada já selecionada pelo
  executor, com IDs de projeto/perfil, owner validado e `expectedHash` da policy.
  Ele altera apenas a referência de perfil e registra revisão/auditoria. HTTP,
  bearer, ferramenta do modelo, shell dentro do projeto e editores de arquivos
  da cápsula não são esse canal. Navigator exibe o perfil/causa; sem integração
  confiável local disponível, aponta a ação host exata.
- **Placement observado:** deployment Docker declara agente e executor,
  monta Projects no mesmo caminho host/OCI e mantém HOME separado; os adapters
  criam/analisam projetos via serviço Projects no agente. O mapeamento atual
  tem roots iguais, portanto não requer tradução. Não foi possível consultar o
  barramento `systemd --user` neste sandbox; esta leitura não afirma liveness
  das units. A configuração privada de deployment e Compose foi lida sem
  conteúdo de credenciais.

#### Cobertura observada na baseline P0 — 2026-11-07

- O registro contém **15 diretórios**: **14 cápsulas válidas** consumidas pelo
  Navigator e um órfão (`pblabs-mcp-index`) sem `project.json`. Os projectKeys
  seguem derivados dos paths; `project.json` não guarda um campo key.
- Dos 14 projetos válidos, **12 têm repositório Git com branch local**: 11
  remotes GitHub sob `bill-kopp-ai-dev`, um sob `fabiopolli`; dois não têm
  remote origin utilizável (`cevap-unesp` e `positronic-bean-IaC`). **Sete**
  têm Dockerfile e `.dockerignore`; os demais sete não têm Dockerfile. Nenhum
  diretório fora do registro deve virar grant por semelhança de nome.
- Na baseline P0, a policy host ainda estava no formato legado: **dois** grants VCS estáticos
  (`alternative-positronic`, com hook `pre-push`, e `weather`) e **uma** receita
  estática `weather`. Não declara `registeredProjects` nem perfis nomeados.
  Portanto apenas 2/14 aparecem em VCS e 1/14 em build/scan por essa policy;
  o inventário já contém imagens managed para os servidores MCP ativos, mas a
  policy de manutenção não associa Notes a `percival-notes-mcp`. A associação
  temporária e receipt `image_scan` de Notes qualificados anteriormente não
  alteraram essa cobertura do deployment. A associação host persistente Notes foi
  autorizada e aplicada depois, durante P6; veja a execução abaixo.
- Placement privado observado: imagem/deployment Docker `0.1.0-dev.6a8cb504ad8d`,
  Projects montado no caminho correspondente do host/agent, executor separado
  e seis servidores MCP globais habilitados. O checkout atual não muda esse
  executor. Root translation permanece desnecessária para este deployment;
  suporte a roots divergentes já está coberto por fixture.
- Inventário de identidade sanitizado: a chave privada local não foi lida nesta
  etapa. A evidência anterior de fingerprint/handshake e o perfil público de
  `bill-kopp-ai-dev` permanecem registradas abaixo; `fabiopolli` continua sem
  perfil compatível e sem grant, sem decidir aqui que identidade usar.

O mapa acima registra os arquivos privados observados na baseline P0. A liveness
das units, o estado de sessões e MCPs foram conferidos novamente antes e depois
da implantação P6; veja o registro de execução. P0 não alterou runtime nem
migrou policies.

### P1 — Implementar seleção e grants derivados

- [x] Reusar/extrair a validação leve de Projects, sem duplicar scanner de cápsulas.
- [x] Implementar resolvedor host de identidade, placement e perfil efetivo.
- [x] Implementar defaults e overrides com precedência única e versionamento.
- [ ] Compor diagnóstico por operação a partir dos mesmos resolvedores, com
  aplicabilidade, fontes/revisões, insumos faltantes, permissões e saúde.
- [ ] Cobrir inclusão dinâmica, remoção, invalidade, divergência de identidade,
  mais projetos que o limite de anúncio e roots host/OCI diferentes.

**Saída:** projeto válido novo recebe grants sem edição de allowlist de domínio.

### P2 — Integrar VCS

- [x] Substituir enumeração estática pelo resolvedor, com compatibilidade legada.
- [x] Resolver remoto/autenticação/checks; fixar seleção e política por pedido.
- [x] Preservar FF/CAS, hooks, locks, recibos e recuperação de resposta perdida.
- [x] Exercitar dois repositórios registrados e um terceiro cadastrado depois
  de iniciar o executor, sem editar policy nem reiniciar o serviço.

**Saída:** publicação autorizada funciona para novos projetos compatíveis.

### P3 — Integrar build e scan independente

- [x] Separar receita técnica/grant e tornar servidor MCP opcional no build.
- [x] Resolver defaults e overrides com snapshot e identidade de build atuais.
- [x] Implementar scan existente e recuperação pelo sistema de jobs, com
  recibo vinculado ao image ID e à proveniência do scanner.
- [x] Resolver associação projeto/servidor para autorizar imagens derivadas,
  preservando templates host, ownership e restrições de remoção.
- [x] Migrar leitura de recibos antigos sem reescrita e distinguir novos tipos
  de jobs; política alterada não deve destruir a capacidade de consultar histórico.

**Saída:** múltiplos projetos constroem; pin existente pode ser escaneado sem rebuild.

### P4 — Integrar contexto, tools e orientação

- [x] Adaptar RuntimeAccess, RuntimeClient, tools nativas V1/V2 e CLI.
- [x] Preservar regras herdadas/sessão e grants de schedules; proibir fallback
  entre alvos divergentes e aceitar alvo registrado explícito em sessão global.
- [x] Atualizar descoberta, diagnósticos, consulta direcionada e System Context.
- [x] Atualizar skills/templates e preparar atualização suportada de skills
  instaladas, preservando texto autoral pelo Skill Workshop.
- [x] Atualizar documentação de capabilities, contrato OCI e clientes gerados
  se a API pública mudar; regenerar catálogo de fontes incorporadas.

**Saída:** o modelo seleciona o projeto e a operação sem instrução manual de CLI.

### P4a — Integrar configuração operacional a criação e clone

- [x] Implementar metadados opcionais e adapters validados de atualização,
  incluindo display name/description, CAS e preservação de conteúdo existente.
- [x] Refatorar os percursos de `/project-create` e `/projects-clone` para
  configurar parâmetros admitidos e retornar o diagnóstico de §4.7, inclusive
  com bootstrap pulado e Git/perfil/Dockerfile indisponíveis.
- [x] Reusar `clone-analyze` e bootstrap sem executar comandos inferidos como
  checks host, sem copiar credenciais e sem duplicar a autoridade de remoto.
- [x] Implementar retomada em cápsula existente após falha/interrupção, sem
  repetir criação, clone ou efeitos já concluídos.
- [x] Atualizar `project-bootstrap`, templates, adapters CLI e superfícies
  disponíveis no launcher; atualizar skills instaladas pelo caminho suportado.

**Saída:** cadastro válido com resultado operacional verdadeiro e pendências
acionáveis; configuração opcional ausente não impede concluir o bootstrap.

### P4b — Gerir configuração e capacidades pelo Navigator

- [x] Implementar visão Capacidades, diagnóstico direcionado/refresh e resumo
  de pendências para projetos novos e existentes, preservando as vistas atuais.
- [x] Oferecer edição estruturada e retomada de configuração pelos mesmos
  adapters, com validação, CAS e preservação de regras/texto autoral.
- [x] Mostrar perfil de identidade resolvido e incompatibilidades. Implementar
  seleção excepcional de referência host somente pelo canal confiável definido
  em P0; em clientes sem esse canal, apresentar a ação host necessária.
- [x] Validar isolamento do alvo selecionado, permissões de sessão e ausência
  de poderes host nos campos editáveis da cápsula e rotas de arquivos.

**Saída:** Navigator permite diagnosticar e manter a configuração durante a
vida do projeto, sem aprovação adicional de grant por projeto.

P4a/P4b são o delta aprovado em 2026-11-07. Reusam P1–P4 e precedem a
qualificação final P5; evidências anteriores continuam válidas para artefatos
inalterados, mas não qualificam automaticamente as novas rotas e contratos.

### P5 — Qualificar em fixtures e preparar migração

- [x] Executar a matriz da seção 6 com testes direcionados, harness isolado, sessão nova e artefatos identificados. C1–C13/C16 e a qualificação integrada C14/C15/C17 estão registrados abaixo.
- [x] Produzir dry-run da migração: todos os projetos válidos cobertos, exceções
  explícitas preservadas, configurações ausentes expostas e nenhuma credencial revelada.
- [x] Exercitar criação, clone, retomada e gestão pelo Navigator em sessão
  nova, incluindo projetos existentes, conflitos de edição e owner sem perfil.
  Comparar diagnóstico, permissões e resultado efetivo das operações autorizadas.
- [x] Preparar backup, schema/policy nova, compatibilidade e rollback do par
  executor/agente. Não promover a implantação apenas porque a fixture passou.
- [x] Construir candidata com pins suportados e saída exclusiva, registrando
  SHA/árvore, image ID/digest, versão, executor e evidências de qualificação.

**Saída:** delta qualificado e implantação concreta revisável. A autorização
documental desta tarefa não inclui aplicar a migração à implantação real.

### P6 — Implantar quando a execução operacional estiver autorizada

- [x] Confirmar escopo de autorização já existente, deployment real, ausência
  de trabalho ativo e baseline de MCPs/serviços/ownership. Não repetir aprovação
  já abrangida por uma instrução operacional de Bill.
- [x] Produzir release limpa pelo script suportado; builds dirty são candidatos.
- [x] Aplicar backup/migração e instalar executor/agente compatíveis, preservando
  paths, opt-ins, credenciais e recursos externos. Reiniciar processos necessários.
- [x] Conferir Navigator e descoberta no servidor do launcher habitual, em sessão
  nova. Comparar todos os projetos, não apenas Weather.
- [x] Conferir a visão Capacidades no launcher habitual, em sessão nova.
- [x] Exercitar criação/clone/retomada e manutenção pelo percurso suportado no
  launcher, usando projeto descartável; preservar configurações dos projetos
  reais e não repetir seu bootstrap.
- [x] Associar explicitamente `percival-notes-mcp` ao servidor global `notes`
  na policy host, conforme autorização operacional de Bill, e confirmar scan
  somente leitura do pin Notes por ID.
- [x] Exercitar build/scan em outro projeto ou fixture autorizado; publicação
  somente em destino de teste permitido ou mediante solicitação concreta.
- [x] Comparar baseline, conferir rollback e atualizar as pendências relacionadas
  com links para este registro. Não fechar 0030 com evidência de scan.

**Saída:** comportamento observado no deployment efetivamente utilizado.

## 6. Validação e evidências

| Área | Cenários obrigatórios |
| --- | --- |
| Cobertura | Dois projetos válidos, um sem Git, órfão, terceiro registrado após startup, mais alvos que o limite do resumo; diferença entre conjunto elegível do Projects e grants derivados deve ser vazia |
| Identidade | Host/OCI com roots distintos; key/nome/path divergentes; symlink/escape; renomeação/substituição de diretório; projeto fechado continua concedido; inválido/removido não inicia novo efeito |
| Identidade SSH | Owner GitHub seleciona perfil único; override de projeto só escolhe perfil que permite o owner; owner desconhecido falha sem fallback; rotação de revision invalida grant ainda não executado; handles e recibos não revelam valores de credencial |
| Sessões | Global atua em alvo explícito; sessão comum obedece a denies; nenhuma transferência de permissões entre sessões; schedule sem grant explícito é negado |
| VCS | Status/dry-run/publish em múltiplos remotos bare descartáveis; checks obrigatórios; ref concorrente, non-FF, remoto alterado, endpoint não permitido, credencial ausente, resposta perdida e reconciliação sem segundo push |
| Build | Múltiplos projetos com defaults/overrides; projeto sem MCP; Dockerfile ausente; argumentos/versionamento corretos; snapshot, limites, cancelamento e timeout |
| Scan existente | ID do pin diferente de scan histórico; rescan sem rebuild; scanner/base identificados; falha de scan não autoriza; imagem sem vínculo ao projeto recusada |
| Gestor | Associação projeto/servidor verificada; imagem compartilhada/referenciada protegida; perfil host preservado; ausência de associação não bloqueia build genérico |
| Persistência | Recibos antigos consultáveis; policy e alvo fixados por pedido; mudanças de configuração não reaproveitam silenciosamente intenção antiga; restart não duplica efeitos |
| Compatibilidade | Modo legado preservado, pares de versões incompatíveis diagnosticados, migração/rollback sem restaurar efeitos externos nem apagar recibos novos |
| Criação | Nome informado e interativo; bootstrap pulado; Git ausente/falha/skip; origin e Dockerfile ausentes; cadastro válido sem segunda aprovação; diagnóstico distingue operação não aplicável, configuração ausente e ponte indisponível |
| Clone | Owner com e sem perfil host; HTTPS aceito para clone mas transporte VCS não suportado diagnosticado; Dockerfile presente/ausente; inferências identificadas; falha de clone mantém contrato de limpeza; falha posterior permite retomada sem novo clone/commit |
| Configuração | Defaults sem metadados novos; precedência de campos técnicos e exceções host; inputs inválidos, symlink/escape, CAS concorrente, texto/campos autorais preservados; tentativa de inserir credencial, endpoint, mount ou privilégio host recusada |
| Navigator | Consultar, configurar, retomar e atualizar diagnóstico do alvo selecionado; projetos vigentes sem rebootstrap; deny de sessão mantido; alteração de metadados, origin ou perfil aparece na próxima resolução e segue revalidação de jobs |
| Fronteira de gestão | Trust da cápsula não concede poder host; associação MCP declarada sem prova não autoriza imagem; referência de perfil só muda por canal host autorizado, sem acesso genérico via HTTP/arquivo de projeto nem exposição de credenciais |
| Modelo | Pedidos naturais sem citar tools/CLI; descobrir projetos, publicar em destino permitido, construir segundo projeto, escanear pin existente, explicar configuração ausente e recuperar resposta perdida |

Executar testes dos pacotes afetados com Bun suportado pelo checkout e build;
verificar a versão efetiva. Os comandos abaixo partem de cada diretório indicado.
Na implementação, registrar a lista final de testes novos/direcionados e seus
resultados; não repetir suítes completas depois de resultados válidos sem delta.

```sh
# cwd: packages/positronic-projects
bun test test/registry.test.ts test/paths.test.ts
bun typecheck

# cwd: packages/positronic-mcp-docker
bun test test/runtime-client.test.ts test/maintenance.test.ts test/vcs.test.ts test/executor.test.ts test/managed.test.ts
bun typecheck

# cwd: packages/opencode
bun test test/runtime-tools.test.ts test/cli/positronic-vcs.test.ts
bun typecheck

# cwd: raiz do checkout; estes comandos não são testes de pacote
python3 positronic/scripts/positronic-fork.py catalog
bun run check:arch
bun run docs:capabilities:check
git diff --check
```

Adicionar testes de seleção/derivação e V1/V2 nos diretórios dos pacotes;
acrescentar os caminhos definitivos ao registro de execução. Para P4a, estender
testes existentes de cápsula, registry, clone, CLI Projects e bootstrap nos
pacotes correspondentes. Para P4b, estender testes de Projects Navigator e
executar testes direcionados/typecheck a partir de `packages/tui`. Se
Protocol/Server HttpApi mudar, executar `bun run generate` em `packages/client`
e verificar consumidores afetados. Estender o harness existente de qualificação
e registrar seu comando exato após definir as opções novas.

A prova natural deve incluir um projeto registrado depois da inicialização,
sem editar policy; em fixtures, confirmar efeitos e identidade fora da resposta
do modelo. Publicação externa, promoção e remoção reais dependem de escopo
operacional, não são pré-requisitos para os testes em ambiente descartável.

## 7. Migração e rollback

1. Capturar versões de agente/executor, schema, mapping de roots, policies,
   fingerprints e referências aos recibos, sem conteúdo de credenciais.
2. Gerar configuração nova em dry-run a partir do registro real e dos defaults.
   Distinguir grants, parâmetros técnicos e exceções; expor ambiguidades.
   Incluir diagnóstico dos projetos vigentes; metadados novos são opcionais,
   sem rebootstrap obrigatório. Inventariar os campos a corrigir, preservar keys,
   regras e conteúdo autoral e não sobrescrever configurações em massa.
3. Aplicar a configuração uma vez no deployment autorizado. Inclusões futuras
   de projetos não exigem regeneração de allowlist nem nova aprovação.
4. Usar troca coordenada de executor/agente e compatibilidade explícita. Guardar
   configuração e binários anteriores; não habilitar parcialmente um protocolo.
   Incluir versões de schemas da cápsula, adapters e skills; registrar o caminho
   compatível de leitura/restauração dos metadados novos antes da instalação.
5. Em falha, restaurar versões/configuração compatíveis e saúde do serviço.
   Manter recibos novos preservados em storage apropriado. Push, imagem criada
   e outros efeitos já concluídos não são desfeitos pela restauração da policy.

Revogação bloqueia efeitos futuros e não implica remoção de containers,
imagens, dados ou commits já publicados. Não apagar o projeto para testar
revogação no deployment real; usar fixture e preservar histórico.

## 8. Critérios de conclusão

- [x] C1 — Grants derivados cobrem todos os projetos válidos do registro
  utilizado pelo Navigator, com justificativa por operação não aplicável.
- [x] C2 — Novo projeto recebe grants automaticamente sem allowlist manual,
  reinício obrigatório ou confirmação por projeto; fechar na TUI não revoga.
- [x] C3 — Host valida identidade/placement e elegibilidade antes dos efeitos;
  alvos inválidos, removidos ou divergentes são recusados.
- [x] C4 — Publicação VCS passa em múltiplos projetos, preservando hooks,
  remoto fixado, FF/CAS, credenciais host, locks e recuperação.
- [x] C5 — Build/scan/SBOM funciona em múltiplos projetos e sem servidor MCP;
  a receita descreve configuração técnica e não constitui outro cadastro de grant.
- [x] C6 — Scan por ID de imagem existente produz evidência própria sem rebuild;
  Notes é revalidado contra o pin relido no momento da execução autorizada.
- [x] C7 — Associação de servidor, perfis, referências e ownership protegem
  autorização/promoção/remoção; cadastro não concede privilégios arbitrários host.
- [x] C8 — Permissões efetivas e grants de schedules são respeitados em V1/V2;
  contexto e tools descrevem corretamente cada projeto, inclusive além dos limites de listagem.
- [x] C9 — Compatibilidade, consulta histórica, dry-run de migração e rollback
  passam com evidências vinculadas a artefatos e sem reenvio de efeitos incertos.
- [x] C10 — Modelo demonstra o fluxo sem dicas de CLI/tools, em ambiente isolado
  e identificado, incluindo novo projeto cadastrado após startup.
- [x] C11 — ADRs, catálogo, capabilities, skills e contrato OCI estão coerentes;
  checks pertinentes passam e código não introduz ciclos ou outra identidade Effect.
- [x] C12 — Quando autorizada, implantação limpa é observada no launcher real:
  cobertura de todos os projetos, Notes e outro projeto, baseline/MCPs e rollback.
- [x] C13 — Perfis de autenticação nomeados selecionam uma identidade host por
  owner GitHub ou exceção de projeto, fixam revision nos recibos e rodam sem
  fallback entre contas nem exposição de credenciais.
- [x] C14 — `/project-create` e `/projects-clone` configuram os parâmetros
  admitidos e retornam diagnóstico operacional compartilhado, inclusive sem
  bootstrap interativo; faltas de Git/remoto/Dockerfile/perfil são explicadas
  sem segunda aprovação de grant e sem efeitos externos implícitos.
- [x] C15 — `/projects-navigator` consulta e mantém capacidades/configuração
  pelo mesmo contrato, permite retomar bootstrap e trata conflitos de edição;
  projetos vigentes preservam identidade, conteúdo e restrições sem rebootstrap.
- [x] C16 — Metadados técnicos e trust da cápsula não ampliam limites host;
  perfil e associação MCP exigem validação host, nenhum segredo entra na cápsula
  ou diagnóstico e gestão de exceções respeita o canal local autorizado.
- [x] C17 — Fluxo criar/clonar → diagnosticar → configurar/retomar no Navigator
  → operar sob autorização passa em fixtures e sessão nova, incluindo owner sem
  perfil, deny, configuração alterada e preservação de efeitos já concluídos.

Implementação, qualificação e implantação têm estados próprios. Não marcar
C12 com prova do checkout ou C6 com scan de outra imagem. O incremento só
recebe estado final de concluído quando os critérios operacionais aplicáveis
forem efetivamente satisfeitos; caso ainda sem autorização de implantação,
registrar implementação/qualificação prontas e implantação pendente.
Nesta rodada, a implantação foi autorizada, qualificada no launcher e está
ativa. O registro de conclusão P5/P6 abaixo fecha os critérios C14–C17 e o
incremento deste plano.

## 9. Registro de execução

| Etapa | Estado | Evidência |
| --- | --- | --- |
| Preparação documental | Concluída em 2026-11-06 | Decisão registrada; plano criado e indexado |
| Revisão de ciclo de vida | Aprovada em 2026-11-07; P4a/P4b implementadas e qualificadas | Bill aprovou as propostas de configuração operacional em criação/clone e gestão pelo Navigator. §4.7/4.8, P4a/P4b, matriz e C14–C17 incorporam o delta; ADR 0007, bootstrap, adapters e Navigator registram configuração limitada, diagnóstico e retomada. Qualificação concluída em P5/P6 em 2026-11-08. |
| P4a — configuração em criação/clone | Implementada e qualificada em 2026-11-08 | `project.json` aceita metadados técnicos validados em create/clone e update CAS. Os templates executam `runtime_capabilities` após sucesso mesmo com bootstrap pulado; bootstrap compara grants com Git/Dockerfile, distingue desconhecido e retomada usa cápsula existente. A skill global `project-bootstrap` foi atualizada pelo helper atômico e comparada byte a byte com a fonte (mode 0600). Paths não confiáveis não elevam poderes host. C14/C17 passaram nas fixtures. |
| P4b — gestão no Navigator | Implementada e qualificada em 2026-11-08 | Aba `capabilities`/tecla 5 tem diagnóstico e refresh de VCS/imagens, refs, permissões, associação managed e estados de perfil/owner/revisão; falta de contexto/Dockerfile/`.dockerignore` é explicitada. `/metadata` usa adapter validado/CAS. Identidade host excepcional está limitada ao canal local de policy: a UI informa a ação host necessária e não expõe edição de policy. Sessão é revalidada na invocação nativa. C15/C17 passaram no launcher e nos testes CAS. |
| P4 — contexto, tools e orientação | Implementação e qualificação concluídas em 2026-11-08 | RuntimeAccess autoriza sempre no root host identificado exclusivamente pelo projeto; roots OCI traduzidos permanecem só no payload de build/scan. Identificadores alternativos ausentes/divergentes não fazem fallback. RuntimeClient filtra a visão em cache por projeto sem cachear permissões; V1/V2 compartilham contratos/orientação, e CLI VCS/manutenção aceitam `--project` em capabilities. System Context e skill `project-bootstrap` explicam seleção explícita, estados separados e limites. ADR 0054/contrato OCI atualizados. Sem alteração ao HttpApi; geração de clientes e catálogo de incorporados não se aplicam. Skills instaladas não foram mutadas; a fonte versionada está pronta para o fluxo suportado. |
| P0 — contratos/inventário | Concluída em 2026-11-07 | Ver §5 “Decisões fechadas em P0” e “Cobertura observada”: registro validado = 14 cápsulas/15 diretórios com um órfão; na baseline, policy legado (dois roots VCS, uma receita de manutenção), 12 projetos Git, 11 owners Bill, um owner `fabiopolli`, dois sem remote e sete Dockerfiles. Defaults/schema/canal host definidos; ADRs 0007/0054 atualizadas. Placement Docker configurado com roots host/agent iguais. Liveness systemd não foi afirmada em P0 por bloqueio do user bus; foi verificada na execução P5/P6. Nenhum segredo foi lido e nenhuma policy/serviço/imagem foi alterada durante P0. |
| P1 — resolução/grants | Implementação e qualificação concluídas em P5 | `ProjectRegistry.registered()` combina a validação leve de `Registry.owners()` com um alias público único; `identify()` aplica o mesmo mapeamento em RuntimeAccess, VCS e manutenção. Roots de build usam tradução host/OCI configurada e validada. Perfis VCS versionados implementam precedência por projeto, owner e default. Diagnósticos estruturados separam permissões, aplicabilidade e estado de owner/profile; remoção, invalidade, identidade divergente e paginação/limite estão cobertos pela matriz direcionada C3/C8 e pelos resultados live C14/C17. |
| P2 — VCS | Implementação e deployment concluídos; qualificação operacional em P6 | Loader combina grants estáticos legados com os derivados do registro, seleciona remote/auth/checks no host e atualiza a policy em capabilities e antes da admissão. A seleção e o fingerprint da policy ficam no job; execução mantém FF/CAS, hooks, locks, recibos e recuperação. Suítes e harness publicaram em remotes bare; a migração ativa foi validada no servidor com 11 grants e perfis/revisões nomeados. |
| P3 — imagens/scan existente | Implementação e deployment concluídos; scan Notes live confirmado em 2026-11-07 | Grants dinâmicos mantêm scan para projetos sem Dockerfile e anunciam `buildAvailable`; overrides técnicos host e snapshots/fingerprints de build preservados. Cada comando externo relê policy e revalida grant; scan revalida vínculo managed/receipt com projectKey. Build/scan não requerem MCP; operações do gestor seguem separadas. Fixtures e harness passaram. Após associação host explícita `percival-notes-mcp` → `notes`, o scan live do pin Notes passou; outras operações de imagem não foram executadas. |
| P4 — superfícies/contexto | Implementação e qualificação concluídas em 2026-11-08 | Schema/tool registrada em V1 e V2, CLI `maintenance scan`, paginação, capabilities, docs geradas e templates atualizados. As Global Skills `vcs-publication` e `mcp-docker-workflow` foram atualizadas pelo helper suportado após revisar os diffs; os arquivos instalados coincidem com os templates e mantêm mode 0600. `globalSkillDirectory()` foi corrigido para apontar a `SKILL.md`, permitindo dry-run/aplicação de upgrades. A skill Workshop passou 12 testes/43 expectations e typecheck. |
| P5 — qualificação/migração | Concluída em 2026-11-08 | A matriz, os testes direcionados, typechecks dos quatro pacotes, arquitetura, docs e catálogo passaram; dry-run cobre os 14 projetos válidos sem revelar credenciais; a fixture integrada demonstrou create/clone, diagnóstico, atualização CAS no Navigator, build/scan, owner sem perfil e deny sem efeito remoto. Veja [conclusão P5/P6](#conclusao-p5-p6-2026-11-08). |
| P6 — implantação | Concluída em 2026-11-08 | Release limpa `0.1.0-dev.43b38ff5cc1b` ativa no launcher; versão, health, seis MCPs prontos, zero sessões, evidência Notes/fixture e backup de rollback conferidos. Veja [conclusão P5/P6](#conclusao-p5-p6-2026-11-08). |

Verificações direcionadas em 2026-11-06: `packages/positronic-mcp-docker`
— `bun test test/maintenance.test.ts test/vcs.test.ts test/project-registry.test.ts
test/runtime-client.test.ts test/executor.test.ts` (25 pass, 0 fail) e
`bun typecheck` passaram antes de `image_scan`; `bun test
test/maintenance.test.ts` depois de `image_scan` passou (7 pass, 0 fail).
`packages/opencode` — `bun test test/runtime-tools.test.ts` passou; V2 passou
após registrar a tool. Ao final, Docker passou 26 testes/134 expectativas e
OpenCode passou 4 testes/50 expectativas; os dois typechecks passaram.
`bun run docs:capabilities:check`, `bun run check:arch` e
`python3 positronic/scripts/positronic-fork.py verify` passaram. O replay
isolado em `/tmp/positronic-registered-project-grants-replay` aplicou os 26
patches sem conflitos: base `3dd1b3053979971d8eb03ef37b29de07b892d95c`,
resultado `79364f9d973a0c72dbc55e2a033ab1a61dcee386`, catálogo
`023d9d55e88417eb01b3f6f65d3a17975115a982a0b37765b0ad8ab267a2e3c9`.
As linhas de whitespace nos patches 0040/0044 são prefixos de contexto de
unified diff aninhados; `positronic/upstream/patches/.gitattributes` configura
essa exceção somente para artefatos `.patch`, e `git diff --check` passa. Teste
de paginação usou 30 grants e confirmou páginas de
24 e 6. Scan do fixture provou recibo/hash com scanner stub; não qualifica o
pin Notes nem scanner/Engine reais. Não declarar C1–C12 concluídos.

Dry-run adicional em 2026-11-06 leu somente policies sanitizadas de
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0`, copiou
para `/tmp` defaults de autenticação/checks de uma entrada existente e chamou
os loaders reais com `$POSITRONIC_PROJECTS=/home/bill`. Resultado: 14 owners,
12 raízes cobertas por grants VCS, duas sem remoto compatível/branch local;
sete receitas para roots com Dockerfile e `.dockerignore`, sete sem Dockerfile.
Nenhuma policy real foi escrita. A lista completa não reproduzida aqui é a
saída sanitizada da cobertura registrada nesta execução.

Pin Notes relido em `/home/bill/.positronic/mcp/registry.json`: servidor global
ativo `notes`, imagem local e autorização já existentes; ID
`sha256:c1f36791f649c50c74c7f90e02708d1f415b114500bcfcfc5bb0626a2a6ac050`, tag
`percival-notes-mcp:0.1.5-5d761f7`. Scan somente leitura via Trivy 0.76.1 com
banco atualizado em 2026-11-07 produziu `/tmp/positronic-notes-pinned-image-scan.json`
(SHA-256 `21ee95932d9cbb725ac9a67fabc6dc5f430d3954d51c51a04611e92d15e5fac8`, 2
results, 0 vulnerabilidades). Este resultado confirma o pin e a imagem, mas
não substitui recibo do `image_scan` novo nem prova no launcher.

Requalificação direcionada em 2026-11-07, Bun 1.4.4: em
`packages/positronic-mcp-docker`, `bun test test/vcs.test.ts
test/maintenance.test.ts` passou (23 testes, 118 expectativas) e `bun typecheck`
passou; em `packages/positronic-projects`, `bun test test/registry.test.ts
test/paths.test.ts` passou (50 testes, 117 expectativas) e `bun typecheck`
passou; em `packages/opencode`, `bun test test/runtime-tools.test.ts
test/cli/positronic-vcs.test.ts` passou (3 testes, 44 expectativas) e
`bun typecheck` passou. O teste VCS expandido publica em três remotes bare,
incluindo um projeto cadastrado após startup, sem editar policy. A nova fixture
seleciona duas identidades para o mesmo owner por default/override, recusa owner
não mapeado e invalida um job quando a revisão muda durante checks. As suítes
confirmam seleção dinâmica, atualização de grants, scan independente de build,
autorização de sessão e CLI; não provam a publicação pelo launcher real.
`positronic-fork.py catalog` regenerou 26 patches/1307 paths com o prefixo Git
padrão e `positronic-fork.py verify` passou; `bun run check:arch`,
`bun run docs:capabilities:check` e `git diff --check` passaram.

Atualização de recibos em 2026-11-07: `maintenance.test.ts` e
`runtime-client.test.ts` passaram (8 testes, 53 expectativas) e o typecheck do
package passou após incluir no recibo o gate, versão Trivy e metadados da base
quando retornados por `trivy --version`. O receipt Notes acima confirmou os
campos no fluxo real do executor em processo isolado.

Tradução de roots em 2026-11-07: `registeredProjects.projectRootTranslation`
agora mapeia um prefixo host canônico para OCI e falha fechado se algum projeto
registrado ficar fora do prefixo. A fixture confirma dois roots distintos e
descoberta do terceiro projeto após startup; `bun test test/maintenance.test.ts
test/runtime-client.test.ts` passou (8 testes, 55 expectativas) e o typecheck do
executor passou. O deployment corrente segue sem tradução porque os paths
host/agent são iguais.

Skill Workshop em 2026-11-07: corrigido `globalSkillDirectory()` para resolver
`global-skills/<name>/SKILL.md`; `bun test test/seed-templates.test.ts` passou
(12 testes, 43 expectativas) e `bun typecheck` passou em
`packages/positronic-skill-workshop`. Os diffs revisados atualizaram as Global
Skills `vcs-publication` e `mcp-docker-workflow` via `upgradeSkill`; ambos os
arquivos em `$POSITRONIC_HOME/global-skills` agora coincidem byte a byte com os
templates e estão mode 0600. O template MCP mantém o encaminhamento da política
OID/CAS para a skill VCS dedicada.

Build de trabalho mais recente em 2026-11-07 pelo comando suportado
`python3 positronic/scripts/positronic-docker-build.py --allow-dirty
--output /tmp/positronic-registered-project-grants-build-20261107T1406Z`:
commit-base `ba761b884bbfab13943d958736b7e35b1cdb98c8`, árvore source
`bce4476da4130bdf0ae78634a79056edcdbc306a750714f161eb9fd1cada7746`, versão
`0.1.0-dev.ba761b884bbf.dirty.bce4476da413`, tag
`positronic:dev-ba761b884bbf-dirty-bce4476da413`, image ID
`sha256:3bee77de06b2c7d079bf7f6aa66bfbbdca3fce392c877e73a5efbbfbddba66c7`.
Build usa Bun 1.3.14 no container, Debian snapshot `20261102T000000Z` e os
digests pinados no script; o record completo está em
`/tmp/positronic-registered-project-grants-build-20261107T1406Z/build-record.json`.
É imagem local de trabalho marcada dirty, não release limpa nem promoção; o
build não instalou nem reiniciou serviço. As imagens dirty anteriores
`sha256:49f3cd8bd84053f2f5fe5fb3da54e88cb3d312af064ce21993466d7be4f25819` e
`sha256:9497e3142ba926d5687e3b1f2bc78675443a3ebb3a25b0c00c215c3547aab67a`
também permanecem locais. Ainda faltam a matriz restante, perfil/decisão de
acesso para o remoto `fabiopolli`, dry-run/rollback completo e qualificação no
launcher.

Observação operacional somente de leitura em 2026-11-07: `positronic-docker.service`
e `positronic-docker-executor.service` ativos; `positronic-broker-native.service`
inativo; seis containers MCP Positronic ativos. A unit tem drop-in para
`POSITRONIC_EXECUTOR_VCS_POLICY_FILE` e também referencia a policy de manutenção.
O arquivo VCS ativo continua legado, com entradas diretas para
`alternative-positronic` e `weather`; não foi editado para esta execução. Nenhuma
policy ou serviço foi alterado; a imagem dirty recém-construída permanece local
e fora do deployment ativo. P6 segue pendente até P0–P5, candidata limpa e
baseline operacional completo.

Qualificação do recibo `image_scan` em 2026-11-07: o pin Notes foi relido do
inventário managed e o loader de policy real resolveu uma associação temporária
`percival-notes-mcp` → `notes`, fora do deployment. Com Trivy 0.76.1 e DB v2
atualizado em 2026-11-07, o job `e1f70a7f3d82ab226a8ebd03e4d858bac17bee02e99856cb5f436ba4ac2b3537`
terminou `succeeded`, zero findings, gate LOW/MEDIUM/HIGH/CRITICAL, scanner hash
`91769eafd085df37ae46ba540a6431c7b5dc6928fa527710c146c2a2db395581`, scan hash
`f9a80c6a35fd6c9b69f1d47da19289dc614e66e8208a18f507c1931f76730a45` e SBOM hash
`57ee22c89fc994edf5892b59ff7852b1ebd45eae077e2d37e7cdcc5d6d7483fd`. O receipt
privado está em `/tmp/positronic-notes-image-scan-qualified-Jcp2o4/receipts/`.
`maintenance.ts` agora persiste gate, versão do scanner e versão/datas da DB
quando informadas pelo Trivy; `runtime-client.ts` propaga esses campos e testes
cobrem sua persistência/reabertura. Nenhuma imagem ou policy ativa foi alterada.

Dry-run de migração adicional em 2026-11-07 usou os loaders reais com uma cópia
temporária das policies e o perfil `github-bill-kopp-ai-dev` apontando para as
referências locais existentes, sem ler chave privada. Resultado: 11 grants VCS
para remotes do owner Bill, com a exceção `.githooks/pre-push` preservada para
`alternative-positronic`; um projeto com remote `fabiopolli` ficou sem grant por
falta de perfil compatível, dois sem remote utilizável ficaram não aplicáveis,
e sete receitas de build foram derivadas. A fixture não alterou o executor, a
policy real nem a imagem. Evidência temporária sanitizada:
`/tmp/positronic-grants-migration-dryrun-SANUHL`.

Harness atualizado executado em 2026-11-06 contra a candidata limpa `bce6afa42`
(versão `0.1.0-dev.bce6afa42bf2`, image ID
`sha256:ea9c2607a68f105760a24cb28dd095257c78ec3b192df3dd9b3812ab0d3d7665`),
Bun 1.3.14 e MinimAX configurado read-only. Evidência sanitizada em
`/tmp/positronic-runtime-qualification-wctw_353/qualification.json`. O agente
global, sem workspace registrado selecionado, descobriu `late-project` criado
depois do startup; publicou um commit em bare remoto, recuperou resposta perdida
sem segundo push; construiu fixture e late-project; emitiu scan independente da
imagem da fixture; e concluiu os fluxos de autorização/remoção e recusa de ref.
Assertions verificaram recibos, referência Git e operações host. Contagens:
`vcs-publish=1`, `maintenance-submit=2`, `maintenance-scan=1`,
`maintenance-authorize=3`, `maintenance-remove=5`; três receipts únicos de imagem
(dois builds e um scan), todos bem-sucedidos. A contagem de authorize/remove
mostra tentativas/reconciliações adicionais do modelo; o harness não prova ainda
que o agente minimize chamadas mutantes. A branch forbidden não foi criada.
Container e imagens de fixture foram limpos. O candidato OCI permanece somente
no Docker local; nenhum serviço/release foi instalado ou reiniciado.

Registrar aqui datas, commits, comandos/resultados, versões, fingerprints,
IDs de jobs, image IDs/digests e caminhos de evidência sanitizada. Não copiar
tokens, chaves, payloads sensíveis ou logs arbitrários. Commit e push somente
quando solicitados, com hooks preservados e sem PR ou segundo owner obrigatório.

Incremento de metadados em 2026-11-07: commit anterior solicitado por Bill
`5f8c8fc9c` registra o diagnóstico nos templates. Na continuação, `ProjectMetadata`
aceita somente displayName/description; `Registry.updateMetadata` preserva
campos autorais e usa expectedMtime. CLI `projects read-metadata` e
`update-metadata --file --expected-mtime` substituem a exceção de escrita direta
da skill. O endpoint de arquivos agora protege os demais campos de
`project.json`; Navigator oferece a aba/tecla 4 e editor CAS correspondente.
Nenhuma rota pública foi adicionada e o schema v1 permanece compatível.
Semáforo de escrita cobre registries do mesmo processo; não constitui lock
contra editores externos ou outras instâncias CLI, limite a resolver antes
de declarar CAS multiprocesso qualificado. Build/scan sem Dockerfile foi
corrigido na orientação: ausência de Dockerfile afeta build; scan de imagem
existente usa associação/recibo próprios. Não foram instaladas skills nem
alterados serviços/policies. P4a/P4b e C14–C17 permanecem parciais.

Verificação do incremento de metadados (Bun 1.4.4): `packages/positronic-projects`
— `bun test test/registry.test.ts` passou (32 testes, 85 expectations), incluindo
preservação de campos, rejeição de settings host, conflito concorrente entre
registries, remoção de descrição e identidade preservada; `bun typecheck`
passou. `packages/tui` — suites `projects-tabs`, `projects-keymap-smoke`,
`projects-edit` e `projects-wireframes` passaram (63 testes, 219 expectations,
14 snapshots); snapshots revisados incluem somente a nova aba/atalho/rodapé;
`bun typecheck` passou. `packages/opencode` — `bun typecheck` passou. Catálogo
regenerado com prefixo Git padrão (26 patches/1307 paths/7273 sources);
`bun run check:arch`, `bun run docs:capabilities:check` e `git diff --check`
passaram. Não há prova de execução no launcher instalado; o incremento não
fecha P4a/P4b nem autoriza implantação P6.


Execução de P3 — 2026-11-07: implementada a independência entre aplicabilidade
do build e grant de scan (`buildAvailable` opcional, legado assume build).
Defaults dinâmicos aceitam `versionFile` host opcional; receitas estáticas
continuam como overrides completos e prevalecem sobre a derivação automática.
Imagem é associada por inventário managed exato ou recibo de build com contexto
e identidade do projeto; recibo legado exige fingerprint exato. Servidor local
exige vínculo key/root, inclusive quando seu ID aparece na receita host.
A policy é relida antes de cada comando externo. Retry de intenção existente,
consulta e cancelamento seguro não exigem reativar grants revogados.

Fixtures executam snapshot real de dois projetos e comandos Engine/Trivy
controlados, sem acesso ao Engine operacional. Cobrem build genérico sem MCP,
scan sem Dockerfile, imagem não associada, scan reprovado com evidência,
revogação após snapshot antes do primeiro comando Engine, retry com policy
indisponível e leitura de recibo legado sem modificar bytes. Essa evidência
não substitui qualificação pelo launcher nem altera o pin Notes.

Verificações deste delta com Bun 1.4.4: `packages/positronic-mcp-docker` —
`bun test test/maintenance.test.ts test/runtime-client.test.ts
test/project-registry.test.ts` passou (11 testes, 77 expectativas), e
`bun typecheck` passou. A suíte `test/executor.test.ts` também passou neste
ciclo (três testes); não precisou ser repetida após ajustes restritos à
manutenção e seus testes. `positronic-fork.py catalog` regenerou os 26 patches
com prefixos Git padrão, incluindo o delta pendente de P1/P2;
`bun run check:arch`, `positronic-fork.py verify` e `git diff --check` passaram.
Nenhuma policy ativa, serviço ou imagem operacional foi alterada; alterações
continuam no workspace, sem commit/push.

<a id="execucao-p5-p6-2026-11-07"></a>

### Execução consolidada de P5 e P6 — 2026-11-07

**P5 — fixtures, migração e candidata.** Com Bun 1.4.4, passaram as suítes
direcionadas `positronic-projects` (109 testes/291 expectations),
`positronic-mcp-docker` (66/387), `opencode` (8/110) e `tui` (64/222), além
de `bun typecheck` nos quatro pacotes. A correção do Navigator inclui o atalho
5 e snapshots atualizados. `positronic-fork.py catalog`/`verify` (26 patches,
1307 paths, 7273 sources), `bun run check:arch`,
`bun run docs:capabilities:check` e `git diff --check` passaram. O template
versionado `project-bootstrap/SKILL.md` foi sincronizado à fonte aprovada e o
catálogo regenerado antes do build.

O dry-run com os loaders reais está em
`/tmp/positronic-registered-grants-dryrun-20261107/report.json`: 14 owners
válidos; 11 grants VCS (9 derivados e 2 estáticos preservados), 1 owner sem
perfil (`fabiopolli`), 2 projetos sem remote utilizável; 14 receitas de
manutenção (7 build disponíveis e 7 indisponíveis por configuração). Nenhum
segredo foi lido ou incluído na evidência. O harness natural passou em sessão
nova e candidata identificada em
`/tmp/positronic-runtime-qualification-54f3d3fw/qualification.json`, cobrindo
descoberta global, publicação bare, resposta perdida/recuperação, build e
rescan, projeto registrado após startup, autorização/remoção e ref negada.
Três receipts de imagem passaram e os recursos de fixture foram limpos.

A candidata limpa foi compilada com Bun 1.3.14 em saída exclusiva
`/tmp/positronic-registered-project-grants-build-p5-f9a24a2f`: commit isolado
`f9a24a2fc0b833c57045df9b50f4c3c0e3986cc3`, árvore
`9efc755d35d2121e48487fccf4e32313160ec9a01e58d6c1ad56e0782cd90ca6`, versão
`0.1.0-dev.f9a24a2fc0b8`, image ID
`sha256:95a54d3bce1582c018e45ec38f92835f5d5e5a61883b8efb53d9930ce2af1be6` e
executor SHA-256 `e137db1646318d60341c9400dd7d948b3e884b0f4ba8e87e04ba91e1200993f4`.
O build record registra `dirty=false`, arquitetura amd64, snapshot Debian e
hash do catálogo. O scan Notes isolado pelo executor está provado pelo job
`e1f70a7f3d82ab226a8ebd03e4d858bac17bee02e99856cb5f436ba4ac2b3537` e pelos
hashes registrados acima; não prova execução no deployment.

A qualificação P5 permanece **parcial**: a matriz inteira da seção 6 e o
percurso ponta a ponta de criação/clone/retomada, CAS concorrente e owner sem
perfil pelo Navigator ainda não foram exercitados em sessão nova. C14, C15 e
C17 não são fechados por testes unitários ou snapshots.

**P6 — implantação e estado operacional.** Antes da troca, o deployment Docker
estava em `0.1.0-dev.6a8cb504ad8d`, sem sessão ativa, seis MCPs prontos e
recibos VCS/imagens preservados. O native service continuou inativo. A
implantação guardou backup em
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/backups/registered-grants-20261107T211614Z`,
incluindo Compose/deployment, executor e policies anteriores, units/drop-in,
manifest/build record e rollback. A troca preservou paths, HOME, opt-ins,
credenciais, serviços externos e recibos. O serviço Docker foi reiniciado e
segue saudável; `/home/bill/.local/bin/positronic --version` e o processo do
servidor confirmam `0.1.0-dev.f9a24a2fc0b8` e o image ID acima. Os seis MCPs
continuaram prontos; imagens MCP e containers Nanobot/Percival não relacionados
foram preservados; os oito recibos de baseline permaneceram presentes. Policies
ativas: VCS SHA-256
`84f7dba25cc3fe628730b1ae75bf4188de00a9a11a5b42cdde72aa53de09e99b` e
manutenção SHA-256
`85c90cea3cf7db8eac0aee5a51015fbbc89b8f4d05b2f870b1b1bac1a1084d6d`.

As duas primeiras tentativas de troca acionaram rollback automático por uma
asserção de identidade de containers que classificou a recriação normal dos
MCPs e o reconciler como alteração inesperada; uma tentativa também encontrou
falha transitória no comando de restauração, e o `Restart` do systemd recuperou
o release anterior. A guarda foi corrigida para comparar nomes lógicos e digests
dos seis MCPs, excluindo o reconciler; a terceira troca passou com imagens,
recibos e containers não relacionados preservados. O backup e o caminho de
rollback continuam disponíveis.

No servidor implantado, `maintenance capabilities` confirmou 14 diagnósticos
VCS (9 `granted`, 2 `static-override`, 1 `owner-profile-missing`, 2
`no-remote`) e 14 receitas de manutenção (7 build disponíveis, 7 não
disponíveis). Evidência sanitizada:
`/tmp/positronic-registered-grants-deployed-capabilities.json`. A TUI aberta
pelo launcher habitual em sessão nova carregou 15 itens do Navigator (14
cápsulas válidas e o órfão observado em P0); a aba Capacidades/tecla 5 foi
alcançada. O inventário e todos os estados foram comparados pelo CLI suportado
no servidor. Não foi concluída a operação em projeto descartável pelo launcher.

**Atualização operacional — associação Notes e scan live (2026-11-07).** Bill
autorizou explicitamente a associação do projeto registrado
`percival-notes-mcp` ao servidor MCP global `notes`, cuja imagem local continua
com o ID `sha256:c1f36791f649c50c74c7f90e02708d1f415b114500bcfcfc5bb0626a2a6ac050`.
A policy host de manutenção agora contém a receita `canonical` para esse projeto
com `serverId: notes`; os defaults técnicos foram preservados (`Dockerfile`,
`linux/amd64`, rede `none`, 120 s, 1000 arquivos, 16 MiB, report-only). A
associação permite autorização de imagem sob o contrato existente, inclusive
para builds; nesta execução só foi solicitado e executado um scan somente leitura.

Antes da gravação, deployment saudável em `0.1.0-dev.f9a24a2fc0b8`, zero sessões
ativas e pin conferido no inventário managed. Backup da policy:
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/backups/notes-server-association-20261107T224047Z`.
SHA-256 anterior `85c90cea3cf7db8eac0aee5a51015fbbc89b8f4d05b2f870b1b1bac1a1084d6d`;
novo SHA-256 `31cad700b018cbba2b7ccee3024d9009270ae21ddb9c15c5112a2cfca61ea2c1`.
O executor confirmou associação `verified`, manteve 14 receitas e
`buildAvailable: true`; serviços não foram reiniciados.

Em sessão operacional nova, `runtime_capabilities` expôs a associação verificada
e o scan pelo pin exato terminou no job
`7f58130638730befa4c070341dde89af860c942dad4ccb81c03153e8f448df21` (`scan`,
projeto `percival-notes-mcp`, receita `canonical`, `succeeded`, exit 0). O recibo
persistido contém `recipeSha256`
`b98957d6bf0d146a9e53cfc9d12217455ee183f56f70d3e5a8731f140d8194a7`, `scanSha256`
`6f5378db9632bed566b3f50f9eea1e650e5510c78036f7ab04e5645959adad63`,
`sbomSha256` `f5ff768e176ba35864faae992355f82c4adb4db998cd9cc4a822731ab25809f2`,
Trivy 0.76.1 (`scannerSha256`
`7689b4dacbf7f73c3182005654b07aa84c7f63e060201f09de748b31610c739f`), DB v2,
gate report-only e zero findings. Nenhum rebuild, authorize, promote ou activate
foi executado. O recibo está em
`/home/bill/.local/share/positronic/docker-maintenance/7f58130638730befa4c070341dde89af860c942dad4ccb81c03153e8f448df21/receipt.json`.

**Atualização da qualificação P5/P6 — 2026-11-07.** Foram acrescentados casos
direcionados para C3 e C8. Em `packages/positronic-mcp-docker`,
`bun test test/vcs.test.ts` passou (16 testes/89 expectations): a renomeação de
um projeto registrado remove a identidade antiga, remover a fixture retira seu
grant, e uma cápsula invalidada deixa de ser elegível; submissões com essas
identidades retornam `unknown-repository` sem alterar o ref remoto.
`bun test test/project-registry.test.ts` passou
(1 teste/2 expectations), excluindo um diretório órfão do conjunto de owners;
`test/maintenance.test.ts` confirma tradução host/OCI e inclusão de projeto
registrado após startup. Em `packages/opencode`,
`bun test test/runtime-tools.test.ts test/runtime-tools-v2.test.ts` passou
(4 testes/47 expectations): V1 cobre denies de sessão, schedule sem grant,
grant explícito e paginação de 30 entradas (24 + 6); V2 cobre deny de sessão,
schedule sem grant e grant explícito. Typechecks de `packages/opencode` e
`packages/positronic-mcp-docker` passaram.

O Navigator agora trata conflito CAS de metadados com recarga, mesclagem dos
campos alterados e retry usando o mtime atual; os demais campos concorrentes,
incluindo `operations`, são preservados. O teste integrado de `ProjectsLayout`
simula conflito 409 e confirma que o retry altera somente `displayName`.
As suítes focadas de `packages/tui` passaram (59 testes/196 expectations,
3 snapshots), assim como `bun typecheck`. Essa evidência é do código do checkout;
não equivale à execução desse editor no launcher instalado.

No executor implantado foram criados dois alvos descartáveis, ambos com
`--skip-bootstrap`: `p6-capability-create-20261107` (projectKey
`a6RJSZ7n6BQBtJm82tQC7SZLWGt94LyqirReX1pKSSk`) e clone de repositório bare local
`p6-capability-clone-20261107` (projectKey
`QE6rHCGizS8SWvkCs0xlduX6jaa7gPVETmYhxjOlqqE`, commit
`d2dcd2df3785c2c55a6ca7f2a62c5c018f04a162`). Nenhum repositório externo recebeu
push. A comparação de capacidades manteve os diagnósticos/grants dos 14 projetos
válidos originais e acrescentou apenas as duas fixtures; o Navigator listou os
16 projetos válidos e o diretório órfão preexistente. A fixture de clone mostrou
`owner-profile-missing` para `fabiopolli`; ambas mostraram associação não
configurada e `buildAvailable: true`.

A fixture de criação foi construída e escaneada no job
`e1fb3f207540be150ba7b5c1e80be81ca46fa12fb8093b0df20f5afeb9cd2ecb` (`build`,
`succeeded`, fase `complete`, sem dirty inputs), commit
`32e4d304f1a32c048d46ec87f8516a78b45b1ef7`, image ID
`sha256:769803e544024fdd7d7b69960d804cb98be9ed5fa93e2d500526d03b46320982`,
context hash `64004b5293fffe5101820d12d02d1726fc9fcfd5da69fc4ae0c1cecec5e7d0f2`
e Engine SHA-256
`57ae74da2442b4382413e691d56abf49617d4e6eb1e5fac298b973fbd263c43f`. O recibo
inclui scan hash `535cb2f49d631d496791be14194991ee9a011a1747c678499af9c18e6bb0bd57`,
SBOM hash `31810ae10d9d43271d86810d7a00f50ccc939e7c0b1b80ec722e497ab178ac84`,
Trivy 0.76.1, scanner SHA-256
`509ebe5560eb2c288460124c70fc8c35734b470545647ecff35f186f81067a6f`, gate
`report-only` e zero findings. Build e scan ficaram ligados ao mesmo image ID;
não houve autorização, promoção ou ativação. O scan Notes anterior não foi
repetido.

C12 está fechado com a candidata limpa já instalada (`0.1.0-dev.f9a24a2fc0b8`,
image ID `sha256:95a54d3bce1582c018e45ec38f92835f5d5e5a61883b8efb53d9930ce2af1be6`):
o launcher e seus seis MCPs continuaram saudáveis, os checks de baseline e
rollback anteriores permanecem válidos, o pin Notes segue com o scan live
registrado acima, e a fixture fornece a verificação adicional de build/scan.
As alterações desta rodada não foram instaladas no deployment.

P5 e P6 continuam **parciais**: além da matriz da seção 6, resta o percurso
integrado C14–C17. Na primeira tentativa, o launcher/TUI carregou a fixture no
Navigator, mas a sessão não exibiu resultado de `/project-create` e o container
não tinha `$EDITOR` configurado; a tentativa live de edição CAS não persistiu.
Os fluxos novos e a retomada read-only abaixo substituem a observação anterior
de que as rotas de criação/clone não haviam sido exercitadas, mas não fecham o
fluxo integrado nem a gestão de metadados pelo Navigator.

As alterações de implementação anteriores desta execução foram enviadas a
`origin/main` no commit `484ffdccdc`; as alterações de testes/Navigator e esta
atualização documental ainda estão somente no checkout.

**Complemento de rotas no launcher e comparação após fixtures — 2026-11-07.**
Em sessões novas da TUI conectadas ao launcher instalado, `/project-create`
criou `p6-capability-create-ui-20261107` com `--skip-bootstrap` (projectKey
`mIDZmiPqLRT5MaOLboc5EqppoUe0mbWkEIbPLKMOIqM`, Git inicializado, sem commit ou
remote). `/projects-clone` clonou `p6-capability-clone-ui-20261107`
(`projectKey` `uPZiPXUovVQvlwPu_2vsWf_XlkwcgLJtV7tbkoq6ymc`) a partir do bare
local, também com bootstrap pulado; o HEAD é
`d2dcd2df3785c2c55a6ca7f2a62c5c018f04a162`. O rewrite de URL direcionou a
origem SSH para `file:///tmp/positronic-grants-p6-20261107/source.git`, com SSH
desabilitado no cliente; não houve conexão nem push externo. O diagnóstico do
clone informou `owner-profile-missing` para `fabiopolli`, preservando o estado
como configuração pendente, sem fallback de identidade.

Numa sessão TUI distinta, a skill `project-bootstrap` retomou a análise da
cápsula criada sem bootstrap e executou `runtime_capabilities` duas vezes,
além de leituras de arquivos, journal e memory. A sessão
`ses_e46f9730affeJzBtJElwVCJYSL` terminou com `finish: stop`, 11 mensagens,
21 chamadas de ferramenta e `runningSessionCount: 0`. O diagnóstico read-only
confirmou que a cápsula mantém projectKey e trust válidos, mas ainda contém o
PROJECT.md de template (134 linhas), descrição placeholder, Git sem commits e
sem remote, sem Dockerfile/README/código e sem `operations.image`. Não alterou
arquivos, policy, Git, journal ou memory; não fez build, scan, autorização,
publicação ou promoção. A retomada deve usar essa cápsula e key existentes;
falta preencher o brief/conteúdo e adicionar os insumos de Git/build se forem
desejados, sem recriar o cadastro.

O Navigator do launcher carregou 19 entradas após os novos cadastros: 18
cápsulas válidas e o diretório órfão preexistente. A consulta sanitizada de
capacidades no servidor confirma 18 diagnósticos VCS e 18 receitas de
manutenção, sem adicionar/remover grants: continuam 11 repositórios autorizados
(9 derivados e 2 overrides estáticos). As quatro fixtures explicam a variação
de estado: 9 `granted`, 2 `static-override`, 4 `no-remote` e 3
`owner-profile-missing`; manutenção tem 10 builds disponíveis e 8 indisponíveis.
O clone UI é uma das entradas sem perfil; criação UI é sem remote/Dockerfile.
Essa comparação usou a versão instalada `0.1.0-dev.f9a24a2fc0b8` e não leu
credenciais. O recibo build/scan anterior permanece vinculado à primeira
fixture registrada `p6-capability-create-20261107` e ao image ID
`sha256:769803e544024fdd7d7b69960d804cb98be9ed5fa93e2d500526d03b46320982`;
não repeti o scan Notes nem promovi imagens.

Essas evidências qualificam as rotas isoladas de create/clone, a descoberta
atualizada e a retomada read-only, mas ainda não constituem um único percurso
criar/clonar → diagnosticar → editar/configurar ou retomar pelo Navigator →
operar. A edição live via `$EDITOR` continua sem comprovação; conflito CAS e
preservação concorrente estão cobertos pelo teste do checkout, não por percurso
live. Portanto, C14, C15 e C17 continuam abertos; C3, C8, C12 e C16 continuam
fechados. P5/P6 seguem parciais, sem mutação do deployment nesta continuação.

**Pausa — Bill, 2026-11-07.** A execução foi pausada por solicitação do owner
após registrar as evidências acima. A retomada pendente é a matriz P5 restante e
o percurso integrado de gestão/retomada pelo Navigator; não há sessão ativa nem
mutação do deployment em andamento.

**Retomada e validação do delta do Navigator — 2026-11-08.** Bill pediu para
prosseguir com os itens restantes. Em Bun 1.4.4, passaram os testes direcionados
de `packages/positronic-projects` (`registry`/`paths`: 51 testes, 125
expectations), `packages/positronic-mcp-docker` (`vcs`: 16/89), `packages/tui`
(`projects-edit`, keymap e wireframes: 65 testes, 223 expectations, 11
snapshots) e `packages/opencode` (`runtime-tools-v2`: 2/12). `bun typecheck`
passou nos quatro pacotes. Também passaram `positronic-fork.py verify`,
`bun run check:arch`, `bun run docs:capabilities:check` e `git diff --check`.

A regeneração obrigatória do catálogo atualizou `positronic/upstream/patches.json`
e os patches incorporados 0040, 0042 e 0045 (26 patches, 1307 paths, 7273
sources). Esses quatro arquivos gerados ainda não estão commitados. O build
suportado sem `--allow-dirty` exige worktree limpa; portanto, não construí nem
instalei esta candidata, e a release ativa permanece na versão registrada em
P6. A próxima troca só deve ocorrer após formar uma candidata limpa com o
catálogo regenerado.

Em attach temporário ao launcher ativo, uma sessão nova abriu o Projects
Navigator, carregou 19 projetos e alcançou a aba Capacidades. A tentativa de
edição foi iniciada com o editor externo temporário, mas o alvo selecionado era
`alternative-positronic`, não a fixture; o conteúdo não mudou. A fixture
`p6-capability-create-20261107` manteve descrição e identidade intactas. Assim,
esta sessão confirma leitura/aba no launcher, mas não qualifica C14, C15 ou C17
nem substitui o percurso integrado com a candidata atual. Após encerrar os
attaches: zero sessões ativas, saúde `0.1.0-dev.f9a24a2fc0b8` e seis IDs MCP
habilitados em estado `ready`. Containers transitórios identificados pelos
horários dos attaches foram limpos; o reconciler manteve os seis MCPs prontos.

**Checkpoint anterior, antes da autorização operacional retomada.** Naquele
momento, C14/C15/C17, a matriz P5 restante e o percurso integrado P6 ainda
estavam abertos. Bill autorizou depois o commit/push e a continuação; a conclusão
evidenciada a seguir substitui esse estado parcial.

### Conclusão P5 P6 (2026-11-08)

Bill autorizou o commit/push do trabalho pendente e a execução restante do
plano. O commit `43b38ff5cc1bb40b9e64df1bd9460e79e9d82e0f`
(`chore(fork): regenerate catalog for registered grants`) está em
`origin/main`; o push passou pelo hook de typecheck (22 pacotes) e a árvore
ficou limpa. O catálogo gerado cobre 26 patches, 1307 paths e 7273 sources.
Build suportado, limpo e identificado:

| Campo | Resultado |
| --- | --- |
| Commit / source tree | `43b38ff5cc1bb40b9e64df1bd9460e79e9d82e0f` / `3ee91213af80b62debb65b9692e833c58d2b92a696f4fe351db485b8e7a8321d` |
| Versão / tag | `0.1.0-dev.43b38ff5cc1b` / `positronic:dev-43b38ff5cc1b` |
| Image ID | `sha256:ca19a3bbf515e856a587360cfeb15fbc6d2280523890892aad8136d194742e34` |
| Build record | `/tmp/positronic-registered-grants-final-43b38ff5/build-record.json`, `dirty: false`, Bun 1.3.14, linux/amd64 |
| Executor MCP | SHA-256 `e137db1646318d60341c9400dd7d948b3e884b0f4ba8e87e04ba91e1200993f4`, igual ao executor já instalado |
| Catálogo incorporado | SHA-256 `358d752b1ce2af4343ee0f22663fa9629788b7187c1ae5f19f8c2c93a826e404` |

**Verificações de P5.** Em Bun 1.4.4, passaram: `packages/positronic-projects`
— registry/paths (51 testes, 125 expectations) e typecheck;
`packages/positronic-mcp-docker` — VCS (16/89) e typecheck; `packages/tui` —
editor/keymap/wireframes (65 testes, 223 expectations, 11 snapshots) e typecheck;
`packages/opencode` — runtime-tools V2 (2/12) e typecheck. O caso CAS do
Navigator confirma retry após 409 aplicando somente `displayName` e preservando
campos concorrentes, inclusive `operations`. Também passaram
`positronic-fork.py verify`, `bun run check:arch`,
`bun run docs:capabilities:check` e `git diff --check`.

**C14 — criação e clone em sessão nova.** Na sessão
`ses_e44d4406bffe43gA5WgCcZeM3v`, `/project-create` criou
`p6-capability-final-create-20261108` (`projectKey`
`KDKb7I46AJOpPlcJCP66pyXtkPrNDowvG1sx3097ejw`) com bootstrap pulado e chamou
`runtime_capabilities`. O diagnóstico distinguiu permissões allow de
aplicabilidade: sem remote, profile ainda não derivável e Dockerfile. A mesma
sessão usou `/projects-clone` em um bare local descartável para criar
`p6-capability-final-clone-20261108` (`projectKey`
`l3WescCbTHj_BswLN5TyE66BtM3e5n6MdSEDbZC9Go4`), preservou o commit
`164ae725790d3d0f454860def901306a15a7c7f4` e explicou remote não suportado e
Dockerfile/`operations.image` ausentes. Nenhuma rota acessou rede externa.

**C15 — consulta e edição pelo Navigator.** A TUI da release ativa abriu o
Projects Navigator, selecionou a fixture pelo nome, abriu a aba Capacidades/5
e editou `.positronic/project.json` pela aba de metadados/tecla 4 e `$EDITOR`.
O adapter CAS mudou o nome para `P6-Navigator-CAS-verified`; a leitura posterior
confirmou que `createdAt`, descrição e `operations.image` foram preservados.
Antes, a atualização pela mesma rota validada de metadados adicionou a
configuração técnica e a API de Capacidades mudou de
`buildIssue: dockerignore-unavailable` para `buildAvailable: true` depois de
adicionar `.dockerignore`. A imagem managed permaneceu não associada.

**C17 — configuração, operação e deny.** A fixture criada recebeu um
Dockerfile mínimo, `.dockerignore`, payload e commit local baseline
`c5262f46ab2675db9bd364d42dc1d64147944968`. O job inicial
`590651822b4f61ef3a8ec9ee5a1e29d68727b921683e6fb8d821a6e21ed8d1d5` falhou
na fase `snapshot` com `context-invalid`, pois o cadastro com bootstrap pulado
ainda não tinha `HEAD`; nenhum build foi iniciado nessa tentativa. Com o
baseline válido, dois pedidos concluíram com o mesmo image ID
`sha256:73c6429ddf5c08a6c48cc69e55b40a302bea256aaa16e1ddad6aa5ce88671678`:
jobs `552e4753894a19b62177beb935d73074c2744632d07ededacfd4315948a058b4` e
`bececbb77a425f9470665422d010d8f557a8502901c98a3e615115ac9ab50523`, ambos
`succeeded/complete`, commit e recipe idênticos. No recibo `becec…`: contexto
`f45608ea682916920e20eac141b284d04b03fd0c747946c315f1ef4d1da78865`, scan
`1d7e8389e0cf5e52f3a522ac78d1258d0973d010390403cac3ac57aa1817ada7`, SBOM
`90a640bb83d5b879be2d7f2e4b2db4455cffd3e486c7f670e34c1205ccc41bc7`, Trivy
0.76.1, zero findings, gate report-only. O recibo marcou `dirty: true` porque
o commit de fixture também continha `.positronic/`, excluído do contexto por
proteção; o commit de origem e os quatro arquivos de build não mudaram entre os
dois jobs. Não houve autorização, promoção, ativação ou associação da imagem.

Para o deny integrado, o clone recebeu um origin GitHub sintético para
`fabiopolli`, rewrite obrigatório ao bare local de fixture e `core.sshCommand`
desabilitado. `runtime_capabilities` retornou `owner-profile-missing`; uma única
chamada nativa `vcs_publish` retornou `unknown-repository` antes do transporte.
O bare continua somente com `refs/heads/master`, o HEAD do clone não mudou, e
nenhuma policy ou credencial host foi alterada. O caso confirma que identidade
sem profile não ganha grant nem efeito remoto; denies de sessão/schedule e as
demais combinações permanecem cobertos pelos testes direcionados V1/V2
registrados nas seções anteriores.

Após registrar o resultado, as duas cápsulas de qualificação e o bare local
foram removidos pelo endpoint suportado após conferir seus projectKeys; os
recibos de build/scan foram preservados. Assim, os grants temporários das
fixtures não permanecem no registro.

**P6 — release ativa e baseline.** Antes da troca: deployment
`0.1.0-dev.f9a24a2fc0b8` saudável, zero sessões e seis MCPs habilitados/prontos.
Backup de rollback preservado em
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/backups/registered-grants-release-20261108T121536Z`.
Após a troca, `/home/bill/.local/bin/positronic --version` e `/global/health`
reportaram `0.1.0-dev.43b38ff5cc1b`; os serviços `positronic-docker.service` e
`positronic-docker-executor.service` ficaram ativos, os mesmos seis MCPs
(`agentmail`, `deep-research`, `khan-calendar`, `notes`, `osm`, `weather`)
ficaram `ready`, e não havia sessões ativas. Os attaches temporários foram
encerrados. Os checks de baseline e rollback anteriores continuam válidos; não
houve mudança em HOME, paths, secrets, policy de executor ou MCPs de terceiros.

**Resultado:** P5 e P6 concluídos; C1–C17 satisfeitos; release qualificada e
ativa. Não há intervenção manual pendente para este plano.
