# Projeção pública MCP e snapshots privados — P2.1

Desenho de conformidade de 2026-10-19 para C08/C09, conforme
[ADR 0004-ter](./decisions/0004-ter-mcp-local-broker.md). Implementação e
regressão obrigatórias antes de F3.0.1; nenhum perfil real foi lido.

## Fronteira a corrigir

`positronic-mcp-docker/src/managed.ts` retorna `ServerConfig` completo em
`TransitionPreview.sourceProfiles/destinationProfiles`. O schema público
`McpTransitionPreview` em `opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
o serializa; `ServerConfig.env` admite segredos inline. Avisos de mounts
também interpolam paths. Redação apenas no componente TUI seria insuficiente.

Separar o plano privado calculado pelo service da projeção pública por
allowlist explícita. A API de prévia consumida por CLI/HTTP/SDK/TUI recebe
somente a projeção. O cálculo/commit interno conserva perfis completos.

| Dado | Projeção pública da prévia | Cálculo privado / snapshot |
|---|---|---|
| Escopo, projetos, revisões, disponibilidade | Metadados validados necessários à confirmação | Valores completos |
| `env` | Omitir valores; admitir somente nomes validados/quantidade, se necessários | Preservar valores completos |
| Mounts | Quantidade e indicação ro/rw; decisões reuse/omit por destino | Paths e conteúdo da configuração completos |
| Textos livres/configuração futura | Omitir por default; mensagens públicas de códigos controlados | Dados necessários ao commit/recovery |
| Diferenças | Booleans network/tools/mounts/env calculados privadamente | Comparação de valores originais |
| Token da prévia | Token opaco existente, sem dados serializados | Fingerprint sobre entradas privadas completas |

Não substituir valores privados por `***` e reaproveitar esse objeto para
apply. A proposta pública não transporta credenciais; o servidor recalcula
o plano usando dados privados e revalida o token sob lock, como hoje.
O fingerprint deve continuar cobrindo proposta normalizada, inventário,
revisões/perfis completos, conteúdos dos destinos, pais canônicos e imagem.
Mudança apenas em um segredo deve invalidar prévia antiga, mesmo quando a
projeção pública é igual. Preservar confirmação tipada, idempotência,
mount decisions e barreira `preparing` contra publicação/invocação.

O schema HTTP deixa de usar `ServerConfig` para essas projeções. Atualizar
CLI e os clientes gerados pelo gerador apropriado, além de SDK/TUI e seus
consumidores; não editar arquivos gerados manualmente. Revisar serialização
de erros, warnings, debug e transcripts para que não retornem o plano privado.
O editor administrativo de configuração tem contrato/autoridade próprios;
este desenho não transforma a prévia em endpoint de edição.

## Snapshots e recuperação

Snapshots de transição/delete em `mcp/backups/` contêm cópias de perfis;
podem conter credenciais inline. Mantê-los privados (dirs 0700, arquivos
0600, ownership do processo), sem servir/download público ou anexar corpos
a logs/relatórios. Tratar cópias incompletas e links como erro seguro.
Não remover `env` do backup: isso quebraria recuperação e vinculação CAS.
O resultado público pode identificar a operação/backup, sem conteúdo privado.

Snapshots não incluem bytes de mounts, imagens nem credenciais externas
referenciadas. Uma cópia fiel de config não garante que esses recursos
estejam disponíveis no restore. Retenção continua sem limpeza automática;
backup integral/rotina de operação é F4.F5.

## Critérios de regressão

- Fixtures sintéticas com sentinelas distintas em env, paths e textos:
  nenhuma sentinela em JSON público, CLI, TUI, warnings ou erros.
- Mesma projeção e segredo privado alterado: apply antigo recusa conflito;
  prévia nova aplica com o valor privado correto, sem mascaradores gravados.
- Ampliar escopo mantém confirmação e mounts explícitos; concorrência,
  idempotência, cancelamento e recovery continuam exercitados.
- Snapshot permanece fiel e privado; restore revalida revisões/imagem/
  projetos e recupera exatamente os dados privados anteriores.
- HTTP e schemas/clientes/TUI concordam sobre a projeção; bypass direto ao
  service público não expõe `ServerConfig` por serialização acidental.
