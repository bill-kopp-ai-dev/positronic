# Plano — workflow skill para Docker direto e MCP Positronic

> **Revisão 2026-11-17 — [ADR 0057](../decisions/0057-native-agent-runtime.md):** A skill continua relevante para Docker do host e MCPs. Adaptar template, asset e upgrade de HOME para agente nativo; não instruir socket dentro do container do agente. Validar comandos reais, permissões, identidade do Engine, build/scan/autorização/ativação distintos e preservação de dados. A implementação e qualificação nativa permanecem pendentes.


| Campo | Valor |
|---|---|
| Status | Planejado; implementação da skill não iniciada |
| Data | 2026-11-13 |
| Owner e decisor | Bill Kopp |
| Origem | Pedido de Bill para planejar a edição direta da skill versionada após qualificar Docker CLI/Buildx no host |
| Capability | `mcp-docker-workflow` e distribuição de Global Skills |
| Fontes principais | [ADR 0055](../decisions/0055-trusted-host-docker-access.md), [plano Docker P0–P8](./closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md), [ADR 0013](../decisions/0013-skill-workshop.md), [ADR 0018](../decisions/0018-skill-management.md) |
| Registro técnico | Este plano; manter evidências, mudanças e limites aqui |

## Execução vigente para o alvo nativo

- [ ] Inventariar template, asset empacotado e cópia instalada; corrigir instruções de Docker do host e gestão MCP para execução nativa.
- [ ] Testar distribuição e upgrade em HOME isolado, preservando customizações; validar Engine e fluxos de scan, autorização e ativação.

As seções anteriores ao redirecionamento arquitetural, inclusive checklists de implantação OCI, são mantidas abaixo como evidência histórica; somente requisitos compartilhados compatíveis com as etapas acima permanecem aplicáveis.

## 1. Objetivo

Atualizar a skill `mcp-docker-workflow` diretamente em sua fonte versionada no
repositório, para que ensine o caminho operacional realmente disponível ao
agente: verificar Docker CLI/Engine/Buildx, construir candidatos locais com
metadados explícitos, inspecionar/scanear/gerar SBOM e piná-los pelo gestor
Positronic. A instrução deve distinguir esse caminho direto do pipeline host
tipado, sem confundir owners Percival e Positronic ou tratar uma build direta
como recibo gerenciado.

O trabalho posterior editará o template fonte e sua distribuição, não o arquivo
instalado em `$POSITRONIC_HOME` manualmente. A skill instalada deve ser comparada
com a proposta e atualizada somente por um mecanismo suportado que mostre o diff
e preserve customizações.

## 2. Evidência e problema observado

Em 2026-11-13, Docker CLI e Engine do host responderam em `default`, ambos na
versão 29.9.2; Buildx 0.39.0 e Compose 5.7.1 estavam disponíveis. Uma build local
com `VERSION=0.4.0` e `GIT_SHA=486ae19-dirty` produziu labels corretos, foi
escaneada e validada por MCP stdio (`initialize`, 12 tools e `khan_get_status`).
O gestor Positronic autorizou a imagem pelo ID local e a fixou no servidor
`khan-calendar`. Isso confirma o caminho local via `authorize-local` e
`update-image`, mesmo sem associação da receita gerenciada ao servidor.

As fontes e a cópia instalada divergiam: o template versionado já descreve
Docker direto, enquanto a Global Skill carregada nesta sessão ainda priorizava
recipes/recibos gerenciados e afirmava que CLI/socket poderiam não existir no
agente. Assim, o agente tratou `association: not-configured` como bloqueio para
uma operação que podia executar pelo Docker local e pelo gestor Positronic.

O fluxo também revelou uma segunda falha independente: sem `--build-arg
VERSION=... --build-arg GIT_SHA=...`, o Dockerfile emitia `0.0.0`/`unknown`.
Essa guarda foi corrigida no checkout Khan e o candidato foi construído com
argumentos explícitos. O scan encontrou um Medium (`CVE-2026-103022`, `urwid
4.0.5`, correção indicada `4.0.7`); nenhum finding High/Critical foi reportado.
O perfil de scan era report-only, portanto isso não foi tratado como scan limpo.

### 2.1 Estado observado nas fontes

| Superfície | Evidência | Implicação |
|---|---|---|
| Template fonte | `positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md` já introduz Docker direto, mas ainda reserva scan/SBOM/autorização ao pipeline managed e não orienta claramente a build direta seguida de `authorize-local` | Alinhar o fluxo completo ao ADR 0055 e à execução observada |
| Skill carregada | `$POSITRONIC_HOME/global-skills/mcp-docker-workflow/SKILL.md` tinha texto anterior ao acesso direto qualificado | Atualizações do template não implicam atualização automática do arquivo global instalado |
| Asset de runtime | `packages/positronic-skill-workshop/src/seed-templates.ts` usa `BUNDLED_SKILLS`; a lista atual não inclui `mcp-docker-workflow`, e não há espelho em `packages/positronic-skill-workshop/assets/` | Fechar como o conteúdo versionado chega à função de upgrade sem sobrescrever skill existente |
| Empacotamento | `positronic/build/package.ts` valida igualdade template↔asset para cada skill presente em `assets/` | Se a skill for empacotada para upgrade, manter o mirror byte a byte e testar o gate de build |
| Gestor MCP | `positronic mcp server` oferece autorização de imagem local, atualização por revisão, configuração, discovery e rollback | Manter pin/config no gestor; não editar registry/config/audit à mão |

