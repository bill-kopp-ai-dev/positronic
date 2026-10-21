# F4.0.2 — Execução local da prova persistente

Este roteiro aplica a decisão de F4.0 ao host de Bill. Não é o installer de
F5.0. Usa `/usr/bin/docker --host unix:///var/run/docker.sock`, projeto Compose
`positronic-core`, o arquivo privado `~/.local/share/positronic/f40/compose.env`
e os arquivos base/overlay do repositório. Estado, UID/GID, porta e projeto RO
são os aprovados na F4.0.1. Todos os comandos Python abaixo rodam como Bill,
sem `sudo`; somente a instalação e o controle da unit usam `sudo`.

## 1. Novo corte, backup e prova sobre cópia

```bash
python3 /home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py prepare
```

O comando verifica o Engine e `docker.service enabled/active`, registra o
estado anterior e para os seis containers Percival já autorizados, começando
por gateway/broker. Pausa a ponte nativa pelo helper F4.0.1 e verifica processos
e mounts RW sobrepostos. Containers inesperados bloqueiam a operação. Nenhum
writer parado é retomado automaticamente em caso de falha.

Captura estado e HOME preparado separadamente; confere estabilidade da origem,
hash do archive, restauração isolada, bytes/estrutura/owners/modos/symlinks e
SQLite. Descendentes de `runtime/tmp` e `runtime/cache` são excluídos como na
F4.0.1. Uma segunda extração recebe o teste da candidata: secret sintético,
sem rede, raiz RO, UID/GID 1000:1000, sem socket Docker e projeto aprovado RO.
O container de teste é parado/removido; a origem real é novamente comparada.

Archives, manifests, diffs e diagnósticos permanecem privados em
`~/.local/share/positronic/f40/proof-<timestamp>/`. O ponteiro `f402-active.json`
identifica o corte atual; `prepared.json` fixa imagem, Engine e hashes dos
inputs. Uma preparação interrompida pode usar `resume-prepare`, que revalida o
archive em uma extração limpa, a fixture e a origem sem repetir a captura.
Reutiliza o recibo `quick_check` da captura, vinculado ao mesmo hash do archive;
assim, a checagem SQLite não contamina a cópia usada para comparar bytes e
estrutura. `prepare` cria um corte novo quando a fixture ainda não chegou a
healthy. Após uma preparação aceita, use `setup`. Não edite os inputs fixados
durante a prova.

## 2. Instalar e ativar a unit de sistema

```bash
python3 /home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py setup
sudo systemctl enable --now positronic-core.service
python3 /home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py before-boot
```

`setup` renderiza `positronic/systemd/positronic-core.service` com o path do
checkout, valida com `systemd-analyze verify`, instala em
`/etc/systemd/system/` e recarrega o systemd. Não habilita as units. Um arquivo
de sistema preexistente diferente é preservado e bloqueia a instalação.
Se `docker.service` não estiver habilitado, o operador deverá habilitá-lo
explicitamente antes de repetir a preparação; socket ativo não basta.

O operador habilita/inicia o core com o segundo comando. A unit verifica o
hold da ponte, backup/restore/fixture aceitos, Engine e inputs, além de writers
concorrentes; aguarda `healthy` por até 180 segundos. Registra boot ID,
invocation ID, início do container e health autenticado. Não recebe senha por
argumento nem socket Docker no core. A senha existente entra por secret RO.
Readiness preserva o exit code do container quando ele sai ou reinicia,
incluindo 69/73/78. `ExecStop` faz apenas `stop agent`.

`before-boot` registra P1/P2, incluindo health autenticado, recusa sem senha,
UID/GID do processo servidor, versão e mounts. Para P3/P4, para a unit,
compara estado/HOME offline, inicia e repete a comparação após o ciclo de
stop/start. Por fim deixa o core ativo e salva `before-boot.json`.
Qualquer remoção de arquivo ou alteração fora dos domínios operacionais
esperados bloqueia o avanço. Novos caminhos são inventariados; somente
runtime/logs/heartbeats/schedules/dream e `identity/versions` vazio são
aceitos automaticamente. SQLite de runtime pode mudar; essa comparação não
alega equivalência semântica de suas tabelas nem homologação Memory/Docker.

