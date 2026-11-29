# Plano 25 — Revisão de código da primeira versão do Positronic

**Em execução.** Revisar o código que compõe o agente, identificar bugs e inconsistências e corrigir os defeitos confirmados em lotes verificáveis. O trabalho cobre o runtime nativo, a TUI, as integrações e o suporte OCI existente, desde a entrada do usuário até a persistência, os efeitos externos e a recuperação.

## 0. Inventário e baseline

- [ ] Fixar o SHA inicial, a versão candidata, Bun 1.4.2, a plataforma e a configuração de referência. Registrar alterações locais, dependências e flags que mudem os caminhos exercitados. Para evidência operacional, identificar separadamente a release, o processo servidor, o HOME e, quando aplicável, o Engine.
- [ ] Inventariar os arquivos versionados por pacote e diretório e atribuir cada grupo a uma parte do plano. Partir dos entrypoints, manifests, exports e composição do servidor. Incluir testes, configurações, scripts, migrations e assets que alterem o comportamento entregue. Conferir o inventário contra a árvore Git para encontrar caminhos sem consumidor aparente.
- [ ] Classificar código próprio, código OpenCode incorporado, código gerado, suporte de build e workspaces fora do produto. Revisar o código incorporado alcançado pelo agente e suas adaptações. Revisar schemas, geradores e compatibilidade nas saídas geradas. Registrar a justificativa para cada grupo fora do escopo após verificar consumidores e composição do release.
- [ ] Mapear cada entrada CLI, TUI, HTTP, agenda e plugin para sua autoridade, runner, Location, política e armazenamento. Reunir falhas conhecidas e evidências válidas do índice. Registrar as diferenças da baseline antes de reutilizar um resultado.

## 1. Composição, configuração e dados

### 1.1 Inicialização e configuração

- [ ] Seguir launcher e bootstrap de `opencode serve` até a inicialização e o encerramento dos serviços. Revisar precedência entre flags, ambiente, arquivos globais e locais, defaults e configuração herdada. Conferir falhas parciais, cancelamento, isolamento por HOME e liberação de recursos.
- [ ] Auditar fronteiras entre `schema`, `core`, `protocol`, `server`, `opencode-core`, `runtime` e `platform`. Conferir ciclos, duplicação de Effect, exports, resolução de dependências e coerência do lockfile.

### 1.2 Persistência e identidade

- [ ] Revisar SQLite, migrations, locks, transações, projeções de eventos, arquivos persistidos e backups. Cobrir banco novo, dados de versões anteriores, reinício após interrupção, concorrência entre escritores e retenção. Conferir atomicidade das atualizações e consistência entre recibos, projeções e dados de origem.
- [ ] Revisar projetos, worktrees, workspace e Location. Conferir identidade e escopo entre sessões, caminhos canônicos, mudanças de diretório e referências obsoletas. Exercitar dois projetos com nomes ou caminhos semelhantes e confirmar a atribuição correta dos efeitos.

## 2. Sessões, contexto e execução do agente

### 2.1 Sessões legadas e V2

- [ ] Traçar criação, reabertura, admissão, execução, interrupção, término e reidratação nas duas implementações. No V2, revisar IDs e retries, inbox, promoção de steer e queue, ordem dos eventos, orçamento de turnos e coordenação por sessão. Conferir concorrência entre sessões e donos ativos durante cancelamento e reinício.
- [ ] Revisar projeção e recuperação com respostas perdidas, eventos duplicados, histórico anterior e reinício entre admissão e execução. Verificar que o retry exato preserva a identidade, que o payload divergente conflita e que trabalho de resultado incerto mantém seu estado rastreável.

### 2.2 Modelos, contexto e ferramentas

- [ ] Revisar seleção e elegibilidade de modelos, autenticação, streaming, limites, interrupção e erros de provedores em `llm`, `core` e `opencode`. Conferir filtros efetivos, chamadas por turno, montagem de parâmetros e atribuição de custo.
- [ ] Conferir instruções, plugins, fontes e épocas de contexto, histórico, compactação e anexos. Validar escopo por sessão e Location, ordem de composição, descarte de recursos e limites de contexto.
- [ ] Revisar registro e autorização de ferramentas, policy hierarchy, shell, PTY, arquivos, Git, snapshots e LSP. Conferir aplicação de escopo e permissões, limites de saída, cancelamento, limpeza dos processos e tratamento de erros nos pontos de entrada reais.

## 3. Capabilities do Positronic e efeitos de fundo

### 3.1 Estado do agente e conhecimento

- [ ] Revisar os pacotes `positronic-projects`, `positronic-global-agent`, `positronic-journal`, `positronic-memory-graphify` e `positronic-memory-explorer`. Rastrear escrita, consulta, recall, indexação, Dream e fallback SQLite. Conferir visibilidade por projeto, rastreabilidade de evidência, consistência após falha e crescimento de armazenamento, filas e caches.
- [ ] Revisar `positronic-skill-workshop` da descoberta à ativação e atualização. Cobrir formatos antigos, aprovação concorrente, backup, preservação de personalizações e coerência entre template, asset e cópia instalada.

