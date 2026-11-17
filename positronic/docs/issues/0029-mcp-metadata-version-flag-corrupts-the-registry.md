# Issue 0029 — `mcp server metadata --version` grava `false` no registry e inutiliza o gestor

> **Revisão de 2026-11-17 — direção nativa ([ADR 0057](../decisions/0057-native-agent-runtime.md)):** A correção de escrita existe no checkout (`--server-version` e validação em `managed.ts`), mas o diagnóstico e a recuperação suportada de registry inválido permanecem pendentes. A release nativa e sua integração MCP ainda precisam de qualificação; a identidade da imagem citada abaixo é histórica e não estabelece o estado da instalação atual.

| Campo | Valor |
| --- | --- |
| Status | **Aberta** — prevenção no checkout; diagnóstico e recuperação suportada pendentes; qualificação nativa pendente |
| Severidade | **Alta** — um único comando inválido tira do ar a superfície de gestão dos seis MCPs; os containers continuam servindo, mas nenhum pin, allowlist ou configuração pode ser gerenciado |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-06, durante o ciclo de imagem do Weather |
| Componentes | [packages/opencode/src/cli/cmd/positronic-mcp-docker.ts](../../../packages/opencode/src/cli/cmd/positronic-mcp-docker.ts) (`PositronicMcpServerMetadataCommand`), [packages/positronic-mcp-docker/src/managed.ts](../../../packages/positronic-mcp-docker/src/managed.ts) (`metadata`, `validateServer`), [packages/opencode/src/index.ts](../../../packages/opencode/src/index.ts) (opção global `--version`) |
| Relação | [0028](./closed/0028-oci-agent-cannot-maintain-container-image-lifecycle.md) (a capacidade de manutenção foi exercida no mesmo ciclo) |

## Resumo

O comando `positronic mcp server metadata <id> <revisão> --version=<valor>`
passou a gravar `false` no campo `version` da instalação no registry. O
registry deixou de satisfazer o schema e **todas as operações do gestor
passaram a falhar** com `invalid MCP server registry`, inclusive para os
servidores não relacionados ao Weather.

A causa é uma colisão de nome reservado: `version` é uma chave reservada do
yargs e o comando raiz já registra `--version` globalmente. O handler global
consome o valor antes do subcomando e o entrega como `false`; o gestor, sem
validação do tipo no lado da escrita, gravou esse valor no estado gerenciado.

## Evidência

Sequência registrada em `~/.positronic/logs/audit.jsonl`:

```text
{"ts":"2026-11-06T01:23:13Z","capability":"experimental.positronic.mcp.server.authorize-local-image","id":"sha256:40fa10ff…","result":"committed"}
{"ts":"2026-11-06T01:23:23Z","capability":"experimental.positronic.mcp.server.image","id":"weather","result":"committed"}
{"ts":"2026-11-06T01:24:21Z","capability":"experimental.positronic.mcp.server.config","id":"weather","result":"committed"}
{"ts":"2026-11-06T01:24:53Z","capability":"experimental.positronic.mcp.server.metadata","id":"weather","result":"committed"}
```

O último evento é a mutação que corrompeu o arquivo. Imediatamente depois,
qualquer comando do gestor respondeu:

```text
$ positronic mcp server show weather
Error: invalid MCP server registry
```

O conteúdo do registry confirmava um único campo inválido, com os demais
servidores intactos:

```json
{ "id": "weather", "version": false, "revision": 7, "configurationId": "ec08d7f2-…" }
```

Reprodução isolada do parser, com o yargs do próprio repositório (18.0.0):

```text
variant=alias-only  version=false    ← opção `--version` do subcomando é engolida pela global
variant=rename      version=false
```

E com o handler global desativado apenas no subcomando mais raso, o
comportamento depende do nível de aninhamento — a raiz do comando resolve a
flag global antes do builder mais profundo. Por isso a correção não depende
de `.version(false)`.

## Impacto

1. **Perda da superfície de gestão.** `registry()` valida o arquivo na leitura
   e lança em qualquer campo fora do schema; todas as operações — pin,
   activate, configure, projects, scope, delete, restore, discover — leem o
   registry antes de agir.
2. **Ausência de caminho de reparo suportado.** `restore()` também valida o
   registry antes de gravar, e não existe backup do registry por operação de
   metadata. Os backups de instalação em `mcp/backups/` são anteriores e
   obsoletos para este estado.
3. **Falha tardia e opaca.** A validação existe apenas na leitura; a escrita
   aceitou um valor inválido e o erro só apareceu na operação seguinte, sem
   apontar o comando que originou a corrupção.
4. **Diagnóstico confundido.** O sintoma (`invalid MCP server registry`) não
   indica a causa nem o servidor afetado.

## Reparo aplicado

O registry foi reparado com uma edição cirúrgica de um único campo, de
`false` para `"0.10.0"`, o valor pretendido na operação original. O arquivo
corrompido foi preservado antes do reparo, com o SHA-256
`b0c7e111ca655ea3d3184a6941e98783c9f4e39e7a89d77096f8d72fc87a28d8`, em
`~/.positronic/runtime/tmp/opencode/registry.corrupted-20261106T0133Z.json`.

Isso é uma **exceção explícita** à regra de não editar estado gerenciado: as
interfaces suportadas não conseguem operar sobre um registry ilegível, e
deixar o estado quebrado derrubaria a gestão dos seis MCPs. O reparo não
alterou pins, allowlists, montagens, escopos, credenciais ou containers, e
todos os comandos do gestor voltaram a responder normalmente depois dele.
Nenhuma outra mutação de estado foi feita por fora das interfaces do gestor.

## Correção da causa

1. **CLI** — a opção passou a `--server-version`, que não colide com a chave
   reservada, e `--version` nesse comando agora falha com uma mensagem
   explícita (`use --server-version to set the managed server version`) em vez
   de ser engolido em silêncio.
2. **Gestor** — `validateServer` passou a exigir `displayName`, `description`
   e `version` como strings, com `version` não vazia. A validação ocorre
   antes da escrita, então um valor fora do schema é recusado em vez de
   corromper o estado gerenciado.
3. **Regressão** — `packages/positronic-mcp-docker/test/managed.test.ts`
   verifica que uma versão não textual e uma versão vazia são recusadas, que
   o registry continua legível e que uma versão válida é persistida.

## Limites conhecidos

- A correção está no checkout; a imagem observada no incidente
  (`sha256:48c15b46…`) continha o defeito. Não se infere a identidade
  da instalação atual desse registro; a release nativa precisa ser qualificada.
- `registry()` continua sem caminho de recuperação para um arquivo
  ilegível. Um reparo guiado pelo próprio gestor, com backup do arquivo
  anterior e mensagem que nomeie o campo inválido, permanece pendente.
- O verificador do tipo no CLI é uma barreira secundária; a barreira
  primária é a validação do gestor, que independe do caminho de invocação.

## Critérios de resolução

- [ ] `mcp server metadata` grava a versão pretendida e nunca um valor fora
      do schema, por CLI, TUI ou API.
- [ ] Um registry com campo inválido falha com mensagem que nomeie o campo e
      o servidor, e existe um caminho suportado de recuperação.
- [ ] A release nativa qualificada contém a correção e a regressão está no
      gate de CI; identificar a instalação efetiva antes de qualquer verificação.
