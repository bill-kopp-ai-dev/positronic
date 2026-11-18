# Plano — Issue 0032: diagnóstico do executor host

> **Arquivo histórico:** conclusão registrada no escopo e ambiente da época. A [ADR 0057](../../decisions/0057-native-agent-runtime.md) define execução nativa como alvo; este registro não comprova qualificação nativa nem encerra pendências de outras issues.


| Campo | Valor |
| --- | --- |
| Status | Concluído; pendência final de build Notes conciliada em 2026-11-09 com recibo e evidência F3 existentes |
| Data | 2026-11-08 |
| Owner e decisor | Bill Kopp |
| Origem | [Issue 0032](../../issues/closed/0032-host-executor-failures-are-not-diagnosable-by-the-agent.md) |
| Base | [ADR 0054](../../decisions/0054-oci-mcp-executor.md), [plano 0031](./POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md), [grants registrados](./POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md), [descoberta](./POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md) |

## Objetivo e limites

Permitir que o agente autorizado identifique falhas de build e de validação VCS, consulte o resultado correspondente e veja a receita efetivamente aplicada. Resolver o perfil VCS do `percival-notes-mcp` e registrar como mudanças autorizadas de policy são aplicadas. A conclusão requer uma build real da receita `canonical`, com scan e SBOM, e referência ao recibo na evidência F3 do produto.

Este documento é um plano: não autoriza por si só implementar, alterar grants, executar builds em produção, publicar, instalar ou reiniciar serviços. A issue 0030 trata da verificação do runtime da imagem e não é automaticamente encerrada por esta correção. Não introduzir shell, argv livre, socket Docker ou credenciais no container; manter permissões de sessão e grant host como autoridades distintas.

## Diagnóstico de partida

- `maintenance.ts` drena `stderr`; o recibo registra fase e exit code, mas `phase-failed` não identifica a causa. O stream pode conter dados controlados pelo Dockerfile, ferramentas, servidor remoto ou credenciais; limitar tamanho e aplicar regex não provam que esteja seguro para divulgação.
- `vcs.ts` transforma exceções não tipificadas durante validação em `source-invalid`. `realpath` de hook ausente produz `ENOENT` antes do `checks-failed`. O dry-run atual é síncrono, usa diretório temporário e não cria recibo durável; `access.ts` também exclui dry-runs do registro de chamadas recuperáveis. Não presumir que o `requestId` da tool seja o ID do job host ou que já exista recibo de dry-run.
- `Maintenance.current()` pode atualizar policy quando recebe callback de refresh; `loadPolicy` deriva receitas e projetos. Verificar a configuração efetiva do executor instalado e o caminho de refresh antes de afirmar que alterações exigem restart. Descoberta usa cache curto; distinguir valor ativo, resolução falha e snapshot do job.
- O grant derivado para Notes exige perfil de hook do monorepo. A issue demonstra a falha por experimentos, mas não estabelece o motivo do build. Não atribuir a falha à rede antes de obter evidência.

## Decisões e fronteira de segurança

1. **Diagnóstico:** propor eventos estruturados com etapa, motivo enumerado, exit code e indicadores de timeout, cancelamento e truncamento. Para texto de `stderr`, estabelecer allowlist de mensagens reconhecidas e parâmetros seguros; texto não reconhecido vira marcador de diagnóstico indisponível, nunca saída bruta. Capturar com limite em memória, sanitizar antes de persistência/transporte, remover controles e limitar também após codificação. Não registrar env, argv, URLs com credenciais, tokens, caminhos privados arbitrários, conteúdo do Dockerfile ou saída de hooks. Para erros não classificáveis, registrar fase e motivo genérico; não prometer recuperar a causa de qualquer comando arbitrário. Uma alternativa de acesso a log bruto precisa de desenho e autorização específicos.
2. **Receita:** expor somente campos não secretos autorizados para o projeto (`network`, `platform`, severidades, `timeoutMs`, `maxFiles`, `maxBytes`, Dockerfile e contexto relativos ao root validado), com `recipeSha256` e origem/estado de resolução. Não expor `buildArgs`, roots host, policy integral nem credenciais. Recibo associa snapshot efetivamente usado, não o valor atual. Se algum caminho não for representável com segurança, retornar estado explícito indisponível.
3. **Escrita de policy — solução escolhida por Bill:** o agente deve aplicar alterações mediante solicitação do usuário, sem exigir edição manual de JSON pelo operador. Implementar um único backend no executor host, tools nativas como interface principal, CLI sobre o mesmo backend e uma skill de orientação entregue com o produto. As interfaces compartilham schemas, validação, autorização e recibos; não haverá uma implementação de escrita por interface. A skill orienta o uso, mas não concede autoridade nem substitui validações do executor. A instrução explícita do usuário autoriza seu escopo; não criar confirmação adicional para a mesma decisão. Detalhar campos e projetos permitidos, integração às permissões existentes, revisão esperada, validação de ownership, gravação atômica, auditoria, concorrência, rollback e refresh. Nenhum token de manager existente implica automaticamente esse novo poder.
4. **Grant Notes — decisão de Bill em 2026-11-08:** usar `checks: none` somente no projeto `percival-notes-mcp`; não adicionar hook ao repositório. Esse perfil continua recusando hooks e configurações Git incompatíveis. Não implica testes locais de projeto.
5. **Policy de manutenção — decisão de Bill em 2026-11-08:** manter `network: none` e bloquear findings `HIGH` e `CRITICAL` (`rejectSeverities: [HIGH, CRITICAL]`) somente para Notes. Não alterar defaults globais. A seleção prioriza fluidez VCS sem remover o gate de scan já pretendido.
6. Registrar decisões do owner uma vez e reutilizá-las; testes não são aprovação adicional. A aplicação operacional e eventual implantação continuam etapas separadas.

