# ADR 0052 — Índice PBLabs de MCPs como fonte canônica de metadados

- **Status:** Accepted para implementação (2026-11-02)
- **Data:** 2026-11-02
- **Decisores:** Bill Kopp (owner) + agente
- **Substitui:** [ADR 0004-bis](./deprecated/0004-bis-mcp-docker-catalog.md) (Docker MCP Catalog)
- **Alinhada a:** [ADR 0004-ter](./0004-ter-mcp-local-broker.md), [ADR 0004-quater](./0004-quater-mcp-secret-file-references.md)
- **Plano:** [Stage-2 remediation](../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md) — R-06
- **Familias:** `mcp-skills` (0042), `cli-commands` (0037), `http-sdk` (0038)

## Contexto

A [ADR 0004-bis](./deprecated/0004-bis-mcp-docker-catalog.md) adotou o Docker MCP Catalog e
o CLI `docker mcp` como caminho de invocação e de descoberta. A
[ADR 0004-ter](./0004-ter-mcp-local-broker.md) já havia determinado que Docker
Desktop, `docker mcp` e catálogo OCI **não** participam do caminho de
invocação. As duas ADRs permaneceram em conflito e o código manteve o
substrato `docker mcp catalog|server|profile` como fonte operacional de
metadados MCP.

O problema não é apenas a fonte de metadados: é a fronteira entre **aprovar
metadados** e **adquirir artefatos**. O caminho anterior tratava catálogo,
inspeção de imagem e instalação como uma só operação, de modo que ler uma
ficha de catálogo já era um ato de descoberta com efeito operacional.

O índice público curado `pblabs-mcp-index` é o substituto natural: é um
repositório Git com fichas Markdown, manifests operacionais (`pblabs.app.yaml`),
`server.json` no padrão externo de descoberta MCP e um `catalog.json` derivado
por CI. Ele é público, revisado por PR e não exige runtime de catálogo.

O transporte não pode ser HTTP contra um servidor remoto de catálogo. O
repositório `pblabs-mcp-index` não possui remote configurado e seu `catalog.json`
gerado está vazio, porque os seis apps existentes são rascunhos não aprovados.
Buscar por URL reintroduziria a mesma classe de dependência que a ADR 0004-ter
removeu, sem ganho de proveniência.

## Decisão

1. **Substituição integral.** O Docker MCP Catalog deixa de existir como fonte
   operacional de metadados no Positronic. Não é caminho auxiliar nem
   fallback. `docker mcp` sai do caminho de invocação. O catálogo, a
   inspeção de servidor e os perfis Docker são removidos do produto.

2. **Índice local, byte-pinado.** O índice é um checkout local imutável,
   provisionado pelo operador, identificado por um par de contrato de
   ambiente:

   ```text
   POSITRONIC_MCP_INDEX_ROOT     # caminho absoluto do checkout
   POSITRONIC_MCP_INDEX_SHA256   # sha256 minúsculo de public/catalog.json
   ```

   O root deve ser absoluto, existir, não ser um symlink, resolver para um
   diretório e conter `public/catalog.json`. O hash deve casar com o
   snapshot. A indisponibilidade do índice impede **descoberta**; não
   desinstala nem desabilita nada que já esteja em execução.

3. **Toda leitura é pinada.** Cada documento indexado é endereçado por caminho
   relativo, precisa ser arquivo regular, não pode ser symlink, precisa
   resolver dentro do root pinado e precisa casar com o sha256 registrado pelo
   catálogo. Isso cobre manifest, `server.json`, documentação e os schemas de
   app, servidor e catálogo.

4. **Aprovação de metadados é distinta de aquisição.** O cliente do índice é
   estritamente read-only sobre metadados. Ele não busca URLs, não executa
   Docker, não muta o Engine, não autoriza instalação e não ativa nada.
   `indexVerify` confirma que um digest de metadata registrado corresponde ao
   app no índice pinado; **aprovar nunca implica puxar imagem**. O digest OCI
   exato em `server.json` permanece a identidade canônica do artefato
   instalável, e a política de aquisição é uma decisão separada.

5. **Elegibilidade é estrita.** Um app só é elegível quando: `schema_version`
   é `0.2`; `mcp_name` casa com `^[a-zA-Z0-9.-]+/[a-zA-Z0-9._-]+$`;
   `review.status` é `approved` e `review.approved_release` é igual à versão;
   o runtime é containerizado com transporte `stdio`; a compatibilidade inclui
   `positronic` e `linux/amd64`; `server.json` declara exatamente um pacote,
   OCI, com identificador no formato exato
   `<repositório>@sha256:<64 hex minúsculo>` e transporte `stdio`.

6. **Segredos por igualdade exata de conjunto.** O conjunto
   `configuration.required_secrets` deve ser exatamente igual ao conjunto de
   entradas de ambiente declaradas como secretas e obrigatórias em
   `server.json`. Não se infere convenção de secret-file ou secret-mount a
   partir de metadados, conforme a [ADR 0004-quater](./0004-quater-mcp-secret-file-references.md):
   a referência `*_FILE` continua sendo configuração explícita do operador.

