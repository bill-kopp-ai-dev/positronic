# Issue 0016 — Attach nativo e teardown por contexto

> **Direção atual.** A [ADR 0057](../decisions/0057-native-agent-runtime.md)
> define o agente nativo como alvo. A correção de attach nativo e suas evidências continuam relevantes; versão, instalação e estado do host são históricos e não qualificam uma nova release.
> MCPs e Percival preservam suas arquiteturas Docker; a transição do agente está pendente.

- **Data:** 2026-10-20.
- **Base:** `cb6f864f568cbc0791c4d08b9d0af067edf5d1ab`, branch `main`; mudanças locais não commitadas.
- **Estado:** correção implementada, validada e implantada; contexto indevido removido e host saudável.
- **Autorização:** operador pediu executar o [plano](../plans/closed/POSITRONIC_ISSUE_0016_ATTACH_CONTEXT_AND_MCP_TEARDOWN_PLAN.md) e corrigir a [issue](../issues/0016-positronic-attach-defaults-to-host-cwd-and-retains-mcp-context.md).

## Correção

A ação nativa `attach` passa explicitamente `--dir <config.home>` quando não
há escolha de diretório. Caminhos locais explícitos são resolvidos no cwd
do chamador, antes do `chdir` comum do wrapper. `--dir=<path>`, caminhos com
espaços e opções de attach são preservados. Diretórios inválidos e opções
vazias, repetidas ou negadas falham antes do exec. O launcher gerado usa a
mesma função de renderização exercitada pelos testes; o despacho CLI permanece
compatível com o attach upstream e destinos remotos.

O cache de instâncias e os finalizers MCP existentes foram suficientes.
Fixtures agora dispõem de descarte explícito por HTTP e verificação por HOME,
contexto, UUID/CID e Engine. O verificador não converte falhas de leitura em
ausência de registros. Não chama recovery de outros contextos nem consulta
rotas que recriam a instância depois de descartá-la.

A decisão está no adendo da [ADR 0046](../decisions/0046-mcp-execution-ownership.md).
Nenhuma fonte incorporada, API pública, storage ou dependência foi alterada;
o catálogo permanece válido sem regeneração. A identidade Effect e o lockfile
foram preservados.

## Verificação isolada

| Verificação | Resultado |
| --- | --- |
| Regressão Python do launcher/preflight/exec e rollback de ponteiros | 8 testes aprovados; default falhou antes da correção |
| Attach, contexto HTTP, instâncias e lifecycle MCP em `packages/opencode` | 47 testes aprovados |
| Ownership/managed em `packages/positronic-mcp-docker` | 31 testes aprovados |
| Typecheck de Opencode e MCP Docker | Aprovados |
| Typecheck específico dos dois arquivos TypeScript de integração | Aprovado, via `bun typecheck --project` a partir de `packages/opencode` |
| `positronic-fork.py verify`, `check:arch`, `docs:capabilities:check` | Aprovados; 26 patches verificados |
| Fixture F3.0.1 existente, quatro MCPs sintéticos | Aprovada; quatro chamadas reais; zero containers/registros próprios |
| Smoke completo de attach/contextos com release candidata e final | Aprovado; matriz final com sete contextos; zero containers e registros ao final |

O novo driver Python usa o launcher realmente gerado, wrapper empacotado e
binário nativo em cinco clientes TUI com PTY. Um proxy local registra os
diretórios das requisições reais `/path`. A autoridade da fixture serve o
web handler HTTP de produção em um processo Bun isolado, compartilhando seu
runtime com um probe privado que conserva a referência ao mesmo cliente MCP.
Isso permite chamar `ping` pela conexão persistente de A enquanto B/C são
descartados. Nenhuma chamada a provedor de modelo é necessária.

Foram verificados: dois cwd diferentes, attaches simultâneos, reutilização
dos mesmos seis CIDs/runs, cliente remanescente após detach do outro, três
contextos temporários com Ctrl-C/falha de teardown/timeout e SIGKILL do cliente, assertion
injetada após conexão, dois
contextos concorrentes e preservação integral dos recursos de A. JSON inválido,
owner ausente ou ilegível e Engine indisponível impedem aceite. A falha de
teardown preserva os registros até a nova tentativa bem sucedida.

Manifestos privados ficam nos diretórios `/tmp/positronic-attach-context-*`;
contêm apenas credenciais sintéticas da fixture, não credenciais do operador.
Não foram copiadas para este relatório. A morte do próprio driver por SIGKILL
requer finalizador externo usando o manifesto e PID preservados. O processo
da autoridade de teste só termina após o descarte e a prova de ausência de
todos os contextos; a fixture não pretende validar shutdown nativo/systemd.