## Etapas de execução

### P0 — Inventário e contrato

- [x] Reproduzir em fixtures isoladas a falha de build e o hook ausente; mapear schemas, dispatcher `executor.ts`, clientes, CLI, `runtime/access.ts`, tools legado/V2 e persistência/recovery. Identificar como cada deployment fornece refresh e como o cache é invalidado.
- [x] Definir versionamento aditivo e compatibilidade de recibos/policies antigos, limites de bytes, catálogo de motivos seguros e semântica de ausência de dados. Documentar relação entre `requestId` da sessão e `job.id` do host, inclusive colisões, retry, timeout e restart. Confirmar que o schema público não elimina os novos campos.
- [x] Reutilizar a decisão de Bill por backend único, tools, CLI e skill; detalhar contratos e completar seu desenho antes da implementação. Registrar decisões restantes sobre grant e valores de gate/rede; não bloquear P1–P3 independentes.

### P1 — Diagnóstico de manutenção

- [x] Capturar `stderr` das fases relevantes sem bloquear processo ou alterar artefatos de stdout, com orçamento fixo de memória e metadados de truncamento. Distinguir saída, falha de spawn, timeout, cancelamento, overflow e exit não aceito. Não armazenar dados brutos em arquivo nem em logs.
- [x] Classificar apenas mensagens reconhecidas e seguras; adicionar diagnóstico opcional, limitado e tipado ao evento/recibo antes de persistir. Preservar status e códigos existentes, recuperação após restart e leitura de recibos anteriores. Tratar chunks, UTF-8 inválido, controles/ANSI e segredos divididos entre chunks sem vazamento.
- [x] Propagar projeção pelo bridge, cliente, CLI e `image_job`, respeitando sessão, projeto, permissões e limites de resposta. Mensagem desconhecida deve manter diagnóstico seguro e orientação apropriada, sem inventar causa.

### P2 — VCS e identidade recuperável

- [x] Tipificar etapas de validação de origem e checks: root, cópia de objetos, `cat-file`, `fsck`, ancestralidade, listagem/pack/index e checks; preservar `non-fast-forward`, falhas de policy e códigos de transporte existentes. Para hook ausente ou inválido, retornar `checks-failed` com motivo e caminho relativo seguro do perfil, não path do checkout temporário. Separar dependência, executável, timeout e exit de check sem expor saída de código arbitrário; quando o exit não permita atribuição entre sandbox e hook, usar `sandbox-or-check-failed` em vez de inventar a causa.
- [x] Implementar consulta pelo `requestId` original para publicação e dry-run. Preferir registro durável próprio de dry-run com resultado terminal, identidade sessão/projeto/repositório/payload e consulta `status`; dry-run não reserva ref, não publica e `reconcile` não se aplica. Definir persistência atômica, retenção, limpeza, limites, retries idempotentes e recuperação de interrupção. Nunca associar request a outro job só por coincidência de ID. Recibos antigos continuam legíveis; quando dry-run antigo não tiver registro, responder ausência explícita sem afirmar que efeito ocorreu.
- [x] Adequar `VcsSchema`, servidor, cliente, `access.ts`, descoberta, CLI e tools legado/V2; falhas anteriores à admissão retornam diagnóstico direto sem prometer recibo inexistente. Depois de intent remoto incerto, manter reconciliação observacional e proibição de reenvio automático.

### P3 — Receita efetiva e freshness

- [x] Projetar leitura por projeto autorizado em capabilities, com hash e indicação de resolução, sem confiar em cache como autoridade. Definir refresh explícito, resposta de erro ao falhar reload e comportamento quando policy muda durante job. A admissão revalida grant; o job preserva snapshot/hash da receita usada, inclusive após mudança posterior.
- [x] Expor os campos seguros da decisão 2 também em `image_job`; validar que representações relativas correspondem ao contexto e Dockerfile efetivos, inclusive overrides do projeto. Com executores antigos, indicar capacidade ausente/desconhecida, sem fabricar valores. Atualizar schemas/projeções de CLI e tools.

### P4 — Administração da policy pelo agente

Fluxo principal: solicitação do usuário → tool nativa → autorização existente → ponte autenticada → backend único no executor → persistência/recarga → recibo → consulta do resultado efetivo. A CLI usa o mesmo protocolo e serviço; a skill ensina esse fluxo. Não criar outro daemon ou servidor MCP administrativo.

#### P4.1 — Contratos compartilhados e escopo

