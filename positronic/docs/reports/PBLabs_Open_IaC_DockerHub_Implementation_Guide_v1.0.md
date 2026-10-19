# PBLabs — Guia de implementação da IaC Open Source com Docker Hub

**Arquivo:** `PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`  
**Versão:** 1.0  
**Data:** 2026-10-19  
**Status:** Guia de referência para implementação — estratégia aprovada; exemplos e interfaces propostas ainda exigem homologação  
**Projeto:** PBLabs IaC Strategy  
**Escopo:** Distribuição **aberta** de Percival, `<positronic>_` e servidores MCP via Docker/OCI, Docker Hub e catálogo GitHub  
**Leitores:** Desenvolvedores dos agentes, responsáveis por IaC/CI/CD e mantenedores dos servidores MCP

> **Decisão aprovada:** Docker Hub (`docker.io`) é o registry oficial principal das imagens **públicas da PBLabs**; GitHub é a fonte de código, configuração de IaC, documentação e curadoria de MCPs; GitHub Actions constrói, testa e publica artefatos. A implantação usa Docker Engine e Docker Compose para o **core dos agentes**. Os servidores MCP controlados pelo produto pertencem exclusivamente ao **MCP Manager nativo**, que opera sobre uma interface de execução Docker confiável e restrita.

> **Limitação de escopo:** este documento especifica somente a infraestrutura aberta. Não projeta os serviços premium no GCP, autenticação comercial, entregas exclusivas de clientes, marketplace multi-vendor, billing, Kubernetes ou um backend próprio de distribuição. A expressão **“loja de aplicativos”** significa, neste MVP, uma **biblioteca pública curada e instalável de servidores MCP**, e **não** um serviço de comércio eletrônico.

---

## 0. Finalidade e decisões de projeto

### 0.1. Três objetivos práticos

Este guia deve orientar diretamente:

1. **Adequação dos agentes e `docker-compose.yml`:** preparar Percival e `<positronic>_` como produtos Docker oficiais com estado persistente, operação segura, instalação simples, integração com o MCP Manager e atualização controlada.
2. **Infraestrutura IaC e publicação de imagens:** organizar repositórios, Dockerfiles, templates locais, scripts, testes, GitHub Actions e publicação reproduzível de imagens versionadas no Docker Hub; preparar o deployment na VPS.
3. **PBLabs MCP App Store:** construir o `pblabs-mcp-index` com fichas Markdown e manifests verificáveis; permitir descobrir, instalar, configurar, executar, atualizar e remover servidores MCP sem instalar suas dependências no host.

### 0.2. Arquitetura resumida

```text
                       PLANO DE DESENVOLVIMENTO / PUBLICAÇÃO

  GitHub: percival ---------------------+----> GitHub Actions -----+
  GitHub: positronic -------------------+    build/test/scan/push  |
  GitHub: mcp-* ------------------------+                         v
  GitHub: pblabs-iac ------------------------------------> Docker Hub
  GitHub: pblabs-mcp-index                                  | imagens
       | Markdown + YAML/JSON                                | oficiais
       +----> GitHub Pages (HTTPS opcional)                  |
                       |                                    |
                       +------------------+-----------------+
                                          |
                         PLANO DE EXECUÇÃO — VPS LINUX
                                          |
                                  Docker Engine
                                          |
                       +------------------+------------------+
                       |                                     |
              Docker Compose (CORE)              Native MCP Manager
                Percival OU                       + executor Docker
                <positronic>_                       confiável
                       |                                     |
               Estado persistente             MCPs PBLabs e comunitários
                       +------------------+------------------+
                                          |
                          workspace / projetos / memória
                          secrets / logs / backups / locks
```

**Pontos invariantes:**

- **Imagem não é instância:** o Docker Hub hospeda artefatos executáveis; a execução ocorre no Docker Engine do usuário.
- **Código não é distribuição de produção:** GitHub contém fontes; a VPS instala imagens OCI já publicadas, não faz `git clone && pip install` como estratégia padrão.
- **Índice não é registry:** GitHub descreve o aplicativo; Docker Hub ou upstream OCI armazena a imagem.
- **Descoberta não autoriza execução:** todo requisito de rede, mount, secret e privilégio passa pela política local do MCP Manager.
- **Um container, um lifecycle owner:** Docker Compose/core, MCP Manager ou operador externo — nunca dois gerenciadores concorrentes.
- **Versão não é digest:** tags SemVer identificam releases humanas; `sha256` fixa o conteúdo realmente implantado.

### 0.3. Papéis das ferramentas

| Componente | Responsabilidade | Escopo P0 |
|---|---|---|
| GitHub | Fonte, documentação, templates, manifests, revisão por PR | Obrigatório |
| GitHub Actions | CI/CD de imagem, testes, checks e aprovação de release | Obrigatório |
| Docker Buildx/BuildKit | Build OCI reproduzível e publicação, inicialmente `linux/amd64` | Obrigatório |
| Docker Hub | Registry das imagens oficiais abertas da PBLabs | Obrigatório |
| `pblabs-iac` | Automação local, bundles, Docker Compose, bootstrap, OpenTofu de referência | Obrigatório |
| OpenTofu | Provisionar VPS/Cloudflare quando a PBLabs automatizar infraestrutura | Referência de IaC |
| Docker Engine + Compose | Executar agente/core na VPS | Obrigatório |
| `pblabs-mcp-index` | “Loja” GitHub: documentação, curadoria e releases MCP homologadas | Obrigatório |
| GitHub Pages | Servir `catalog.json`/`app.json` por HTTPS estável | Opcional no protótipo; recomendado na integração final |
| Native MCP Manager | Lifecycle completo dos MCPs por ele instalados | Obrigatório para experiência first-class |
| Trusted Docker executor | Mediar ações Docker autorizadas sem socket irrestrito no LLM | Gap P0 prioritário |
| WUD | Possível observador/updater **somente de core**, se testado | Opcional; nunca dono de MCPs nativos |

### 0.4. Decidido versus ainda a implementar

**Já decidido:** registry público principal, Docker-first, separação core/MCPs, GitHub como fonte de curadoria, OCI independente de registry para terceiros, volumes persistentes e ausência de backend público próprio.

**Ainda não implementado/homologado por este guia:** namespace real do Docker Hub; entrypoints e paths definitivos das imagens; runtime broker do Docker; transporte `stdio` através do isolamento de containers; schemas PBLabs; estratégia de assinatura; mecanismos exatos de self-update/rollback; URL definitiva do índice. Exemplos abaixo são **contratos-alvo e templates orientativos**, não provas de componentes existentes.

---

# PARTE I — AGENTES DE IA

## 1. Escopo dos produtos e contrato comum

### 1.1. Percival

- Agente open source derivado do **nanobot**.
- Produto **single-user** (uma instalação não se transforma em plataforma multiusuário).
- Imagem pública independente: `docker.io/<NAMESPACE>/percival:<VERSION>`.
- Um core container, dados persistentes e interfaces para channels, tools, MCP client e MCP Manager nativo.
- Executa no container; não depende de Python instalado no host.

### 1.2. `<positronic>_`

- Agente open source derivado do **OpenCode**.
- Produto **multiusuário e multiprojeto**, com isolamento de estado/contexto por projeto.
- Imagem pública independente: `docker.io/<NAMESPACE>/positronic:<VERSION>`.
- Possui necessidades mais ricas de terminal, shell, Git e ferramentas de programação; essas ferramentas pertencem à imagem ou a sandboxes definidos, não ao host inteiro.
- A TUI e o daemon/serviço podem necessitar modos de execução distintos: isso deve ser explicitado no Dockerfile, documentação e Compose do produto.

### 1.3. PBLabs Agent Runtime Contract v0.1 (proposta)

