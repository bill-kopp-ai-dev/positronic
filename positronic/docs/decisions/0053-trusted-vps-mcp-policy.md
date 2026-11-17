# ADR 0053 — VPS dedicada e política executável de MCPs

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) define execução nativa para o agente local ou em VPS. O acesso autorizado ao Engine e as políticas dos MCPs continuam aplicáveis. O complemento OCI abaixo registra a implantação anterior.

> **Complemento de 2026-11-09:** a [ADR 0055](./0055-trusted-host-docker-access.md)
> aplica explicitamente o modelo de administrador confiável ao agente OCI no
> host Linux local, com CLI e socket do Engine. Não autoriza provisionar VPS.
> Os gates abaixo continuam regendo operações gerenciadas; não são isolamento
> contra administração direta pelo agente. Não conceder socket aos MCPs por
> consequência. Implementação e implantação seguem o
> [plano de refatoração](../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md).

- **Status:** Accepted para implementação
- **Data:** 2026-11-02
- **Decisor:** Bill Kopp, conforme D-S2-01/02/04/05 do [plano Stage-2](../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md#9-decisões-de-escopo-e-implementação--revisões-50–52-2026-11-02)
- **Famílias:** 0033, 0037, 0038, 0039, 0040, 0042, 0044

## Decisão

A VPS dedicada é ambiente de confiança do agente. `opencode serve` conserva
autoridade sobre a instalação e acesso administrativo ao Docker Engine; o gestor
pode permanecer no processo. Supervisor separado é evolução opcional. A política
do gestor não pretende impedir administração direta por shell no host.

O índice PBLabs aprovado gera `$POSITRONIC_HOME/mcp/capabilities.lock`, com versão
do contrato, snapshot SHA-256, identidade MCP, versão, plataforma, hashes de
metadata e digest OCI exato. O artefato deriva de campos explícitos; não carrega
env, valores de segredos nem seus caminhos. Gerar o lock não puxa imagens.
Aquisição explícita usa o digest e a plataforma do lock. Instalação, atualização,
restore e resolução do runtime verificam a identidade aprovada e a identidade
inspecionada no Engine. Revogar uma entrada bloqueia novas resoluções/chamadas.
Novas instalações continuam desativadas; CAS, escopo, ownership e backups ficam
preservados. D-S2-07 registra autorização explícita de imagens locais por ID
completo em `mcp/local-image-authorizations.json`, separada do lock do índice,
com revisão CAS e auditoria. Nenhuma imagem existente recebe aprovação implícita.
O Engine confirma o ID integral ao autorizar; instalação/update, ativação,
restore/recuperação, discovery, resolução e chamadas revalidam a autorização.
Revogação não depende de disponibilidade da imagem e bloqueia novos usos;
deactivate/delete continuam disponíveis e chamadas já iniciadas não são desfeitas.
Os comandos `server local-images`, `authorize-local` e `revoke-local` operam o
registro sem alterar metadata nem conceder permissões de ferramentas.

Os comandos geridos de execução e discovery aplicam `--cap-drop=ALL` e
`--security-opt=no-new-privileges:true`. Rede padrão é `none`; `bridge` exige
configuração explícita. `host` é rejeitado. Não se introduz rootfs read-only geral
sem comprovar compatibilidade por MCP. D-S2-06 fixa a KVM 4 como referência;
perfis opcionais `resources` definem memória sem swap adicional, quota/peso CPU,
PIDs e rootfs read-only por servidor. Omissão preserva o perfil salvo, `{}` o
limpa. Discovery e runtime consomem o mesmo perfil, preservado em transições e
backups. Limites finais exigem medição do workload, sem copiar perfis entre MCPs.

Tools continuam sujeitas a `allowedTools`. Resources, templates e prompts usam
as capacidades negociadas e os mesmos gates de ativação, escopo e revisão de
configuração. `permissions` pode limitar resources por URI, templates por
uriTemplate e prompts por nome; lista omitida permite os itens negociados,
lista vazia nega todos, `*` permite todos. A allowlist de resources controla
`resources/read`; listar um template não concede acesso implícito às URIs que
ele possa gerar.

`requestPolicy` no perfil do servidor configura `discovery`, `read`, `tool` e
exceções `tools.<nome>`, com `idleMs` e `totalMs` positivos. Defaults técnicos
iniciais: discovery 30s/120s, read 60s/300s, tool 300s/3600s. O timeout legado
continua sendo fallback de inatividade. Esses valores distinguem operações
curtas de chamadas de pesquisa; são configuráveis e não representam sizing ou
qualificação dos MCPs de produção. Um timer independente limita tempo total,
mesmo com progresso contínuo. A mesma implementação atende tools tradicionais e
Code Mode. Interrupção de Effect/AbortSignal propaga cancelamento cooperativo
pelo SDK. Timeout não fecha a conexão ou encerra o container por padrão.

Falha sem resposta de tool potencialmente mutante fica `uncertain` no audit;
não há retry automático. O agente deve reconciliar o estado ou usar idempotência
do servidor antes de repetir. `readOnlyHint` é apenas uma indicação do servidor;
notificação de cancelamento não comprova parada nem rollback.

## Verificação e limites

Resultados técnicos ficam no plano ativo. Testes exercitam lock/identidade,
hardening, escopo/revogação, matriz HTTP de redaction e cancelamento/progresso
com o SDK real. Transporte in-memory não substitui stdio/SSE/Streamable HTTP
nem comprova comportamento dos MCPs implantados. Instalação nativa, migração de
HOME e publicação permanecem operações de escopo próprio; Docker Hub foi adiado.

Esta decisão complementa as ADRs 0004-ter, 0004-quater, 0046 e 0052. Substitui
qualquer exigência de supervisor privilegiado separado como gate desta fase.
