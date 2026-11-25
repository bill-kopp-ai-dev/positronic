# Plano 18 — Eventos MCP push para automações

**Planejado.** Uma automação de projeto recebe um tipo de evento de um produtor MCP e admite um prompt numa sessão V2. Depende do recibo e da autorização do [Plano 16](16-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md) e da conexão comprovada do [Plano 17](17-POSITRONIC_MCP_PROTOCOL_NEGOTIATION_PLAN.md). O piloto usa push e filtro tipado. O [Plano 23](23-POSITRONIC_SCHEDULE_CODE_MODE_PLAN.md) amplia as ações depois.

A SEP-3415 consta como Final e aponta para a especificação beta da extensão, aplicável à revisão `2026-07-28` e posteriores. Fixar no piloto a revisão `2026-07-28` com o anúncio de `io.modelcontextprotocol/events` em `server/discover`, como no OpenCode avaliado. Usar `events/list` para descoberta e `events/stream` para push. A SEP estabelece cancelamento pelo stream, replay opcional, cursores opacos e indicação de truncamento. [SEP-3415](https://modelcontextprotocol.io/seps/3415-events-extension) · [OpenCode PR #65271](https://github.com/anomalyco/opencode/pull/65271) · [SHA 1645a8aa5ad2](https://github.com/anomalyco/opencode/commit/1645a8aa5ad2d29783ba8defac2905f6f3046e71) · [Tratamento de payload grande](https://github.com/anomalyco/opencode/commit/562e55a048915fd2f878ad00ccff6d2f89ff091f)

## Contrato

- Identificar assinatura durável por automação, projeto e identidade do stream, com revisão efetiva da definição registrada. Mudança de servidor, tipo de evento ou argumentos invalida a associação anterior do cursor. Uma troca de revisão que preserve a mesma identidade do stream tem transição explícita, incluindo o tratamento das entregas anteriores.
- Manter um consumidor lógico por assinatura em `opencode serve`, independente do número de clientes e holders do container. Vincular a execução à revisão ativa e a uma geração de ownership. Um consumidor vencido perde o direito de gravar recibos e cursor ou admitir prompts novos. Garantir que desativação corte novas admissões e torne visível qualquer entrada já admitida.
- Derivar a identidade da entrega da automação, stream e identidade do evento, no escopo de unicidade suportado pelo produtor. Travar a revisão e o payload da intenção na primeira observação. Deduplicar reentrega no armazenamento local durante a janela de replay definida. Colisão de identidade com conteúdo diferente tem diagnóstico, sem novo prompt.
- Validar tipo, argumentos, payload e limite de tamanho. Renderizar só campos permitidos como dados externos. O evento pode fornecer dados ao prompt, sem autoridade para mudar alvo, instruções, grants ou configuração. Controlar backlog, reconexão e pressão sobre o inbox.
- Persistir cursor após gravar um resultado de entrega ou descarte intencional. Um heartbeat só avança o checkpoint depois das posições anteriores resolvidas. Cursor ausente implica ausência de replay quando o produtor não o fornece. Em truncamento, registrar lacuna e seguir do ponto servido, com estado visível no histórico.

## Implementação

1. Identificar produtor, versão ou digest, transporte, tipo de evento, fonte de identidades e janela de replay. Escolher uma ação útil e inofensiva para o piloto. Provar descoberta e assinatura em fixture com geração controlada de eventos.
2. Portar descoberta do tipo e assinatura de push para o cliente MCP que negociou a extensão. Implementar validação, heartbeat, jitter e cancelamento no nível do stream, respeitando as vidas do transporte e do container gerenciado.
3. Adicionar gatilho e store de assinatura ao domínio de agenda. Serializar o processamento por assinatura e persistir intenção antes de chamar a admissão do Plano 16. Na retomada, resolver o mesmo recibo pelo ID original e só então confirmar o checkpoint. Ao receber um evento grande ou rejeitado com posição utilizável, persistir descarte e motivo sem armazenar a carga bruta.
4. Ligar a configuração e o status às superfícies de agenda. Expor assinatura ativa, espera por servidor, lacuna, último avanço e resultados de entrega. Registrar ADRs de autorização, retenção e ownership afetadas.

## Verificação e recuperação

- Testar duas Locations com container global e múltiplas conexões, isolamento de projeto, schema inválido, carga grande, duplicatas, conflito de payload, heartbeat concorrente, fila cheia, reconnect, cursor sem replay e truncamento.
- Interromper entre intenção, admissão e persistência do checkpoint. Demonstrar um único prompt e um recibo reconciliado. Verificar corrida de desativação ou perda de ownership com um evento em trânsito, sem novas admissões pelo consumidor antigo.
- Exercitar produtor compatível pelo servidor com o mesmo caminho de autorização da agenda. Confirmar as chamadas de ferramenta permitidas e negadas e o tratamento explícito da incerteza de efeitos externos. Desativar o gatilho, encerrar seu stream, conservar recibos e cursor e repetir ativação sob a política de replay registrada.

## Registro de execução

Pendente. Registrar produtor, digest ou versão, protocolo, escopo dos IDs, janela de replay, resultados das interrupções e lacunas observadas.