Ambos os agentes devem declarar de forma verificável:

| Requisito | Critério proposto |
|---|---|
| Image | Artefato OCI oficial, namespace controlado, SemVer e digest verificado |
| Arquitetura | `linux/amd64` homologada; `arm64` depois de testes reais |
| Processo | ENTRYPOINT/CMD documentado; PID 1 gerenciado corretamente; sinais e shutdown limpo |
| Usuário | Não-root sempre que viável; UID/GID e permissões explícitos |
| Filesystem | Dados de usuário, projeto, memória e configuração em mounts persistentes |
| Secrets | Fora de imagens, Git, logs e manifests públicos; injeção local protegida |
| Rede | Portas não publicadas por padrão; ingress apenas quando necessário |
| Saúde | Probe de readiness/health real e testável para modo serviço |
| Observabilidade | Logs operacionais em stdout/stderr ou interface definida, sem conteúdos sensíveis |
| Update | Core atualizado por operação externa ao agente; digest e política documentados |
| MCP | MCP Manager first-class; descoberta via catálogo; execução Docker mediada |
| Recuperação | Estado persistente, locks e restauração testada |
| Segurança | Sem `/var/run/docker.sock` irrestrito no processo do LLM |

**Importante:** os upstreams nanobot e OpenCode têm arquiteturas distintas. Não se deve fingir que compartilham comandos internos, paths ou argumentos de startup. A normalização ocorre no **contrato da imagem e do deployment**, não necessariamente na implementação do código.

## 2. Adequações necessárias nos agentes

### 2.1. Ajustes no código e no packaging

Para cada projeto (`percival` e `positronic`):

1. Definir um **entrypoint de produção** que permaneça vivo quando o modo serviço assim exigir e encerre corretamente em `SIGTERM`.
2. Diferenciar, quando necessário, `run/server`, `doctor`, `version`, `migrate` e acesso interativo/TUI (nomes reais serão definidos nos projetos).
3. Definir paths oficiais para configuração, usuário/projetos, memória, cache e logs; suportar paths montados sem reconstrução da imagem.
4. Eliminar escrita obrigatória em paths internos efêmeros; declarar cada diretório que precisa ser persistido ou gravável.
5. Expor health/readiness adequado ao processo real, em vez de presumir uma rota HTTP `/healthz` existente.
6. Documentar as integrações com provedores de inferência e channels sem armazenar credenciais no Dockerfile.
7. Implementar/exportar os adaptadores do **Native MCP Manager** de acordo com a Parte II.
8. Tornar a versão, commit de origem e revisão do contrato consultáveis por CLI/metadata ou labels OCI.
9. No Positronic, preservar a separação entre dados **globais da instalação** e dados **por projeto/usuário**; homologar permissões de filesystem e isolamento.
10. Criar testes containerizados reais: startup, encerramento, persistência, ferramentas essenciais e recuperação.

### 2.2. Dockerfile por produto

Cada agente mantém seu **Dockerfile em seu próprio repositório**. O padrão estrutural desejado é:

```dockerfile
# MODELO ILUSTRATIVO — não é Dockerfile pronto do nanobot/OpenCode.
# Substituir base, dependências, diretórios e comando pelo projeto real.
FROM <BASE_IMAGE_VERSIONADA_E_HOMOLOGADA>

WORKDIR /opt/agent

# Dependências e código na etapa de build; runtime enxuto.
COPY --chown=10001:10001 . /opt/agent

# Instalação de dependências e build ocorrem aqui, no pipeline.
# RUN <COMANDO_DE_BUILD_DO_PRODUTO>

USER 10001:10001

LABEL org.opencontainers.image.source="<GITHUB_REPOSITORY_URL>"
LABEL org.opencontainers.image.description="PBLabs open source agent"

# Definir somente paths realmente esperados pela aplicação.
# ENTRYPOINT ["<BINARIO_REAL>"]
```

O Dockerfile deve declarar imagem-base fixa (preferencialmente com digest na release), `.dockerignore`, dependências controladas, usuário sem privilégios e labels de procedência. Para o Positronic, uma fase específica pode incluir Git, Python, Node/Bun e ferramentas homologadas; a presença dessas ferramentas **não** autoriza acesso indiscriminado ao host.

**Não usar** o Dockerfile esquemático acima sem adaptá-lo à estrutura concreta de cada agente.

## 3. Docker Compose do core

### 3.1. Fronteira de responsabilidade

O `docker-compose.yml` deve compor:

- **Percival OU `<positronic>_`** como serviço principal;
- dependências de core estritamente necessárias (por exemplo, Cloudflare Tunnel e monitoramento, se habilitados);
- volumes, redes, limites e referência da imagem aprovada;
- **sem** gerenciar os containers MCP criados pelo Native MCP Manager.

É permitido usar Compose para MCPs **externally-managed**, desde que explicitamente rotulados como externos; esse não é o caminho padrão da loja aberta.

### 3.2. Exemplo de `compose/core.compose.yml`

```yaml
# TEMPLATE DE INFRAESTRUTURA; paths e secret names precisam ser
# homologados contra os entrypoints de Percival/Positronic.
name: pblabs-core

services:
  agent:
    # Variável deve apontar para IMAGEM:TAG@sha256:DIGEST REAL.
    image: ${PBLABS_AGENT_IMAGE:?Informe a imagem por digest}
    init: true
    restart: unless-stopped
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    # Ativar read_only apenas quando os paths graváveis estiverem homologados.
    # read_only: true
    # tmpfs:
    #   - /tmp
    volumes:
      - ../workspace:/workspace
      - ../memory:/memory
      - ../config/agent:/config
    secrets:
      - inference_api_key
    networks:
      - core
    # Healthcheck de container deve chamar um probe REAL do produto.
    # healthcheck:
    #   test: ["CMD", "<COMANDO_REAL_DE_HEALTH>"]
    #   interval: 30s
    #   timeout: 5s
    #   retries: 3
    # Sem ports: expor apenas por ingress explícito, se necessário.

secrets:
  inference_api_key:
    file: ../secrets/inference_api_key

networks:
  core:
    driver: bridge
```

**Notas de implementação:**

- `PBLABS_AGENT_IMAGE` é definida pela automação local depois de selecionar e verificar o digest aprovado; não depende de `latest`.
- Os paths internos `/workspace`, `/memory`, `/config` e o arquivo `/run/secrets/inference_api_key` são um **contrato proposto**, que requer adaptação do agente para lê-los. O Compose sozinho não configura os SDKs de inferência.
- O Compose está localizado em `/srv/pblabs/compose/` no host; os mounts relativos seguem essa convenção.
- `cap_drop: ALL`, `no-new-privileges` e read-only devem ser submetidos aos testes reais de funcionamento.
- Uma rede Docker `bridge` **não é uma garantia de restrição de egress**. Políticas de destinos dependem da infraestrutura adicional adequada.
- O executor Docker confiável e eventual transporte de socket/API restrita serão especificados separadamente; **não** inserir o Docker socket irrestrito no serviço `agent`.
- Se o Positronic precisar de modo TUI interativo, entregar override/documentação específica para `stdin_open`, `tty` ou `docker compose run/exec`; não impor TTY ao modo daemon de Percival.
- Para dois produtos coexistindo na mesma máquina, usar nomes de projeto Compose, diretórios, redes e portas distintos; o deployment padrão escolhe um core por ambiente.

### 3.3. Overrides por produto

Estratégia recomendada:

```text
pblabs-iac/compose/
├── core.compose.yml
├── percival.override.yml
├── positronic.override.yml
├── cloudflare.override.yml           # opcional
└── monitoring.override.yml           # opcional
```

