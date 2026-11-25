# F3.8 — Independência do fork patched

> **Direção atual.** A [ADR 0057](../decisions/0057-native-agent-runtime.md)
> define o agente nativo como alvo. A origem do monorepo e seus resultados continuam relevantes. As qualificações OCI são históricas e não qualificam a futura release nativa.
> MCPs e Percival preservam suas arquiteturas Docker; a transição do agente está pendente.

> **Atualizações do OpenCode.** O RP3 documenta o ensaio de um único commit.
> A política vigente de incorporação seletiva está na
> [ADR 0001](../decisions/0001-fork-strategy.md).

**Data:** 2026-10-19. **Resultado:** RP0–RP4 concluídos localmente.

## Resultado e origem

O produto usa um único monorepo e lockfile. Aplicação, TUI e todos os
47 workspaces originais foram incorporados; os três novos workspaces são
`@positronic/opencode-core`, `@positronic/runtime` e `@positronic/platform`.
Não há gitlink, `.gitmodules` ou dependência do diretório `source/opencode`.
Metadados upstream que colidiam com o produto permanecem em `vendor/opencode`.

- Base upstream preservada: `3dd1b3053979971d8eb03ef37b29de07b892d95c`.
- Fork preservado: `7e18126ee8e6410dd79b7e32f459fd49b9c55e28`.
- Auditoria inicial: `186537d71a`; incorporação RP0–RP2: `90f9974395`.
- Histórico original incorporado como pai Git em `186dfb0ba2`.
- Corte RP4: `06410ea826`; fontes finais: **`b1b3eed535b8cca97df158ef48c97a506c79eb17`**.

Os **7.150 arquivos originais** foram conferidos byte a byte antes do corte.
O inventário inicial cobre **1.150 caminhos** alterados desde a base em todos
os workspaces, testes, documentação e suporte. O catálogo final cobre
**7.211 fontes**, **1.213 caminhos diferentes da base**, **26 patches**
separando adições próprias de modificações upstream e **15 famílias/ADRs**
(0031–0045). Todas têm teste de integridade/replay e referências de regressão;
as famílias de runtime também têm testes comportamentais.

Ver [auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md),
[inventário](../../upstream/audit.json), [mapeamento](../../upstream/source-map.json),
[catálogo](../../upstream/patches.json) e [famílias/ADRs](../../upstream/families.json).
Decisão de revisão: manter; revisar por bump/release e aos seis meses. Não
há patch Positronic com mais de seis meses neste corte.

## Fronteira e preservação dos contratos

A fachada tem exports explícitos por subpath, versão 0.1.0, changelog,
README, licença e tarball local validado. Core/LLM mantêm suas versões;
Schema recebe `0.0.0-positronic.f38` privado para resolver o empacotamento
local `workspace:*`. Nenhum pacote foi publicado.

Capabilities consomem fachada/adapters; estes só dependem dos workspaces
upstream. Não importam a aplicação ou capabilities. Os testes confirmam
identidade dos services, fábricas, tags e composição LayerNode. FileLock
reusa a implementação e o protocolo original; a exclusão entre processos
e a recuperação de owner morto foram exercitadas. Os 19 nós Positronic
da composição atual ficam isolados em `positronic-runtime-nodes.ts`.

`opencode serve` conserva a autoridade V2, prefixos HTTP e audit append-only.
Journal OKF, Dream e Heartbeat continuam opt-in. Storage, ACL, grants por
run e raízes de skills não foram migrados ou reimplementados. O trabalho
usou HOMEs sintéticos; nenhum HOME do operador foi convertido.

## RP3 — Sync real

O cherry-pick de `f5ce4f881e477c7b75421cea2d20939f0ddd71fb` corrige o ciclo
de imports na busca de arquivos do core. O checkout descartável resultante
foi instalado e testado sem submódulo. O catálogo final reaplicou com
**zero conflitos e zero arquivos ajustados manualmente**, dentro do limite
de cinco. Fetch + integração + patches + tipos + testes + documentação:
**105,320 segundos**, sem promover o bump ao produto.

