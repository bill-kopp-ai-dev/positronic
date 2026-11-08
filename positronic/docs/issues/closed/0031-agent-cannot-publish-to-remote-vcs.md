# Issue 0031 — Agente OCI não consegue publicar código em repositório remoto

| Campo | Valor |
| --- | --- |
| Status | **Resolvida** — capacidade implantada e qualificada por OCI no GitHub, com FF/CAS, recibos e auditoria; evidências no plano 0031 |
| Severidade | **Média-alta** — não impede entrega de código, mas torna o operador elo obrigatório em toda publicação e deixa o estado remoto fora da trilha de auditoria do gestor |
| Owner e decisor | Bill Kopp |
| Fechada em | 2026-11-06, após execução autorizada por Bill e critérios técnicos atendidos |
| Aberta em | 2026-11-06, por solicitação explícita de Bill |
| Origem | Sessão `ses_e52853f37ffe18h55wRGkHm3qr`, durante o push de `main` dos repositórios `percival-weather-mcp` e `alternative-positronic` |
| Componentes | Runtime OCI do agente, executor host, [ADR 0054](../../decisions/0054-oci-mcp-executor.md), política de manutenção por receita |
| Relações | [0028](./0028-oci-agent-cannot-maintain-container-image-lifecycle.md) — mesma fronteira agente↔host; [0030](../0030-host-executor-cannot-verify-the-built-container-runtime.md) — mesmo padrão de fase ausente no executor; [ADR 0054](../../decisions/0054-oci-mcp-executor.md) — revisão de fronteira |