Cada override deve conter **apenas configurações justificadas pelo produto** (command/entrypoint, paths de configuração, TUI, serviço de health, permissões e integrações). Validar o resultado agregado antes de implantar:

```bash
docker compose \
  -f compose/core.compose.yml \
  -f compose/percival.override.yml \
  config --quiet
```

Não compartilhar configurações de usuários/sessões próprias do Positronic com uma instância single-user Percival. Para conversão de paths e merge de arquivos Compose, testar sempre o diretório-base de execução real.

## 4. Estado persistente, configuração e locks

### 4.1. Layout do host de referência

```text
/srv/pblabs/
├── compose/                     # core e overrides aprovados
├── deployment/
│   ├── deployment.yaml          # intenção, sem credenciais
│   ├── deployment.lock          # imagem core aplicada e aprovada
│   └── capabilities.lock        # export do estado MCP (MCP Manager)
├── workspace/
│   ├── projects/
│   ├── data/
│   ├── code/
│   └── artifacts/
├── memory/
├── config/
│   ├── agent/
│   └── mcp-manager/
├── secrets/                     # somente host; permissões restritas
├── logs/
└── backups/
```

Dados persistentes e secrets não fazem parte da imagem publicada no Docker Hub. Volumes, mounts e permissões devem permitir upgrade de imagens sem perder estado.

### 4.2. `deployment.yaml`: política desejada

```yaml
# PROPOSTA DE SCHEMA; produto/paths precisam ser homologados.
schema_version: "0.1"
product:
  id: percival
  channel: stable
  registry: docker.io
runtime:
  platform: linux/amd64
updates:
  core_mode: approval-required
  allowed_semver: [patch]
capability_sources:
  - pblabs-public
```

### 4.3. `deployment.lock`: estado implantado

```yaml
# Escrito pelo deployment após o teste da nova versão.
schema_version: "0.1"
product:
  id: percival
  image: docker.io/<NAMESPACE>/percival
  version: 1.0.0
  digest: "sha256:<DIGEST_OBTIDO_DO_REGISTRY>"
  platform: linux/amd64
  status: verified
```

**Regra:** `deployment.lock` é atualizado **somente depois** de `pull` verificado, start, readiness e persistência validados. O lock é protegido de edições concorrentes. O `capabilities.lock` pertence ao **MCP Manager**, não ao Compose ou WUD.

## 5. Estrutura local da IaC aberta (`pblabs-iac`)

### 5.1. Repositórios oficiais propostos

```text
GitHub organization (nomes ilustrativos)
├── percival                  -> docker.io/<NAMESPACE>/percival
├── positronic                -> docker.io/<NAMESPACE>/positronic
├── pblabs-iac                -> bootstrap/Compose/OpenTofu/scripts
├── mcp-server-template       -> base dos MCPs públicos
├── mcp-pubmed                -> docker.io/<NAMESPACE>/mcp-pubmed
├── mcp-crossref              -> docker.io/<NAMESPACE>/mcp-crossref
└── pblabs-mcp-index          -> catálogo/“loja”
```

### 5.2. Diretórios recomendados de `pblabs-iac`

```text
pblabs-iac/
├── README.md
├── docs/
│   ├── agent-runtime-contract.md
│   ├── release-runbook.md
│   ├── deployment-runbook.md
│   └── security-model.md
├── bootstrap/
│   ├── install.sh
│   ├── common.sh
│   └── uninstall.sh
├── compose/
│   ├── core.compose.yml
│   ├── percival.override.yml
│   ├── positronic.override.yml
│   └── examples/
├── scripts/
│   ├── preflight.sh
│   ├── build-local.sh
│   ├── smoke-agent.sh
│   ├── verify-image.sh
│   ├── deploy-core.sh
│   ├── update-core.sh
│   └── recover-core.sh
├── opentofu/
│   ├── modules/
│   │   ├── hostinger-vps/
│   │   └── cloudflare/
│   └── environments/
│       └── reference-vps/
├── schemas/
│   ├── deployment.schema.json
│   └── deployment-lock.schema.json
├── tests/
│   ├── compose/
│   ├── bootstrap/
│   └── integration/
├── examples/
│   ├── deployment.yaml
│   └── .env.example
└── .github/workflows/
    ├── validate-iac.yml
    └── integration-test.yml
```

`pblabs-iac` é o **orquestrador local da referência**, não uma cópia do código dos agentes. Dockerfiles de produção permanecem nos repositórios dos produtos; o repositório IaC pode chamar seus builds durante desenvolvimento/testes com paths controlados.

### 5.3. Desenvolvimento local — fluxo proposto

```text
1. Editar código do agente no respectivo repositório.
2. Rodar unit/integration tests.
3. docker buildx build local para linux/amd64.
4. Subir Compose de desenvolvimento com imagem local.
5. Testar volumes, lifecycle, logs e health.
6. Publicar release somente após PR/tag aprovada.
7. Testar instalação limpa no host Linux de referência.
```

Exemplo de build **local, sem publicar**:

```bash
# Executar no repositório do produto; nomes ilustrativos.
docker buildx create --use --name pblabs-builder 2>/dev/null || true

docker buildx build \
  --platform linux/amd64 \
  --tag pblabs-dev/percival:0.1.0 \
  --load \
  .

# Substituir este teste por um entrypoint realmente implementado.
# docker run --rm pblabs-dev/percival:0.1.0 version
```

`docker buildx build --load` faz sentido para **uma arquitetura local**; publicação multi-plataforma deve usar `--push` e um registry. Não presumir que executar `docker build` valida startup, estado, MCP ou segurança.

### 5.4. Publicação manual excepcional

Para depuração, um mantenedor autorizado pode publicar via CLI com tag de teste (não promover automaticamente):

```bash
# Valores hipotéticos; realizar docker login com credencial limitada.
docker buildx build \
  --platform linux/amd64 \
  --tag docker.io/<NAMESPACE>/percival:0.1.0-rc.1 \
  --push \
  .

docker buildx imagetools inspect \
  docker.io/<NAMESPACE>/percival:0.1.0-rc.1
```

**A publicação oficial de releases deve ser feita pelo GitHub Actions**, para assegurar rastreabilidade, revisão, logs e permissão mínima. A automação local prepara/testa; o Docker Hub armazena a imagem; **OpenTofu não é ferramenta de push de imagem**.

## 6. CI/CD de Percival e Positronic para Docker Hub

### 6.1. Modelo de pipeline por repositório

```text
PR -> lint/unit tests -> build sem push -> smoke/supply-chain checks
    -> revisão e merge
    -> tag vX.Y.Z aprovada
    -> build/publish docker.io/<NAMESPACE>/<agent>:X.Y.Z
    -> capture digest OCI
    -> verificação anônima em ambiente limpo
    -> deploy de referência com Compose
    -> health/readiness e persistência
    -> promover release no manifesto/bundle de deployment
```

**Percival e Positronic possuem releases independentes.** A imagem de um agente **não** precisa de `server.json`, pois não é um servidor MCP.

### 6.2. Workflow-base ilustrativo

```yaml
# .github/workflows/publish-image.yml
# MODELO: completar testes/scans e fixar versões das Actions por SHA na produção.
name: Publish agent image

on:
  push:
    tags: ["v*"]

permissions:
  contents: read

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # Executar lint, testes e smoke de build ANTES do push.
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with:
          username: ${{ secrets.DOCKERHUB_USERNAME }}
          password: ${{ secrets.DOCKERHUB_TOKEN }}
      - uses: docker/metadata-action@v5
        id: meta
        with:
          images: docker.io/${{ vars.DOCKERHUB_NAMESPACE }}/percival
          tags: |
            type=semver,pattern={{version}}
      - uses: docker/build-push-action@v6
        id: publish
        with:
          context: .
          push: true
          platforms: linux/amd64
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          sbom: true
          provenance: mode=max
      - name: Report published digest
        run: echo "${{ steps.publish.outputs.digest }}"
```