- [x] Definir schemas estritos no pacote `@positronic/mcp-docker` para consulta, atualização e consulta de operação. Adotar no plano os nomes `runtime_policy_get`, `runtime_policy_update` e `runtime_policy_operation`; incluir versão de protocolo, família (`maintenance` ou `vcs`), escopo (`project` ou `defaults`), seletor canônico de projeto e receita/repositório quando aplicável. Não aceitar path de policy, JSON Patch genérico, shell ou argv livre.
- [x] Consulta retorna projeção segura de valores efetivos, origem de cada valor (default, override host ou configuração do projeto), campos editáveis, revisão persistida e revisão carregada. Separar revisão usada para concorrência de hash da receita derivada; definir normalização determinística e evitar divulgar hashes de conteúdo secreto. Manter a proteção de informações prevista em P3.
- [x] Atualização recebe somente campos permitidos, `expectedRevision` e identidade durável do pedido. Definir valores explícitos versus remoção de override para voltar à herança. Uma atualização é atômica dentro de uma família/arquivo; pedidos que envolvam VCS e manutenção são operações distintas, com resultados parciais apresentados honestamente.
- [x] Especificar matriz de campos e validações: manutenção inclui rede, plataforma, gate e limites; Dockerfile/contexto respeitam root e regras de precedência existentes. VCS inclui seleção de perfil de checks validado para o projeto, inclusive `none`, com recusa das configurações incompatíveis. Referências a executáveis/dependências de perfis de checks devem ser validadas no host, sem permitir comandos arbitrários. Preservar credenciais, roots, diretório de estado, socket, token e permissões administrativas fora do contrato mutante; novos destinos/refs VCS não são concedidos implicitamente por alteração de checks.
- [x] Estender o schema host onde faltar override por projeto, conservando defaults e policies antigas. Documentar precedência com `.positronic/project.json`; quando o campo pertencer a esse arquivo, retornar sua origem e usar o fluxo de edição do projeto, sem criar um override host oculto ou dois valores autoritativos para o mesmo nível.

#### P4.2 — Autorização comum às interfaces

- [x] Registrar as três ações no mecanismo de permissões existente (`Permission.V1.Rule` e adaptação V2), com recursos por família/projeto/alvo e recurso explícito para defaults globais. Respeitar denegações e concessões da sessão e de schedules; disponibilidade da ponte não equivale a autorização administrativa.
- [x] Integrar solicitação e decisão de permissão ao contexto durável da sessão. Definir como a camada confiável vincula a autorização ao payload e escopo realmente executados; um `sessionID`, referência de mensagem ou booleano `userApproved` fornecido pelo modelo não prova autorização. Reutilizar a autorização explícita no escopo já concedido, sem segunda confirmação obrigatória. Usar o fluxo existente de permissão quando uma decisão ainda for necessária.
- [x] Definir a verificação host da autoridade administrativa e impedir bypass via CLI/bridge direto; credencial atual da ponte não concede automaticamente escrita. A CLI encaminha a mesma autorização verificada, em vez de aceitar `--session` como prova. A operação não pode editar sua própria autoridade nem ampliar o escopo de projeto para global.

#### P4.3 — Backend único, persistência e recuperação

- [x] Implementar serviço e cliente tipados em `packages/positronic-mcp-docker/src/`, registrados em `executor.ts`; reutilizar loaders/validadores de `maintenance.ts`, `vcs.ts` e identidade de `project-registry.ts`. Caminhos vêm da configuração privada do executor, nunca do payload. Manter dependências no sentido atual, sem importar internals de sessão da aplicação para o pacote do executor.
- [x] Serializar escritores com lock que cubra processos, reler e comparar revisão sob lock, validar schema/semântica/ownership e persistir com arquivo temporário privado, sync e substituição atômica no mesmo filesystem. Preservar campos não alterados e backup privado, com limites/retensão. Alteração por projeto não modifica defaults nem projetos vizinhos.
- [x] Admitir pedido durável antes da escrita, vinculando identidade, payload, autorização verificada e revisão esperada. Mesmo ID/payload recupera o resultado; mesmo ID com payload diferente falha. Persistir recibo com delta seguro, revisões anterior/posterior, escopo, timestamps e estado de aplicação. Não registrar segredos. Definir estados para admitido, persistido, aplicado, rejeitado e recuperação pendente.
- [x] Recuperar queda entre gravação e recibo comparando revisões e registro durável, sem reexecutar automaticamente efeitos. Oferecer consulta pelo `requestId` original e definir retenção/limites. Rollback autorizado usa backup interno, revisão esperada e as mesmas validações; não aceita arquivo externo nem sobrescreve alteração posterior silenciosamente.

#### P4.4 — Aplicação efetiva e concorrência com jobs

- [x] Recarregar a família alterada pelos mecanismos existentes, invalidar descoberta e devolver revisão efetivamente carregada. Só declarar alteração aplicada após verificação; se persistência e recarga divergirem, devolver estado consultável de aplicação pendente/falha e recuperar ou restaurar com controle de revisão. Não exigir restart no fluxo normal suportado.
- [x] Preservar receita e evidência dos jobs em andamento. Definir quais alterações valem apenas para novas admissões e quais exigem revalidação antes do próximo efeito; revogação ou mudança de grant não pode autorizar efeito com policy antiga. Não cancelar, reconstruir, publicar ou promover implicitamente ao atualizar configuração.

#### P4.5 — Tools nativas como interface principal

- [x] Adicionar contratos e descrições em `packages/opencode/src/positronic/runtime/contracts.ts`; integrar autorização, descoberta, projeções e recuperação em `access.ts`. Registrar as tools em `src/tool/runtime.ts`, registro legado e `src/positronic/runtime/tools-v2.ts`, sem duplicar a regra de escrita. Conferir produtores de contexto e instruções afetados.
- [x] Expor descoberta da capacidade de administração e campos permitidos sem sondagem mutante. Gerar identidade de request a partir da chamada durável e recuperá-la do histórico; `runtime_policy_operation` consulta sem reenviar. Executor antigo deve retornar capacidade indisponível, sem fallback para edição livre de arquivo.
- [x] Qualificar na instalação o fluxo de conversa (fluxo tipado coberto em fixtures): identificar projeto e configuração atual, aplicar somente o delta solicitado, consultar resultado e informar valores/revisão efetivos. Escopo global só entra quando solicitado; erro de build não implica autorização para reduzir gate ou trocar checks.

#### P4.6 — CLI sobre o mesmo backend

