# F3.P — execução e baseline de preparação

> **Direção atual.** A [ADR 0057](../decisions/0057-native-agent-runtime.md)
> define o agente nativo como alvo. Este baseline descreve o estado e os planos observados em 2026-10-19; seus requisitos OCI não definem o alvo nativo atual.
> MCPs e Percival preservam suas arquiteturas Docker; a transição do agente está pendente.

- Data: 2026-10-19.
- Resultado: **F3.P concluída como preparação**; F3.A pode iniciar com os
  desenhos/pins registrados. Nenhum aceite operacional F3.0 foi fechado.
- Superprojeto inicial: `965f96a7b193611cd341754bc61052820c0fa0a8`.
- Fork/gitlink: `83ac953e4599944b195feb43cb4f57d80467eb8f`.
- Estado inicial: raiz e fork limpos; submódulo inicializado/alinhado.
- Escopo: inspeção, documentos, consultas públicas de manifests/checksum,
  instalação congelada e checks locais de baseline. Sem build de imagem,
  smoke do produto, inferência, publicação ou escrita no HOME do operador.

## Rastreabilidade de saída

| Item | Resultado / evidência | Trabalho posterior / dono |
|---|---|---|
| P0.1 | Namespace provisionado conforme registro prévio do operador; [governança](../registry-namespace.md) reconciliada com tag local e PAT ainda não gerado | Publicação/PAT/pull externo/homologação: operador + F4.F2 |
| P0.2 | Bases Bun Debian/slim 1.3.14, manifests amd64 por digest consultados; [docker-bases](../docker-bases.md) | Instalar dependências pinadas e homologar ABI/runtime: agente em F3.A |
| P0.3 | Revisão, gitlink/HEAD e lock registrados em [build-origin](../build-origin.md) | Atualizar fonte/diff antes de cada build; aceite final com commits limpos |
| P0.4 | Inventário documental: ADRs até 0030; próxima numeração observada 0031; 0031–0041 sem arquivos; draft de auditoria ausente | Diferido a F3.8/RP0 conforme D3; agente reconfirma numeração e audita antes de propor ADRs |
| P1.1 | Probe GET autenticado, host/porta/timeouts, sem seed e limites documentados em [docker-bases](../docker-bases.md) | Implementar/ensaiar sucessos e falhas reais em F3.A |
| P1.2 | Bun do host 1.4.2 identificado; Bun temporário oficial 1.3.14 usado nos baselines, checksum conferido; instalação congelada sem alterar lock | Mesmo pin no build F3.A e CI F4; módulos nativos/postinstall ainda exigem validação |
| P1.3 | [Seed exclusivo](../seed-contract.md): ancestrais/dirfds, publicação atômica, concorrência, modos e preservação | Corrigir C03/C04 e homologar C05/paths em F3.A |
| P1.4 / P3.4 | [Auditoria completa do exemplo](./POSITRONIC_OPENCODE_EXAMPLE_AUDIT_2026-10-19.md); campos sem leitor e config global C06 identificados | Corrigir JSONC/seed e exercer leitores em F3.A; P3.4 absorvido |
| P2.1 | [Projeção pública MCP e snapshots privados](../mcp-redaction.md), com critérios CAS/segredos | Correções C08/C09 antes de F3.0.1, agente |
| P2.2 | [Retenção runtime](../journal-retention-runtime.md): C10 e C11, incluindo retries e limites de admissão | Correção/conformidade antes de F3.0.3 e parte mutável/aceite G2, agente |
| P2.3 | [Manifesto sintético e roteiros R12](../f3-memory-navigation-fixture.md) preparados; driver técnico C12 identificado como incompatível | Execução supervisionada em F3.0.4 depende de provider/modelo/autorização do operador; não bloqueia F3.A |
| P3.1 | Typecheck focado: exit 0, 13/13 tarefas, 13 cache hits | Revalidar na candidata final; baseline não dispensa checks futuros |
| P3.2 | `docs:capabilities:check` no fork: exit 0 | Atualizar docs/gerador ao corrigir diagnóstico C11 e revalidar |
| P3.3 | Gitlink = HEAD efetivo; fork limpo também após instalação/checks | Repetir antes de cada build e adaptar origem após RP4 |
| D4 | [Metadados e proposta G2](./POSITRONIC_F3_G2_PREPARATION_2026-10-19.md) | Inventário coerente/ensaio/plano final e autorização por alvo/ação antes da parte mutável |