Este é um **esqueleto**, não o workflow de release final: adicionar jobs de testes de produto, scanning com política de falha, verificação por pull anônimo com `DOCKER_CONFIG` limpo, validação de índice de arquiteturas, teste em VPS de referência, gates de aprovação e retenção de artefatos anteriores. Para Positronic, parametrizar o nome do produto ou usar workflow reutilizável.

### 6.3. Credenciais e governança

- Confirmar posse real de **GitHub organization** e **Docker Hub namespace** antes de fixar nomes.
- Repositórios do Docker Hub devem ser **públicos** para esse canal.
- MVP: Docker Hub PAT de publicação com escopo mínimo em GitHub Actions Secrets e revisão de release.
- Evolução: OAT ou OIDC, quando estiverem habilitados no plano/configuração reais.
- Não fornecer token de push a usuário, agente ou VPS consumidora.
- Não expor secrets a PRs de forks, scripts remotos não auditados ou jobs sem aprovação.
- Não repontar tags `X.Y.Z` de releases estáveis; instalar por digest.
- Registar commit, versão, imagem, digest, plataforma, data de publicação e resultado de testes.

### 6.4. Verificação independente da publicação

```bash
# Ambiente separado de qualquer credencial existente.
export DOCKER_CONFIG="$(mktemp -d)"
docker pull docker.io/<NAMESPACE>/percival:1.0.0

docker buildx imagetools inspect docker.io/<NAMESPACE>/percival:1.0.0

# Executar sempre por digest real obtido no registry e homologado.
# docker pull docker.io/<NAMESPACE>/percival@sha256:<DIGEST_REAL>
```

Um `pull` bem-sucedido com sessão autenticada **não prova** visibilidade pública. O teste deve ocorrer sem credenciais Docker Hub e sem cache relevante.

## 7. Instalação aberta (`install.sh`) e deploy da VPS

### 7.1. Bootstrap de um comando, mas auditável

Fluxo:

```text
user downloads/reviews install.sh
  -> verifica sistema, arquitetura, recursos e Docker/Compose
  -> instala Docker, se autorizado pela policy do host
  -> configura /srv/pblabs com permissões seguras
  -> obtém deployment bundle versionado do GitHub
  -> valida checksums/revision/assinatura quando aplicável
  -> seleciona agent release aprovada, digest e arquitetura
  -> coleta configuração sem enviar secrets a serviços PBLabs
  -> docker compose config + pull + up -d
  -> readiness e persistência
  -> deployment.lock + logs mínimos de implantação
```

Os endereços `https://get.pblabs.ai/percival` e `.../positronic` são **propostas de UX**, não endpoints publicados. Fornecer sempre opção manual de baixar release/bundle, revisar Compose e executar os comandos diretamente.

### 7.2. OpenTofu e host bootstrap

No P0 aberto, OpenTofu entrega uma configuração de referência para VPS Linux (Hostinger e Cloudflare, quando utilizados), mas a instalação comunitária pode começar em host Linux já provisionado. Separação:

- **OpenTofu:** infraestrutura do provedor (VPS, DNS e recursos de rede aplicáveis).
- **cloud-init/scripts:** contas/SSH/firewall/Docker/Compose/filesystem.
- **Docker Compose:** agente e serviços core.
- **MCP Manager:** aplicativos MCP instalados posteriormente.

O mesmo provisionamento deve ser repetível; estados de OpenTofu e credenciais do provedor não devem ser publicados no repositório da comunidade.

### 7.3. Atualização do core

```text
Docker Hub publica release
  -> tooling externo lê metadados aprovados
  -> verifica política/versionamento/migrações
  -> preserva digest anterior e cria backup quando necessário
  -> docker compose pull + recreate apenas do core
  -> readiness + testes de estado
  -> sucesso: grava deployment.lock
  -> falha: recuperação/rollback explícito
```

O próprio agente pode expor `check_agent_update()` e `request_agent_update()`, mas **não substitui diretamente o container que o executa**. WUD é opcional e restrito aos serviços core, se seus recursos de observação/atualização forem validados. **Não presumir rollback transacional do WUD ou do Docker Hub**. Migrations persistentes exigem runbook de dados separado.

## 8. Critérios de conclusão — Agentes

- [ ] Dockerfile de cada produto construído/testado em `linux/amd64` com execução não-root quando viável.
- [ ] Imagens públicas Percival e Positronic no Docker Hub, com tag e digest reais.
- [ ] CI/CD por produto com testes, política de release, push protegido e teste de pull anônimo.
- [ ] Core Compose configurável por produto e sem `/var/run/docker.sock` irrestrito no agente.
- [ ] Paths persistentes e secrets padronizados, adaptados aos projetos reais.
- [ ] Instalação limpa via bootstrap e via procedimento manual auditável.
- [ ] Health/readiness, restart e shutdown testados.
- [ ] `deployment.yaml` e `deployment.lock` normalizados; atualização controlada e recuperação ensaiada.
- [ ] Positronic testado com múltiplos projetos sem misturar contextos/dados; Percival permanece single-user.
- [ ] Agente consegue invocar a interface do Native MCP Manager, conforme implementação da Parte II.

---

# PARTE II — SERVIDORES MCP E “LOJA DE APLICATIVOS”

## 9. Modelo da loja aberta PBLabs

### 9.1. Definição do produto

A **PBLabs MCP App Store** do MVP é o conjunto de:

1. **GitHub `pblabs-mcp-index`:** índice público humano, com fichas Markdown completas.
2. **Manifests estruturados:** identificação de servidores, ferramentas/casos de uso, origens, versões aprovadas, digests e requisitos operacionais.
3. **`catalog.json` e `app.json`:** arquivos públicos legíveis por máquinas, gerados por CI; GitHub Pages é publicação HTTPS opcional/recomendada para o cliente final.
4. **Imagens OCI:** MCPs próprios no Docker Hub; MCPs da comunidade mantidos em seu registry original homologado.
5. **Native MCP Manager:** experiência de pesquisar, inspecionar, instalar, configurar, habilitar, atualizar e remover aplicativos.

A loja não contém contas, pagamento, rating público, reviews automatizados, execução remota de MCPs nem um backend de banco de dados. O Docker MCP Catalog oficial da Docker é um canal opcional de visibilidade: **estar nele não é pré-requisito** para usar o Docker Hub.

### 9.2. O que compõe um “aplicativo”

```text
Aplicativo MCP PBLabs
├── identidade estável
├── descrição e casos de uso
├── autor/origem/licença
├── lista de tools (documentação)
├── imagem Docker/OCI (registry + repositório + digest)
├── transporte MCP (stdio ou Streamable HTTP)
├── parâmetros de inicialização permitidos
├── secrets e configurações requeridas (sem valores)
├── rede, mounts e recursos declarados (não autorizados)
├── compatibilidade com Percival/Positronic e arquitetura
├── classificação de risco/status de curadoria
├── release aprovada e changelog
└── testes de protocolo e procedimento de recuperação
```

A ficha mostra **o valor de uso**; o manifest oferece **uma interface verificável**. Uma ficha Markdown não pode ser tomada como comando de sistema autorizado.

## 10. Padrão de desenvolvimento dos MCPs da PBLabs

### 10.1. Repositório template

```text
mcp-server-template/
├── README.md
├── LICENSE
├── Dockerfile
├── .dockerignore
├── pyproject.toml
├── src/
├── tests/
│   ├── unit/
│   ├── protocol/
│   └── docker/
├── server.json
├── pblabs.app.yaml
├── docs/
│   ├── tools.md
│   └── security.md
└── .github/workflows/
    ├── ci.yml
    └── release.yml
```

