# Issue 0031 — plano de remediação: publicação de código pelo agente OCI

| Campo | Valor |
| --- | --- |
| Issue | [0031 — agente OCI não consegue publicar código em repositório remoto](../issues/0031-agent-cannot-publish-to-remote-vcs.md) |
| Status | **rascunho** — desenho proposto, aguardando decisão de caminho |
| Owner e decisor | Bill Kopp |
| Criado em | 2026-11-06 |
| Capacidade envolvida | `experimental.positronic.agent.*` — [documento de capability](../capabilities/agent.md) (gerado; não editar) |
| ADR vigente | [0054 — executor MCP do OCI](../decisions/0054-oci-mcp-executor.md) |

## 1. Contexto e motivação

O agente OCI entrega código, constrói e promove imagens pelo gestor, mas não
publica o código. O bloqueio é de canal, não de repositório: faltam no
container o cliente de transporte (`ssh`) e o material de credencial, e
`openssh-client` não tem candidato de instalação nos sources do container.
A medição por camada e o estado do bloqueio estão na issue 0031.

A consequência é estrutural: **a perna final da entrega é sempre manual**. O
agente produz commits corretos e informa que estão prontos; o operador
precisa executar o push a partir de outro contexto. Além do esforço
repetitivo, ficam duas consequências que o sistema não enxerga: o estado
remoto não entra na trilha de auditoria do gestor, e nada sinaliza a
defasagem entre o repositório local e o remoto.

Este plano existe para transformar o problema em uma decisão de desenho com
aceite verificável. O agente já demonstrou capacidade de executar operações
de manutenção com privilégio no host por uma ponte tipada, sem shell e sem
argv livre — o mesmo padrão é a base natural da correção.

## 2. Estado atual

| Elemento | Onde | Observação |
| --- | --- | --- |
| Runtime do agente | [ADR 0017](../decisions/0017-global-agent-runtime.md), [docker-runtime.md](../docker-runtime.md) | Container sem credenciais e sem cliente de transporte, por desenho |
| Ponte de manutenção | [packages/positronic-mcp-docker/src/maintenance.ts](../../../packages/positronic-mcp-docker/src/maintenance.ts) | Operações tipadas `submit`/`status`/`cancel`/`authorize`/`remove`; receita fixa por projeto; recibo com fases |
| Executor host | [packages/positronic-mcp-docker/src/executor.ts](../../../packages/positronic-mcp-docker/src/executor.ts) | Socket autenticado; operações `acquire`/`close`/`observe`/`image`/`pull` e despacho de manutenção. **Não expõe shell nem git** |
| Policy de manutenção | `Policy = { stateDirectory, recipes[] }` | Arquivo no host, fora do HOME do agente, com permissão restrita; `onExcessProperty: "error"` |
| Receita | `Recipe = { project, id, serverId, hostRoot, agentRoot, dockerfile, platform, buildArgs, … }` | `hostRoot` ancora o que o host pode tocar; `rejectSeverities` define o gate de scan |
| Autorização local de imagem | [local-image-authorization.ts](../../../packages/positronic-mcp-docker/src/local-image-authorization.ts) | Revisão de autorização e image IDs liberados |
| Superfície de CLI | [packages/opencode/src/cli/cmd/positronic-mcp-docker.ts](../../../packages/opencode/src/cli/cmd/positronic-mcp-docker.ts) | `mcp maintenance <action> [job]`; `mcp server …` |
| Auditoria | `~/.positronic/logs/audit.jsonl` | Registra o ciclo de imagem; **não** registra publicação, porque o push não passa pelo gestor |
| Precedente de falha por entrada reservada | [0029](../issues/0029-mcp-metadata-version-flag-corrupts-the-registry.md) | Lição aplicável: toda escrita no estado gerenciado precisa de validação de tipo antes do write |

## 3. Escopo

**Entra:**

- Operação de publicação no host, com credencial do host e sem material de
  credencial no container.
- Allowlist por projeto, repositório e branch na policy do host.
- Recibo imutável e ligação entre commit local e ref remota.
- Detecção de defasagem entre repositórios locais e remotos.
- Revisão explícita da fronteira na ADR 0054.