## 3. Poweroff e observação do boot

A janela só começa após comando explícito do operador, com os resultados
anteriores revisados. O helper não executa desligamento. Quando a janela
estiver autorizada, o operador executa `sudo systemctl poweroff` e religa
fisicamente a máquina. Antes de iniciar/reiniciar qualquer serviço manualmente:

```bash
python3 /home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py post-boot
```

O comando primeiro observa, sem `start/up/restart`: exige boot ID novo, unit
enabled/active e receipt da mesma invocation. A ativação do core deve ter
terminado antes de `multi-user.target`; o container não pode ter reiniciado
desde o receipt. Salva essa observação antes de parar a unit para comparar P6
offline com o checkpoint de P4. Depois retoma o core pela unit.

O operador precisa confirmar no relato que houve poweroff + religamento e
que ninguém executou start/Compose antes da observação. Boot ID diferente
sozinho também ocorre em reboot comum. A confirmação humana integra P5;
nenhum resultado automático afirma distinguir os dois procedimentos.

## 4. Segunda candidata e upgrade P7

```bash
python3 /home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py build-upgrade
python3 /home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py upgrade
```

O build usa o script canônico em worktree isolado e limpo do HEAD commitado.
Não inclui alterações locais ainda não commitadas. Evidência fica em
`upgrade-build/`, fora do contexto. Pode ser preparado antes da janela;
`upgrade` só executa depois de P5/P6. A segunda imagem deve ter ID diferente,
build `dirty: false` e commit/versão coerentes com as labels. O build de um
commit que altera somente documentação exercita troca e persistência; não
representa migração de schema nem atualização funcional.

P7 para a unit, verifica exclusividade, obtém outro backup/restore de estado e
HOME e testa a segunda candidata sobre outra cópia sem rede. Só então altera
o ID no env privado e atualiza seu pin no receipt. Inicia pela mesma unit,
confere health, para/compara offline e retoma. Imagem anterior, config anterior
e backup pré-upgrade são conservados. Não há pull, prune ou remoção de volumes.

## Recuperação

Se qualquer fase falhar, mantenha o hold nativo e pare o core pela unit.
`last-command-error.json` contém diagnósticos privados; não publique seu
conteúdo sem revisão. O script conserva a etapa parcial e propaga falhas;
não sobrescreve dados com o snapshot nem tenta compensar uma falha de schema.

Antes de qualquer troca para a imagem anterior, preserve outro corte do
estado pós-falha, compare os deltas e verifique compatibilidade de seed,
config e schema. O config anterior fica em `upgrade/previous-compose.env`;
`upgrade/candidate.json` registra os dois IDs. A troca exige atualizar o ID
do env e os campos `imageId`, `version`, `commit` e o hash do env em
`prepared.json`, acompanhados de nova cópia validada e seu backup/receipt.
Faça essa reconciliação com o agente antes de iniciar a unit: o preflight
recusa pins inconsistentes. Trocar só a imagem não desfaz escritas anteriores.

Para retornar ao runtime nativo, revise os deltas e a compatibilidade com o
binário nativo preservado em `f40/native-recovery/` e `native-baseline.json`.
Com dados compatíveis e a recuperação decidida, execute:

```bash
sudo systemctl disable --now positronic-core.service
python3 /home/bill/Projects/alternative-positronic/positronic/scripts/positronic-core-proof.py resume-native
```

O helper exige core inativo/desabilitado e ausência de writers antes de chamar
`host-pause.py resume`. Restaura apenas os containers Percival que estavam
ativos no baseline, após a ponte. Não remove o estado, backups ou imagens.
Uma falha de preflight nativo deve ser diagnosticada antes de alterar config.
Se houver dano, preserve o corte pós-falha e valide a extração em outro
diretório; reconcilie as alterações antes de restaurar domínios no alvo.

## Registro de aceite

Arquivar no relatório `POSITRONIC_F40_<data>.md` somente resumos sanitizados:
IDs/versões/commits, horários, estados das units, P1–P7, checks de preservação,
receipt/journal do boot e confirmação humana do poweroff. Não anexar archives,
manifests, diffs com nomes privados, config nativo ou conteúdo de secrets.
