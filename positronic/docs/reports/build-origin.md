# Origem de build — preparação F3.P

> Documento histórico recuperado do commit `d63d22c515ca` em 2026-11-02.
> Os resultados abaixo conservam suas datas e não qualificam o código atual.
> A [ADR 0057](../decisions/0057-native-agent-runtime.md) define builds nativos
> para o agente como alvo; esta preparação de imagem OCI é histórica e não
> define o processo de release nativa nem a estratégia futura de IaC.
> Registro de execução concluída: [Stage-2](../plans/closed/2026-10-27-stage-2-remediation-plan.md).
> Build/instalação nativa: [instruções atuais](../../../AGENTS.md#native-release-build-and-installation);
> build OCI: `python3 positronic/scripts/positronic-docker-build.py --output /tmp/<../diretorio-unico>`
> no monorepo, sem submódulo; MCP: [contrato atual](../../../packages/positronic-mcp-docker/README.md).


Registro de 2026-10-19; P0.3, P1.2 e P3.3 do [plano F3](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md).
Este snapshot prepara F3.A; nenhuma imagem foi construída.

| Entrada | Valor observado |
|---|---|
| Superprojeto inicial | `965f96a7b193611cd341754bc61052820c0fa0a8` |
| Gitlink `source/opencode` | `83ac953e4599944b195feb43cb4f57d80467eb8f` |
| HEAD efetivo do fork | `83ac953e4599944b195feb43cb4f57d80467eb8f` |
| Estado inicial | Ambos os worktrees limpos; submódulo inicializado e alinhado |
| Toolchain normativa | `package.json`: `bun@1.3.14` |
| Bun ambiente do operador | `1.4.2`; não é a versão candidata |
| Bun dos baselines | `1.3.14+0d9b296af`, Linux x86_64, cópia temporária |
| Lock do fork, SHA-256 | `2139ed0df09a7e9cbcfb2190f87de5790c2537c4ae03fffb2e3db54ba5213ec2` |

O binário temporário veio da [release oficial Bun 1.3.14](https://github.com/oven-sh/bun/releases/tag/bun-v1.3.14),
arquivo `bun-linux-x64.zip`. SHA-256 do zip:
`951ee2aee855f08595aeec6225226a298d3fea83a3dcd6465c09cbccdf7e848f`;
do executável extraído:
`9fd36f87e4b90b07632b987a2e4ec81ca15a62c81bf983190cea6d715be2ad74`.
O checksum do zip foi comparado com `SHASUMS256.txt` da mesma release;
isso não constitui verificação de assinatura. A instalação do operador não foi alterada.

Preparação local em `/tmp/positronic-f3p-20261019/`. Para reproduzir os
baselines, disponibilizar esse Bun em PATH, inclusive para subprocessos:

```bash
export PATH=/tmp/positronic-f3p-20261019/tools/bun-linux-x64:$PATH
cd /home/bill/Projects/alternative-positronic/source/opencode
bun --revision
bun install --frozen-lockfile --ignore-scripts
bun run docs:capabilities:check
cd ../..
./positronic/scripts/positronic-typecheck.sh
```

A instalação congelada terminou com exit 0 e manteve o hash do lock.
`--ignore-scripts` evita hooks/postinstall nesta preparação; não homologa
dependências nativas nem substitui a instalação de build de F3.A. O build
deve revisar os scripts necessários, executá-los em estágio isolado e
preservar o lock; o `build.ts` daquela versão continha instalações adicionais, que
devem ser contidas com a preparação explícita e `--skip-install`.

## Registro histórico exigido para o build F3.A

1. Registrar `git rev-parse HEAD`, `git ls-tree HEAD source/opencode`,
   `git submodule status`, HEAD/status do fork e status do superprojeto.
2. Exigir igualdade entre gitlink e HEAD. Inicializar pelo gitlink, sem
   `submodule update --remote`; divergência impede o build candidato.
3. Registrar Bun efetivo, hash do lock, bases/digests de
   [docker-bases.md](./docker-bases.md), plataforma, argumentos, hashes dos
   templates/assets/patches e saída dos checks.
4. Build de trabalho deve guardar diff binário e manifesto/hash dos arquivos
   novos fora do contexto, identificando o estado sujo na procedência.
   Aceite final exige fontes commitadas e worktrees limpos.
5. Usar `positronic:dev-<../sha-curto>` local. Mudanças C03–C12 e os documentos
   de F3.P exigem registrar uma nova revisão antes de construir; o SHA
   inicial acima não identifica essas mudanças futuras.

Após RP4/F3.8, substituir o gitlink por commit do monorepo, base upstream
e lista/hash dos patches. O registro continua local em F3; publicação e
`release-manifest.json` pertencem a F4.

Resultados e evidências: [baseline de F3.P](./POSITRONIC_F3_BASELINE_2026-10-19.md).

## Implementação histórica F3.A

Na versão F3.A, o script `positronic/scripts/positronic-docker-build.py` materializava o registro
por build e exigia gitlink/HEAD alinhados e fontes limpas no aceite. Builds
`--allow-dirty` guardam patches/hashes e têm identificação própria. Ver
[runtime OCI](../../../docs/guides/docker-runtime.md) e [relatório F3.A](./POSITRONIC_F3_DOCKER_2026-10-19.md).