## Candidata e remediação no host

A build final usou Bun 1.3.14 e os inputs registrados por
`positronic-native-build.py` em `/tmp/positronic-issue-0016-final`:

- Versão: `0.1.0-native.cb6f864f568c.dirty.8002f62cdb64`.
- sourceTree: `8002f62cdb640eefa0ced450d4c365246ad42df16c0f80e7b04f27cffaf91847`.
- SHA-256 do binário: `14c6dffb4d2cc2241a9d081040e1e88ba2ef7f7606b825ac5bc005b4d521a13c`.

O baseline autenticado confirmou broker saudável, nenhum cliente attach
ativo, seis MCPs em `/home/bill` e seis em `/home/bill/.positronic`, serviço
habilitado e linger já ativo. O descarte dirigido de `/home/bill` ocorreu
com o broker vivo: zero containers/registros desse contexto; os seis CIDs
originais do contexto pretendido e todos os containers Nanobot/Percival
permaneceram. Os seis status MCP de A continuaram `connected`.

A atualização da release usa o installer existente, com backup SQLite e
dos domínios previstos, autoridade parada e destino novo. O adendo operacional
abaixo registra o resultado final da instalação e do attach instalado.

## Resultado da instalação e evidências

A release instalada é
`/home/bill/.local/share/positronic/native/14c6dffb4d2cc224`. O backup ficou em
`/home/bill/.local/state/positronic/backups/issue-0015-20261020T155933Z-9d4e10`
(o prefixo histórico do diretório é produzido pelo installer existente).
A release anterior `ec5c89985b6dda90` foi conservada. Configuração efetiva,
HOME, projetos, senha, opt-in Journal OKF, Engine/contexto Docker e habilitação
foram preservados. `linger` já era `yes`; não foi solicitado novamente.

Após o restart, health autenticado retornou a versão final e `healthy: true`.
Três percursos do launcher instalado renderizaram a TUI e saíram com código
zero: sem argumentos com cwd `/home/bill`, sem argumentos com cwd `/tmp` e
com argumento relativo `.positronic` a partir de `/home/bill`. O argv real
de cada processo confirmou exatamente `attach <url> --dir /home/bill/.positronic`.
A verificação posterior comprovou os mesmos seis CIDs do primeiro check
pós-instalação; nenhum novo conjunto apareceu no reattach.

Estado final: seis status MCP `connected`, seis containers e seis registros
somente no contexto `/home/bill/.positronic`; zero no contexto `/home/bill`.
Os oito containers alheios do baseline mantiveram seus IDs. O serviço está
habilitado, saudável e com linger preservado. Não houve chamada de modelo.

Evidências sanitizadas:

- [Baseline do host](issue-0016-2026-10-20/baseline.json).
- [Descarte dirigido com preservação dos CIDs de A](issue-0016-2026-10-20/remediation.json).
- [Build nativa](issue-0016-2026-10-20/native-build.json) e [instalação/backup](issue-0016-2026-10-20/install.json).
- [Matriz isolada final](issue-0016-2026-10-20/fixture.json).
- [Attach instalado em três percursos](issue-0016-2026-10-20/installed-attach.json).
- [Inventário final e health autenticado](issue-0016-2026-10-20/host.json).

O manifesto de build fixa o estado dos inputs no momento da compilação.
Os ajustes posteriores em drivers de verificação e relatórios não alteram o
wrapper nem o binário empacotados. SHA do wrapper instalado foi conferido
contra a fonte final. Os primeiros ensaios tiveram falhas do próprio driver
(resolução de módulo e runtime adicional do probe); suas HOMEs terminaram
sem containers/registros e não integram a evidência de aceite final.

Rollback preparado: parar o serviço, restaurar launcher, server CLI,
`native.json` e unit do backup privado, fazer daemon-reload e start da release
anterior. O teste Python exercitou backup/restauração dos ponteiros/config e
o retorno ao comportamento anterior em isolamento; não houve rollback do
host porque a candidata passou. A release antiga exige `--dir` explícito.

## Limites

A validação automatizada cobre a correção técnica e a operação descritas.
Aceite humano W.b, reboot real, G2 e gates gerais de F4/F5 continuam com seus
próprios aceites. O teste não afirma ter executado ferramentas reais dos
serviços externos do operador; as chamadas persistentes são sintéticas e
a validação no host verifica status MCP e diretório com autenticação.
