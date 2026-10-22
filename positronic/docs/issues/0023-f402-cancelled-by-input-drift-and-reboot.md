# Issue 0023 — F4.0.2 cancelada por divergência de input e reboot não programado; exige novo `prepare`

| Campo | Valor |
| --- | --- |
| Status | **Aberta** — as duas razões apontadas pelo operador foram confirmadas por medição em 2026-10-22, e uma terceira foi encontrada; nenhum `prepare` novo foi iniciado |
| Severidade | Alta — F4.0.2 não pode voltar a `setup` sem novo corte; o `gate()` falha hoje por três razões independentes, e uma delas é estrutural ao gate, não recuperável por operação |
| Componentes | `positronic/scripts/positronic-core-proof.py` (`prepare()`, `resume_prepare()`, `gate()`, `setup()`, `active()`); artefatos em `~/.local/share/positronic/f40/proof-20261021T213615359124Z/`; unit de sistema `positronic-core.service` (já removida do host em 2026-10-22) |
| Relação | Encerramento parcial de [Issue 0015](./0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md) (critérios W.b e boot real); [host-restoration.json](../reports/f401-2026-10-21/host-restoration.json) já registava `freshQuiescentCutAndBackupRequiredBeforeF402: true` em 2026-10-21 |
| Aberto em | 2026-10-22 |

## Resumo

A prova F4.0.2 **não pode ser retomada** de onde parou. O gate que precede `setup` falha hoje por três razões
independentes, das quais apenas duas são recuperáveis por operação do host:

1. **Divergência de input.** O hash de `positronic-core-proof.py` gravado em `prepared.json` é anterior ao
   commit `a2a8ad3652` que alterou o próprio script. O gate compara o ficheiro atual contra
   o hash selado e aborta com `proof inputs changed since backup/preparation`.
2. **Reboot não programado.** O host foi reiniciado em 2026-10-22 08:14 sem janela de poweroff aprovada, o que
   invalidou o corte e o backup já verificados.
3. **Hold removido por operação.** A retomada da ponte nativa em 2026-10-22 removeu o marcador
   `native-writers-paused` e o drop-in `90-f40-proof.conf`, e religou a unidade nativa. O `gate()` exige os três
   (marcador, drop-in idêntico e unidade **não** enabled) — o terceiro critério é incompatível com a finalização
   de F4.0.2.