Python + SDK MCP pode ser o template de referência. **A distribuição OCI não deve depender de Python:** futuros MCPs em Node, Go ou Rust seguem o mesmo contrato externo e os mesmos testes de protocolo.

### 10.2. Container MCP `stdio`

Requisitos específicos:

- stdout dedicado exclusivamente a mensagens do protocolo MCP; logs e diagnósticos em stderr;
- processo com shutdown limpo ao encerrar stdin/sessão ou receber sinal;
- sem banners na saída do protocolo;
- sem credenciais empacotadas;
- root filesystem read-only e UID não-root quando compatíveis;
- limites de CPU/RAM, mounts e rede definidos pela política local;
- handshake `initialize`, `tools/list` e ao menos uma chamada de tool validada contra a imagem real.

Exemplo de Dockerfile Python **demonstrativo**:

```dockerfile
# Exemplo de template; para release, pin de base por digest homologado.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app

COPY pyproject.toml ./
COPY src/ ./src/
RUN pip install --no-cache-dir .

RUN groupadd --gid 10001 app && \
    useradd --uid 10001 --gid 10001 --no-create-home app
USER 10001:10001

LABEL org.opencontainers.image.source="<REPO_GITHUB_REAL>"
LABEL io.modelcontextprotocol.server.name="<NOME_MCP_REAL>"

# Substituir pelo módulo/entrypoint REAL do servidor.
ENTRYPOINT ["python", "-m", "mcp_pubmed"]
```

O comando `python -m mcp_pubmed` só funcionará se o módulo estiver implementado dessa forma. A versão oficial da imagem pode seguir `docker.io/<NAMESPACE>/mcp-pubmed:1.0.0`. Um MCP `stdio` **não é necessariamente** um container daemon independente: seu gerenciamento requer um mecanismo de conexão stdin/stdout entre o cliente e o processo/container, conforme Seção 14.

### 10.3. Transporte HTTP

Para MCPs que suportem **Streamable HTTP**, documentar endpoint, porta interna, autenticação, readiness e identidade do cliente. Os containers devem permanecer em redes privadas, sem `ports` publicados desnecessariamente. O transporte não elimina a política de autorização e o cuidado com exposição de endpoints ao host/rede.

### 10.4. Identidade e manutenção

- Imagem própria: namespace PBLabs controlado; fonte correspondente em repositório oficial.
- Imagem comunitária: namespace, licença, mantenedor e URL oficiais do upstream, **sem rebranding**.
- Releases estáveis usam tags SemVer (ou convenção upstream documentada) e digest aprovado.
- Cada tool publicada tem nome, efeito, inputs, riscos e testes relevantes documentados.
- Mudanças de tools, permissões, secrets, rede e volumes são tratadas como alterações de compatibilidade/segurança, mesmo em patch releases.

## 11. PBLabs MCP Index no GitHub

### 11.1. Organização proposta

```text
pblabs-mcp-index/
├── README.md                      # vitrine geral e navegação
├── CONTRIBUTING.md
├── SECURITY.md
├── catalog.yaml                   # lista canônica curada
├── schemas/
│   └── pblabs-mcp-app.schema.json
├── servers/
│   ├── pubmed/
│   │   ├── README.md              # ficha do aplicativo
│   │   ├── server.json            # quando aplicável
│   │   └── pblabs.app.yaml
│   ├── crossref/
│   │   ├── README.md
│   │   ├── server.json
│   │   └── pblabs.app.yaml
│   └── github-upstream/
│       ├── README.md              # ficha PBLabs do projeto upstream
│       └── pblabs.app.yaml        # preserva publisher/registry upstream
├── public/
│   ├── .nojekyll
│   ├── catalog.json               # gerado (não edição manual de release)
│   ├── index.html                 # UI simples opcional
│   └── apps/
│       ├── pubmed/app.json
│       └── crossref/app.json
├── scripts/
│   ├── validate.py
│   ├── generate_catalog.py
│   └── verify_oci.py
└── .github/workflows/
    ├── validate-catalog.yml
    └── publish-pages.yml
```

**Fonte de verdade:** metadados revisados no GitHub; JSON distribuído **é gerado** por pipeline. Publicação é controlada por PR/merge e não exige serviços com estado ou banco de dados.

### 11.2. Ficha Markdown por servidor — template

```markdown
# Nome do servidor MCP

## Visão geral
Resumo, público-alvo, finalidade e casos de uso.

## Origem e confiança
Publisher, repositório, licença, canal de suporte,
status (official/community), última revisão PBLabs.

## Funcionalidades
Tools MCP e efeitos colaterais relevantes.

## Distribuição
Imagem OCI, registry, versão aprovada e digest verificável.

## Requisitos
Transport; arquiteturas; memória/CPU; redes; mounts;
secrets necessários (somente nomes/referências).

## Instalação pelo agente
Como descobrir, revisar permissões, configurar e ativar.

## Segurança e limitações
Riscos, permissões sensíveis, escopo da curadoria.

## Atualização e rollback
Política de atualização, compatibilidade, versões testadas.

## Referências e changelog
Links de origem e mudanças aprovadas.
```

Isso atende ao objetivo de uma “loja” **inteligível ao agente** e também navegável por humanos, sem depender de front-end sofisticado.

## 12. Contratos de metadados

### 12.1. `server.json` (padrão externo MCP)

O arquivo do ecossistema MCP descreve servidor, versão, pacotes/distribuição e transporte. Para imagens OCI do Docker Hub, usar `registryType: "oci"` e um identificador `docker.io/<namespace>/<repository>:<tag>`. Exemplo:

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  "name": "io.github.example/pubmed",
  "title": "PubMed MCP",
  "description": "Access public biomedical literature metadata",
  "version": "1.0.0",
  "packages": [
    {
      "registryType": "oci",
      "identifier": "docker.io/<NAMESPACE>/mcp-pubmed:1.0.0",
      "transport": { "type": "stdio" }
    }
  ]
}
```

**Nota:** `io.github.example/pubmed` é um marcador de identidade, não nome já registrado. Na publicação oficial, verificar o namespace MCP e o metadata label coerente com a posse efetiva. Para terceiros, referenciar seu `server.json` original (quando houver) e não inventar outro arquivo atribuído ao upstream.

`server.json` **não** especifica sozinho limites de execução, autorização para mounts, isolamento de rede ou credenciais da VPS.

### 12.2. `pblabs.app.yaml` (schema interno proposto)

```yaml
# Extensão PBLabs v0.1 — MODELO de contrato, ainda a implementar.
schema_version: "0.1"
id: pblabs.pubmed
mcp_name: io.github.example/pubmed
version: 1.0.0
publisher: pblabs
source_class: official

distribution:
  registry: docker.io
  image: docker.io/<NAMESPACE>/mcp-pubmed
  tag: 1.0.0
  digest: "sha256:<DIGEST_REAL_VERIFICADO>"

runtime:
  transport: stdio
  startup: on-demand

compatibility:
  products: [percival, positronic]
  platforms: [linux/amd64]

resources:
  memory_mb: 512
  cpus: 0.5

configuration:
  required_secrets: []
  writable_data: false

security:
  needs_network: true
  requested_mounts: []

review:
  status: approved
  last_reviewed: "<DATA_REAL_DA_REVISAO>"