**Fica fora:**

- Publicação de artefatos de release, tags, registries de pacote e releases
  do GitHub — escopo próprio, por analogia com o plano de distribuição
  adiada.
- Reescrita de histórico, `force` de qualquer tipo e alteração de branch
  protegida.
- Qualquer operação de escrita remota que não seja "publicar commits já
  existentes em um repositório allowlisted".
- Provisionamento de credencial no host: este plano **consome** o material de
  credencial existente no host, não o cria.

## 4. Mudanças propostas

Cada item referencia a issue 0031 e um critério da seção 8.

| ID | Mudança | Onde | Critério |
| --- | --- | --- | --- |
| D1 | **Decidir o caminho** entre executor de push no host (recomendado), credencial efêmera via broker, chave montada no container ou status quo. A decisão fixa o desenho do resto | issue 0031 | C1 |
| D2 | **Estender a policy do host** com uma seção `publishes`, no mesmo arquivo de policy e sob as mesmas restrições de permissão e localização — repositório, remote, branches permitidas, e o `hostRoot` que ancora o caminho do repositório | `maintenance.ts` → novo `Policy.publishes` | C3 |
| D3 | **Implementar a operação tipada `publish` no executor host.** O pedido carrega apenas identificadores e a faixa de commits; nenhum executável, nenhum argv, nenhum caminho arbitrário. O host resolve o repositório pela policy, valida que a faixa é fast-forward e que a ref remota ainda é a esperada, e só então executa o push com a credencial do host | `executor.ts` + novo `publish.ts` | C2, C4, C6, C7 |
| D4 | **Recibo imutável.** Registrar repositório, remote, branch, ref antes e depois, lista de commits com hash e mensagem, ator e timestamp; gravado no `stateDirectory` do host e resumido na trilha de auditoria do gestor | `publish.ts` + `audit` | C5 |
| D5 | **Diagnóstico acionável.** Mapear as falhas para `policy-denied`, `non-fast-forward`, `credential-expired`, `unknown-repository`, `dirty-worktree`, com Orientação para o agente. Nenhuma mensagem pode conter material de credencial | `publish.ts` | C7 |
| D6 | **Superfície de CLI.** `positronic mcp vcs publish <project> <branch>` e `positronic mcp vcs status [job]`, com `--dry-run` que valida e informa o que faria, sem escrever. O comando `status` também lista, por repositório allowlisted, a defasagem entre `main` local e `origin/main` | `packages/opencode/src/cli/cmd/positronic-mcp-docker.ts` | C1, C8 |
| D7 | **Tabela de idempotência.** Uma faixa já publicada devolve o mesmo recibo, sem nova escrita na ref remota e sem erro | `publish.ts` | C9 |
| D8 | **Revisão de fronteira na ADR 0054.** Registrar que o executor host executa escrita remota em nome do agente, o que **não** pode fazer, e como a credencial do host permanece no host | `docs/decisions/0054-oci-mcp-executor.md` | C10 |
| D9 | **Registrar a capability.** Só depois de D3 existir: entrada `experimental.positronic.agent.vcs.publish` no registro de capabilities, com o gerador produzindo o documento. **Não editar `capabilities/agent.md` à mão** — é gerado por `bun scripts/generate-capabilities-docs.ts` | `packages/positronic-global-agent/src/service.ts` + gerador | C11 |

## 5. Plano de testes

**5.1 Unidade — pacote `positronic-mcp-docker`**

```sh
cd /home/bill/Projects/alternative-positronic
bun test packages/positronic-mcp-docker/test
```

Casos obrigatórios:

- policy com `publishes` desconhecido → `policy-denied`, sem estado alterado;
- repositório fora da allowlist → `policy-denied`;
- branch fora da allowlist → `policy-denied`;
- pedido carregando caminho absoluto, comando ou argv → recusado pelo schema;
- faixa não fast-forward → `non-fast-forward`, sem escrita;
- ref remota já movida → `non-fast-forward` por compare-and-swap, sem escrita;
- worktree sujo → `dirty-worktree`, sem escrita;
- faixa já publicada → recibo idêntico, sem escrita na ref;
- mensagem de erro não contém token, chave ou caminho de credencial.

