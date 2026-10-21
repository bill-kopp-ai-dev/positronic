# Preparação de bind mounts MCP

O broker verifica se o caminho existe e se seu próprio usuário pode acessá-lo.
Isso não prova acesso pelo usuário do container. Antes de salvar um perfil,
inspecione a imagem fixada:

```sh
docker image inspect IMAGE --format '{{.Config.User}}'
```

Prepare diretório e arquivos existentes para o UID/GID efetivo da imagem,
respeitando namespaces de usuário do Engine e o contrato do entrypoint.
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