## 3. Decisão de desenho recomendada

1. A fonte canônica permanece
   `positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md`.
   O editor direto é adequado nesse arquivo do projeto; não usar Skill Workshop
   para revisar um diff de código já rastreado no monorepo.
2. Empacotar uma cópia em
   `packages/positronic-skill-workshop/assets/mcp-docker-workflow/SKILL.md`,
   incluí-la em `BUNDLED_SKILLS` e validar sua igualdade com o template. Isso
   disponibiliza o conteúdo versionado ao helper de upgrade. A distribuição
   apenas torna o candidato disponível: `seedAll` não sobrescreve arquivo
   instalado e não substitui a revisão do diff.
3. Atualizar a skill global instalada pelo helper de upgrade existente em modo
   de proposta primeiro. Mostrar diff completo, identidade/tamanho/revisão atual
   e preservar arquivo editado. Aplicar somente depois da confirmação explícita
   de Bill para essa atualização global; não usar `cp`, `install` ou escrita
   direta no HOME.
4. Manter a gestão do servidor separada do build: Docker CLI/Buildx constrói e
   inspeciona a imagem local; `authorize-local`, `update-image`, `configure` e
   discovery/readiness continuam usando o gestor Positronic e suas revisões.
   Nenhum fallback executa chamadas Percival.

Não é proposta nova capability, executor genérico, alteração de registry ou
remoção do pipeline gerenciado. O pipeline continua disponível quando for
necessário recibo de job tipado, gate de scan do host ou `image_authorize` de
digest derivado. Sua associação de servidor é independente da autorização de
imagem local.

## 4. Escopo

### Incluído

- Editar a Global Skill no source tree e manter YAML frontmatter `name` igual a
  `mcp-docker-workflow`.
- Explicar os dois caminhos: build direto local e pipeline host-managed; definir
  quando cada um é apropriado e quais evidências cada caminho produz.
- Para uso direto, instruir verificação efetiva de `docker version`, contexto e
  Buildx; capabilities anunciadas não provam Engine saudável.
- Exigir `VERSION` de `pyproject.toml` e `GIT_SHA` de `git rev-parse`, registrar
  estado dirty/diff, plataforma/rede/comando, image ID e OCI labels. Rejeitar
  placeholders de release (`0.0.0`, `unknown`, `local`).
- Exigir scan e SBOM da imagem exata após build direto; registrar scanner/DB,
  formato/hash e findings. `report-only` ou geração de SBOM não significa scan
  sem vulnerabilidades.
- Orientar autorização local pelo ID completo e revisão atual, `update-image`
  com CAS, reaplicação da configuração invalidada, smoke por MCP e retenção do
  image ID anterior para rollback.
- Esclarecer que a associação da recipe managed não bloqueia o build Docker
  direto, e não deve ser contornada para usar `image_authorize`; a rota direta
  usa a autorização de imagem local do manager.
- Alinhar asset, lista de skills empacotadas, verificação de espelho, tests e
  documentação do seed/upgrade ao template versionado.

### Fora do escopo

- Editar diretamente `$POSITRONIC_HOME/global-skills/...`, arquivos privados do
  registry MCP, configuração do servidor ou audit log.
- Alterar ACLs/permissions, network policy, `localBases`, association grants,
  allowlist, mounts, toolchain ou defaults globais para fazer um caso passar.
- Atualizar/remediar agora `urwid` ou outros pacotes do MCP Khan; registrar o
  finding e sua versão corrigida indicada como follow-up independente.
- Construir, ativar ou pinar nova imagem como parte da edição da skill.
- Instalar a skill automaticamente em todos os HOMEs sem revisão do diff.

## 5. Etapas propostas

### P0 — Baseline e contratos

- [ ] Relê ADR 0055, ADRs 0013/0018, este plano e a lista de `BUNDLED_SKILLS`.
- [ ] Comparar o template versionado, asset empacotado quando criado e skill
  instalada; identificar qualquer personalização e registrar revisões/digests.
- [ ] Confirmar CLI `skill`/`skill-workshop`, `SeedTemplates.upgradeSkill`,
  `upgradeDiff` e os testes de permissionamento; não presumir que o helper está
  disponível na CLI instalada.
- [ ] Fixar a redação e precedência dos fluxos sem ampliar operações autorizadas.

**Saída:** diff de conteúdo proposto e caminho verificável de distribuição,
sem escrita no HOME real.

### P1 — Atualizar template e empacotamento

