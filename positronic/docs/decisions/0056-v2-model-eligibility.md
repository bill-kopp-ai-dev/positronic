# ADR 0056 — Elegibilidade de modelos no runner V2

- Status: Accepted
- Date: 2026-11-15
- Phase: F3
- Deciders: Bill Kopp
- Companions: [ADR 0032](./0032-context-extension.md), [ADR 0033](./0033-session-context.md)

## Context

O catálogo V2 preserva modelos para descoberta e diagnóstico, mas a seleção
automática e o default efetivo não podem encaminhar chamadas a modelos que o
provider marcou como `deprecated`. Um modelo ainda marcado `enabled=true` não
deve sobrepor essa indicação. A falha HTTP 410 `ModelDeprecated` na qualificação
Docker mostrou que essa elegibilidade precisa ser aplicada antes da chamada.

## Decision

- `model.all()` continua expondo o inventário do catálogo, inclusive modelos
  deprecated, para leitura e diagnóstico.
- `model.available()` exclui modelos deprecated, além dos critérios existentes
  de provider disponível e modelo habilitado.
- `model.default()` ignora um default configurado que esteja disabled,
  deprecated ou cujo provider não esteja disponível, e usa o fallback existente
  entre os modelos disponíveis.
- A seleção explícita de um modelo que não esteja disponível falha localmente
  como `ModelUnavailableError`; não substitui silenciosamente o modelo ou
  provider da sessão.
- Falhas de preparação antes do step geram evento durável com os IDs dos
  inputs envolvidos, um código seguro e orientação ao operador. A falha é
  projetada para leitura e não passa a fazer parte do contexto do modelo.
- A seleção automática do runner continua exigindo uma API suportada. Sem
  candidato elegível, a sessão falha localmente antes de qualquer request ao
  provider.
- O runner e a TUI compartilham o critério de API de chat suportada, aplicado
  pela TUI aos modelos disponíveis do catálogo da Location efetiva.
- Uma chave configurada em `api.settings.apiKey` também torna o provider
  elegível, preservando a precedência de provider desativado e os demais
  filtros. O executor usa a chave na autenticação do request.

## Consequences

O estado `enabled` permanece um controle de configuração, não uma substituição
do ciclo de vida informado pelo catálogo. Modelos deprecated permanecem
consultáveis, mas deixam de participar de chamadas. Providers sem modelo
elegível precisam de configuração ou catálogo atualizado antes de executar uma
sessão.

## Alternatives considered

- Manter seleção permissiva e tratar HTTP 410 como erro de execução: rejeitado,
  pois faz a sessão falhar depois de enviar uma chamada que o catálogo já
  identificava como indisponível.
- Trocar silenciosamente o modelo em seleção explícita: rejeitado, pois altera
  a escolha registrada para a sessão.
- Fixar um provider/modelo alternativo no código: rejeitado, pois disponibilidade
  e credenciais dependem da Location e da configuração do operador.

## References

- [Plano Docker first, §13.5](../plans/closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md#135-correção-de-elegibilidade-v2-e-candidata-seguinte)
- `packages/core/src/catalog.ts`
- `packages/core/src/session/runner/model.ts`
- `packages/core/test/catalog.test.ts`