### 3.2 Agenda, goals, heartbeat e jobs

- [ ] Revisar `positronic-schedule`, `positronic-goal`, `positronic-heartbeat` e os supervisores e runners correspondentes. Conferir relógio e fuso, ocorrências simultâneas, autorizações, expiração, pausa, cancelamento, orçamentos e histórico.
- [ ] Rastrear shell em segundo plano, comandos fixos e delegação desde autorização e lançamento até recibo, término e entrega. Conferir IDs de ocorrência e job, dono do processo, relação pai/filha, perda de resposta e reinício em cada transição durável. Usar os Planos 15–19 para as regressões e qualificações compartilhadas.

### 3.3 MCP, Docker e ponte host

- [ ] Revisar `positronic-mcp-docker`, integração MCP em `opencode`, adaptadores HTTP/CLI e componentes da ponte. Seguir catálogo, autorização, configuração, aquisição, handshake, chamada, reconexão, atualização e remoção. Cobrir instâncias Global e Local, Engine e imagem efetivos, revisões, referências a secrets e ownership.
- [ ] Conferir os contratos tipados de VCS, policy e manutenção, incluindo retries por identidade, escopo de permissões e coerência de recibos de build, scan e promoção. Qualificar com operações autorizadas e inofensivas em fixtures. Usar os Planos 5 e 6 como registros das entregas já previstas.

## 4. Contratos externos, CLI e TUI

### 4.1 Servidor e consumidores

- [ ] Revisar Protocol, Server HttpApi, rotas legadas e Positronic, middleware, autenticação, seleção de Location, streaming de eventos e tratamento de erros. Conferir compatibilidade no fio, paginação, retomada de eventos, isolamento entre escopos e propagação de cancelamento.
- [ ] Conferir `client`, SDK JS, `sdk-next`, plugins e consumidores usados pelo produto. Comparar schemas e respostas reais com tipos gerados. Verificar descoberta, mensagens de erro e códigos de saída da CLI.

### 4.2 TUI e integração com o servidor

- [ ] Revisar `tui` e dependências de UI usadas pelo agente. Exercitar primeiro acesso, reconexão, compositor, rascunho, anexos, colagem, comandos, permissões, streaming, histórico misto, paginação, rolagem, abas e workshops.
- [ ] Verificar reconciliação de dados e eventos legado/V2, identidade do destino e descarte de assinaturas e caches na troca de sessão ou projeto. Usar uma sessão longa e múltiplas alternâncias para medir retenção quando o comportamento observado justificar.
- [ ] Comparar os defeitos com os Planos 20–24 e registrar qual plano executará cada correção compartilhada. Respeitar as dependências entre a migração do renderer, as correções de uso diário e os pilotos.

## 5. Build, instalação e operação

### 5.1 Artefatos e procedência

- [ ] Revisar scripts de build, CI, catálogo upstream, dependências nativas, assets empacotados e coerência entre versão reportada, SHA, metadados e artefato. Conferir as entradas e saídas do instalador nativo, serviço systemd, launcher e pacote OCI com Compose.
- [ ] Qualificar em ambiente isolado instalação limpa, atualização a partir de dados representativos, restart e recuperação. Conferir preservação de configuração, HOME, ownership e backup. Exercitar instalação nativa sem Docker quando não houver dependências MCP ou registros Docker pendentes, além de uma configuração com MCP Docker quando aplicável.

### 5.2 Operação integrada

- [ ] Em fixture representativa, seguir TUI/CLI → servidor → sessão → ferramenta → persistência → reabertura. Cobrir também agenda → execução → recibo e MCP → handshake → chamada inofensiva. Verificar logs e erros, credenciais redigidas, efeitos duplicados e recuperação depois de falha controlada.
- [ ] Relacionar evidência ao checkout, à fixture, ao artefato candidato ou à release instalada. Para verificação instalada dentro do escopo autorizado, seguir o procedimento nativo ou OCI correspondente e repetir os fluxos afetados em uma TUI recém-aberta.

## Execução por lotes

Executar a Parte 0 primeiro. Priorizar inicialização, dados e sessões das Partes 1 e 2. Avançar com capabilities e superfícies conforme a estabilidade dos contratos. Antecipar o exame de build e instalação quando ele for necessário para montar fixtures. Encerrar com a verificação integrada sobre o SHA candidato.