## Checks efetivamente executados

| Comando / cwd | Toolchain | Resultado | Evidência |
|---|---|---|---|
| `bun install --frozen-lockfile --ignore-scripts` / `source/opencode` | Bun 1.3.14 | Exit 0; 42 packages instalados; lock inalterado | [log](./f3p-2026-10-19/frozen-install.txt) |
| `./positronic/scripts/positronic-typecheck.sh` / raiz | PATH com Bun 1.3.14 | Exit 0; 13 tarefas bem sucedidas em cache, sem recompilação nova | [stdout](./f3p-2026-10-19/typecheck.txt), [stderr](./f3p-2026-10-19/typecheck-stderr.txt) |
| `bun run docs:capabilities:check` / `source/opencode` | PATH com Bun 1.3.14, incluindo subprocesso | Exit 0; documentação coincide com o gerador atual | [log](./f3p-2026-10-19/capabilities.txt) |
| `git submodule status` / raiz | Git | Inicializado, sem prefixo de divergência | Gitlink/HEAD registrados abaixo |
| `git ls-tree HEAD source/opencode` / raiz | Git | Modo 160000, gitlink exato | Registro abaixo |
| `git -C source/opencode status --short` | Git | Sem saída no início e após checks | Registro de origem |

```text
git submodule status:
 83ac953e4599944b195feb43cb4f57d80467eb8f source/opencode (heads/main)

git ls-tree HEAD source/opencode:
160000 commit 83ac953e4599944b195feb43cb4f57d80467eb8f source/opencode

git -C source/opencode rev-parse HEAD:
83ac953e4599944b195feb43cb4f57d80467eb8f

bun.lock SHA-256 antes/depois:
2139ed0df09a7e9cbcfb2190f87de5790c2537c4ae03fffb2e3db54ba5213ec2
```

Escopo typecheck: `opencode`, `@opencode-ai/tui` e os 11 packages
`@positronic/{projects,global-agent,journal,goal,schedule,heartbeat,policy-hierarchy,mcp-docker,skill-workshop,memory-graphify,memory-explorer}`.
O wrapper usa Turbo 2.10.2; caching remoto desativado. Cache local foi
reutilizado como previsto no workflow; não comprova nova execução dos
compiladores com 1.3.14. Regressão da candidata final permanece obrigatória.

A primeira chamada documental usou o executável absoluto 1.3.14, mas deixava
o PATH dos filhos no Bun do host; foi repetida com PATH pinado. A tabela
registra essa segunda execução. Não houve falha funcional de baseline.

Acesso de rede inicial no sandbox falhou por resolução DNS; download Bun e
consultas de manifests foram concluídos com escalonamento autorizado. A
consulta inicial à API local Docker recebeu permission denied; manifests
foram consultados sem daemon. Acesso ao Engine para build/run não foi
homologado aqui e deve ser resolvido no início de F3.A, sem alterar socket
ou grupos por inferência. Esses eventos não são falhas de runtime do produto.

## Evidências e limites

Respostas do registry: [build](./f3p-2026-10-19/build-base.txt) e
[runtime](./f3p-2026-10-19/runtime-base.txt). Checksum Bun:
[comparação](./f3p-2026-10-19/bun-checksum.txt) e
[lista oficial](./f3p-2026-10-19/bun-release-SHASUMS256.txt).
Integridade dos anexos: [SHA-256](./f3p-2026-10-19/evidence-sha256.json).
Fontes externas dos pins: [imagens oficiais Bun](https://hub.docker.com/r/oven/bun)
e [release oficial](https://github.com/oven-sh/bun/releases/tag/bun-v1.3.14).

O check documental verifica consistência com o gerador, não conformidade
semântica com todas as ADRs. Ele ainda passa com o texto histórico de
retenção pendente: a correção do gerador faz parte de C11, sem exceção.
Instalação ignorou scripts e typecheck usou cache; nenhum desses resultados
homologa bibliotecas nativas, imagem, seed ou probe. F3.A e os aceites F3.0
continuam abertos e precisam das fontes finais após F3.8.

As mudanças desta execução são documentos e evidências. O HEAD inicial não
inclui esses novos arquivos; antes do primeiro build, aplicar o procedimento
de origem para registrar a nova revisão ou diff identificável. Não houve
commit, push, criação de repositório, Docker login ou publicação.
