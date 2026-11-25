# Preparação de bind mounts MCP

Este guia trata dos containers dos **servidores MCP**, que continuam usando
Docker mesmo com o agente nativo como alvo da [ADR 0057](../../positronic/docs/decisions/0057-native-agent-runtime.md).
A implantação atual do agente permanece em transição; a integração nativa do
gestor MCP ainda precisa ser qualificada. Não altere containers do Percival
por meio do gestor Positronic.

O broker verifica se o caminho existe e se seu próprio usuário pode acessá-lo.
Isso não prova acesso pelo usuário do container. Antes de salvar um perfil,
identifique o Engine da implantação e inspecione a imagem fixada nele:

```sh
docker image inspect IMAGE --format '{{.Config.User}}'
```

Prepare diretório e arquivos existentes para o UID/GID efetivo da imagem,
respeitando namespaces de usuário do Engine e o contrato do entrypoint.
Os caminhos de origem devem ser absolutos e visíveis ao host do Engine; um
caminho disponível apenas no filesystem privado do agente em container não
é uma origem válida para um Engine no host.
Não conceda acesso global nem execute a imagem como root para contornar isso.
Se o entrypoint troca usuário, consulte também sua documentação. Um mount
gravável exige acesso de leitura, escrita e travessia no diretório.

Na imagem Notes da issue 0017, `Config.User` é `65532:65532`. Para um **vault
novo e vazio**, em Docker Engine local sem remapeamento de UID, uma ACL
específica permite compartilhar o diretório sem acesso para outros usuários:

```sh
getfacl -p /caminho/do/vault > vault-acl.backup
setfacl -m u:65532:rwx /caminho/do/vault
```

Arquivos existentes podem precisar de ACL própria; não aplique alteração
recursiva sem revisar o conteúdo e as permissões pretendidas. Preserve a ACL
anterior e use `setfacl --restore=vault-acl.backup` para reverter. A máscara da
ACL pode fazer `stat` exibir bits de grupo adicionais; `getfacl` é a evidência
de quem recebeu acesso. O broker não altera ACL, owner ou modo automaticamente.

Use **Discover tools** para validar o handshake com esses mounts e depois
**Reconnect** para reconciliar a instância. `Setup complete` prova completude
de configuração; `Ready` exige cliente, catálogo e container da geração atual.
A recusa do vault aparece como `container-vault-access-denied (initialize)`.
O audit preserva essa mensagem reconhecida depois do cleanup. Stderr arbitrário
é drenado e descartado; somente a quantidade de bytes e o código da etapa são
publicados quando a mensagem não é reconhecida.

Containers com `percival.mcp-docker.*` geram `legacy-label-schema`. Eles não
são adotados nem removidos e não provam disponibilidade do broker Positronic.

## Arquivos de segredo

Para um MCP que declara suporte a `*_FILE`, configure uma referência a um arquivo
existente sem copiar seu conteúdo para o ambiente ou configuração:

```sh
positronic mcp server configure agentmail <revision> \
  --network bridge \
  --secret-file AGENTMAIL_API_KEY=/home/user/.config/agentmail/api_key \
  --secret-file AGENTMAIL_INBOX_ID=/home/user/.config/agentmail/inbox_id \
  --tools mail_get_status
```

O manager valida arquivos regulares não-symlink, monta-os read-only em
`/app/.secrets/<lowercase-name>` e deriva `AGENTMAIL_API_KEY_FILE` e
`AGENTMAIL_INBOX_ID_FILE`. Adicionar uma referência de arquivo remove um valor
literal previamente salvo para o mesmo secret e preserva outras variáveis de
ambiente. A configuração salva apenas paths de host e variáveis `*_FILE`; não use
`--env` para fornecer valores de secret. O arquivo precisa ser legível pelo UID/GID
efetivo da imagem; o manager não altera owner, ACL ou modo.
Esse comando é uma instrução de configuração, não foi executado nesta revisão.