- [ ] Editar diretamente o template versionado com os fluxos e limites de §3–4.
- [ ] Criar/atualizar o asset espelho e registrar a skill em `BUNDLED_SKILLS` se
  o fluxo de upgrade empacotado usar essa lista; preservar `package.ts` como
  gate de igualdade, não duplicar conteúdo em outros templates.
- [ ] Atualizar docs/readme do Skill Workshop apenas se o contrato real mudar;
  não criar tool de build/pin nem relaxar a confirmação de Global Skill.
- [ ] Validar frontmatter, slug, tamanho e ausência de instruções contraditórias
  entre template e asset.

**Saída:** fonte e payload de upgrade rastreados em Git e consistentes.

### P2 — Testes proporcionais

- [ ] Executar `bun test test/seed-templates.test.ts` em
  `packages/positronic-skill-workshop` para preservar seed não destrutivo,
  diff antes de escrita, modo `0600` e tratamento de arquivo personalizado.
- [ ] Executar o teste de empacotamento/conformance que chama
  `positronic/build/package.ts`, confirmando `mcp-docker-workflow` incluída e
  template/asset byte-idênticos.
- [ ] Validar conteúdo da skill carregada em fixture HOME isolado e comparar com
  o arquivo versionado; não executar comando Docker só para provar redação.
- [ ] Verificar referência entre skill, ADR 0055, docs MCP e comando manager.

**Saída:** teste automatizado de seed/upgrade, packaging e consistência de docs;
sem build/scan de imagem não afetada.

### P3 — Proposta de atualização instalada (se solicitada)

- [ ] Produzir `upgradeDiff` para o HOME alvo em dry-run e verificar conteúdo,
  modo, dono e tamanho atuais; não exibir dados alheios.
- [ ] Mostrar o diff e aplicar somente a `mcp-docker-workflow` por helper
  suportado após confirmação global explícita; preservar backup/cópia anterior.
- [ ] Iniciar nova sessão e confirmar skill carregada com a versão atualizada;
  não afirmar que a edição do template atualizou o HOME automaticamente.

**Saída:** versão instalada comprovada ou registro claro de que somente a fonte
foi atualizada.

## 6. Critérios de aceitação

- Skill versionada afirma que Docker CLI direto é uma capacidade local que deve
  ser verificada no Engine; não afirma que a receita host é obrigatória para
  build direto.
- Instruções passam explicitamente `VERSION`/`GIT_SHA`, distinguem labels de
  release versus dirty dev candidate e registram contexto/diff do source.
- A skill não trata `network:none` como evidência de ausência de egress no
  resolve de bases/cache e exige obediência à policy efetiva do build.
- Build direto é declarado sem recibo managed; autorização local e promoção
  continuam protegidas por manager/revision/CAS; imagem anterior é preservada.
- Scan/SBOM referem-se ao image ID exato; findings, versão do scanner/DB e
  report-only são reportados com precisão.
- Sem edição direta em HOME/registry/config, sem alteração de container Percival
  e sem instruções de cleanup global/prune.
- Asset e template, quando empacotados, coincidem; testes do fluxo de upgrade e
  modo de arquivo passam.
- O update do HOME é uma operação distinta, diff-based e não destrutiva; a
  existência de autorização para editar o source no projeto não é tratada como
  aprovação implícita para sobrescrever uma instalação personalizada.

## 7. Riscos e recuperação

- **Drift template/installed:** identificar a revisão de ambos e usar upgrade
  com diff; nunca presumir que seed substitui existente.
- **Metadata errada na imagem:** argumentos obrigatórios e label validation no
  Dockerfile da aplicação permanecem evidência do projeto consumidor; a skill
  exige argumentos mesmo quando o Dockerfile permite defaults.
- **Scan interpretado como gate:** report-only não é scan limpo; avaliar findings
  pela policy efetiva sem inventar threshold ou waiver.
- **Cross-owner:** server ID, source repo e registry devem identificar Positronic;
  o container Khan atual pertence ao gestor Positronic, não ao Percival broker.
- **Rollback:** preservar texto anterior da Global Skill e o image ID instalado;
  reverter source por Git e instalação pelo helper autorizado, nunca editar o
  state do manager manualmente.

## 8. Registro desta revisão

- 2026-11-13: Bill pediu um plano para editar a skill diretamente no projeto e
  solicitou commit/push de todas as alterações locais em `main`. O template
  fonte difere da skill global carregada; `BUNDLED_SKILLS` e assets não incluem
  `mcp-docker-workflow`. Plan criado; template e instalação não foram alterados
  nesta tarefa.
- Evidência de contexto: Docker CLI/Engine 29.9.2, Buildx 0.39.0; candidato Khan
  `sha256:ab30f01f...`, version `0.4.0`, revision `486ae19-dirty`, scan Trivy
  0.76.1 com 1 Medium `CVE-2026-103022`; pin global atualizado pela interface
  Positronic. `server discover` retornou `cleanup-pending`, então readiness via
  gestor permanece evidência incompleta; smoke MCP direto passou.