A execução e as evidências ficam no [plano 0031](../../plans/closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md#11-encerramento-e-implantação-verificada--2026-11-06). Publicação real, concorrência, retry/restart, auditoria e implantação foram verificados; o plano é o registro técnico de encerramento.

## Resumo

O agente OCI não tem caminho para escrita remota em controle de versão. Ele
commita localmente, constrói, escaneia, autoriza e promove imagens pelo
gestor — mas o último passo, publicar o código no repositório remoto, só pode
ser executado pelo operador no host.

O problema **não** está nos repositórios nem no git: os dois working trees
estão íntegros, o remoto está corretamente configurado e os commits são
válidos. Faltam duas coisas no container: o **cliente de transporte** (o
binário `ssh`, que o git precisa para forks) e o **material de credencial**
(nenhuma chave, token ou helper). Sem os dois, nenhuma operação remota é
possível — nem de leitura.

O efeito prático é que a perna final do ciclo de entrega é sempre manual: o
agente produz commits corretos e informa que estão prontos, e o operador
precisa executar o push a partir de um contexto diferente do que o agente
vive.

## Evidência

Medição por camada, no container do agente, para `percival-weather-mcp` e
`alternative-positronic`:

| Camada | Estado | Observação medida |
| --- | --- | --- |
| Git e repositório local | Íntegro | `git fsck --no-progress --connectivity-only` → exit 0 nos dois. Apenas `dangling blob`/`dangling commit`, resíduos inertes de reescrita histórica |
| Transporte (cliente SSH) | **Ausente** | `git push origin main` → `error: cannot run ssh: No such file or directory` / `fatal: unable to fork`; `git ls-remote origin` falha **igual**, o que prova que a falha é de canal e não da operação de push |
| Credencial | **Ausente** | `git push https://github.com/…` → `fatal: could not read Username for 'https://github.com': terminal prompts disabled`. Inexistentes: `~/.ssh`, `~/.netrc`, `~/.git-credentials`, `~/.config/gh/hosts.yml`, `~/.gitconfig`, helper de credencial e o cliente `gh`. `/root/.ssh` inacessível (processo roda como uid 1000) |
| Instalação de cliente | Indisponível | `apt-get install -s openssh-client` → `E: Package 'openssh-client' has no installation candidate` nos sources do container |
| Rede | Funciona | Portas 443 e 22 do GitHub abertas a partir do container |
| Configuração do remoto | Correta | `git@github.com:bill-kopp-ai-dev/percival-weather-mcp.git` e `…/alternative-positronic.git`, sem `pushurl` divergente |
| Autorização no remoto | **Não exercitada** | O push morreu nas camadas de transporte e credencial. Branch protection, escopo da credencial e aceitação do remoto nunca foram alcançados |

Estado local no momento do bloqueio: `percival-weather-mcp` com `main` 5
commits à frente de `origin/main` (`7c50434`, `d679f87`, `373ebac`, `875fff9` e
o pré-existente `ff21777`) e `alternative-positronic` com 4
(`c7fe39cfe`, `4b935fdd31`, `4a07014e5`, `21ee67468b`), ambas as worktrees
limpas.

Confirmação posterior: o push manual executado pelo operador resulted em
`0/0` de ahead/behind nos dois repositórios. Isso valida retroativamente o
diagnóstico — o lado local e o remoto estavam corretos; o bloqueio era
exclusivamente o canal do container.

## Impacto

1. **O ciclo de entrega não fecha.** O agente entrega código, imagens e
   promoção; a publicação fica fora do seu alcance. A partir de 2026-11-06,
   nenhuma entrega de código é publicada sem o operador.
2. **O estado remoto fica fora da auditoria.** O push não passa pelo gestor,
   então a trilha `~/.positronic/logs/audit.jsonl` registra o ciclo de imagem
   e não registra a publicação. A ligação entre o commit local e a ref
   remota fica apenas na cabeça de quem executou o comando.
3. **Risco de dessincronia.** O agente reporta trabalho como concluído
   enquanto o remoto está atrás, e nada no sistema sinaliza essa defasagem.
   O risco cresce com o número de commits acumulados.
4. **Desequilíbrio de capacidades.** O agente OCI executa manutenção de
   imagens em containers com privilégio — build, scan, SBOM, autorização,
   promoção — mas não executa uma operação de escrita trivial. A fronteira
   ficou desenhada para o caso mais difícil e excluiu o mais comum.
5. **Pressão para atalhos.** A solução "mais rápida" — um token de longa
   duração dentro do container — colocaria credencial no ambiente que, por
   desenho, não tem credenciais. Sem uma decisão explícita, essa pressão
   volta a cada entrega.

## Caminhos possíveis

Bill é o único decisor. A escolha abaixo é dele; a ordem reflete custo e
coerência com a arquitetura já implantada.

1. **Executor de push no host — recomendado.** A mesma arquitetura da ponte
   de manutenção: uma operação tipada `publish`, sem shell e sem argv livre.
   O agente submete a faixa de commits ou o hash da árvore; o host executa o
   push com o material de credencial do host, depois de conferir a policy
   (repositório allowlisted, branch, ausência de force, ausência de
   reescrita de histórico). O recibo é imutável: repositório, branch, ref
   antes e depois, lista de commits e ator. Vantagens: credencial nunca
   entra no container, a fronteira da ADR 0054 permanece estreita e o padrão
   já está validado pela manutenção de imagens.
2. **Credencial efêmera via broker.** O host emite, no momento do pedido, um
   token de curta duração e escopo restrito (por exemplo, um installation
   token de GitHub App com permissão em um único repositório); o agente o usa
   uma única vez sobre HTTPS e nada é persistido. Depende de um broker de
   credenciais que ainda não existe no host — é mais trabalho do que parece,
   e o token ainda atravessa a fronteira do container.
3. **Chave SSH montada e cliente instalado no container.** É a opção mais
   simples de implementar, e por isso a mais tentadora: coloca uma credencial
   de longa duração dentro do container e amplia o raio de explosão de um
   comprometimento. Registrada para deixar a decisão explícita, não
   recomendada sob o desenho atual da ADR 0054.
4. **Status quo com disciplina do operador.** Manter o push manual e registrar
   a restrição como conhecida. É o estado de hoje, custa zero e não fecha o
   ciclo; serve como piso de comparação enquanto a decisão não sai.

## Critérios de resolução

- [x] O agente publica uma faixa de commits em repositório e branch
      allowlisted, sem ação do operador e sem publicação fora desses
      repositórios.
- [x] O material de credencial **nunca** entra no container; a escrita remota
      é executada pelo host com o material do host.
- [x] A operação é limitada por policy: allowlist de repositórios, branch
      explícita, force pelo cliente proibido; lease exato interno permitido somente como CAS com FF obrigatório (D1 aprovada), reescrita de histórico proibida, e nenhum
      argv livre.
- [x] O recibo é imutável e vincula a faixa publicada ao antes e depois da
      ref remota, com o ator e o timestamp.
- [x] A falha produz diagnóstico acionável — `policy-denied`,
      `non-fast-forward`, `credential-expired`, `unknown-repository` — e orienta a recuperação do agente; reparo de credenciais pode exigir intervenção do operador.
- [x] A operação é idempotente e segura sob concorrência: comparação da ref
      esperada antes de escrever, com falha explícita quando ela já mudou.
- [x] A trilha de auditoria liga o commit local à atualização da ref remota.
- [x] A revisão de fronteira da [ADR 0054](../../decisions/0054-oci-mcp-executor.md)
      registra explicitamente a nova operação e o que ela **não** pode fazer.
- [x] O aceite é exercitado contra um repositório bare local, sem escrita
      externa, e depois contra um repositório real em branch de teste.