7. **Declarações de ambiente são datadas.** Nome deve ser identificador válido
   e único. `isRequired` e `isSecret` são booleanos; quando ausentes, valem
   `false`, conforme o *default* do schema externo de `server.json`. Uma
   declaração não pode embutir `value`. `format`, quando presente, é um de
   `string`, `number`, `boolean` ou `filepath`.

8. **O caminho gerenciado do Docker permanece separado.** A implementação
   gerenciada em `packages/positronic-mcp-docker/src/managed.ts` continua
   usando o Docker Engine, com labels, registros de lifecycle, transições de
   escopo, allowlist de tools e inventário privado. Ela não usa `docker mcp`
   nem o catálogo, e a substituição do catálogo **não** resolve A-007/AP-4:
   a fronteira de privilégio Docker continua pendente e é explicitamente
   fora do escopo desta ADR.

## Consequências

**Positivas**

- Nenhuma dependência de Docker Desktop, plugin `docker mcp` ou catálogo OCI
  externo no agente.
- Proveniência auditável: cada metadado lido é rastreável a um arquivo
  byte-pinado de um repositório Git revisado por PR.
- Fronteira limpa entre metadados e artefatos: ler uma ficha nunca puxa
  imagem, nunca toca no Engine e nunca autoriza instalação.
- O `server.json` externo continua sendo o contrato de identidade do
  artefato, e o digest exato permanece o que se instala.

**Negativas e limites**

- O índice precisa estar provisionado localmente. Sem
  `POSITRONIC_MCP_INDEX_ROOT`/`POSITRONIC_MCP_INDEX_SHA256` configurados, a
  descoberta falha de forma explícita e recuperável — não há download
  implícito.
- O `catalog.json` atual está vazio: nenhum app é elegível até que os
  rascunhos do índice passem por review e regeração do catálogo.
- A superfície HTTP e a CLI perdem as rotas de catálogo, inspeção de servidor
  e perfil. Elas são substituídas por operações read-only de índice
  (`index list|show|verify|snapshot`).
- A-007/AP-4 permanece aberta. Esta ADR **não** introduz fronteira de
  privilégio Docker, não expõe socket ao LLM e não altera o executor
  gerenciado.

### Evidência de que a decisão é honesta

O índice `pblabs-mcp-index` não possui remote configurado
(`git remote -v` vazio) e o `catalog.json` gerado contém `entries: []`. Não
existe, portanto, um snapshot remoto real para ser buscado nem app elegível
capaz de satisfazer o contrato. Qualquer implementação que afirme puxar o
catálogo do Docker ou popular apps a partir do índice atual estaria inventando
estado.

## Verificação

- Testes com fixtures determinísticos de índice local cobrem: root ausente,
  relativo e symlink; pin de snapshot ausente, inválido e divergente; hash de
  manifest, `server.json` e documentação divergentes; app não aprovado e
  release divergente; compatibilidade ausente de `positronic` e de
  `linux/amd64`; mais de um pacote; pacote não-OCI; digest não exato;
  transporte diferente de `stdio`; violações de flags, formato, valor embutido
  e conjunto de segredos; e `indexVerify` com digest correto e incorreto.
- `bun run --cwd packages/positronic-mcp-docker typecheck` sem erro.
- `bun run check:arch` e `bun run docs:capabilities:check` sem drift.
- Ausência de `docker mcp` no código do pacote.

## Alternativas consideradas

- **Manter o Docker MCP Catalog como fonte auxiliar** — rejeitado: o conflito
  com a ADR 0004-ter persiste, reintroduz dependência de runtime externo e
  mantém a mistura entre metadados e aquisição.
- **Buscar o `catalog.json` por HTTP em um mirror hospedado** — rejeitado: sem
  remote no índice, exigiria inventar um endpoint; reintroduziria dependência
  de rede e de disponibilidade no caminho de descoberta.
- **Embarcar uma cópia do índice na imagem do agente** — rejeitado: acopla a
  imagem a um recorte temporal do catálogo e complica a atualização
  auditável por PR.
- **Usar o `server.json` upstream de cada app como fonte única** — rejeitado:
  perde a curadoria, o pin por digest e a consistência de schema que o índice
  garante.

## Referências

- [ADR 0004-ter](./0004-ter-mcp-local-broker.md) — Docker Desktop, `docker mcp`
  e catálogo fora do caminho de invocação
- [ADR 0004-quater](./0004-quater-mcp-secret-file-references.md) — referências
  de secret-file são configuração do operador, não inferência de metadados
- [ADR 0042](./0042-mcp-skills.md) — família MCP e descoberta de skills
- [ADR 0037](./0037-cli-commands.md) — superfície de comandos CLI
- [ADR 0038](./0038-http-sdk.md) — HTTP V2 e SDK
- [ADR 0046](./0046-mcp-execution-ownership.md) — ownership das execuções MCP
- `pblabs-mcp-index` — índice público curado de MCPs PBLabs

## Adendo — Stage-2 (2026-11-02)

A [ADR 0053](./0053-trusted-vps-mcp-policy.md) resolve a decisão de executor:
o acesso administrativo ao Engine é intencional na VPS dedicada. O lock deriva
do índice aprovado, sem aquisição implícita. Supervisor separado não bloqueia
a fase; o restante deste documento preserva a decisão original de metadata.