- [x] Acrescentar `positronic mcp policy get`, `update` e `status` ao grupo MCP em `packages/opencode/src/cli/cmd/positronic-mcp-docker.ts` e `mcp.ts`. Usar o mesmo cliente e schemas das tools; a CLI não lê/grava policy host por conta própria. Disponibilizar seleção de família/escopo/alvo, revisão esperada, campos tipados e request estável, com saída JSON estruturada e códigos de erro consistentes.
- [x] Compartilhar verificação de autorização conforme P4.2, inclusive nas invocações via shell pelo agente. Testar equivalência de payload/resultado e recusas entre tool e CLI. Após timeout, `status` recupera o pedido original; não gerar nova intenção automaticamente. Não exigir uso da CLI para o fluxo principal conversacional.

#### P4.7 — Skill de orientação e distribuição

- [x] Criar a skill `runtime-policy-management` em `positronic/share/templates/global-skills/runtime-policy-management/SKILL.md`, com nome/descrição para descoberta automática de pedidos de alteração de configuração do executor. Conteúdo curto: identificar escopo e pedido do usuário, consultar configuração/origem, chamar tools, verificar aplicação e recuperar pelo request original; CLI como alternativa sobre o mesmo backend. A skill não executa edição direta de policy nem concede permissões.
- [x] Incluir exemplos de rede/gate por projeto, herança versus override, perfil VCS e defaults globais; explicar diferença entre autorização de mudar configuração e autorização de executar build/push. Reutilizar decisão já dada e pedir esclarecimento somente se faltar informação essencial. Limitar instruções ao domínio da skill, sem substituir regras de publicação ou manutenção das skills existentes.
- [x] Integrar template, eventual espelho de assets e empacotamento/seed nos caminhos efetivamente usados por OCI, dev e release; verificar se é necessário ajustar a lista de skills distribuídas em `packages/positronic-skill-workshop/src/seed-templates.ts` ou os seeders existentes. Novas instalações recebem a skill; upgrades preservam personalizações e usam o fluxo suportado. Não copiar para HOME real durante esta tarefa documental.
- [x] Validar frontmatter, descoberta e leitura da skill em sessão global e de projeto, além de comportamento em cenários reais de tools/CLI indisponíveis e perda de resposta. Validar instalação em HOME isolado; nenhum teste deve depender de correspondência literal do texto de instruções.

#### P4.8 — Qualificação e resolução do grant Notes

- [x] Testar backend com arquivos reais isolados: schema inválido, campo proibido, projeto alheio, escopo global não autorizado, revisão obsoleta, escritores concorrentes, symlink/ownership, repetição/conflito, queda em cada fronteira de persistência/recarga, consulta após restart e rollback concorrente. Verificar que nenhum caminho CLI/bridge contorna a autorização e que backups/recibos não expõem segredos.
- [x] Validar ponta a ponta tools legado/V2 e CLI: a mesma alteração produz configuração e recibo equivalentes, a skill é descoberta e não há confirmação duplicada no escopo já autorizado. Cobrir remoção de override, defaults herdados, manutenção e seleção de perfil VCS; reusar resultados válidos do backend.
- [x] Aplicar a policy decidida com escopo `project` para `percival-notes-mcp`: VCS `checksProfile: none`; manutenção `network: none` e `rejectSeverities: [HIGH, CRITICAL]`. Consultar o recibo e os valores efetivos; executar dry-run sem publicação; verificar que defaults globais, projetos vizinhos e seus checks continuam inalterados.

**Ordem de entrega:** P4.1–P4.2 definem o contrato; P4.3–P4.4 implementam a autoridade host e aplicação; P4.5–P4.6 conectam tools e CLI; P4.7 distribui a orientação; P4.8 qualifica e usa a solução. P3 fornece a projeção da configuração efetiva; P1/P2 fornecem os diagnósticos utilizados na prova integrada. Não iniciar pelo arquivo da skill antes de existir contrato executável para ela orientar.

### P5 — Validação, documentação e implantação quando autorizadas

- [x] Cobrir em `packages/positronic-mcp-docker` subprocessos reais/fixtures: falhas distintas do build, saída grande e segmentada, segredo sintético, caracteres de controle, cancelamento/timeout e persistência/restart; VCS real com hook ausente, cada etapa relevante, dry-run e consultas por identidade, sessão/projeto alheios, retry/conflito e resultado incerto. Testar receita atual versus snapshot após refresh/restart e falha de reload.
- [x] Cobrir em `packages/opencode` projeções e permissões de tools legado/V2, sessões diferentes, cache/refresh, executor antigo e passagem de diagnósticos, incluindo falha antes da admissão. Rodar testes direcionados e `bun typecheck` nos diretórios dos pacotes afetados; ampliar somente conforme o delta. Se alterar fontes incorporadas, usar `positronic-fork.py`, regenerar catálogo, registrar ADR na família apropriada e rodar `bun run check:arch`; executar `bun run docs:capabilities:check` quando a documentação gerada mudar. Protocol/Server HttpApi alterados exigem `bun run generate` em `packages/client`.
- [x] Atualizar ADR 0054 para contrato de leitura/diagnóstico e decisão de policy, `positronic/docs/capabilities/mcp-docker.md`, runbook `positronic/docs/guides/docker-runtime.md` e instruções de tools/skills afetadas. Registrar limitações e procedimentos, sem duplicar relatório técnico. Registrar evidências neste plano.
- [x] Construir a candidata OCI de trabalho pelo script canônico, com Bun, plataforma e snapshot fixados, origem suja identificada no build record e saída fora do checkout. Conferir auditoria do fork, digest/label e smoke isolado `--version`; essa candidata não é release e não foi instalada.
- [x] Com autorização de deployment e build reais, verificar deployment atual, sessões ativas, saúde/MCP e configurações; construir artefato identificado, instalar com backup e rollback conforme o fluxo Docker existente, sem alterar HOME ou startup policy. Verificar saúde e conectividade após refresh/restart necessário. Não confundir implantação do executor com publicação ou promoção de imagem do produto.
- [x] Executar build `canonical` Notes explicitamente autorizada, observar request/recibo via tool, obter `complete`, scan e SBOM; registrar hashes, gate efetivo, receita e referência na evidência F3 do produto. **Tentativa de 2026-11-08:** terminou uma vez em `failed` com `name-resolution-failed` sob `network: none`; detalhes no registro técnico. Scan/SBOM não foram produzidos. Não repetir sem mudar a causa nem declarar sucesso por scan de imagem anterior. Publicação, autorização ou promoção de imagem exigem escopo próprio.