1. **Inspecionar.** Ler o caminho normal e os pontos de falha, cruzar contrato, consumidores e evidência anterior. Registrar a unidade revisada mesmo quando ela não produzir achado.
2. **Priorizar.** Tratar primeiro risco de perda ou corrupção de dados, falha de isolamento ou credenciais, indisponibilidade, execução duplicada e bloqueio de fluxos centrais. Ordenar os demais por impacto, frequência e possibilidade de recuperação.
3. **Corrigir.** Registrar evidência inicial, causa e resultado esperado. Aplicar o menor delta que preserve os contratos e dados existentes. Vincular itens já cobertos a seu plano de origem. Atualizar ADRs e documentação de capabilities quando o contrato mudar.
4. **Verificar.** Rodar testes focados e `bun typecheck` dos pacotes afetados a partir de seus diretórios, com Bun 1.4.2. Adicionar regressão quando as verificações existentes não cobrirem o defeito. Regenerar clientes e SDKs pelos procedimentos do repositório quando seus contratos mudarem. Aplicar verificação de arquitetura e regeneração do catálogo conforme o delta e a procedência. Usar fixtures isoladas para falhas e concorrência.
5. **Registrar.** Anotar neste plano a parte, arquivos ou contrato, SHA, impacto, estado, correção e evidência. Indicar separadamente o ambiente da evidência e as lacunas. Em achados compartilhados, vincular ao registro técnico do plano responsável.

## Critérios de conclusão

- [ ] Todos os grupos do inventário têm cobertura registrada ou justificativa de escopo. As interfaces usadas pelo agente têm um percurso conferido até sua autoridade e seus efeitos.
- [ ] Cada achado tem resolução verificável, vínculo com trabalho existente ou pendência explícita com impacto e condição de retomada. Defeitos que impedem a primeira versão permanecem visíveis até a correção verificada ou uma decisão registrada de Bill.
- [ ] O SHA candidato tem resultados proporcionais às mudanças e aos fluxos centrais, incluindo compatibilidade, recuperação e concorrência onde aplicáveis. O registro indica quais ambientes sustentam cada conclusão.

## Registro de execução

| Parte e unidade | SHA e ambiente | Estado | Achado, decisão ou evidência |
| --- | --- | --- | --- |
| 0 — Inventário e baseline | Checkout `3c5cab990ab6e9d0d56e854d4ebe72625cc6f349`, Linux x86_64 | Em andamento | Baseline e agrupamento preliminar abaixo. Falta mapear consumidores, entradas e configuração efetiva. |

### Baseline preliminar — 2026-11-29

O checkout estava em `main`, com o índice de planos modificado e este plano ainda não rastreado, ambos provenientes da criação do plano. A árvore Git continha 7.933 arquivos rastreados. `/home/bill/.bun/bin/bun --version` retornou 1.4.2, correspondente ao `packageManager` e ao script de build nativo. O catálogo fixa Effect 4.0.0-beta.83 e OpenTUI 0.9.9. O pacote `opencode` declara versão 1.18.31. O build nativo deriva a versão de release do commit e da árvore de fontes, portanto ainda não há versão candidata identificada para esta revisão.

A referência inicial é o checkout com as alterações documentais acima. Configuração efetiva, flags, identidade da instalação e de seu servidor permanecem por identificar antes de reutilizar evidência operacional. O índice de planos registra a falha do piloto de agenda V2 na composição do servidor de fixture, o piloto de delegação aberto e as dependências da TUI. Os Planos 1–4 e 8 arquivados preservam lacunas de qualificação. A evidência precisa ser comparada com o SHA e o ambiente de cada execução.

### Agrupamento preliminar do inventário

| Grupo | Destino de revisão |
| --- | --- |
| `packages/opencode`, `core`, `schema`, `protocol`, `server`, `opencode-core`, `runtime`, `platform`, `llm`, adapters SQLite | Partes 1, 2 e 4 |
| `packages/positronic-*` e integração em `opencode/src/positronic`, `schedule` e `mcp` | Parte 3 |
| `packages/tui`, `client`, `sdk`, `sdk-next`, `plugin` | Parte 4 |
| `positronic/scripts`, `build`, `runtime`, `compose`, `systemd`, `share`, Dockerfile, `upstream`, CI, lockfile e patches | Parte 5, com contratos nas Partes 1–4 |
| Testes, fixtures, migrations e geradores junto aos grupos acima, além de `positronic/tests`, `tests` e `packages/httpapi-codegen` | Mesma parte dos respectivos consumidores |

O manifesto de `packages/opencode` referencia os pacotes de runtime e capabilities, e o build compila `src/index.ts`. A composição em `packages/opencode/src/server/routes/instance/httpapi/server.ts` inclui serviços legados e V2, `LocationServiceMap` e execução local. O dispatcher em `packages/opencode/src/schedule/runtime.ts` referencia `SessionPrompt`, `SessionV2` e `SessionExecution`. O índice registra compositor V2 e caminhos legados para shell interativo, slash e interrupção. Essas referências orientam o mapeamento detalhado, ainda pendente, de política e armazenamento.

Os demais workspaces, incluindo app, desktop, web, console, UI, stats e suporte de desenvolvimento, permanecem sem classificação definitiva até a conferência de dependências e composição dos artefatos. O catálogo em `positronic/upstream` é a referência de procedência dos arquivos incorporados. A identificação de código gerado e caminhos sem consumidor também permanece pendente.

[Índice de planos e evidências existentes](README.md) · [ADR 0001 — Incorporação seletiva](../decisions/0001-fork-strategy.md) · [ADR 0055 — Acesso ao Engine](../decisions/0055-trusted-host-docker-access.md) · [ADR 0057 — Runtime nativo](../decisions/0057-native-agent-runtime.md)
