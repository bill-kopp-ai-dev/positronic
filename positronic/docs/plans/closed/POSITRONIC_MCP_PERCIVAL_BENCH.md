# Plano MCP Percival Bench — quatro servidores no Positronic

- **Status:** executado em 2026-09-30; evidências em [POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md](./POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md)
- **Escopo:** integrar `percival-agentmail-mcp`, `percival-khan-calendar`, `percival-deep-research` e `percival-notes-mcp` ao projeto `alternative-positronic`, com descoberta e chamada MCP comprovadas.
- **Runtime deste bench:** contrato legado F2.1 (`Registry` v1 + `Activation` v1). A migração F5 é separada.
- **Estado afetado na execução:** `$POSITRONIC_HOME/mcp/registry.json`, `<projectPath>/.positronic/mcp.json`, quatro imagens Docker e diretórios de dados/credenciais escolhidos pelo operador.

## Contrato vigente e decisão de escopo

O código que injeta servidores na sessão está em `source/opencode/packages/positronic-mcp-docker/src/service.ts` (`activeConfigs`) e `source/opencode/packages/opencode/src/mcp/index.ts`. Ele lê o registry v1 e a ativação **v1** do projeto; cada ID ativo vira `docker run --rm --interactive ... <imagem>` para o cliente MCP. `mcp.json` com `schemaVersion: 2` e `profiles/*.json` **não ativam** estes manifests nesse caminho. `ProfileSpec`, `ActivationV2` e `profile reconcile` pertencem ao fluxo F5, que exige catálogo OCI real, digest de conteúdo e verificação de tools. Não criar profiles com catálogo ou digest fictícios.

O [plano F5](./POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) e o [ADR 0004-bis](../decisions/0004-bis-mcp-docker-catalog.md) substituem o broker F2.1 como direção arquitetural. Este bench usa o leitor legado enquanto ele estiver funcional; não antecipa o Gateway. O registry v1 é **entrada potencial** para o migrador F5, que precisará validar equivalência de imagem, mounts, rede e credenciais. O bench não bloqueia F5.

`Manifest.capabilities` são pistas de busca no registry; **não** são nomes de tools permitidas nem aplicam política de invocação. A ativação F2.1 expõe as tools anunciadas pelo servidor. Usar projeto e dados isolados, com credenciais de teste quando possível. `cfg.mcp` do usuário prevalece se houver nome igual ao ID do manifest: conferir colisões antes de concluir que o servidor Percival foi carregado.

## Inventário verificado nos repositórios locais

| Servidor | Versão | Transporte e rede | Dados/credenciais | Verificação específica |
|---|---:|---|---|---|
| AgentMail | 0.4.0 | stdio; `bridge` para API AgentMail | `AGENTMAIL_API_KEY` e `AGENTMAIL_INBOX_ID`; `BaseSettings` lê `/app/.env` com `WORKDIR /app` | O lifespan consulta a API na inicialização. Sem rede ou credenciais válidas a conexão MCP falha. |
| Khan Calendar | 0.4.0 | stdio; `none` | `/data` gravável pelo usuário da imagem | `khal` consta nas dependências e `/app/.venv/bin` está no `PATH`; confirmar tool que chama o CLI em runtime. |
| Deep Research | 3.0.1 | `MCP_TRANSPORT=stdio` já é default da imagem; `bridge` para provedores externos | `INFERENCE_API_KEY` ou gateway compatível configurado; arquivo de credenciais requer carregamento antes dos imports de configuração | O `HEALTHCHECK` HTTP da imagem pode marcar stdio como `unhealthy`; avaliar a conexão MCP. |
| Notes | 0.1.5 | stdio; `none` | `/vault` gravável pelo UID `65532`; entrada exige `Path.is_mount()` | Não recebe credenciais neste bench. `tests/smoke_stdio.py` exercita as 12 tools e a montagem. |

Nomes de tools são descobertos por `tools/list`, não inferidos dos nomes de arquivos Python. Exemplos confirmados no código: `mail_get_status`, `khan_get_status`, `research_quick_search` e `notes_get_status`. Registrar o conjunto completo e eventuais diferenças entre código e imagem no smoke.

## Fase 0 — Inventário e pré-condições