## Critérios de conclusão

- [x] Build que falha fornece fase, exit e diagnóstico seguro acionável quando classificado, com fallback honesto para saída desconhecida; nenhum segredo sintético ou saída arbitrária cruza a fronteira.
- [x] Publicação e dry-run distinguem etapas de validação; hook ausente identifica `checks-failed` e caminho relativo esperado. `requestId` retornado é consultável na mesma sessão para cada operação admitida, inclusive após restart, sem novo efeito.
- [x] Receita ativa e snapshot do job mostram os campos especificados e sua revisão, com freshness e falhas de resolução explícitas; sessões sem autorização não recebem detalhes.
- [x] Decisão de perfil Notes, gate e rede registrada como escopo de projeto; defaults globais permanecem fora da alteração.
- [x] Aplicar as decisões via tools, com revisão, recibo e consulta do resultado efetivo; agente não precisa editar arquivo manualmente.
- [x] Um único backend atende tools nativas e CLI com schemas, autorização, concorrência e recuperação equivalentes. As tools funcionam em runners legado e V2; a skill distribuída é descoberta em sessões globais e de projeto. Executor antigo e permissões insuficientes produzem indisponibilidade/recusa explícita.
- [x] Alteração por projeto, alteração global explicitamente solicitada e retorno à herança são verificados em fixtures; perdas de resposta/restart não duplicam escrita. Jobs conservam evidência da receita usada e nenhuma atualização implica publicação, build ou promoção adicional.
- [x] Build real Notes concluída com scan e SBOM e evidência F3 referenciada; documentação e testes pertinentes concluídos. Encerrar issue apenas quando todos os itens forem comprovados, sem encerrar a 0030 por implicação.

## Registro técnico

| Data | Registro |
| --- | --- |
| 2026-11-08 | Plano criado a pedido de Bill após leitura da issue, instruções, ADR 0054, planos de grants e VCS e caminhos de manutenção, schemas e tools. Nenhuma alteração de runtime, policy, grant ou deployment; nenhuma causa de build adicional foi estabelecida. |
| 2026-11-08 | Bill rejeitou escrita exclusiva pelo operador por experiência de uso e definiu alteração pelo agente mediante solicitação do usuário. Plano ajustado; em avaliação tools/CLI sobre o executor existente e skill como orientação. Interface final, valores específicos e deployment continuam pendentes. |
| 2026-11-08 | Bill escolheu backend único no executor, tools nativas como interface principal, CLI sobre o mesmo backend e skill de orientação. P4 detalhada em contratos, autorização, persistência/recuperação, recarga, tools, CLI, distribuição da skill e qualificação. Alteração apenas documental; implementação e implantação permanecem pendentes. |

| 2026-11-08 | Bill autorizou executar este plano. Implementação iniciada no checkout, preservando alterações documentais anteriores. Checks do Notes consultados; P1–P3 avançam independentemente. Deploy/HOME/push não foram executados. |
| 2026-11-08 | Bill decidiu perfil VCS `checks: none` apenas para o projeto Notes, manter `network: none` e bloquear `HIGH`/`CRITICAL` no gate de scan desse projeto. Nenhum default global muda; aplicação do grant e qualificação continuam pendentes. |

