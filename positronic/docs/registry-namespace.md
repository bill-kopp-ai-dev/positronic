# Registry namespace — Positronic

> Documento de governança do **namespace público** de imagens OCI do projeto
> Positronic. Enquanto este registro não for **homologado pelo operador**
> (ver §6), o projeto opera **somente com imagens locais**.

- **Status:** namespace provisionado em F3.P, sem aceite operacional.
  Itens remanescentes (PAT, pull sanity, primeiro push, homologação F5.0)
  estão explicitamente diferidos para **F5.F2**.
- **Origem da decisão:** pendência **P0.1** do plano de execução F3
  ([POSITRONIC_F3_EXECUTION_PLAN.md](plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md)),
  com gate em **F5.F2**.
- **Última atualização:** 2026-10-19.

## 1. Identidade

| Campo | Valor |
|---|---|
| Docker ID (slug) | `pbeanlabs` |
| Org GitHub espelhada | <https://github.com/p-bean-labs> |
| Email de contato do owner | `p.bean.labs@gmail.com` |
| Namespace candidato | `docker.io/pbeanlabs/positronic` |
| URL canônica (quando publicada) | `https://hub.docker.com/r/pbeanlabs/positronic` |

> O slug `pbeanlabs` espelha a organização GitHub `p-bean-labs`. A
> decisão foi tomada pelo operador em 2026-10-19 e ainda não foi homologada
> como definitiva — ver §6.

## 2. Política de tags (vigente em F3)

| Camada | Tag | Origem | Imutabilidade |
|---|---|---|---|
| Dev local (F3.A, F3.8) | `positronic:dev-<sha-curto>` | build local | substituível |
| Auditoria F3.8 | `positronic:dev-<sha-curto>-fork` | build local; **sem push** | substituível |
| Release F5.0 | `pbeanlabs/positronic:<semver>` | build reproduzível F5.F1 | imutável |
| Release F5.0 | `pbeanlabs/positronic:latest` | aponta para o último `<semver>` | mutável |

`<sha-curto>` é o **SHA curto do superprojeto** (7 caracteres) correspondente
ao commit que produziu a imagem. Para builds do fork patched, anexar sufixo:

- `positronic:dev-a511b19-fork` — imagem de F3.A baseada no fork patched local.
- `pbeanlabs/positronic:dev-a511b19-fork` — exemplo de tag reservada para
  F5.F2; não criar essa tag em F3, conforme o plano vigente.

## 3. Política de push (gate **F5.F2**)

**Até F5.F2 estar concluída e homologada, é proibido:**

- `docker login` em qualquer host de desenvolvimento.
- `docker push` para qualquer registry (Docker Hub, GHCR, registries privados).
- Distribuir o **Personal Access Token** (PAT) em arquivos versionados
  (`.env`, `config.json`, dotfiles no repositório, screenshots, chats).
- Tornar público o PAT vinculado a esta conta.

**Após F5.F2:**

- O push fica restrito ao **CI** ou a um host de release dedicado.
- Tags `:dev-*` continuam proibidas em registry público.
- O PAT usado é **exclusivo** para release (escopo `Read, Write, Public`),
  rotacionado conforme política do §5.

## 4. Imagens previstas

| Tag | Plataforma | Conteúdo | Onde nasce |
|---|---|---|---|
| `positronic:dev-<sha>` | `linux/amd64` | build F3.A com sources do fork original | F3.A |
| `positronic:dev-<sha>-fork` | `linux/amd64` | build F3.A com patches do fork Positronic | F3.A |
| `pbeanlabs/positronic:dev-<sha>` | `linux/amd64` | idem, tag reservada para F5.F2 | F5.F2 |
| `pbeanlabs/positronic:<semver>` | `linux/amd64` | release estável, build reproduzível | F5.F1 |

> Multi-arch (`linux/arm64`) é **diferido** para depois de F5.0; entra em
> revisão quando o operator homologar nova capability `multi-arch`.

## 5. Segurança

- **2FA** é **obrigatório** na conta Docker Hub. Tipo preferido: **TOTP**
  (Authy, 1Password, Aegis). **Não** usar SMS.
- **PAT ainda não gerado**, conforme confirmação do operador registrada
  no histórico de 2026-10-19. Geração/escopos de `positronic-release-f4`
  serão homologados em F5.F2, sem ativação em hosts de desenvolvimento.
- O PAT **não é** armazenado em texto deste documento. Referência externa:
  gerenciador de senhas do operador.
- Rotação do PAT: a cada release F5.0 ou após suspeita de exposição.
- O slug `pbeanlabs` é público por design; segredos são apenas o PAT
  e a senha da conta.

## 6. Aceitação e homologação

Esta seção define o que falta para o namespace deixar de ser *candidato* e
virar **aceite operacional** (gate F5.F2):

- [x] Conta Docker Hub `pbeanlabs` confirmada como criada pelo operador
      em 2026-10-19 (`https://app.docker.com/accounts/pbeanlabs`).
- [x] 2FA TOTP ativo.
- [x] Email de contato `p.bean.labs@gmail.com` validado pelo operador.
- [ ] PAT `positronic-release-f4` gerado, em gerenciador de senhas do
      operador, com escopo mínimo. **Diferido para F5.F2** conforme §3.
- [ ] `docker pull pbeanlabs/positronic:<sha>` executado pelo menos uma
      vez por um host externo ao de release (sanity check de DNS/CDN).
- [ ] Primeiro push real (não `:dev-*`) ter sido `latest` ou um
      `<semver>` homologado.
- [ ] Homologação registrada no plano F5.0 com referência a este documento.

> Itens acima **não bloqueiam F3.P nem F3.A**. Bloqueiam F5.F1 só se o
> operador decidir que F5.F1 depende de namespace público (default: não).

## 7. Pendências e histórico

- 2026-10-19: criação deste documento. Slug `pbeanlabs` e email
  `p.bean.labs@gmail.com` confirmados pelo operador.
- 2026-10-19: conta `pbeanlabs` criada no Docker Hub via signup com Google
  (`p.bean.labs@gmail.com`), e 2FA TOTP ativado. PAT **não** foi gerado
  nesta data, em respeito à vedação de §3 até F5.F2. P0.1 do plano F3
  considerado **resolvido em F3.P**; itens remanescentes ficam em F5.F2.
- 2026-10-19: execução de F3.P reconciliou a tabela de tags com a vedação
  de prefixo público em F3 e removeu a afirmação contraditória de PAT criado.
  Nenhuma consulta a conta, geração de token, login ou push foi realizada.

## 8. Referências

- [POSITRONIC_F3_EXECUTION_PLAN.md](plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md) — pendência P0.1.
- [PBLabs Open IaC DockerHub Implementation Guide v1.0](./reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) — referência externa de governança de registry.
- [POSITRONIC_F5_0_EXECUTION_PLAN.md](./plans/POSITRONIC_F5_0_EXECUTION_PLAN.md) — gate F5.F2.
