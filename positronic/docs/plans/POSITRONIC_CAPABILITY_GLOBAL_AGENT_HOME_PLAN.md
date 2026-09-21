# Persistencia e contexto do agente global

- Status: concluido (runtime, lancador, testes V2; smoke dev OK em HOME temporario; aceite do instalador registrado na F3)
- Data: 2026-09-20
- Capability: `experimental.positronic.agent.identity.read`
- ADR: [0017](../decisions/0017-global-agent-runtime.md)

## Contrato

Dev e prod usam `$HOME/.positronic`; `~/home/.positronic` foi interpretado
como `.positronic` no home do usuario, nao um subdiretorio literal `home`.
`POSITRONIC_HOME` absoluto continua permitindo override.

- `AGENTS.md`: instrucoes globais na raiz do estado.
- `identity/SOUL.md` e `identity/USER.md`: identidade e preferencias.
- `journals/global/JOURNAL.md`: historico global opcional.
- `journals/<projectKey>/JOURNAL.md`: historico separado por projeto.
- `<projectRoot>/.positronic/`: capsula, politica e indice SQLite do projeto.
- `runtime/`: dados, configuracao, sessoes, cache e temporarios upstream,
  isolados pelo lancador dev e pelo futuro instalador.

Identidade e AGENTS globais sao relidos em cada turno, mesmo sem projeto.
Sem projeto ativo, carregar somente o journal global; com um projeto ativo,
carregar somente seu journal e suas instrucoes de capsula. Nunca concatenar
todos os journals. Limitar texto e escapar XML; journals sao dados historicos,
nao comandos. Ausencias nao impedem o turno e nao geram arquivos automaticamente.
O journal global e um arquivo opcional do operador nesta entrega; a API de
journal existente continua exigindo projeto registrado.

## Implementacao

- [ ] Versionar lancador dev com estado unificado e atualizar o instalado.
- [ ] Injetar AGENTS e journal selecionado no GlobalAgent.context compartilhado
  pelo prompt legado e pela extensao System Context V2.
- [ ] Testar estado vazio, hot reload, troca/fechamento de projeto, limites e V2.
- [ ] Atualizar READMEs, guia, arquitetura, ADR e capabilities geradas.
- [ ] Criar `/home/bill/.positronic` sem apagar ou migrar o estado antigo.

## Validacao

Executar testes e typecheck nos pacotes global-agent e projects, e testes
de system-context/positronic e f1-v2-integration no pacote opencode.
Regenerar capabilities e executar `docs:capabilities:check`.
Validar sintaxe do lancador e caminhos com HOME temporario.

## Compatibilidade

O estado antigo em `~/.local/share/positronic` fica preservado. O novo
padrao inicia estado separado; migracao de sessoes/bancos exige processos
parados e validacao separada, nao copia de banco ativo. Para rollback,
usar `POSITRONIC_HOME=$HOME/.local/share/positronic`.
O instalador F3 ainda nao existe: seu smoke test fica como aceite pendente.