| 2026-11-08 | Bill pediu a execução do plano até a conclusão. Revalidados deployment e estado ocioso: health `healthy`, zero sessões V2/legado e seis MCPs `ready`. Backup consistente em `/home/bill/.local/state/positronic/backups/issue-0032-20261109T010201Z`, incluindo HOME persistente e configuração; `.positronic/runtime/tmp` foi excluído. Uma tentativa anterior de snapshot parou ao tratar arquivo `.db` não SQLite como banco; o próprio fluxo restaurou os serviços, sem mudança de imagem, e a segunda cópia identificou o header SQLite e validou os bancos. |
| 2026-11-08 | Instalada localmente a candidata OCI de trabalho `sha256:1fa4e38f20dff3be39dc9736e5ed2d190006654147b4b53d4a86f4ed836929e7`, versão `0.1.0-dev.bd66dc5a891a.dirty.d747351a4693`, `sourceTree` `d747351a4693a3429b80e6df080a2caac76452c1ca86aa47da89c310d8609619`. Executor host `b2050f43a630c5bc4f820b28e95024ad9ee86822989d6f2d28773304189c069b`. Bundle administrativo fora dos mounts, diretório 0700 e chaves 0600; Compose usa stdin aberto sem TTY só no servidor. Ledger registra entrega ao container `positronic-agent-server-1` no boot `2026-11-09T01:08:35.312807539Z`. Core/executor ativos, health saudável, versão correta, zero sessões e os mesmos seis MCPs prontos. Nenhuma mudança na HOME, startup policy, pin do MCP Notes ou imagem MCP foi feita; nenhuma publicação, autorização ou promoção ocorreu. Candidata suja é instalação local, não release limpa; nenhum commit/push foi solicitado. |
| 2026-11-08 | Fluxo conversacional real na instalação usou tools nativas. VCS Notes (`percival-notes-mcp`) `checksProfile: none`: request `95fb2ce0be1b0d57a05472948bae2b884181cb386e19cfb6e210fb1ce29530f8`, recibo `applied`, revisão persistida/carregada `ea2edc3411cd83ca4bfc458471c87c56ac1abe58719c1e59ceafa1eb988ebc41`. Manutenção `network: none`, `rejectSeverities: [HIGH, CRITICAL]`: request `2374b26b3c9fc649b7c2421702ca05614eb6a74ac46d15844749a6108c05d0b9`, recibo `applied`, revisão persistida/carregada `45ab83f5157c487b3b6157142ef15af01e0821968eaaea9304f0701840aa3a70`. Ambos foram consultados via `runtime_policy_operation` sem reenvio e `runtime_policy_get`; demais valores preservados. Defaults globais lidos depois: `network: none`, `rejectSeverities: []`, VCS `host-configured`. Projeto vizinho `percival-collective-memory` mantém esses mesmos valores; leituras posteriores à escrita confirmam ausência de propagação, sem alegação de comparação histórica de todas as policies. |
| 2026-11-08 | Dry-run VCS Notes passou: request `14864a21e4fbc6031ad3bd898b10f23f6ccf447febfc0c62500063056133487d`, `valid: true`, `dryRun: true`, `reservesRef: false`, 10 commits; remoto `68af31ed1d7cce051470e96d3e770861e1870260`, alvo local `9df1463784538056ab967fbb26c69a6a90fc058f`, checks hash `752dc28c629901aec96f2f4e8304f1e0d03e3789d8017db2e75a635114d570eb`. Nenhuma ref foi publicada ou reservada. |
| 2026-11-08 | Build canônica Notes executada uma única vez: request `e4b93cec52be25251fc2452420d1b2fc33a5e3ebb6136cebaf1d6ed845b3d6d4`, job `8618f1a0bc66914efd1a4e28d6af0a65d79524f72c99d068d2668661b33bd6af`, estado terminal `failed`, fase `build`, exit 1, diagnóstico seguro `name-resolution-failed`; source context SHA-256 `3383d8dcfaea72b110554eaee4a1899b8b32a8b8021a05fadb5c5f3449a56d2d`, receita SHA-256 `2c35e9881772c5db7bcafd6e2aa89455f4bdeaed039c689937b25e4aba7c6b78`. Receita efetiva: `Dockerfile`, contexto `.`, `linux/amd64`, `network: none`, timeout 120000 ms, gate `[HIGH, CRITICAL]`. Sem digest, scan ou SBOM porque a build não concluiu. A verificação pré-build tentou `uv run pytest -q`, indisponível (`uv: command not found`). A revisão somente leitura do Dockerfile mostra passos `pip`, `uv sync` e `apt-get` que requerem inputs remotos quando não estão em cache; o diagnóstico é consistente com DNS indisponível sob `network: none`, mas não prova qual comando originou a falha. Nenhuma política de rede foi relaxada e o job não foi repetido. É necessária nova decisão de Bill para uma build que permita rede temporária no escopo do Notes; até lá, o requisito de `complete` com scan/SBOM fica aberto. Issue 0032 e 0030 permanecem abertas. |
| 2026-11-08 | Pós-falha, suíte canônica do Notes executada do diretório do projeto pelo venv existente (`.venv/bin/python -m pytest -q -p no:cacheprovider --basetemp=/tmp/positronic-i32-notes-pytest`), já que `uv` não está instalado no host: **66 passaram, 4 skipped**, em 3,81 s. Os skips permanecem identificados pelo próprio pytest; nenhuma fonte do Notes foi alterada. O resultado valida o preflight, mas não corrige a indisponibilidade de DNS durante a build; não houve segunda submissão. |
| 2026-11-08 | Bill pediu promover a imagem do agente `<positronic>` para teste direto. A verificação confirmou que o deployment local já executa a candidata exata `sha256:1fa4e38f20dff3be39dc9736e5ed2d190006654147b4b53d4a86f4ed836929e7` (`positronic:dev-bd66dc5a891a-dirty-d747351a4693`) em `positronic-agent-server-1`, estado `running`, com `positronic-docker.service` e `positronic-docker-executor.service` ativos. Ela está disponível no runtime atual para teste; não foi feita nova troca de imagem, restart, tag/push ou autorização de imagem MCP. Por ser build local suja, esta confirmação não representa release. |
| 2026-11-08 | Reconsulta de policy no teste de Bill: em `percival-notes-mcp`, manutenção `canonical` confirmou `network: none` e `rejectSeverities: [HIGH, CRITICAL]`, revisões persistida/carregada iguais com prefixo `45ab83f5`, estado `applied`, receita `2c35e988…`; VCS `percival-notes-mcp` confirmou `checksProfile: none`, revisões iguais com prefixo `ea2edc34`, estado `applied`. Nenhuma escrita/recibo foi necessário porque os campos já correspondiam à instrução. `runtime_capabilities` confirmou gate de scan `[HIGH, CRITICAL]`; defaults globais continuaram `network: none` e `rejectSeverities: []`; nenhum outro projeto foi alterado. Nenhum build, scan, push ou promoção foi iniciado. A skill passou pelo caminho de leitura/no-op e verificação, não por uma escrita efetiva. O resultado relatado cita cinco builds anteriores com a receita `b98957d6…`; este número ainda precisa ser reconciliado com o registro deste plano, que documenta uma submissão canônica falha (`8618f1a0…`, receita `2c35e988…`). `checksProfile: none` não autoriza publicação; dry-run e policy permanecem distintos de uma solicitação explícita de push. |


