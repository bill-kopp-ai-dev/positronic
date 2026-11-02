# ADR 0012 — Global Agent skeleton (`@positronic/global-agent`)

- **Status:** Accepted (F1)
- **Date:** 2026-09-18
- **Phase:** F1.6
- **Deciders:** operador + agente
- **Companions:** ADR 0003 (server mode), ADR 0005 (project organization), ADR 0007 (projects registry), ADR 0009 (goals)

## Context

O agente do alternative-positronic precisa manter identidade e conhecimento
operacional entre projetos sem exigir que cada sessão reconstrua manualmente o
estado global. ADR 0005 já reserva `identity/SOUL.md` e `identity/USER.md`, e
o registry F1.1 fornece a visão dos project capsules. O contexto precisa ser
reavaliado em cada turno para refletir edits de identidade e mudanças no
filesystem, sem introduzir um daemon próprio.

## Decision

`@positronic/global-agent` vive em
`source/opencode/packages/positronic-global-agent/` e expõe um Effect service
com `context()`.

Em toda chamada, o serviço lê:

```text
$POSITRONIC_HOME/identity/SOUL.md
$POSITRONIC_HOME/identity/USER.md
$POSITRONIC_PROJECTS/Projects/*/.positronic/project.json
```

O resultado foi desenhado para injeção no system context do OpenCode em toda
provider turn. Ele contém os arquivos de identidade, metadata compacto para
todos os projetos descobertos e, quando exatamente um projeto está aberto, o
`PROJECT.md` do capsule ativo. Sem um projeto único, o contexto declara `none`
ou `ambiguous` e não injeta instruções de projeto.

Os arquivos ausentes de identidade são representados como `not configured`; eles
não bloqueiam uma conversa nova. Erros de leitura de identidade ou discovery
também não interrompem o prompt, preservando a disponibilidade do agente.

SOUL.md e USER.md são relidos a cada chamada de `context()`. O watch,
versionamento e surface de edição autenticada permanecem para F2. Não há daemon
novo: o service está no `AppLayer` legado; sua ligação ao system context V2 de
`opencode serve` é pendência de F1.8.

O slash `/agent` e os slash globais foram planejados como superfícies do
contexto. Os templates F1 existem, mas dependem das actions V2 que F1.8 ainda
precisa registrar; o package não disponibiliza um slash funcional por si só.

## Implementation status

- O package, o builder `context()`, leitura tolerante de SOUL.md/USER.md e a
  seleção do único projeto aberto estão implementados.
- O contexto limita SOUL.md e USER.md a 6000 caracteres cada, `PROJECT.md` a
  8000 caracteres e o catálogo a 100 projetos; todos esses conteúdos são
  escapados como dados no envelope XML.
- O runtime V2 ainda não registra esse builder como context source. Portanto,
  nenhuma conversa servida por `opencode serve` recebe esse contexto até F1.8.

## Consequences

- Após F1.8, toda conversa receberá identidade global e visão multi-projeto atualizadas.
- Quando F1.8 ligar o builder, `PROJECT.md` só entrará quando não houver
  ambiguidade de projeto ativo.
- Alterar SOUL.md, USER.md ou um capsule já muda a próxima chamada de
  `context()`; após F1.8, a mudança terá efeito no próximo provider turn.
- Contexto cresce linearmente com a quantidade de projetos; F1 limita cada item
  à metadata essencial e deixa agregações/índices para fases posteriores.

## Alternatives Considered

- Carregar identidade apenas na inicialização: rejeitado, pois edits exigiriam
  restart e violariam o requisito de toda conversa.
- Armazenar identity em SQLite: rejeitado; Markdown é deliberadamente legível e
  editável pelo operador.
- Criar `positronicd`: rejeitado por ADR 0003; `opencode serve` é o processo
  central.

## References

- [GateClaw](https://github.com/ai-joe-git/GateClaw) — inspiração para SOUL.md
- ADR 0005 — layout de identity e capsules