```

Os campos `distribution` e `review` são uma **concretização sugerida** do contrato comum e precisam de JSON Schema, validadores e implementação compatíveis nos agentes. Um campo como `needs_network` **descreve uma necessidade**; não configura firewall nem impõe autorização. Uma entrada comunitária deve usar `source_class: community`, `publisher` verdadeiro e sua imagem upstream, não a imagem `pblabs/*`.

### 12.3. `catalog.yaml` (índice humano/curado)

```yaml
schema_version: "1.0"
entries:
  - id: pblabs.pubmed
    source_class: official
    manifest: servers/pubmed/pblabs.app.yaml
    documentation: servers/pubmed/README.md
  - id: community.github-upstream
    source_class: community
    manifest: servers/github-upstream/pblabs.app.yaml
    documentation: servers/github-upstream/README.md
```

### 12.4. `catalog.json` e `app.json` (saídas geradas)

Formato de índice **proposto**:

```json
{
  "schema_version": "1.0",
  "generated_at": "<TIMESTAMP_CI_REAL>",
  "apps": [
    {
      "id": "pblabs.pubmed",
      "name": "PubMed MCP",
      "source_class": "official",
      "version": "1.0.0",
      "manifest_url": "<URL_PUBLICA_REAL>/apps/pubmed/app.json"
    }
  ]
}
```

Resolução de uma release individual:

```json
{
  "schema_version": "1.0",
  "id": "pblabs.pubmed",
  "version": "1.0.0",
  "mcp_name": "io.github.example/pubmed",
  "image": "docker.io/<NAMESPACE>/mcp-pubmed:1.0.0",
  "image_digest": "sha256:<DIGEST_REAL_VERIFICADO>",
  "transport": "stdio",
  "platforms": ["linux/amd64"],
  "review_status": "approved"
}
```

Os placeholders não são instaláveis. O pipeline deve gerar dados **efetivos** somente após push e homologação da imagem. O `app.json` pode incluir um URL para documentação/manifest operacional; estes campos precisam constar do schema oficial PBLabs.

### 12.5. Compatibilidade e estabilidade dos formatos

- Versionar **schema** independentemente da versão da imagem.
- Recusar campos inesperados de alto privilégio ou manifests incoerentes com a política local.
- Guardar o digest aprovado por arquitetura; para multiarch, validar o índice OCI e plataformas publicadas.
- Tratar o índice remoto como **dados não confiáveis até validação**; Markdown nunca vira shell command.
- Suportar cache/offline de entradas já instaladas; entrada removida do índice não implica destruição automática do container.
- Futuras integrações com outros registries devem usar **adaptadores**, sem alterar o contrato do estado instalado.

## 13. Publicação e curadoria dos servidores MCP

### 13.1. MCP oficial PBLabs: pipeline completo

```text
MCP GitHub PR
  -> unit tests + MCP protocol tests
  -> Docker build (sem publish)
  -> container smoke (stdio ou Streamable HTTP)
  -> licença, secret scan e vulnerability scan
  -> release tag vX.Y.Z aprovada
  -> GitHub Actions push docker.io/<NAMESPACE>/mcp-*:X.Y.Z
  -> capturar digest real + verificar arquitetura
  -> pull anônimo em ambiente limpo
  -> testar initialize/tools/list/tool call por digest
  -> abrir PR no pblabs-mcp-index com digest homologado
  -> validação e revisão do catálogo
  -> gerar JSON público / publicar Pages (quando ativado)
  -> smoke de descoberta e instalação real
```

Um **segundo MCP próprio** deve passar pelo mesmo processo sem novo pipeline artesanal. Recomenda-se começar com um MCP científico de API pública e escopo pequeno (por exemplo, PubMed, sujeito à validação de licença/requisitos e implementação).

### 13.2. MCP comunitário: processo de curadoria

1. Descobrir candidato pelo repositório oficial, não apenas por uma página de agregação.
2. Verificar **autor/mantenedor, licença, histórico de releases, endpoint de origem e disponibilidade de imagem OCI**.
3. Testar funcionalidade, limites de recursos e compatibilidade MCP.
4. Identificar secrets necessários e efeitos das tools (somente leitura? gravação? acesso a arquivos? chamadas externas?).
5. Fixar **tag + digest homologado** da imagem do upstream; conferir se a origem é a esperada.
6. Criar ficha Markdown e manifest de **curadoria PBLabs**, deixando claro quem é o autor original.
7. Aprovar inclusão por PR; reavaliar quando versão, tools ou permissões mudarem.

**Regra:** não republicar terceiros automaticamente em `docker.io/<NAMESPACE>/*`. Usar `ghcr.io`, `docker.io` ou outro registry upstream real. Só manter mirror excepcional com decisão documentada sobre segurança, licença, atribuição e manutenção.

### 13.3. CI do índice e GitHub Pages

`validate-catalog` deve checar:

- schema YAML/JSON, IDs únicos, caminhos e URLs válidos;
- origem/publisher/licença/status de curadoria;
- coerência de nome/versão/transport entre `server.json` e `pblabs.app.yaml`;
- disponibilidade da imagem/digest e plataforma declarada;
- nenhuma referência secreta real no conteúdo público;
- nenhuma versão nova publicada antes da homologação.

Quando GitHub Pages for habilitado, `public/` deve expor `catalog.json` e `apps/*/app.json` em HTTPS estável. Um workflow Pages explicitamente acionado após merge validado evita depender de detalhes incidentais do gatilho de publicação por branch. Durante prova inicial, é aceitável consumir arquivos raw de um commit específico, porém **não** tratar URLs `github.com/.../blob/...` como endpoints JSON operacionais.

## 14. Native MCP Manager — instalação Docker first-class

### 14.1. Responsabilidades comuns entre os agentes

Percival e Positronic podem ter implementações internas distintas, mas devem oferecer o mesmo conjunto de **operações semânticas**:

```text
search_mcp_apps(query)
get_mcp_app(id)
list_installed_mcp_apps()
inspect_mcp_requirements(id, version)
install_mcp_app(id, approved_version)
configure_mcp_app(id, config_references)
enable_mcp_app(id)
disable_mcp_app(id)
get_mcp_app_status(id)
check_mcp_updates()
request_mcp_update(id)
remove_mcp_app(id)
```

Esses nomes são propostas de API, **não funções já existentes**. A implementação precisa separar autorização do usuário, contexto LLM, validação de catálogo e operações confiáveis no Docker Engine.

### 14.2. Fluxo de UX da “loja”

```text
Usuário: "Quero pesquisar literatura biomédica"
   -> MCP Manager consulta cache/índice público
   -> retorna apps disponíveis e suas fichas
   -> usuário seleciona PubMed MCP
   -> apresenta publisher, ferramentas, secrets, recursos,
      permissões e origem da imagem
   -> valida versão/digest/plataforma e solicita consentimento
   -> executor confiável puxa imagem autorizada
   -> configura secrets/volumes/rede autorizados
   -> cria/inicia sessão ou container MCP
   -> valida initialize + tools/list (+ tool smoke)
   -> registra estado em capabilities.lock
   -> agent MCP client passa a enxergar as tools
```

A interface pode aparecer na TUI, chat ou comandos do produto. **O MVP não precisa de UI web da loja**: Markdown + API interna de busca/instalação já entregam a experiência fundamental.

### 14.3. Fronteira de privilégios: decisão crítica

**Não expor `docker.sock` irrestrito ao LLM ou ao container que executa ferramentas arbitrárias do agente.** Um pedido do agente não deve virar `docker run --privileged`, montagem arbitrária ou comando shell root.

Arquitetura-alvo:

```text
Agent / LLM untrusted request
   |
   v
Native MCP Manager: IDs, catálogo, versão, política, consentimento
   |
   v
Trusted Docker executor (host): API restrita e autenticada
   |
   +-- valida imagem/digest e capabilities permitidas
   +-- aplica rede/volumes/secrets/resource limits
   +-- cria/remove/supervisiona container MCP autorizado
   |
   v