### Execução no checkout — 2026-11-08

Autorização reutilizada: Bill pediu executar este plano. Implementação e testes
realizados em checkout/fixtures, sem commit, push, seed em HOME real, alteração
de grants reais, build Notes, instalação ou restart de serviços. Os checkboxes
P0–P4 técnicos e de qualificação automatizada referem-se a essas fixtures;
não comprovam conversa com LLM/operador na instalação, imagem OCI construída
ou corte físico de energia. Os critérios operacionais permanecem abertos.

**Contrato entregue.** Backend `runtime-policy.ts` e schemas/autorizações no
pacote MCP; `policy-get/update/status` no executor; três tools nos runners
legado/V2; CLI `mcp policy`; skill distribuída por template/assets/seed.
Manutenção expõe diagnóstico constante e snapshot seguro; VCS tipifica etapas
e mantém recibos de dry-run com status/restart e distinção de operação. Erros
posteriores à admissão carregam `admitted: true`: mesmo `policy-denied` não pode
ser confundido com rejeição anterior à admissão e ocultar um recibo de dry-run.

**Autoridade.** A assinatura Ed25519 autentica a decisão do servidor sobre
payload/recurso/sessão/request por 60 s; a chave pública é fixada no host.
A credencial comum da ponte não escreve policy. Assinador recebe chave por
descriptor de startup consumido/fechado, vinculado ao PID; o launcher e o
entrypoint OCI fornecem essa identidade. Teste real encontrou que Bun 1.4.4
pode encaminhar o ambiente inicial apesar de remover `process.env`; o vínculo
por PID impede leitura indevida de stdin em subprocesso e herança de autoridade.
Apenas um número residual de descriptor/PID pode sobreviver no ambiente de
spawn, nunca o material da chave. Plugins confiáveis do servidor estão na mesma
fronteira de confiança. Não se afirma isolamento de memória contra código host
arbitrário no mesmo UID.

**Escopo e aplicação.** Recursos globais têm dois segmentos
`defaults/maintenance|vcs`; projetos, inclusive um chamado `defaults`, usam
três segmentos. Decisão e reavaliação do dispatcher usam escopo global por
Context interno, sem herdar o projeto ativo. Escrita tem lock entre processos,
CAS HMAC, candidato validado, backup privado, admissão durável, rename+fsync e
recarga verificada. Recuperação compara revisões e nunca reenvia escrita;
rollback só da mesma sessão/escopo e sem alteração posterior. Até 128 pedidos
administrativos e policies de até 1 MiB; lotação recusa admissão. Arquivamento
é manutenção host explícita, preservando o horizonte de idempotência; não há
expiração silenciosa de recibos. Restos temporários de queda de processo exigem
inspeção host, não são reexecutados. Manutenção continua limitada a 128 jobs e
VCS ao `maxReceipts` existente.

**Precedência.** Campos seguros de manutenção e limites/perfis VCS têm schemas
estritos; credenciais, exec/argv, roots, refs e autoridade ficam fora da escrita.
Receitas estáticas podem omitir campos para herdar defaults; projetos derivados
usam `projectOverrides`. Reset remove a propriedade, preservando herança de
alterações futuras. Campos da cápsula têm origem explícita e não recebem
outro override oculto. Jobs conservam seu snapshot; a próxima fase revalida o
grant, sem cancelamento retroativo de comandos já iniciados. Consulta atual e
recibo aplicado histórico são evidências distintas.

**Provas automatizadas.** Suite MCP completa: **108 testes passaram**, cobrindo
processos reais de fixture, Git local, arquivos/locks/recarga/recovery e bridge.
Aplicação: **14 testes passaram** na rodada de tools/autoridade/CLI/skill; a
rodada afetada de permissões/adapters/CLI passou **115 testes** (sobreposta à
anterior, não somar). Após corrigir preservação de admissão, **9 testes passaram**
em quatro arquivos de tools; diagnóstico CLI tem **2 testes passando**. Workshop:
**12 testes passaram** em seed/discovery/preservação. São resultados de rodadas
com escopos distintos; não representam 250 cenários independentes. `bun
typecheck` passou em MCP, aplicação, Core e Workshop, executado de cada pacote
com Bun **1.4.4**, sem build nativo. As duas skills alteradas passaram
`quick_validate.py`. Catálogo/arquitetura e documentação gerada são conferidos
no fechamento técnico abaixo. Não houve alteração de Protocol/Server HttpApi;
regeneração de Client/SDK não se aplica.

Na qualificação final, a suíte MCP afetada passou novamente (**41 testes**, 245
expectativas); política/autoridade/permissões da aplicação passaram (**6 testes**,
39 expectativas), a suíte de CLI passou (**2 testes**, 9 expectativas) e a
suíte de seed da skill passou (**12 testes**, 45 expectativas). O teste da CLI
de policy excede o timeout padrão de 5 s por iniciar vários processos reais;
seu limite foi ampliado para 60 s e o fluxo passou em 6,8 s. Typecheck final
passou em `packages/opencode`, `packages/positronic-mcp-docker` e
`packages/positronic-skill-workshop`. `git diff --check`, `check:arch` (26
patches) e `docs:capabilities:check` passaram após regenerar o catálogo.