A qualificação abrange o commit selecionado. SHAs, seleção, comandos,
tempos e resultados estão no [relatório RP3](https://github.com/bill-kopp-ai-dev/alternative-positronic/blob/75539be0a6c2d003c968378f058db07891f56105/positronic/docs/reports/POSITRONIC_F38_UPSTREAM_SYNC_2026-10-19.md)
e no [registro estruturado](https://github.com/bill-kopp-ai-dev/alternative-positronic/blob/75539be0a6c2d003c968378f058db07891f56105/positronic/docs/reports/f38-2026-10-19/sync-validation.json).

## Verificação

| Verificação | Resultado |
|---|---|
| Clone novo, sem submódulo e sem dependências instaladas | Catálogo, base Git e todas as fontes verificadas |
| Instalação congelada, scripts de lifecycle desativados | Passou na origem e no ensaio isolado, Bun 1.3.14 |
| `bun run check` | Arquitetura, documentação e 22/22 typechecks, mais OCI runtime |
| Regressões selecionadas | 40/40 execuções isoladas: 11 capabilities e CLI/HTTP/V2/contexto/tools |
| Core afetado | 99 testes de localização, extensão de contexto, runner e busca |
| TUI completa | 676 passaram, 1 caso ignorado, zero falhas |
| Fachada e adapters | 3 testes passaram, incluindo FileLock entre processos |
| Integridade de patches e rastreamento Git | 17 testes passaram |
| SDKs | Client e SDK legado regenerados por seus geradores e consumidores typechecked |
| Integração MCP local | Discovery, `ping → pong` e revogação após desativação |
| Integração Memory/Dream | Driver global ADR 0022 passou para Graphify e SQLite |
| Lançador dev | `--version` passou com HOME/Projects sintéticos e novo layout |
| Seed C | 9 testes passaram |
| Candidata OCI | Build limpo, 20 grupos Docker, TUI/Harness e configuração nativa passaram |

Casos históricos ignorados permanecem explícitos nos logs: uma projeção V2
no prompt e um caso de árvore visual TUI. Não houve chamada a provedor de
produção; os testes de sessão usam fixtures locais.

Achados corrigidos na revalidação:

- Bun 1.3.14 rejeitava `preload = []` em seis bunfigs; usam `root = "./test"`.
- Subprocessos CLI herdavam HOME Positronic do teste pai e outro Bun pelo
  PATH; agora recebem HOME/Projects próprios e usam `process.execPath`.
- Fixtures que compilavam o grafo com LocationServiceMap unbound passam
  pelo builder upstream. Referências a templates usam a raiz do monorepo.
- O teste do endpoint Heartbeat antigo considera o fallback HTML upstream
  e verifica que uma chamada legada não altera o estado global.
- Seis arquivos herdados eram ocultados por ignore rules. Foram incluídos
  explicitamente; o verificador e um teste agora impedem essa omissão.
- Drivers antigos usavam `allowProject` removido e storage Memory por projeto.
  Usam a transição MCP atual e as suítes globais ADR 0022. O driver Memory
  conserva a máscara privada 077 usada pelos lançadores dev/OCI.

## Candidata final e evidências

- Imagem local: **`positronic:dev-b1b3eed535b8`**.
- Image ID: `sha256:c7a707f68d49f4bdfaf36fbffc08146558a6e079cc851eaec54b9773ee3946cc`.
- Origem: monorepo, fontes commitadas, `dirty: false`.
- Catálogo SHA256: `1758ee201ee239578fb315e5aa836a701bb2340d945182f8bb62ceea0ef3357b`.
- Source tree SHA256: `8ca53644895ab8e20eee8cbd6f21a7b0060302a8e8ebb49c56ef99a63c6284ab`.

O build registra commit/base/catálogo, inputs, Bun 1.3.14, bases OCI por
digest, lockfile e assets. A imagem roda sem checkout, como UID/GID 10001,
root filesystem somente leitura e HOME persistente. Saúde autenticada,
segredos via arquivos, sinais, recriação, descoberta de skills, scaffold,
assets, bibliotecas nativas e upgrades internos bloqueados foram repetidos.

Os anexos de build, sync, versão, logs e regressões constam no
[diretório histórico da F3.8](https://github.com/bill-kopp-ai-dev/alternative-positronic/tree/75539be0a6c2d003c968378f058db07891f56105/positronic/docs/reports/f38-2026-10-19)
com seu [SHA256SUMS](https://github.com/bill-kopp-ai-dev/alternative-positronic/blob/75539be0a6c2d003c968378f058db07891f56105/positronic/docs/reports/f38-2026-10-19/SHA256SUMS).
O smoke JSON registra 19 grupos; o vigésimo é o fixture de probe registrado
no log do driver. Scripts, hooks, workflow e comandos atuais usam a raiz.

F3.0 mantém seus aceites próprios, inclusive G2 no HOME real. F4/F5,
publicação de imagem/pacotes e push remoto não foram executados.
