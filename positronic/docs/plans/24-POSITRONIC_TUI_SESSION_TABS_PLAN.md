# Plano 24 — Abas de sessão da TUI

**Planejado.** Pilotar uma barra optante com referências leves por projeto e workspace, mantidas em memória por instância da TUI. Usar a base do Plano 20 e a mesma validação de destino do Plano 21. Navegar com os metadados existentes. Reservar os indicadores de atividade por fonte para as interfaces qualificadas no Plano 23 e a política de leitura para uma entrega posterior. [Controlador upstream](https://github.com/anomalyco/opencode/blob/6f0514052a3c859894ad01bb14cc14dda1e44b96/packages/tui/src/context/session-tabs.tsx) · [ADR 0049](../decisions/0049-tui-project-indicator.md)

## Implementação por fases

Medir sobre a base do Plano 20 e integrar navegação, compositor e permissões do Plano 21 antes de qualificar o piloto.

### Fase 1 — Baseline de hidratação e retenção

- [ ] Medir o sync atual ao alternar entre sessões. A primeira hidratação tem janela de até 30 mensagens e a página anterior substitui seu conteúdo. A janela corrente, partes, diffs, cursores e `fullSyncedSessions` têm vida além do componente da rota. O cliente também tem um cache V2 em `DataProvider` e um feed de eventos compartilhado. Medir a retenção que já existe e a que o piloto acrescenta. [Sync](../../../packages/tui/src/context/sync.tsx) · [DataProvider](../../../packages/tui/src/context/data.tsx) · [Conexão do SDK](../../../packages/tui/src/context/sdk.tsx)

**Critérios de conclusão**

- [ ] Registrar as medições sem a preferência, incluindo janela paginada, cache V2 e feed compartilhado.

### Fase 2 — Barra optante e rota em foco

- [ ] Montar uma única rota de sessão e hidratar a transcrição ao entrar em foco pelo fluxo atual. Preservar guards de navegação, contexto de projeto, retornos de rotas próprias, fixados e seus atalhos de troca rápida. Fechar a aba ativa seleciona uma vizinha acessível ou volta à home. Fechar aba é navegação local e o servidor conserva histórico, prompts e trabalhos ativos. Preservar o rascunho ao alternar entre abas abertas com a identidade de compositor do Plano 21. Contabilizar esse estado local na medição. Ao voltar a uma sessão com pedido pendente, usar o fluxo de permissões do Plano 21. [Roteamento](../../../packages/tui/src/context/route.tsx) · [Fixados e troca rápida](../../../packages/tui/src/context/local.tsx)

**Critérios de conclusão**

- [ ] Validar seleção da vizinha e fallback para home, retorno de rotas próprias e preservação de rascunho e permissões ao alternar.

### Fase 3 — Limite de referências e reidratação

- [ ] Manter um limite explícito de referências no piloto e medir o custo de abrir, desfocar e fechar abas. Se a retenção exigir descarte de transcrição, invalidar junto mensagens, partes, cursores e marca de hidratação. Impedir que uma resposta em voo ou um delta atrasado repovoe o conteúdo descartado como se fosse uma janela completa. Reidratar a janela inicial pelo caminho existente ao voltar e buscar páginas sob demanda. Preservar o estado de permissões e os metadados usados fora da transcrição. O feed compartilhado tem ciclo de vida da TUI.

**Critérios de conclusão**

- [ ] Fixar e registrar o limite do piloto e medir retenção após desfocar e fechar abas.
- [ ] Se a medição indicar descarte, verificar invalidação conjunta, rejeição de dados atrasados e reidratação com paginação sob demanda.

### Fase 4 — Mudanças no servidor e integração com o painel

- [ ] Tratar movimento, arquivamento, exclusão e troca de projeto com a informação do servidor. Uma sessão que virou inacessível perde a opção de abrir. O painel pode direcionar à sessão dona ou à filha pelo mesmo resolvedor quando a leitura correspondente estiver qualificada. Estado de sessão ociosa e término de job ou delegação continuam distintos.

**Critérios de conclusão**

- [ ] Verificar sessões movidas, arquivadas ou excluídas e isolamento por projeto, workspace e instância da TUI.
- [ ] Quando disponíveis, testar indicadores e destinos do painel com as fontes qualificadas no Plano 23.

## Fase 5 — Verificação e recuperação

- [ ] Comparar o mesmo roteiro com abas desligadas e ligadas em uma sessão, várias sessões e trocas de projeto. Medir latência de hidratação e troca, volume de requisições, pico e retenção após fechar, com TUI e servidor medidos separadamente. Reusar a metodologia aplicável do [Plano 8](closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-15--qualificação-integrada-da-tui-e-perfil-de-retenção).
- [ ] Com Bun `1.4.2`, rodar testes focados e `bun typecheck` em `packages/tui`. Exercitar troca rápida, detach, reconexão, sessão movida, arquivada ou excluída, isolamento de duas TUIs, rascunho e permissão pendente. Cobrir resposta de hidratação atrasada, mensagem chegando enquanto uma aba está desfocada e retorno após eventual descarte. Verificar volta à navegação atual ao desligar a preferência.

## Registro de execução

Pendente. Registrar origem, preferência, baseline, retenção e comportamento de reidratação, com os limites do ambiente de teste.

Marcar cada caixa após verificar o item. Registrar abaixo da fase a revisão avaliada, o ambiente, a evidência e as pendências observadas.