1. Fixar `PROJECT_PATH` (caminho real de `alternative-positronic`, por exemplo `PROJECT_PATH="$(pwd -P)"` na raiz) e `POSITRONIC_HOME` efetivo; se a variável estiver vazia, o default é `$HOME/.positronic`. Conferir com `positronic mcp-docker registry --format=json` o conteúdo do registry que a instalação corrente lê.
2. Registrar `git rev-parse HEAD`, `git status --short`, versão do pacote e Dockerfile dos quatro repositórios. Se houver mudanças locais, o SHA sozinho não identifica a imagem construída.
3. Verificar `docker info`, disponibilidade de `docker mcp` (apenas para documentar F5) e se já existem IDs `agentmail`, `khan-calendar`, `deep-research`, `notes` no registry. Comparar e preservar entradas existentes; não sobrescrever registry nem ativação.
4. Inspecionar `<projectPath>/.positronic/mcp.json`. Se já for v2, **parar o fluxo F2.1**: `readActivation` não aceita v2. Nesse caso seguir o plano F5 com catálogo real ou migrar o estado de forma explícita, com backup. Conferir colisões em `opencode.json(c)`/config MCP.
5. Escolher diretórios de bench para calendário e vault. Confirmar que existem, contêm apenas dados autorizados para exposição às tools e são graváveis pelos UIDs das imagens. Não mudar permissões recursivamente para contornar erro. Testar `Path.is_mount()` de `/vault` **dentro** do container; o teste no host não prova o mount do destino.
6. Confirmar um registry OCI acessível para publicar as imagens, ou referências por digest já existentes que o Docker consiga executar. `docker image inspect --format '{{.Id}}'` fornece o **ID da imagem**, não um `RepoDigest` publicável. Não montar `nome@sha256:<Id>` sem testar a referência exata.

**Gate:** não avançar se faltar diretório necessário, credencial de teste, referência executável por digest ou acesso ao Docker. Registrar a causa; não preencher placeholders para passar no validador.

## Fase 1 — Construção e identidade das imagens

Para cada repositório, construir imagem com tag local contendo versão e SHA curto. Usar argumentos de build **apenas** se o Dockerfile os declarar. Registrar hash do contexto ou declarar checkout sujo. Uma tag não torna o build reproduzível por si só: base por digest, lockfile, dependências e contexto também contam.

Publicar a imagem em registry OCI controlado pelo operador (pode ser local) e capturar o **digest do manifesto retornado pelo push**. A referência no JSON deve ser `<registry>/<namespace>/<image>@sha256:<digest-do-manifesto>`. Fazer `docker pull <referência>` e `docker image inspect <referência>`; depois um smoke com **a mesma referência**. Manter o registry disponível se o cache local for limpo. `docker images --digests` com `DIGEST <none>` não satisfaz o gate. Se publicação ou resolução por digest não for viável, interromper ativação F2.1 e registrar a lacuna do broker; não substituir por digest inventado.

Guardar tabela de evidências sem segredos: repositório, commit/contexto, versão, tag, referência por digest, resultado de `pull`, `inspect` e smoke.

## Fase 2 — Credenciais e mounts

Usar arquivos privados fora do repositório, por exemplo `$POSITRONIC_HOME/mcp/secrets/agentmail.env` e `deep-research.env`. Criar diretório com modo `0700` e arquivos com modo `0600`; não imprimir valores em logs, shell trace ou relatório. O `Manifest` F2.1 rejeita `secrets` não vazios e não possui campo `env`. O broker só passa `--network` e `--mount`; bind-mount é a opção disponível sem alterar o broker.

- **AgentMail:** montar arquivo de teste em `/app/.env:ro`. `BaseSettings` usa `env_file=".env"` e `WORKDIR /app`. Validar leitura pelo usuário da imagem, sem mostrar conteúdo. Não usar `network: none`: o lifespan consulta AgentMail na inicialização.
- **Deep Research:** o código atual usa `os.getenv` e não chama `load_dotenv`. Aplicar patch mínimo no repositório do servidor para chamar `load_dotenv('/app/.env')` **antes** de importar `percival_research.app` e demais módulos que constroem settings; `python-dotenv` já consta no `pyproject.toml`. Testar arquivo ausente e prioridade das variáveis de ambiente existentes. Rebuild, republicação e novo digest são obrigatórios após o patch. Montar em `/app/.env:ro` e comprovar configuração sem expor a chave.
- **Khan:** montar diretório do calendário em `/data` com escrita. Conferir UID/GID, `khal` na imagem e configuração inicial do workspace. O comentário do Dockerfile sobre CLI ausente conflita com a dependência instalada; o teste de tool decide a condição real.
- **Notes:** montar vault em `/vault` com escrita para UID `65532`. Não acrescentar patch de `.env`: Notes não pede chave. Verificar `Path.is_mount()` e acesso por esse UID dentro do container antes de chamar tool que escreve.

