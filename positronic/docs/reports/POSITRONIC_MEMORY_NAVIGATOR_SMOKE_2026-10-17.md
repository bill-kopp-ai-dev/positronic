# Tentativa R12 — avaliação da skill Memory Navigation — 2026-10-17

## Estado

**Não executada; bloqueada antes dos cenários de agente.** A tentativa não
produziu avaliação semântica, transcript nem evidência de carregamento efetivo
da skill. R12 e SW3.1 continuam abertos.

- Superproject observado: `be6a3fe931bea598187469e153a12e3f87a64d0a`.
- Submodule `source/opencode`: `1169a01e039ea007a7bd72496f33e3571b21e58c`.
- Skill prevista para avaliação: `share/templates/global-skills/memory-navigation-workflow/SKILL.md`,
  que deveria ser semeada somente na fixture temporária conforme o procedimento
  da etapa; a fixture não chegou a ser criada.
- Provider/modelo: nenhum; não houve chamada LLM.

## Problemas encontrados

1. **Provider LLM indisponível.** O ambiente não expôs variáveis de credencial
   de providers. `~/.local/share/opencode/auth.json` estava vazio (objeto sem
   entradas) e `~/.config/opencode/opencode.json` não declarava provider. Não
   foram encontrados executáveis locais `ollama`, `llama-server` ou `lmstudio`.
   A tentativa de listar portas locais foi negada pelo sandbox (`Cannot open
   netlink socket: Operation not permitted`), portanto esse caminho permanece
   não verificado. Como o launcher de desenvolvimento isola
   `XDG_CONFIG_HOME` em `$POSITRONIC_HOME/runtime/config`, a configuração da
   instalação do operador não seria herdada automaticamente pela fixture.
   **Próximo passo:** selecionar e disponibilizar um provider/modelo autorizado
   para a fixture; a recomendação é um modelo econômico com limite de gasto
   explícito.

2. **Launcher global impróprio para a avaliação.** A consulta inicial
   `/home/bill/.local/bin/positronic --help` resolveu para o launcher de
   desenvolvimento. Antes de mostrar ajuda, o script tentou executar o seed
   contra `~/.positronic` e falhou em
   `chmod ~/.positronic/global-skills/docker-desktop` com `Read-only file
   system`. O runtime não iniciou e nenhum cenário foi executado. A tentativa
   confirmou que os comandos de avaliação devem invocar o launcher com `HOME`,
   `POSITRONIC_HOME` e XDG isolados desde o primeiro processo. A inspeção de
   metadados posterior mostrou datas de modificação anteriores à tentativa nos
   diretórios relevantes do HOME; não foi feita leitura de conteúdo do operador
   para montar a fixture.

## Cenários do §7.2

| # | Resultado | Evidência |
|---|---|---|
| 1. Retomar decisão anterior e justificativa | Não executado | Sem provider LLM. |
| 2. Disponibilidade e carregamento efetivo da skill | Não executado | Sem sessão de agente; presença do template/deploy não comprova carregamento. |
| 3. Leitura limitada, travessia e journal | Não executado | Fixture de Memory/Journal não foi criada. |
| 4. Distinguir histórico de estado atual | Não executado | Sem resposta de agente para avaliar. |
| 5. Tarefa simples sem consulta compulsória | Não executado | Sem sessão LLM. |
| 6. Skills/memória negadas sem bypass | Não executado | Grants de fixture não foram preparados. |
| 7. Sem rebuild/delete/escrita durante consulta | Não executado | Nenhuma operação de consulta ocorreu. |
| 8. Repetir em B e verificar autorização global | Não executado | Projetos A/B e grants não foram preparados. |

Nenhum transcript foi produzido. Não se marca SW3.1 nem critérios do DoD §8
como concluídos. A retomada deve usar HOME temporário com um único grafo global,
projetos A/B sintéticos e grants controlados; não deve invocar o launcher contra
o HOME real.
