# A-007 — integração MCP no Session V2 e fechamento

> **Registro histórico:** os resultados e o estado de implantação descritos abaixo são datados. Consulte o [índice de planos](../../positronic/docs/plans/README.md) e identifique a instalação antes de qualquer operação.

**Data:** 2026-11-04; revisão de estado operacional em 2026-11-05.
**Estado:** E1–E5 concluídas em 2026-11-04; A-007 encerrada tecnicamente no escopo local qualificado. A linha de código foi promovida à candidata Docker local; isso não amplia a prova LLM além dos cenários de E4.
**Plano principal e registro técnico:** [Stage-2, A-007 e §33](closed/2026-10-27-stage-2-remediation-plan.md#33-a-007-e5--conciliação-e-fechamento-2026-11-04).

## 1. Objetivo e limites

Integrar as ferramentas MCP disponíveis ao runner Session V2 do Positronic e
comprovar que uma sessão real pode receber de um LLM uma chamada de ferramenta,
executá-la pelo caminho MCP autorizado e persistir o resultado para a próxima
vez do modelo. Fechar A-007 somente quando os critérios da seção 8 estiverem
comprovados. Este plano organiza o trabalho já autorizado por Bill; não cria
etapas adicionais de aprovação humana.

O escopo é a execução local e isolada. Não autoriza publicar ou promover
imagens, instalar releases, alterar serviços ou configurações MCP existentes,
acessar a VPS, nem enviar outro email real. Usar dados sintéticos e recursos
temporários para operações mutantes. Não copiar credenciais para evidências.
Uma mudança material desse escopo ou uma intervenção externa indispensável deve
ser apresentada a Bill com a ação exata e o motivo.

## 2. Linha de base

- O [plano principal, §§14.2, 15.1 e 28](closed/2026-10-27-stage-2-remediation-plan.md#28-a-007--builds-finais-e-qualificação-adicional-2026-11-04)
  vincula as evidências aos image IDs e descreve métodos, transportes e limites.
  Calendar, Research e AgentMail têm builds finais identificados; Notes,
  Weather e OSM têm evidências anteriores para as imagens então testadas.
  Reutilizar resultados válidos para o mesmo artefato e ambiente, sem repetir
  builds ou uma matriz por servidor apenas para aceite.
- O harness de §28 foi executado com Bun 1.4.4 e SDK MCP 1.32.1. Seus arquivos
  detalhados estão em `/tmp/positronic-a007-current/`, que pode ser temporário:
  verificar sua disponibilidade e identidade antes de reutilizá-los. A ausência
  dos arquivos detalhados não apaga o registro no plano principal, mas uma
  afirmação que dependa de detalhes não preservados exige nova evidência.
- [SessionRunnerLLM](../../packages/core/src/session/runner/llm.ts) materializa
  definições pelo `ToolRegistry`, persiste chamadas/resultados e faz um
  `llm.stream(request)` por turno; não há prova de MCP integrado ao V2.
- O [registro canônico](../../packages/core/src/tool/registry.ts) é por
  Location, seleciona inscrições ativas e rejeita chamadas cuja inscrição mudou
  depois da materialização. Suas regras estão em
  [Core Tool Architecture](../../packages/core/src/tool/AGENTS.md).
- O [serviço MCP existente](../../packages/opencode/src/mcp/index.ts) descobre
  ferramentas e aplica configuração gerenciada por instância; o caminho V1
  em [session/tools.ts](../../packages/opencode/src/session/tools.ts) não é
  prova do V2. [McpCatalog](../../packages/opencode/src/mcp/catalog.ts) já
  implementa chamada, deadline e auditoria de resultado incerto.
- O gerenciador legado depende de `InstanceRef`/diretório; V2 usa `Location`.
  A ponte deve resolver explicitamente essa diferença sem contexto ambiente
  inventado, migração de HOME ou contaminação entre projetos.
- Em §28, uma conversão experimental de JSON Schema preservou
  `additionalProperties: false` na definição gerada, mas `Schema.is` aceitou
  uma propriedade extra. Isso impede usar aquela conversão, sozinha, como
  prova de validação fiel.

## 3. Princípios de implementação

1. Manter `Tool.make` e a representação canônica como fronteira de execução;
   não criar segundo tipo executável, executor no registro ou callback de
   autorização no registro. As ferramentas possuem sua própria autorização.
2. Respeitar o grafo Schema → Core/Protocol → Server: Core não importa o
   gestor MCP da aplicação. Compor a implementação de integração no ponto
   adequado da aplicação e manter o registro Location-scoped. Não transferir o
   registry ou o coordenador de sessão para escopo global.
3. Usar as inscrições e seus ciclos de vida previstos pelo Core. A solução
   deve refletir adição, remoção, atualização, desconexão e revogação sem
   expor uma definição antiga como se ainda fosse válida. Resolver colisões de
   nomes de modo determinístico e sem substituir silenciosamente outra tool.
4. Preservar admissão durável, ownership local e histórico projetado do V2;
   não chamar `SessionPrompt.loop` nem substituir a orquestração por um loop
   de ferramentas em memória. Recarregar histórico para a continuação.
5. Preservar a validação do schema anunciado e o contrato de saída, inclusive
   erros MCP e conteúdo estruturado/arquivos suportados. Não aceitar argumentos
   inválidos apenas porque a definição enviada ao modelo parece correta.
6. Reutilizar política de acesso, identidade e auditoria do gestor. Filtragem
   de catálogo não substitui autorização no instante da chamada. Propagar
   interrupção e deadlines sem afirmar rollback de efeitos remotos.

## 4. Etapas de execução

### E1 — contrato e composição da integração

- [x] Mapear a criação de Location, a composição do servidor e o ciclo de vida
  do gestor MCP; escolher uma ponte que obtenha o contexto certo por Location
  e não inicie instâncias ou estados globais duplicados por sessão.
- [x] Definir como ferramentas MCP são convertidas em valores canônicos,
  inscritas e atualizadas; documentar precedência, colisões, remoção,
  reativação e comportamento quando uma chamada anunciada se torna obsoleta.
  Inscrição/atualização deve respeitar escopo e finalização do registro.
- [x] Definir o tratamento fiel de JSON Schema, inclusive schemas compostos,
  referências e propriedades extras, e o mapeamento de conteúdo, erros e
  resultados estruturados. Para recursos não suportados, definir falha segura
  e explícita, sem apresentar suporte inexistente.
- [x] Documentar a decisão técnica no registro principal; atualizar a ADR da
  família pertinente e a documentação de capacidades quando o contrato mudar.
  Usar o fluxo `positronic-fork.py` para fontes incorporadas.

**Aceite:** o desenho identifica os pontos reais de composição e mantém as
invariantes da seção 3; não depende de uma nova aprovação de arquitetura para
o escopo já autorizado.

**Resultado (2026-11-04):** contrato e pontos de composição registrados no
[Stage-2 §29](closed/2026-10-27-stage-2-remediation-plan.md#29-a-007-e1--contrato-e-composição-da-integração-v2-2026-11-04),
com adendos às ADRs 0042, 0032 e 0033 e estado da capability MCP atualizado
pelo gerador. E1 não implementa nem qualifica a integração; as mudanças
necessárias em Core, gestor e caminho durável estão definidas para E2/E3.

### E2 — implementar descoberta e execução no V2

- [x] Implementar a ponte e sua composição no caminho que efetivamente atende
  Session V2 no `opencode serve`; cobrir outros pontos de composição V2 quando
  seu contrato exigir a mesma capacidade, sem acoplar Core a Server.
- [x] Materializar as definições das ferramentas disponíveis no contexto
  correto e refletir mudanças de catálogo. Quando o servidor ou a ferramenta
  deixa de estar autorizado após a materialização, impedir sua execução.
- [x] Aplicar a permissão da sessão/agente com origem de chamada V2 e a
  autorização gerenciada por servidor/ferramenta antes de efeitos externos.
  Preservar isolamento global/local e por Location.
- [x] Encaminhar argumentos validados, sinal de cancelamento e perfil de
  deadlines pelo caminho MCP; registrar sucesso, falha ou resultado incerto
  conforme o comportamento existente. Não reexecutar automaticamente uma
  operação que possa ter produzido efeito remoto.
- [x] Projetar o retorno para o formato canônico e para o histórico durável;
  preservar os limites de saída do registro e não perder `isError` ou
  conteúdo estruturado. Fazer a continuação explícita com histórico atualizado.

**Aceite:** uma ferramenta MCP real anunciada ao V2 pode ser chamada no fluxo
da sessão e seus controles se mantêm ativos; a integração V1 permanece funcional.

**Resultado (2026-11-04):** implementação e verificação focal registradas no
[Stage-2 §30](closed/2026-10-27-stage-2-remediation-plan.md#30-a-007-e2--descoberta-e-execução-mcp-no-v2-2026-11-04).
Fixture MCP stdio real e provedor simulado exercitam o runner V2, persistência
e continuação. E3 mantém a matriz completa de regressões; E4 mantém a prova
com provedor real.

### E3 — regressões automatizadas

Executar dos diretórios dos pacotes correspondentes. Preferir servidor MCP e
gestor reais em fixtures isoladas; usar provedor simulado quando necessário
para tornar a sequência da sessão determinística, identificando seu limite.

- [x] **Registro/contexto:** descoberta por Location; isolamento entre duas
  Locations; inscrição, atualização, remoção, desconexão, colisão e rejeição
  de chamada obsoleta. Verificar que uma sessão não usa o contexto de outra.
- [x] **Schema:** entrada válida e inválida, obrigatórios, tipos, propriedades
  extras e ao menos referência/composição relevante para as ferramentas
  exercitadas; confirmar definição anunciada e validação de execução.
- [x] **Políticas:** permissão negada e, onde aplicável, solicitada/aceita;
  ferramenta não permitida, servidor desativado e identidade revogada após
  materialização. Nenhum caso negado deve alcançar a operação MCP.
- [x] **Resultado e ciclo de vida:** sucesso, erro de ferramenta, conteúdo
  estruturado e anexos suportados; chamada e resultado duráveis, continuação
  com histórico recarregado e uma chamada `llm.stream` por turno.
- [x] **Interrupção e deadline:** cancelamento antes e depois do envio, timeout
  de inatividade e prazo total onde aplicáveis; verificar propagação,
  finalização, auditoria de resultado incerto e comportamento de reuso quando
  suportado. Uma falha de resposta não prova que o servidor reverteu efeitos.
- [x] Rodar os testes focais afetados, `bun typecheck` nos pacotes alterados,
  `positronic-fork.py catalog`/`verify` e o check de arquitetura quando fontes
  incorporadas ou fronteiras mudarem. Atualizar o catálogo e ADR pertinentes;
  não editar arquivos gerados diretamente quando houver gerador obrigatório.

**Aceite:** regressões passam e falhas anteriores ou limitações são registradas
com causa e escopo. Testes simulados não são descritos como inferência real.

**Resultado (2026-11-04):** 208 testes distintos passaram (74 MCP e 134 Core),
com typecheck, geração/check de capabilities e catálogo/arquitetura verificados.
Matriz, defeitos corrigidos, métodos e limites no
[Stage-2 §31](closed/2026-10-27-stage-2-remediation-plan.md#31-a-007-e3--regressões-automatizadas-2026-11-04).
O modelo é simulado; inspeção de imagem e lançamento OCI são substituídos na
fixture gerenciada. E4 conserva a prova com provedor e imagem reais.

### E4 — prova com LLM real e MCP real

- [x] Escolher uma ferramenta MCP segura e determinística, com image ID já
  qualificado e entrada adequada; preparar HOME, projeto, banco e execução MCP
  isolados. Não usar email nem dados reais como operação de teste.
- [x] Verificar disponibilidade da identidade da imagem, configuração e acesso
  ao provedor/modelo sem imprimir credenciais. Usar o acesso já configurado
  quando aplicável, sem alterar a instalação ativa. Se faltar credencial ou
  acesso indispensável, registrar o diagnóstico e pedir a intervenção exata.
- [x] Iniciar uma Session V2 pelo caminho real do produto e enviar um prompt
  que peça a ferramenta escolhida. Observar que o **provedor real** emitiu a
  chamada, que o servidor MCP executou a operação autorizada e que a sessão
  persistiu a chamada e o resultado; verificar a continuação pelo modelo.
- [x] Registrar data, código/estado do checkout, image ID, provedor/modelo,
  transporte, nome da ferramenta, identificação da sessão isolada, resultados
  e limites, sem prompts com segredos ou respostas contendo dados privados.
  Encerrar somente os recursos próprios da fixture e comprovar a limpeza.

**Aceite:** evidência correlaciona a chamada produzida pelo LLM, a execução MCP
e o resultado durável na mesma sessão. Uma prova bem-sucedida qualifica esse
fluxo e ferramenta; não afirma que todos os MCPs ou transportes passaram pelo
LLM. Não é necessário repetir inferência para cada servidor sem razão técnica.

**Resultado (2026-11-04):** MiniMax-M2.5 chamou `khan_get_status` pelo MCP
Calendar real em stdio gerenciado, com uma chamada e dois turnos de provedor.
Admissão, eventos, resultado e continuação foram persistidos; banco reaberto
após encerramento e limpeza sem containers restantes. A prova revelou e
corrigiu a rejeição da anotação booleana FastMCP no schema de saída. Evidência,
identidade e limites no [Stage-2 §32](closed/2026-10-27-stage-2-remediation-plan.md#32-a-007-e4--llm-real-e-mcp-real-2026-11-04).

### E5 — conciliar cobertura e encerrar A-007

- [x] Confrontar a implementação e os resultados com os critérios originais de
  A-007 no plano principal, mantendo por identidade as evidências históricas.
- [x] Registrar métodos e transportes efetivamente exercitados e limitações.
  Em particular, as sondas HTTP/SSE do Research em §28 não comprovam pesquisa
  completa ou cancelamento nesses transportes. Se a implementação reivindicar
  tais capacidades ou o critério de A-007 exigir evidência adicional para um
  caminho suportado, executar a prova pertinente ou corrigir a reivindicação.
- [x] Confirmar que os artefatos detalhados necessários ainda estão acessíveis;
  preservar resultados não sensíveis em local apropriado ao workspace quando
  necessário e registrar identidade/caminho. Não exigir novos builds ou scans
  para entradas e ambientes equivalentes.
- [x] Atualizar o plano principal com o estado final, referências às evidências,
  resultados dos checks e limitações residuais. Marcar A-007 concluída somente
  depois de E1–E4 e dos critérios abaixo; caso contrário, registrar o que falta.

**Resultado (2026-11-04):** E5 concluída. Conciliação, escopo qualificado,
identidades, métodos/transportes, checks e limites residuais constam do
[Stage-2 §33](closed/2026-10-27-stage-2-remediation-plan.md#33-a-007-e5--conciliação-e-fechamento-2026-11-04).
O critério original de cobertura está satisfeito com limites explícitos; isso
encerra A-007 tecnicamente para a implementação e qualificação local. Não
significa que cada servidor/transporte tenha sido exercitado com LLM real nem
autoriza publicação ou operação em produção.

## 5. Dependências e sequência

E1 define o contrato para E2. E3 acompanha E2 em incrementos; E4 depende de E2
funcional e das regressões pertinentes de E3. E5 depende das evidências das
etapas anteriores. A inspeção do provedor, das imagens e das fixtures pode
ocorrer em paralelo com E1/E2, sem usar credenciais em logs.

Se um serviço externo, imagem ou credencial estiver indisponível, continuar o
trabalho independente, registrar a falha e não declarar a prova correspondente
concluída. Solicitar a Bill apenas a intervenção material indispensável; não
confundir indisponibilidade temporária com necessidade de novo aceite.

## 6. Evidências e validação

O plano principal é o registro técnico único de execução. Para cada resultado,
registrar código e artefato aplicáveis, comando ou cenário, ambiente, resultado,
limitações e referência para detalhes. Evidências de imagens locais usam image
ID completo; uma tag ou resultado de imagem derivada não qualifica outra imagem.
Não registrar tokens, arquivos de credenciais, conteúdo de contas ou dados reais.

Checks serão proporcionais ao delta: testes e typechecks de pacotes afetados,
verificação do catálogo e fronteiras quando aplicável, e a prova de integração
solicitada. Não executar testes na raiz do repositório. Não repetir avaliações
de segurança ou provas de imagens inalteradas só para criar um novo aceite.

## 7. Fora do escopo

Promoção do índice, distribuição, deploy, alteração de instalações ou serviços,
upgrade/rollback de produção, sizing e acesso à VPS continuam fora do escopo
atual conforme o plano principal. O agente pode concluir implementação e provas
locais sem condicionar o fechamento a essas operações.

Essa era a fronteira do lote A-007 e continua sendo a fronteira das evidências
E1–E5. A migração operacional desta instalação foi autorizada e registrada em
plano separado; seu resultado e seus limites constam da seção 9 abaixo e do
[plano de migração](2026-11-04-native-to-docker-migration-plan.md). A migração
não reabre A-007 nem transforma bootcheck/TUI em prova de chamada MCP por LLM.

## 8. Critérios de conclusão

- [x] A integração V2 materializa e executa ferramentas MCP canônicas no
  contexto correto, com atualização de ciclo de vida e rejeição de chamadas
  obsoletas ou não autorizadas.
- [x] Schema, permissões, identidade gerenciada, deadlines, cancelamento,
  auditoria e tratamento de resultados têm provas positivas e negativas
  proporcionais ao comportamento suportado.
- [x] Uma Session V2 real com provedor LLM real executou uma ferramenta MCP
  segura; a chamada, o resultado durável e a continuação estão comprovados.
- [x] Evidências por identidade, limites de métodos e transportes e resultados
  dos checks foram reconciliados no plano principal, sem repetir provas válidas.
- [x] Nenhuma pendência do aceite original de A-007 permanece sem resultado ou
  limitação explicitamente resolvida dentro do escopo aprovado.

## 9. Estado após a migração Docker — 2026-11-05

A revisão do código confirma que a integração descrita em E1–E3 permanece no
caminho ativo: [`McpLocationTools.node`](../../packages/opencode/src/mcp/location-tools.ts)
inscreve `ToolRegistrationExtension` por `Location`, materializa o snapshot MCP,
atualiza inscrições por eventos, descarta colisões e chamadas obsoletas,
valida schemas, verifica permissão V2 e autorização gerenciada antes de chamar
`mcp.callProtected`. A composição está no servidor HTTP em
[`server.ts`](../../packages/opencode/src/server/routes/instance/httpapi/server.ts).
Isso corresponde ao contrato e às evidências E2/E3 registrados no plano
principal; esta revisão documental não repetiu testes nem alterou código.

A migração autorizada em plano separado promoveu a imagem
`sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760`,
versão `0.1.0-dev.89a09675190e.dirty.371d790c8d88`, para a instalação Docker
local. Após reboot real, as units da stack e do executor estavam ativas e os
seis MCPs habilitados foram reportados prontos/conectados. O serviço nativo
ficou `disabled`/`inactive`; Bill confirmou que `positronic` abriu a TUI Docker.
As identidades e os nomes atuais estão detalhados no
[plano de migração](2026-11-04-native-to-docker-migration-plan.md), que é o
registro operacional principal.

Esse resultado confirma que a aplicação integrada e o gestor MCP iniciam na
implantação atual. O bootcheck verifica saúde/conectividade, e a confirmação da
TUI verifica o launcher e a sessão; nenhum deles executou uma nova ferramenta
MCP por LLM no container Docker. A prova ponta a ponta continua sendo a sessão
Calendar/`khan_get_status` de E4, na identidade e no transporte registrados em
[Stage-2 §32](closed/2026-10-27-stage-2-remediation-plan.md#32-a-007-e4--llm-real-e-mcp-real-2026-11-04).
Portanto, A-007 permanece encerrada com seu escopo e limites originais, sem
atribuir cobertura LLM a cada servidor ou transporte.