**Pendências na candidata de trabalho — antes do rollout, 2026-11-08.** Bill
decidiu `checks: none` para o perfil VCS do Notes, `network: none` e gate
`HIGH`/`CRITICAL`, em escopo estrito do projeto; naquele ponto esses valores
ainda não estavam gravados na policy host. Nenhum hook seria criado. A
implantação ainda precisava configurar a chave pública host e entregar a
autoridade somente ao servidor, sem mount secreto. `--allow-dirty` identificava
artefato de trabalho, não release limpa. O registro operacional abaixo documenta
que a policy e o rollout foram concluídos; a build canônica com scan/SBOM segue
aberta após a falha registrada. A issue 0032 e a issue 0030 continuam abertas;
nenhuma imagem anterior foi usada para afirmar build novo.


### Preparação operacional — baseline de 2026-11-08

Consulta somente de leitura: `positronic-docker.service` ativo/exited e executor
ativo/running; core `positronic-agent-server-1` saudável, versão
`0.1.0-dev.43b38ff5cc1b`, imagem
`sha256:ca19a3bbf515e856a587360cfeb15fbc6d2280523890892aad8136d194742e34`.
API autenticada local em 4196: **0 drains V2 ativos**, **0 sessões legado
ativas**, seis MCPs (`agentmail`, `khan-calendar`, `deep-research`, `notes`,
`weather`, `osm`) conectados. HOME, projetos, opt-in Journal e demais containers
foram preservados. O Compose atual não configura stdin/autoridade administrativa;
chave privada não será montada no agente.

Bun **1.3.14** copiado da imagem atual para `/tmp`, sem alterar o container.
Com esse runtime fixado, **5 testes** de autoridade/tools e **9 testes** de
policy/diagnóstico passaram. A transferência OCI usa frame de tamanho limitado
para aceitar entrega segmentada sem esperar EOF; processo filho conserva sua
entrada e não herda o assinador. Isso qualifica o transporte em processos reais,
ainda não uma atualização da instalação.


Entrega OCI integrada ao executor existente: verificador do bundle público,
consumer eager no binário, framing limitado sem EOF e entrega restrita por
container/StartedAt, com intent durável e recusa de repetição após resultado
incerto. Imagem antiga/TTY/UID ou configuração incompatível não recebem chave.
Fixture com subprocessos reais confirmou entrega posterior à admissão, recusa
de nova entrega no mesmo boot inclusive após reabertura e nova entrega em novo
boot. O smoke isolado da candidata OCI está registrado abaixo; ele não comprova
entrega live de autoridade ou saúde MCP na instalação.

### Candidata OCI de trabalho — 2026-11-08

Build de trabalho pelo script canônico `positronic/scripts/positronic-docker-build.py`
com `--allow-dirty`; não é release. A auditoria `check:arch` passou antes da
build. O smoke isolado `docker run --rm --network none ... --version` passou;
`docker image inspect` confirmou plataforma `linux/amd64` e o label
`io.positronic.policy-authority=ed25519-fd-v1`. O build record final — fonte
autoritativa para tag, digest, commit base, hash de árvore/catálogo, Bun e
plataforma — será gravado fora do checkout em
`/tmp/positronic-0032-final-20261108T234500Z/build-record.json`. Esse registro
guarda a árvore exata usada na build. A decisão de policy acima foi registrada
depois dela e altera somente este documento; não muda o código da imagem. A
candidata permanece de trabalho e não substitui uma build limpa/commitada para
release. Uma candidata anterior com hash de árvore distinto não é evidência final.

No momento da build da candidata, o checkout permanecia sem commit e o
deployment ainda não havia sido reiniciado. O smoke isolado confirmava apenas a
inicialização/versionamento do binário, não a entrega live de autoridade ou
saúde MCP. A entrega host estava coberta por fixtures com subprocessos reais;
sua qualificação na instalação ainda requeria configuração host privada. O
registro operacional posterior abaixo fecha essas pendências de instalação,
policy e dry-run. A build canônica Notes com scan/SBOM e referência na evidência
F3 permanece aberta; a issue 0032 e a 0030 continuam abertas.


### Conciliação e encerramento — 2026-11-09

Durante P6 do [plano 0033](./POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md#cadeia-notes-e-prova-offline-final--p6),
foi relido o recibo host `11799cce7e34217065d6e888fa5febb85fab06764dcc1795cdc6164ab68094e7`:
complete/succeeded, receita canonical com network default, imagem
`sha256:0001085057eb7bf00a8ad62fced40c6058bd64490f768294699b400105f1c056`,
scan `58cd6f0c6d41b88c75b9677b73415f2b001ddad55559c5365c18ca0330bc4de3`,
SBOM `638c0b7f0ae6a5ce8dfbad1d82234e4e816eabad7a65263b07a5d3611979442d`,
gate HIGH/CRITICAL e zero findings. A decisão posterior de Bill por network
default, somente em Notes, está documentada no projeto e substitui a decisão
anterior de network none para o Dockerfile com insumos remotos. A
[nota F3 Notes](../../../../../percival-notes-mcp/docs/issues/2026-11-09-notes-00010850-scan.md)
vincula esse mesmo recibo/artefato. Foi reutilizada a prova existente, sem repetir
build ou promoção. As afirmações de pendência acima são históricas e ficam
superadas por este registro. A execução 0033 também confirmou tools, policy
assinada/readback e nova cadeia Notes; resultados técnicos ficam naquele plano.
Todos os critérios da 0032 estão comprovados; issue encerrada. 0030 segue aberta.
