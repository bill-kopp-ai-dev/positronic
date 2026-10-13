# Plano — issue 0010: criação de grafo sem sessões

Data: 2026-10-13. Status: concluído no checkout.

Issue: [0010](../issues/0010-memory-create-requires-sessions-blocks-empty-graphs.md).

## Contrato

`create` sem fontes elegíveis publica uma geração vazia, com revisão nova,
`success/published` e zero lotes/chamadas de análise. O status avança de
`absent` para `published`. O grafo pode receber fontes em updates posteriores.
`update` vazio retorna `no-op`; `update` sem grafo retorna conflito;
`recreate` vazio mantém o grafo existente e retorna `no-sources`.

## Execução

- [x] Atualizar ADR 0021 e contrato do Navigator antes de alterar o runtime.
- [x] Permitir que create vazio alcance a publicação comum, materializando os
  artifacts dos adapters Graphify/SQLite, que inicializam sob demanda.
- [x] Preservar lock, CAS, intenção durável `publishing`, auditoria e recovery.
- [x] Cobrir criação vazia nos dois backends, replay, restart, update posterior
  com fontes e falhas antes/depois da troca do manifesto.
- [x] Atualizar expectativas HTTP/CLI e verificar status/consulta vazia.
- [x] Cobrir na TUI a transição de grafo ausente para publicado vazio após `c`.
- [x] Rodar suites focadas, HTTP nos dois backends e typecheck dos packages
  opencode e tui; revisar diff e registrar resultados na issue.

## Limites

Sem mudança de schema, nova dependência ou atribuição de sessões de outros
projetos. A correção inicializa o grafo; a população continua usando a
elegibilidade contextual existente. Deploy e publicação Git não fazem parte
deste plano.

## Evidências

75 testes passaram: operações (34), HTTP Graphify (14), HTTP SQLite (14),
CLI (2) e TUI (11). Typechecks dos packages opencode/tui e diff checks passaram.
Comandos e detalhes estão na seção "Resolução" da issue.