Docker Engine -> isolated MCP container
```

O executor precisa de uma interface **semanticamente limitada**, por exemplo `install(approved_manifest_id, digest, validated_runtime_policy)`, e não uma API genérica de operações Docker. A escolha concreta entre daemon host, broker local por Unix socket autenticado, helper privilegiado ou solução equivalente é **gap de engenharia P0**. Um socket do *broker restrito* não é equivalente a entregar o socket do Docker Engine; ainda assim, o broker necessita autenticação e proteção contra escalada.

### 14.4. Transporte MCP em containers: decisão a validar

Existem duas situações distintas:

**A. MCP `stdio`:** o cliente MCP espera um processo/sessão com `stdin/stdout`. Se o servidor roda em container isolado, o runtime deve criar uma **ponte de sessão** confiável entre o cliente e o processo no container (por exemplo, via broker que cria/acompanha uma execução e encaminha fluxos). Apenas manter um container `running` não realiza o handshake MCP. A arquitetura de ponte, limpeza de sessões, concorrência, stderr e cancelamento precisa de teste de ponta a ponta.

**B. MCP Streamable HTTP:** o manager sobe um serviço em rede interna aprovada e fornece ao MCP client endpoint e identidade/autenticação adequados; não publicar a porta para a Internet por padrão.

**Recomendação P0:** começar com **um** transporte exercitado em uma prova ponta a ponta real. `stdio` é um bom candidato quando o servidor o suporta e o broker foi validado; não afirmar suporte automático do Docker Engine ao contrato MCP.

### 14.5. `capabilities.lock` e estado local

```yaml
# Estado de instalação persistido pelo Native MCP Manager.
schema_version: "0.1"
installed_mcp_apps:
  - id: pblabs.pubmed
    source_catalog: pblabs-public
    owner: native-mcp-manager
    image: docker.io/<NAMESPACE>/mcp-pubmed
    version: 1.0.0
    digest: "sha256:<DIGEST_VERIFICADO>"
    platform: linux/amd64
    enabled: true
    review_status: approved
  - id: community.github-upstream
    source_catalog: pblabs-public
    owner: native-mcp-manager
    image: ghcr.io/<UPSTREAM_REAL>/<REPOSITORY_REAL>
    version: "<VERSAO_TESTADA>"
    digest: "sha256:<DIGEST_UPSTREAM_VERIFICADO>"
    enabled: true
```

O estado operacional pode exigir um banco/arquivo **local ao agente**; `capabilities.lock` é export auditável e reconciliável. **Não** incluir valores de secrets, tokens de registry ou configurações privadas. Guardar referências a secrets no repositório local protegido do runtime, sem exportá-las para o catálogo público.

### 14.6. Atualização e remoção de aplicativo

```text
MCP Manager identifica nova release homologada
 -> compara versões e delta de tools/permissões
 -> aplica política de consentimento
 -> faz pull por digest aprovado do registry de origem
 -> prepara backup/migração se necessário
 -> substitui container/sessão segundo protocolo
 -> initialize + tools/list + smoke tests
 -> PASS: atualiza capabilities.lock
 -> FAIL: restaura imagem anterior e dados compatíveis