`scope: "project"` nos quatro manifests expressa o uso pretendido, mas o registry permanece global em F2.1. Arquivos `0600` podem não ser lidos pelo usuário não root da imagem se UID/GID diferir do proprietário no host; isso é um **gate de leitura**, não motivo para tornar a chave legível por todos. Preparar cópia de teste com ownership/ACL adequado ou ajustar o mecanismo de credenciais do servidor e repetir o smoke.

## Fase 3 — Registry v1 e ativação v1

Fazer backup do registry e do `mcp.json` existentes, com permissões restritas, antes de editar. Mesclar os quatro manifests por ID, preservando outras entradas e `schemaVersion: 1`. Exemplo de **formato**, ainda com valores a substituir:

```json
{
  "id": "notes",
  "version": "0.1.5",
  "displayName": "Percival Notes",
  "description": "Vault de teste do Percival Notes",
  "runtime": {
    "type": "container",
    "image": "registry.example.test/percival/notes@sha256:<digest-real-de-64-hex>"
  },
  "transport": "stdio",
  "scope": "project",
  "network": "none",
  "mounts": [
    { "source": "/caminho/absoluto/do/vault-de-teste", "target": "/vault", "readonly": false }
  ]
}
```

Substituir o exemplo por caminhos absolutos e digest resolúvel; não gravar placeholder. As outras entradas seguem a matriz:

| ID | Versão | `network` | `mounts` |
|---|---:|---|---|
| `agentmail` | `0.4.0` | `bridge` | arquivo privado → `/app/.env`, `readonly: true` |
| `khan-calendar` | `0.4.0` | `none` | calendário de teste → `/data`, `readonly: false` |
| `deep-research` | `3.0.1` | `bridge` | arquivo privado → `/app/.env`, `readonly: true` |
| `notes` | `0.1.5` | `none` | vault de teste → `/vault`, `readonly: false` |

O registry completo é `{ "schemaVersion": 1, "manifests": [...] }`. Conferir IDs únicos separadamente; o leitor abaixo verifica parse e `validateManifest`, mas a checagem de duplicatas ocorre apenas em `writeRegistry`:

```bash
positronic mcp-docker registry --format=json
```

Depois dos smokes individuais, escrever ativação do projeto pelo comando legado, que usa lock e gravação atômica:

```bash
positronic mcp-docker activate "$PROJECT_PATH" agentmail
positronic mcp-docker activate "$PROJECT_PATH" khan-calendar
positronic mcp-docker activate "$PROJECT_PATH" deep-research
positronic mcp-docker activate "$PROJECT_PATH" notes
```

Sem ativações anteriores, o resultado esperado em `<projectPath>/.positronic/mcp.json` é `{"schemaVersion":1,"active":["agentmail","deep-research","khan-calendar","notes"]}` (ordem não é contrato). Se já houver outras ativações, preservá-las. A CLI recebe caminho ou chave de projeto; conferir que resolveu o caminho pretendido. Se o projeto não estiver registrado, resolver antes de ativar. Não criar `profiles/*.json` para este fluxo; não editar `.positronic/` dos repositórios Percival nem seus `policy.json`.

## Fase 4 — Smoke e diagnóstico

