# Plano 22 — Histórico agrupado da TUI

**Planejado.** Pilotar uma visualização optante que resume sequências de ferramentas e raciocínio e permite expandi-las no histórico de sessão. Usar o [Plano 21](21-POSITRONIC_OPENTUI_UPGRADE_PLAN.md) como base. O piloto usa a projeção de mensagens e partes que a TUI já reconcilia entre legado e V2. [Agrupamento upstream](https://github.com/anomalyco/opencode/pull/63207) · [ADR 0040](../decisions/0040-tui-capabilities.md)

## Implementação por fases

Executar sobre a base do Plano 21. Integrar a âncora do Plano 20 antes de qualificar o piloto.

### Fase 1 — Baseline da janela reconciliada

- [ ] Medir a base sobre OpenTUI `0.9.9` com histórico misto longo, paginação, streaming e troca de sessão. O sync hidrata uma janela inicial de até 30 mensagens e mantém cursores separados para legado e V2. A página anterior substitui a janela corrente. Consumir a projeção reconciliada da janela exibida e reusar as fixtures do Plano 12 e a metodologia aplicável da Fase 15 do Plano 8. [Sync](../../../packages/tui/src/context/sync.tsx) · [Rota de sessão](../../../packages/tui/src/routes/session/index.tsx)

**Critérios de conclusão**

- [ ] Registrar histórico, roteiro e ambiente da comparação, incluindo troca de sessão e paginação de uma janela mista.

### Fase 2 — Agrupamento e identidade de expansão

- [ ] Agrupar sequências contíguas de ferramentas e raciocínio que já são visíveis na mesma mensagem de assistente. Respeitar os limites de texto, compactação e revert e as preferências de detalhes e raciocínio. Identificar a expansão pela sessão, mensagem e parte que inicia o grupo. Preservar expansão e âncora enquanto o item estiver na janela, com um destino previsível quando a página mudar. Reusar os renderizadores de detalhes e o contrato de âncora do Plano 20.

**Critérios de conclusão**

- [ ] Verificar que limites de mensagem, texto, compactação e revert encerram o grupo e que as preferências de visibilidade continuam valendo.
- [ ] Verificar expansão e âncora após atualização da janela e destino previsível ao paginar.

### Fase 3 — Preferência e acesso aos detalhes

- [ ] Expor uma preferência optante com a visualização detalhada como padrão. Mostrar falha e pedido de ação no grupo fechado. Preservar acesso a diffs, saídas disponíveis, seleção, cópia, navegação por mensagem e o conteúdo que a exportação já extrai do histórico. Uma mensagem incompleta histórica segue a política de renderização vigente, com a regressão do Plano 13 coberta.

**Critérios de conclusão**

- [ ] Conferir que a configuração inicial abre o histórico detalhado e que o piloto conserva as ações e saídas da mesma mensagem.

### Fase 4 — Chamadas com trabalho em segundo plano

- [ ] Distinguir o estado da chamada exibida no histórico do estado da operação que ela iniciou. Um retorno de handle de `bash` ou `task` pode concluir a chamada enquanto o processo ou a filha continuam ativos. Exibir o estado observado da chamada e manter acesso ao handle. O painel do Plano 23 consulta o desfecho vivo quando houver interface do servidor. Goals e agendas continuam usando suas identidades de origem e seus workshops. [Shell](17-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md#registro-de-execução) · [Delegação](19-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md#registro-de-execução) · [Painel](23-POSITRONIC_TUI_ACTIVITY_PANEL_PLAN.md)

**Critérios de conclusão**

- [ ] Exercitar uma chamada concluída com handle e operação ainda ativa, conferindo a exibição do estado da chamada e o acesso ao handle.

## Fase 5 — Verificação e recuperação

- [ ] Rodar testes focados e `bun typecheck` em `packages/tui` com Bun `1.4.2`. Exercitar terminal estreito e largo, falhas, permissão pendente, revert, paginação, eventos atrasados, retorno de handle com trabalho ativo e a limitação de mensagens históricas sem `time.completed`. Comparar cópia e exportação para a mesma janela nas duas visualizações. Verificar o retorno ao histórico detalhado pela preferência.
- [ ] Comparar o mesmo roteiro, histórico e ambiente com o agrupamento ligado e desligado. Medir abertura, rolagem, troca de sessão, volume de requisições, pico e retenção de memória da TUI e do servidor separadamente. Registrar o efeito sobre a leitura e manter o piloto optante enquanto a decisão de default estiver pendente. [Fixtures da TUI](../../../packages/tui/test/fixture/plan12-qualification.test.tsx) · [Plano 8](closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-15--qualificação-integrada-da-tui-e-perfil-de-retenção) · [Plano 13](closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução)

## Registro de execução

Pendente. Registrar origem do porte, preferência, baseline, resultados do piloto e limites de generalização.

Marcar cada caixa após verificar o item. Registrar abaixo da fase a revisão avaliada, o ambiente, a evidência e as pendências observadas.