O item 3 é o mais importante: **não é uma contingência do host, é uma falha de desenho da prova.** Uma prova de
boot cujo gate exige "autoridade nativa desligada" não pode ser concluída no estado que o próprio plano exige
depois dela (Issue 0015: autoridade Positronic presente após boot). Ver [Análise](#análise).

## Sintomas medidos

Comando e resultado em 2026-10-22, no host do operador:

```text
$ python3 positronic/scripts/positronic-core-proof.py preflight
F4.0.2 interrompida: native-writer hold missing
Writers pausados permanecem pausados; não faça poweroff nem retome o nativo antes de revisar o estado.
```

`preflight` roda em root ([linha 775](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py#L775-L776)),
por isso imprime o aviso em vez de modular a exceção; a falha real aparece no `gate()`, chamado por `setup`.

Comparação dos sete inputs selados em `prepared.json` (`at: 2026-10-21T22:05:44Z`, backup `upgrade`) contra o
disco:

| Input | Estado |
| --- | --- |
| `~/.local/share/positronic/f40/compose.env` | inalterado |
| `positronic/compose/core.compose.yml` | inalterado |
| `positronic/compose/core.host-test.override.yml` | inalterado |
| **`positronic/scripts/positronic-core-proof.py`** | **divergente** — commit `a2a8ad3652` (2026-10-21 21:55:38 -0300) |
| `positronic/scripts/positronic-core-state.ts` | inalterado |
| `positronic/docs/reports/f401-2026-10-21/snapshot.ts` | inalterado |
| `positronic/systemd/positronic-core.service` | inalterado |

Sequência que produziu a divergência: o commit `a2a8ad3652` foi criado às 21:55:38 de 2026-10-21; o
`prepared.json` foi selado às 22:05:44 do mesmo dia, **49 minutos depois**. O hash gravado é, portanto, o hash do
ficheiro **em working tree**, não o do commit. O commit posterior à prova não precisa ter alterado o script —
basta que o gate compare o **disco** contra o hash, e o disco passou a reflectir o conteúdo committado.

## Análise

### Razão 1 — divergência de input: recuperável, mas não por `resume-prepare`

O [gate()](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py#L409-L440)
sela sete ficheiros e compara por hash. O hash do script selado diverge do disco porque o ficheiro foi committado
**depois** do selamento. Três caminhos, e nenhum é o correto:

| Caminho | Efeito |
| --- | --- |
| `resume-prepare` | [Linha 505](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py#L505-L506): aborta com `preparation is already complete; continue with setup`. Não ressela. |
| `prepare` | [Linha 446](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py#L446-L447): aborta com `F4.0.2 is already prepared; continue with setup instead of repeating the cut`. Não ressela. |
| `upgrade` | [Linha 755](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py#L755-L755) reescreve apenas `compose.env`. Deixaria a divergência do script intacta. |

`resume-prepare` foi desenhado para uma interrupção **durante** a preparação (backup incompleto), e nesse caso
`prepared.json` ainda não existe. Aqui `prepared.json` **existe** e está completo, logo ambos os caminhos de
recuperação recusam resselar. **O `prepare` novo é a única via** — e exige primeiro apagar
`f402-active.json`, que faz [prepare()](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py#L445-L457)
tratar o corte anterior como `previous` e reutilizar o baseline.

### Razão 3 — o gate exige o oposto do que F4.0.2 deve entregar

O [gate()](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py#L419-L428)
exige três condições sobre a ponte nativa:

```python
if not HOLD.is_file():
    raise Failure('native-writer hold missing')
if not pause.DROPIN.is_file() or pause.DROPIN.read_text() != pause.TEXT:
    raise Failure('native bridge boot hold differs from the verified drop-in')
native_link = Path('.../default.target.wants/positronic-broker-native.service')
if native_link.is_symlink() or native_link.exists():
    raise Failure('native bridge is still enabled')
```

Isto implementa a **exclusividade de writers** de [ADR 0046](../decisions/0046-mcp-execution-ownership.md): durante
a prova, o core OCI é o único escritor de `~/.positronic`. O mecanismo funciona. O problema é o critério 3:

- **Durante** a prova, o core OCI deve ser a única autoridade. Correto.
- **Depois** da prova, o plano exige que a autoridade Positronic esteja disponível no boot (Issue 0015, critérios
  W.b e boot real). A Issue 0015 mantém em aberto "após reboot coordenado, sem login gráfico, uma autoridade
  responde no endpoint esperado".

Estes dois requisitos são incompatíveis enquanto a prova estiver a ser reexecutada indefinidamente. O gate verifica
a ausência da autoridade nativa; o resultado da prova deve ser a **presença** de uma autoridade. Um gate que exige
"nada a correr" como pré-condição de um ensaio cujo critério é "algo a correr" não pode ser satisfeito simultaneamente
com a finalização.

**Isto não é corrigível apenas com um novo `prepare`.** Um novo corte volta a instalar a ponte em hold, pois
[prepare()](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py#L481-L482)
chama `PAUSE pause` e `exclusive()`. O novo `prepare` voltaria a ser concluído com a ponte nativa em hold — e a
Issue 0015 voltaria a ficar bloqueada no mesmo ponto, pela mesma razão, num ciclo sem saída.

## Consequências

1. **F4.0.2 está de facto encerrada como tentativa**, e os artefatos de 2026-10-21 são preservados como
   evidência histórica. O relatório `POSITRONIC_F40_2026-10-21.md` e o `p7.json` (`passed: true`) continuam
   válidos **como registo**, mas o gate não os aceita para nova execução.
2. **Issue 0015 continua bloqueada.** Os seus dois critérios em aberto exigem uma autoridade viva após boot; o
   único caminho de boot disponível hoje é a ponte nativa, que o gate do F4.0.2 proíbe.
3. **O relatório F4.0.2 declara F4.0.2 concluída** (`POSITRONIC_F4_0_EXECUTION_PLAN.md` §F4.0.2 e histórico de
   2026-10-21), o que diverge do estado real do gate. A divergência entre plano e gate não está registada em
   nenhum artefacto.

## Critérios de aceitação

- [ ] Operador decide o destino de F4.0.2 (re-executar com gate corrigido, ou encerrar e mover a prova de boot
      para a Issue 0015) — decisão de âmbito, não de implementação.
- [ ] `f402-active.json` é removido para permitir novo `prepare`, **ou** a decisão acima mantém-se e o ficheiro
      é preservado como evidência.
- [ ] Se houver novo `prepare`: os sete inputs são resselados a partir do disco, o backup é reverificado por
      extração isolada, e o gate passa sem `proof inputs changed`.
- [ ] Se houver novo `prepare`: a divergência do script não pode reincidir — o hash selado é do commit que a
      prova executa, não do working tree.
- [ ] A exclusividade de writers durante a prova é preservada (ADR 0046): durante a janela, apenas o core OCI
      escreve em `~/.positronic`.
- [ ] Após a prova, existe um caminho **documentado e executável** para a autoridade Positronic voltar a estar
      presente no boot sem reabrir o hold de writers.
- [ ] O plano §F4.0.2 e o relatório de F4.0.2 deixam de declarar F4.0.2 "concluída" enquanto o gate não aceitar
      uma execução limpa.
- [ ] A Issue 0015 deixa de referir F4.0.2 como pré-condição satisfazível.

## Comandos de validação

```bash
# 1. Divergência de input (esperado: exatamente uma linha DIVERGENTE)
python3 - <<'EOF'
import hashlib, json
from pathlib import Path
d = Path('/home/bill/.local/share/positronic/f40/proof-20261021T213615359124Z')
for path, expected in json.loads((d / 'prepared.json').read_bytes())['inputs'].items():
    p = Path(path)
    print(('ok       ' if p.exists() and hashlib.sha256(p.read_bytes()).hexdigest() == expected else 'DIVERGENTE'), path)
EOF

# 2. Razão 3 — hold, drop-in e enablement da ponte nativa
ls -la ~/.local/share/positronic/f40/native-writers-paused
ls -la ~/.config/systemd/user/positronic-broker-native.service.d/90-f40-proof.conf
systemctl --user is-enabled positronic-broker-native.service
systemctl --user is-active positronic-broker-native.service

# 3. Razão 2 — o reboot de 2026-10-22 08:14 não foi programmado em janela
journalctl --list-boots --no-pager | tail -3
systemctl show docker -p ActiveEnterTimestamp --no-pager

# 4. Disk headroom para backup + restore isolado (prepare exige >= 24 GiB)
df -BG --output=avail /home/bill | tail -1

# 5. Estado preservado pelo reboot: os 6 containers Percival do baseline por ID
docker ps -a --filter name=percival-mcp --format '{{.Names}}\t{{.Status}}'
docker ps -a --filter name=nanobot --format '{{.Names}}\t{{.Status}}'
```

## Não-objetivos

- Não alterar `gate()` nesta issue. A incompatibilidade do critério 3 é uma decisão de desenho que exige o
  operador, não um patch.
- Não reexecutar a prova nem iniciar novo `prepare`.
- Não remover `prepared.json`, o backup `upgrade` ou qualquer artefacto de `proof-20261021T213615359124Z`.
- Não mexer no registry v2 (`~/.positronic/mcp/registry.json`) nem no stack Percival.
- Não tocar na Issue 0015 além da referência cruzada.