```

A remoção deve interromper a sessão e remover o container gerenciado, **sem apagar dados persistentes por padrão**; volumes/dados exigem confirmação separada. O **WUD não gerencia esses MCPs**. Quando um MCP for explicitamente `externally-managed`, atualização/remoção pertencem ao operador externo, e o Native MCP Manager atua como cliente, não como orquestrador.

## 15. Segurança e integridade da loja

### 15.1. Barreiras obrigatórias

| Risco | Controle mínimo |
|---|---|
| Imagem OCI adulterada ou tag alterada | Digest homologado, publisher/origem verificados, releases aprovadas |
| README/manifest malicioso | Parsing estrito, schema, revisão e nenhuma execução de instruções livres |
| Docker daemon exposto | Executor confiável de comandos limitados; nenhum socket irrestrito ao agente |
| MCP pede `--privileged`, host mount ou host network | Negação por padrão; aprovação administrativa excepcional fora do manifesto |
| Secret em imagem/manifest | Secret scanning, referências locais, permissões de arquivo e segregação |
| Terceiro muda licença/tools/permissões | Revisão por release/digest e changelog de curadoria |
| MCP não responde ao protocolo | Testes `initialize` + `tools/list`, timeout e limpeza de processos |
| Registry/índice indisponível | Cache, estado persistido, imagens locais, backoff e erros claros |
| MCP comprometido acessa dados de outro projeto | Mounts por escopo, políticas locais, isolamento, não-root e testes de segurança |
| Upgrade quebra memória/dados | Retenção de digest anterior, backup/migrações e recuperação testada |

### 15.2. Pull rate limit e dependência externa

Docker Hub aplica limites a **clientes consumidores** de imagens públicas, inclusive downloads anônimos. A documentação vigente consultada para este guia descreve **100 pulls em seis horas para consumidores anônimos por IPv4/subnet IPv6 /64** (detalhes podem mudar). Uma assinatura paga da conta **publicadora** não remove automaticamente limites dos hosts da comunidade.

A IaC e o MCP Manager devem evitar pulls em loop, preservar imagens locais, implementar retries com backoff para HTTP `429` e permitir instalação/uso de digests já disponíveis. Um fallback futuro em outro registry pode ser planejado, mas **não** trocar silenciosamente uma imagem aprovada por outra apenas por falha do Docker Hub.

## 16. Testes de ponta a ponta da loja

### 16.1. Cenários mínimos

1. **Publicação:** MCP PBLabs é construído por CI, publicado no Docker Hub e baixado anonimamente por tag e digest.
2. **Descoberta:** Percival encontra ficha, tools, compatibilidade e imagem no índice GitHub.
3. **Instalação:** Percival solicita execução segura do MCP; a ponte `stdio` ou conexão HTTP funciona.
4. **Execução:** `initialize`, `tools/list` e ao menos uma chamada de baixo risco passam.
5. **Persistência:** restart do agente mantém a configuração e o MCP instalado; estado local reconstituído por digest.
6. **Multiagente:** Positronic realiza o mesmo fluxo usando o contrato compartilhado, sem assumir arquitetura single-user.
7. **Curadoria externa:** um MCP upstream em outro OCI registry funciona **sem espelho PBLabs**.
8. **Atualização:** nova versão homologada é instalada sob política local; a anterior permanece disponível para recuperação.
9. **Falha:** uma release com probe malsucedido não substitui silenciosamente o estado saudável.
10. **Offline parcial:** catálogo indisponível não apaga nem desativa MCP já instalado; ausência de registry é tratada como falha de novos downloads.
11. **Segurança:** nenhuma operação de Docker arbitrária é aceita a partir de prompt ou manifest.
12. **Reprodutibilidade:** um segundo servidor MCP próprio é publicado usando a mesma infraestrutura e o mesmo processo.

### 16.2. Definition of Done — MCP App Store P0

- [ ] Repositório público `pblabs-mcp-index` com README, política de curadoria e fichas por MCP.
- [ ] Schema versionado, validadores, `catalog.yaml` e `catalog.json`/`app.json` derivados por CI.
- [ ] Pelo menos **dois MCPs próprios** publicados e testados em Docker Hub.
- [ ] Pelo menos **um MCP comunitário** curado e instalado a partir do registry original.
- [ ] Fichas documentam origem, licença, ferramentas, requisitos, permissões, versão e digest.
- [ ] GitHub Pages habilitado se necessário ao endpoint público estável usado pelos agentes.
- [ ] Native MCP Managers dos dois produtos descobrem, instalam, configuram e supervisionam os MCPs.
- [ ] Fronteira confiável de Docker validada sem acesso irrestrito pelo LLM.
- [ ] Suporte de transporte MCP demonstrado por testes reais, não apenas por Docker build/start.
- [ ] `capabilities.lock` persistido e recuperação/rollback ensaiados.
- [ ] Sem autenticação comercial, API própria, banco ou registry proprietário para a loja aberta.

---

## 17. Plano de trabalho integrado: implementação sequencial

| Fase | Entrega principal | Dependências | Critério de saída |
|---|---|---|---|
| **P0-A** | Namespaces GitHub/Docker Hub, permissões e contratos mínimos | Controle de organizações | Identidades e políticas aprovadas |
| **P0-B** | Dockerfiles/CI dos agentes | Entrypoints e paths reais | Percival + Positronic fazem pull anônimo e boot via Compose |
| **P0-C** | `pblabs-iac`, bootstrap, Compose, locks e referência VPS | Core containerizado | Deploy limpo, health, persistência e rollback ensaiado |
| **P0-D** | `mcp-server-template` e 1º MCP público | SDK/protocolo e CI | Pull por digest + MCP handshake/teste real |
| **P0-E** | `pblabs-mcp-index` com documentação e manifests | Release MCP homologada | Índice válido e consumível pelo agente de teste |
| **P0-F** | Executor Docker confiável + MCP Manager em cada agente | Contrato, transportes e políticas | Instalar, configurar, testar, atualizar e remover sem Docker socket livre |
| **P0-G** | 2º MCP próprio + 1 comunitário | Pipeline estável | Reuso do processo, upstream OCI suportado |
| **P0-H** | Testes de falha, segurança e recuperação | Fluxo completo | Definition of Done de agentes e loja atendidos |

**Ordem recomendada:** construir/publicar as imagens e o catálogo **antes de concluir** o MCP Manager; os primeiros testes podem usar Docker CLI e cliente MCP de referência. Porém, a experiência first-class **não está concluída** até os dois agentes implementarem a instalação segura e manterem o estado dos MCPs.

### 17.1. Principais artefatos que precisam existir no fim de P0

```text
percival/                                  # imagem oficial, Dockerfile, CI
positronic/                                # imagem oficial, Dockerfile, CI
pblabs-iac/                                # Compose, bootstrap, OpenTofu, scripts
mcp-server-template/                       # template interoperável
mcp-<primeiro>/                            # primeiro MCP oficial
mcp-<segundo>/                             # segundo MCP oficial
pblabs-mcp-index/                          # fichas e manifests curados
pblabs-iac/docs/agent-runtime-contract.md
pblabs-iac/docs/release-runbook.md
pblabs-iac/docs/deployment-runbook.md
pblabs-mcp-index/schemas/pblabs-mcp-app.schema.json
```

### 17.2. Indicadores de validação

- Tempo de **instalação limpa** de cada agente em Linux suportado.
- Percentual de releases com **digest registrado e pull anônimo validado**.
- Sucesso dos testes MCP (`initialize`, `tools/list`, tools de demonstração).
- Tempo e confiabilidade para **instalar um MCP pela interface nativa**.
- Cobertura dos testes de rollback e restauração.
- Falhas por incompatibilidade de arquitetura, imagens/versões e HTTP `429`.
- Reprodutibilidade do segundo MCP sem código de distribuição sob medida.

---

## 18. Decisões ainda pendentes antes de transformar os templates em código final

| Questão | Direção de implementação |
|---|---|
| Nome real GitHub/Docker Hub | Confirmar namespace; não publicar `io.github.*`/imagens sob identidade presumida |
| Entrypoints de Percival/Positronic | Levantar upstreams e adequações reais; definir contrato por produto |
| Processos TUI vs. serviço Positronic | Documentar modos, sessão e `compose` de cada modo |
| Paths persistentes | Conciliar layouts internos dos produtos e `/srv/pblabs` |
| Bootstrap Docker no host | Idempotência, privilégios, rollback e verificação de release |
| Health dos agentes | Implementar/validar probes reais, não endpoints fictícios |
| MCP `stdio` em container | Implementar/validar bridge de IO e supervisor de sessões |
| Docker privilege boundary | Projetar executor autenticado e restrito; revisar threat model |
| Schema PBLabs v0.1 | Estabilizar apenas campos que os managers conseguem interpretar |
| Endereço estável do catálogo | GitHub Pages opcional/recomendado; URL somente após deploy real |
| Assinatura/provenance | Escolher mecanismo quando CI/runtime estiverem preparados; digest mínimo |
| `linux/arm64` | Publicar após CI e smoke test por arquitetura |
| Políticas de updates | Controladas separadamente para core e MCPs; SemVer/permissions review |

**Não bloqueadores para P0:** catálogo oficial da Docker, MCP Registry oficial, backend de marketplace, login PBLabs, Cloud Run/Firestore comercial, rotas de cobrança, multi-registry mirror e UI web sofisticada.

---

## 19. Referências e autoridade das decisões

### 19.1. Documentos internos usados como base

1. `PBLabs_MCP_Distribution_Services_Strategy_v2.0.md` — definição vigente de Docker Hub, índice GitHub, curadoria, canais e responsabilidade do Native MCP Manager.
2. `iac-docker-first-strategy_v2.0_dockerhub.md` — bootstrap, OpenTofu, Docker Compose, separação de lifecycle, locks, releases, rollback e segurança.
3. `stack_v0.3_dockerhub.md` — contratos de produto (Percival single-user / Positronic multiusuário), estrutura de ambiente, dados e isolamento.

**Precedência:** em caso de conflito, a decisão aprovada em **19/10/2026** de Docker Hub como registry principal público, GitHub como índice e **MCP Manager nativo como único responsável pelos MCPs que controla** prevalece sobre documentos históricos que sugeriam GHCR/Cloudflare Pages obrigatórios ou WUD como gerente de MCPs.

### 19.2. Documentação técnica externa (consultas de referência)

- Docker Build + GitHub Actions: https://docs.docker.com/build/ci/github-actions/
- Docker Build multi-platform: https://docs.docker.com/build/ci/github-actions/multi-platform/
- Docker Hub — repositórios: https://docs.docker.com/docker-hub/repos/
- Docker Hub — pulls e limites: https://docs.docker.com/docker-hub/usage/pulls/
- Docker Hub — tokens: https://docs.docker.com/security/access-tokens/
- MCP Registry — `server.json`: https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/server-json/generic-server-json.md
- MCP Registry — tipos OCI: https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/package-types.mdx
- GitHub Pages — custom workflows: https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages

As referências externas descrevem funcionalidades de terceiros; schemas PBLabs, exemplos de CI, runtime broker, estrutura de diretórios e nomes de imagens deste guia são **propostas internas** até implementação/teste real.

---

## 20. Síntese executiva

**Agentes:** Percival e Positronic tornam-se produtos Docker oficiais e independentes, publicados via GitHub Actions no Docker Hub e implantados por `install.sh`/Docker Compose em Linux. O core é responsabilidade da infraestrutura, com volumes persistentes e digests verificados; o próprio agente não assume controle irrestrito de seu container nem do daemon Docker.

**Servidores MCP:** a PBLabs publica MCPs próprios no Docker Hub e mantém no GitHub uma biblioteca pública de fichas e manifests, incluindo imagens comunitárias curadas em seus registries originais. Os MCP Managers nativos de ambos os agentes implementam a experiência da loja — descobrir, revisar, instalar, configurar, executar, atualizar e remover — por meio de uma fronteira confiável de Docker, preservando compatibilidade e estado.

> **North Star:** **GitHub cria e descreve; GitHub Actions verifica e publica; Docker Hub distribui; Docker Compose executa o agente; o Native MCP Manager executa os aplicativos MCP; a VPS preserva dados, autorizações e estado.**