1. **Imagem:** testar entrypoints com referência por digest. `--version` serve para AgentMail e Khan; não presumir que Deep Research ou Notes aceitem esse argumento. Para Notes, usar `python tests/smoke_stdio.py --docker-image <referência>` no repositório desse servidor. Esse script usa vault temporário e UID do host; testar também o mount e UID do manifest final. Para os demais, usar cliente MCP stdio com timeout para `initialize` e `tools/list`, passando mounts/rede do manifest.
2. **Dados:** chamar tool de leitura segura por servidor, como `mail_get_status`, `khan_get_status`, `research_quick_search` e `notes_get_status`; confirmar argumentos reais por `tools/list`. Exercitar também tool que use `khal` e escrita de Notes **somente** no diretório de bench, verificando resultado e persistência. Pesquisa web exige rede e provedor configurado.
3. **Integração:** iniciar sessão Positronic no projeto. Conferir quatro conexões MCP e nomes efetivos das tools, distinguindo falha de conexão, tool ausente e colisão em `cfg.mcp`. Invocar uma tool de cada servidor via cliente/agente e registrar resposta sem conteúdo sensível. A rota TUI `/mcp` pode ajudar, mas a evidência principal é `initialize`, `tools/list` e chamada bem-sucedida.
4. **Containers:** o broker usa `docker run --rm --interactive` para a sessão; containers podem existir apenas enquanto o cliente MCP estiver conectado. A label `positronic.mcp` pertence ao comando `up` separado, **não** a `activeConfigs`. Não exigir quatro containers persistentes nem inferir falha por `docker ps` vazio após fechar sessão. No Deep Research stdio, healthcheck HTTP pode mostrar `unhealthy` enquanto a conexão funciona.
5. **Regressão:** rodar testes focados de `positronic-mcp-docker` se houver mudança no código do fork. Testes do pacote não substituem validação do registry real nem E2E. Para o patch de Deep Research, rodar testes focados do repositório do servidor antes de republicar imagem.

Registrar versão do Docker, referências usadas, conexões e tools vistas, chamadas efetuadas, falhas e correções. Não salvar `.env`, payload de email ou texto privado de notas no relatório.

## Rollback e passagem para F5

Para desfazer ativação, usar `positronic mcp-docker deactivate "$PROJECT_PATH" <id>` para cada ID acrescentado pelo bench. Conferir `mcp.json` final e restaurar backup somente se a mesclagem/ativação tiver alterado estado preexistente indevidamente. Não apagar registry, imagens, containers ou dados de outros projetos por padrões globais. Containers stdio terminam ao fechar sessão; um `up` executado separadamente exige `down <container-id>` após confirmar ownership pela label.

Na migração F5, criar **um profile por servidor** apenas quando houver catálogo OCI real e entrada correspondente. Verificar digest do catálogo, digest da imagem, tools exatas, mounts, rede e mecanismo de secrets no Gateway; `profile validate`/`reconcile` não consomem diretamente manifests F2.1. Fazer dry-run e backup conforme plano F5. Manter arquivos v1 até comprovar equivalência; nenhum digest de catálogo deve ser fabricado a partir do ID da imagem.

## Critérios de aceite

- [x] Quatro imagens executáveis por referências OCI imutáveis; commit/contexto e digest registrados.
- [x] Registry v1 válido com quatro manifests adicionados, sem perda das entradas anteriores.
- [x] Ativação v1 do projeto contém os quatro IDs pretendidos e preserva ativações anteriores.
- [x] Mounts e credenciais de teste são legíveis/graváveis só onde necessário; nenhum segredo entrou no repositório ou relatório.
- [x] `initialize`, `tools/list` e chamada real funcionam para cada servidor na sessão do projeto.
- [x] Khan executa uma tool dependente de `khal`; Notes lê e escreve somente no vault de bench.
- [x] Estado anterior pode ser recuperado dos backups e rollback por ID está descrito.
- [x] Pendências para F5 estão registradas sem profiles ou digests fictícios.

## Referências locais

- [Schema e validadores F2.1/F5](../../../source/opencode/packages/positronic-mcp-docker/src/schema.ts)
- [Leitor de registry e ativação](../../../source/opencode/packages/positronic-mcp-docker/src/store.ts)
- [Serviço de injeção](../../../source/opencode/packages/positronic-mcp-docker/src/service.ts)
- [Broker Docker](../../../source/opencode/packages/positronic-mcp-docker/src/broker.ts)
- [Integração com o cliente MCP](../../../source/opencode/packages/opencode/src/mcp/index.ts)
- [Comandos CLI](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-mcp-docker.ts)
- [Plano F5](./POSITRONIC_F5_MCP_CATALOG_REFACTOR.md)
- [ADR 0004-bis](../decisions/0004-bis-mcp-docker-catalog.md)
