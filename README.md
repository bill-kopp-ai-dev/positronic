# alternative-positronic

> Linux é o sistema operacional técnico. alternative-positronic é o ambiente
> operacional cognitivo: um fork `<positronic>` baseado em `anomalyco/opencode` para um agente persistente,
> permissivo e multi-projeto.

O projeto estende a base upstream com a identidade `<positronic>`, projetos, journal, goals,
schedules, MCPs Docker-first, Skills Workshop, memória declarativa, Dream
System e rotas TUI Positronic. A implementação de F1 e F2 está concluída; o
projeto está no ciclo interativo de validação e ajustes pré-F3. F3 permanece
planejada para distribuição e operação pública.

Este repositório contém duas camadas:

- **`positronic/`**: documentação, ADRs, planos, scripts e configuração da
  camada Positronic.
- **`source/opencode/`**: submódulo do fork tracking de `anomalyco/opencode`.
  Os 11 pacotes `@positronic/*`, CLI, servidor e TUI vivem aqui.

## Estágio Atual: Validação Pré-F3

Estamos validando em uso interativo as superfícies entregues em F1/F2 antes de
iniciar F3. O ciclo é: reproduzir um cenário, registrar a evidência, aplicar
um ajuste pequeno, validar o pacote afetado e repetir o teste manual.

O roteiro de instalação em uma máquina de testes, as expectativas por feature
e o ciclo após alterações estão em [`TEST-GUIDE.md`](./TEST-GUIDE.md). Ele
cobre Projects, Journal, Goal, Schedule, MCP Docker, Skill Workshop, Memory
Explorer e Global Agent.

F3 não deve ser iniciada até que os achados relevantes dessa rodada estejam
resolvidos ou registrados como limitações aceitas.

## Quickstart

Estado global do agente em `$HOME/.positronic` no dev e em prod, com override
por `POSITRONIC_HOME`. O lancador dev isola sessoes/configuracoes upstream
em `runtime/` nessa raiz. AGENTS, SOUL e USER globais sao carregados mesmo
sem projeto; journals e capsulas mantem separacao por projeto. Detalhes e
compatibilidade com o estado antigo no [guia](./TEST-GUIDE.md#persistencia-global-e-por-projeto).

```bash
git clone git@github.com:bill-kopp-ai-dev/alternative-positronic.git
cd alternative-positronic
git submodule update --init --recursive

./positronic/scripts/positronic-setup-fork.sh
cd source/opencode
bun install
bun --cwd packages/opencode typecheck

# Para instalar o lançador de desenvolvimento `positronic`, com estado isolado,
# siga TEST-GUIDE.md. Não use um alias para um `opencode` global durante a
# validação do checkout.

bun packages/opencode/src/index.ts projects list
bun packages/opencode/src/index.ts journal append <project> -b "ship it"
bun packages/opencode/src/index.ts goal status --session <session-id>
bun packages/opencode/src/index.ts schedule list
bun packages/opencode/src/index.ts mcp-docker registry
bun packages/opencode/src/index.ts skill-workshop list
bun packages/opencode/src/index.ts dream status
bun packages/opencode/src/index.ts token list
```

Sem subcomando, o lançador `positronic` abre a TUI. As rotas Positronic são
`/projects`, `/journal`, `/goal`, `/schedule`, `/mcp`, `/skill-workshop`, `/memory`
e `/agent`.

Projetos novos sao criados em `$HOME/Projects/<nome>` por padrao, tanto no
dev quanto no runtime usado pela futura distribuicao. `POSITRONIC_PROJECTS`
opcional substitui o **pai** de `Projects/`; nao e necessario configura-lo
para usar `~/Projects`. Pastas existentes nao sao sobrescritas por `create`.

## F2 Atual

| Área            | Implementação                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| MCP Docker      | `@positronic/mcp-docker`: registry com imagens por digest, ativação por projeto e broker único do Docker CLI.             |
| Skills Workshop | `@positronic/skill-workshop`: staging por agente, aprovação/rejeição atômica e discovery apenas de skills aprovadas.      |
| Memória         | `@positronic/memory-graphify`: Graphify JSON por contexto, isolamento global/projeto/sessão e fallback SQLite FTS5.       |
| Dream           | Consolida sessões antigas em memória, gera sinais staged para o Workshop e mantém status durável.                         |
| Memory Explorer | `@positronic/memory-explorer`: grafo, lista, timeline, busca, vizinhos e prompt explícito para discutir um nó.            |
| Global Agent    | Identidade SOUL/USER por turno, snapshots de SOUL, bearer tokens com hash, rate limit e auditoria metadata-only.          |
| Daemon e TUI    | `opencode serve` continua a autoridade única; rotas HTTP experimentais e painéis TUI compartilham os serviços Positronic. |

## Limitações Conhecidas

- Alterar a ativação MCP ou aprovar uma skill enquanto uma instância já está
  aberta exige recarregar a instância para renovar caches de MCP/skills.
- O `Memory Explorer` na TUI lê o armazenamento local do cliente; não é uma
  visualização remota do servidor conectado.
- A proposta genérica de skills é um contrato de serviço; a superfície CLI
  atual cobre revisão, aprovação e rejeição. O Dream System é o proponente de
  produção integrado.
- Referências de segredo e perfis em manifests MCP são rejeitados até existir
  um resolvedor de segredos explícito.

## Estrutura

```text
alternative-positronic/
├── README.md
├── TEST-GUIDE.md                   # instalação e ciclo de validação pré-F3
├── source/opencode/                 # submódulo: fork tracking + runtime
│   ├── packages/positronic-*/       # 11 pacotes Positronic
│   ├── packages/opencode/           # CLI, servidor V2 e Dream System
│   └── packages/tui/                # rotas TUI Positronic
└── positronic/                      # documentação e automação do fork
    ├── AGENTS.md
    ├── README.md
    ├── docs/
    │   ├── ARCHITECTURE.md
    │   ├── capabilities/
    │   ├── decisions/               # ADRs 0001-0017
    │   └── plans/
    └── scripts/
```

## Leitura

1. [`positronic/AGENTS.md`](./positronic/AGENTS.md)
2. [`TEST-GUIDE.md`](./TEST-GUIDE.md)
3. [`positronic/docs/ARCHITECTURE.md`](./positronic/docs/ARCHITECTURE.md)
4. [`positronic/docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md`](./positronic/docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md)
5. [`positronic/docs/decisions/README.md`](./positronic/docs/decisions/README.md)

## Licença

MIT. Ver [`LICENSE`](./LICENSE).
