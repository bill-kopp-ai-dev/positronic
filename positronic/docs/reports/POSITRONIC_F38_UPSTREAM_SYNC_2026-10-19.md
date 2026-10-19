# F3.8 / RP3 — Ensaio de sync upstream

Data: 2026-10-19. Resultado: aprovado, sem promover o bump ao produto.

## Revisões e seleção

- Base do produto: `3dd1b3053979971d8eb03ef37b29de07b892d95c`.
- Fork preservado: `7e18126ee8e6410dd79b7e32f459fd49b9c55e28`.
- Referência upstream observada por fetch:
  `92242b55392395535bc0f4992793209d0a06e4b0`.
- Commit selecionado: `f5ce4f881e477c7b75421cea2d20939f0ddd71fb`,
  `fix(core): break filesystem search import cycle (#50439)`.
- Inicial do checkout com mapeamento auditado:
  `9e359fbca7822e7582f7129e9726a913861dcf1f`.
- Resultado do cherry-pick + patches + fontes próprias:
  `801ba76408b1ff6211b35b50e9e690b7c2ef2d30`.

O commit é upstream real, posterior à base e não ancestral do fork. Altera
`packages/core/src/filesystem/search.ts`: troca imports de valores de
FileSystem pelos schemas Entry/Match, mantendo FileSystem apenas como tipo.
É representativo da fronteira runtime porque modifica o carregamento de
módulos do core usado pela aplicação, sem ser atualização documental.
O aceite mede esse cherry-pick modular; não atesta rebase completo no HEAD
upstream observado nem promete cinco arquivos para qualquer bump futuro.

## Execução medida

Comando reproduzível, em diretório vazio:

```bash
python3 positronic/scripts/positronic-fork.py sync \
  --directory /tmp/positronic-f38/sync-acceptance \
  --commit f5ce4f881e477c7b75421cea2d20939f0ddd71fb
```

O script verifica catálogo, materializa a base com paths mapeados, faz fetch
do SHA diretamente de `anomalyco/opencode`, cherry-pick e reaplica os patches
com `git apply --index --3way`. Assets e tooling próprios acompanham o checkout.
Uma referência da base original permite executar o verificador nesse checkout.

- Catálogo SHA256:
  `4a5c28c9c426c62eb3ac69b6ffaa231385767e9ea2f46484d0c592b145c1c6fd`.
- Início: `2026-10-19T20:08:34.772555+00:00`.
- Fim: `2026-10-19T20:10:35.793868+00:00`.
- Ciclo completo, incluindo fetch, integração, patches, instalação, tipos,
  testes e documentação: **121,021 segundos** de tempo decorrido. Trabalho
  ativo ficou dentro desse intervalo, inferior ao limite de oito horas.
- Reaplicação das fontes: 5,44 segundos.
- Conflitos: **zero**. Arquivos com ajustes manuais: **zero**, limite ≤ 5.
- O diff upstream original toca um arquivo; não entra na contagem de ajustes.

## Verificação no checkout resultante

Usado Bun **1.3.14**, com instalação congelada e scripts de lifecycle
desativados. Links de workspace foram criados nesse checkout contra cópia
dos artefatos externos fixados pelo lock; não dependem de `source/opencode`.

- Typecheck: **22/22** workspaces, sem cache, mais runtime OCI.
- Core: **99 testes** de busca, contexto, localização e runner passaram.
- Fachada, runtime e FileLock entre processos: **3 testes** passaram.
- V2/F1, prompt/admissão/cancelamento, SDK HTTP e autorização passaram;
  um caso histórico de projeção V2 permaneceu explicitamente ignorado.
- `bun run docs:capabilities:check` passou.

[Registro estruturado](./f38-2026-10-19/sync-validation.json) e logs no mesmo
diretório. O ensaio anterior também reaplicou sem conflitos; este registro
usa o catálogo final, incluindo versão local de schema para empacotamento.
O bump não foi promovido: a base do produto continua no SHA inicial.