**5.2 Integração — repositório bare local, sem escrita externa**

```sh
# no host, sobre um diretório temporário
git init --bare /tmp/publish-fixture.git
git -C /tmp/publish-fixture.git config receive.denyCurrentBranch ignore
# clonar, commitar, e publicar via a operação, com a policy apontando
# hostRoot para o clone e o remote para o bare local
```

Verificar: ref remota movida para o commit esperado; recibo escrito com antes
e depois; segunda publicação da mesma faixa é no-op; publicação de uma branch
não allowlisted é recusada.

**5.3 Cenário manual — repositório real**

1. O agente commita em `main` do projeto.
2. `positronic mcp vcs publish <project> main --dry-run` — deve descrever o
   que faria, sem escrever.
3. `positronic mcp vcs publish <project> main` — publicação efetiva.
4. `git ls-remote` confirma a ref nova; `positronic mcp vcs status` mostra
   defasagem zero.
5. `positronic mcp vcs status` em um repositório com commits locais não
   publicados mostra a defasagem — o detector do impacto 3.

**5.4 Regressões**

```sh
bun run docs:capabilities:check
bun run check:arch
```

## 6. Definition of Done

- C1 — O agente publica uma faixa de commits em repositório e branch
  allowlisted, sem ação do operador e sem publicação fora desses repositórios.
- C2 — O material de credencial nunca entra no container; a escrita remota é
  executada pelo host com o material do host.
- C3 — A operação é limitada por policy: allowlist de repositórios, branch
  explícita, `force` proibido, reescrita de histórico proibida e nenhum argv
  livre.
- C4 — O recibo é imutável e vincula a faixa publicada ao antes e depois da
  ref remota, com o ator e o timestamp.
- C5 — A trilha de auditoria liga o commit local à atualização da ref remota.
- C6 — A operação é idempotente: publicar a mesma faixa de novo não escreve
  nem falha.
- C7 — A falha produz diagnóstico acionável entre `policy-denied`,
  `non-fast-forward`, `credential-expired`, `unknown-repository` e
  `dirty-worktree`, e é recuperável pelo agente.
- C8 — `positronic mcp vcs status` expõe a defasagem entre repositórios
  locais e remotos.
- C9 — A operação é segura sob concorrência: comparação da ref esperada antes
  de escrever, com falha explícita quando ela já mudou.
- C10 — A ADR 0054 registra a nova operação e o que ela não pode fazer.
- C11 — A capability `experimental.positronic.agent.vcs.publish` existe no
  registro e o documento gerado está atualizado.

## 7. Rollback / plano B

A mudança é **aditiva**: um novo campo de policy, uma nova operação no
executor, uma nova sub-rotina de CLI. Remover o campo `publishes` da policy
desabilita a capacidade e devolve o sistema ao estado atual, sem migração de
estado e sem tocar no material de credencial do host.

| Situação | Procedimento |
| --- | --- |
| Publicação indevida | O recibo traz a ref anterior; o operador restaura com `git reset --hard <antes>` no repositório e publica de novo. A trilha de auditoria preserva o registro |
| Policy mal configurada | Remover a seção `publishes`; o executor volta a recusar toda publicação |
| Exceção no executor | Desabilitar a operação no executor; o restante do ciclo de manutenção de imagens segue funcionando, porque as operações são independentes |
| Caminho escolhido se mostrar-se inadequado | O plano B é o caminho 4 da issue 0031 — status quo com o operador publishing —, aceito sem custo de migração |

## 8. Status atual e histórico de mudanças

| Data | Mudança | Autor |
| --- | --- | --- |
| 2026-11-06 | Plano criado a partir da issue 0031, após o push bloqueado no container do agente. Decisão D1 pendente com Bill | agente `<positronic>` |

**Próximo passo:** D1 — Bill escolhe o caminho. A escolha fixa o desenho de
D2 a D5; D6 a D9 são consequence e permanecem válidos sob qualquer das
escolhas, com exceção de D9, que depende de D3 existir.
