# Operação Memory + Dream

Implementação e evidências: [relatório de 2026-10-12](reports/POSITRONIC_MEMORY_DREAM_EXECUTION_2026-10-12.md).
Contratos gerados: [Memory](capabilities/memory.md), [Dream](capabilities/dream.md).

## Configuração

A autoridade é o `opencode.json` global do servidor/HOME. Config de projeto não
troca backend ou limites. Alterações requerem restart. Exemplo de ativação de
recall com limites explícitos:

```json
{
  "experimental": {
    "positronic": {
      "memory": {
        "backend": "graphify",
        "graphify_max_contexts": 16,
        "dream_interval_hours": 6,
        "dream": {
          "enabled": true,
          "min_session_age_minutes": 60,
          "max_sessions_per_run": 20,
          "analysis_timeout_ms": 120000,
          "max_run_duration_ms": 300000,
          "max_input_chars": 12000,
          "max_output_tokens": 1024,
          "history_limit": 100
        },
        "recall": {
          "enabled": true,
          "max_nodes": 8,
          "max_chars": 6000,
          "timeout_ms": 250
        }
      }
    }
  }
}
```

Recall vem desligado. Dream mantém o loop habilitado por default nas instâncias
com cápsula registrada. `memory status` e `/dream` mostram backend, diagnóstico,
orçamento e estado. Config inválida bloqueia storage; não há failover silencioso.
SQLite é uma escolha explícita (`backend: "sqlite"`), com
`fallback_sqlite_path` opcional relativo ao POSITRONIC_HOME. Trocar backend não
migra dados. `graphify_endpoint` legado é aceito, sem efeito no CRUD JSON local.
`GRAPHIFY_MAX_CONTEXTS` permanece como fallback de configuração do limite de
contextos; configuração explícita prevalece e valores inválidos geram diagnóstico.

## CLI e identidade

Dentro da cápsula registrada:

```bash
positronic memory status
positronic memory upsert deploy-checklist --file checklist.txt --if-absent
positronic memory query --text 'ação deploy'
positronic memory get deploy-checklist
positronic memory upsert deploy-checklist --file revised.txt --expected-revision REVISION
positronic memory traverse deploy-checklist
positronic memory delete deploy-checklist --expected-revision REVISION --confirm-id deploy-checklist
positronic dream run --idempotency-key reviewed-run
positronic dream status
positronic dream runs
positronic dream suggestions
```

`revision` é opaca; copie a retornada pelo servidor. Mesmo ID em outro projeto ou
sessão é outro nó. Use `--scope global`, ou `--scope session --session SESSION_ID`,
e `--project-key KEY` para contexto explícito. Mutações globais exigem
`--i-understand-this-is-global`. `--metadata-file` recebe objeto JSON de strings;
`--edges-file` recebe relações locais cujo sourceID corresponde ao nó.

Busca é lexical literal com normalização de acentos, todos os termos e ordem
updatedAt descendente/ID ascendente. Não há sintaxe FTS pública diferente em SQLite.
Cursores vinculam contexto, filtros e snapshot: uma alteração pode exigir reabrir
a primeira página. Exclusão remove relações incidentes e invalida suas revisões.

HTTP está sob `/experimental/positronic/memory/*` e `/dream/*`, com autenticação
upstream, política contextual e erros 400/403/404/409/503. Criação exige ifAbsent;
edição/exclusão exigem revisão. Um 202 do Dream já possui reserva persistida;
reuse a mesma idempotencyKey e parâmetros se perder a resposta. Histórico lista
metadados de até 100 runs; detalhe de run contém o ledger.

## TUI, sugestões e proteção humana

`/memory` e `/dream` abrem o mesmo workspace. `1/2/3` alternam Memórias, Dream e
Sugestões; Tab troca foco; j/k selecionam ou rolam detalhe; Enter recentraliza;
Backspace volta ao centro anterior; n pagina; v alterna graph/list/timeline;
/ busca; f filtra; s muda scope; c/e/d criam/editam/excluem; u restaura uma
supressão; R atualiza. `?` abre ajuda e Esc cancela o diálogo antes de sair.

O grafo usa no máximo 15 nós/20 relações. Em terminal estreito a lista/detalhe
conserva as operações. Arestas extras, ciclos e self-loops aparecem no detalhe.
A TUI usa dados e projectKey do servidor, inclusive com HOME do cliente diferente.
Edição com 409 conserva o rascunho e exige nova revisão antes de gravar.

Sugestão global exige preview de todas as fontes autorizadas, revisões atuais,
conteúdo editado/revisado e confirmação global. Rejeição persiste. Uma fonte
alterada gera conflito; outra consolidação pode produzir preview atualizado.
Aceitar copia conteúdo para ID global determinístico e não aprova skills.

Excluir observação Dream cria supressão contextual. `memory suppressions` lista
as revisões; `memory restore ID --expected-revision REVISION --confirm-id ID`
remove uma supressão individual. Restaurar permite futuras escritas elegíveis;
não implica recriação imediata de uma revisão já consolidada. Edições humanas
continuam protegidas contra retry/force.

## Custo, recuperação e limites

Dream usa modelo pequeno dedicado, sem tools, retries de provider desativados,
idade/lote/deadlines e limites de input/output. Transcripts são referência não
confiável; a redação de credenciais é best-effort. O provider configurado recebe
os trechos escolhidos. O dialog de execução mostra o orçamento antes de confirmar.
Uso reportado inclui modelo/tokens/estimativa de custo quando o provider os envia;
`unmeteredAnalyses` informa análises sem accounting completo, inclusive interrupções.

Force ignora idade e o marcador conservador de legado sem revisão; preserva a
proteção de sessão ativa, revisão humana e supressão. Planos/análises duráveis
já existentes são reutilizados, sem repetir efeitos ou chamadas desnecessárias.
No CLI, use `dream run --force --acknowledge-force` para confirmar o orçamento.

Leitura v1 é mantida. Graphify cria `.v1.bak` antes da primeira mutação;
SQLite preserva um backup antes de adicionar a coluna de revisão, mantendo
revisões determinísticas dos nós não alterados. Dream preserva arquivos e
counts v1 como legado não verificado. Corrupção mantém o original e gera erro.
Checkout de versão antiga não é rollback garantido de schema.

Locks só são recuperados automaticamente quando hostname coincide e PID é
comprovadamente inexistente. Idade do arquivo não prova abandono. Proprietário
remoto/desconhecido permanece bloqueado para investigação e reparo do operador;
não remover um lock pelo timestamp. O helper comum cobre Memory, Dream e Workshop.

Se storage foi aplicado mas audit falhou, a resposta informa `auditFailed` ou o
run aparece partial. Inspecione a revisão/estado antes de repetir. Audit contém
metadados de operação/contexto, sem conteúdo ou transcripts. A política permissiva
não impede agente com shell de executar caminhos CLI de operador.

Elegibilidade é inspecionada em páginas, com watermark e lote bounded; o status
mostra a inspeção do último lote e não promete contagem exata de toda a fila.
Neste fechamento a seleção exige directory da cápsula/instância atual;
subdiretórios abertos como instâncias separadas não são agregados automaticamente.
JSON pode ler o grafo inteiro internamente; saída de recall/grafo permanece limitada.
Ledgers/checkpoints são preservados; history_limit limita runs terminalizados,
sem compactação destrutiva dos ledgers. Portabilidade/doctor/retention continuam F3.
