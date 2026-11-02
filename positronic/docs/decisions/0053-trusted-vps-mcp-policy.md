# ADR 0053 — VPS dedicada e política executável de MCPs

- **Status:** Accepted para implementação
- **Data:** 2026-11-02
- **Decisor:** Bill Kopp, conforme D-S2-01/02/04/05 do [plano Stage-2](../../../docs/plans/2026-10-27-stage-2-remediation-plan.md#9-decisões-de-escopo-e-implementação--revisões-50–52-2026-11-02)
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
preservados. A migração da autorização de imagens locais ainda depende da decisão
registrada como pendência na execução Stage-2; este adendo não a presume.

Os comandos geridos de execução e discovery aplicam `--cap-drop=ALL` e
`--security-opt=no-new-privileges:true`. Rede padrão é `none`; `bridge` exige
configuração explícita. `host` é rejeitado. Não se introduz rootfs read-only geral
sem comprovar compatibilidade por MCP. CPU/memória exigem medição do workload.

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
