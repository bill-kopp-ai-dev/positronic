<p align="center">
  <img src="assets/readme/banner.webp" width="720" alt="Positronic. More science. Less busywork. Connected scientific intelligence.">
</p>

<p align="center">
  <a href="../README.md">Project README</a>
  &nbsp;·&nbsp;
  <a href="../README.br.md">Português</a>
  &nbsp;·&nbsp;
  <a href="../README.es.md">Español</a>
</p>

# Positronic public documentation

Positronic is a persistent agent for research and development teams. This tree organizes documentation by task. [Architecture](concepts/architecture.md) describes the product and its status. It describes the checkout and its supported interfaces; availability and behavior depend on the installed release and its configuration. The figures on the [project README](../README.md) introduce the product. The pages below are the operational reference.

```text
docs/
├── README.md
├── getting-started/
│   ├── requirements.md
│   ├── installation.md
│   └── first-session.md
├── concepts/
│   ├── architecture.md
│   └── security-and-trust.md
├── guides/
│   ├── configuration.md
│   └── mcp.md             # MCP mounts
├── reference/
│   ├── inventory.md       # interfaces and availability
│   ├── api.md
│   ├── cli.md
│   ├── release/          # public release notes
│   ├── slash-commands.md
│   ├── slash-commands/    # individual commands
│   └── capabilities/
│       ├── agent/
│       ├── projects/
│       ├── memory/
│       ├── automation/
│       ├── skills/
│       └── runtime/       # MCP, VCS, images, policy, deployment
├── troubleshooting/       # diagnosis (planned)
└── legacy/
    └── docker-p6-recovery.md
```

## Get started

- [Requirements](getting-started/requirements.md)
- [Install a native release](getting-started/installation.md)
- [First session](getting-started/first-session.md)
- [Configuration](guides/configuration.md)

## Learn

- [Architecture](concepts/architecture.md)
- [Operator and trust model](concepts/security-and-trust.md)

<a id="operar-e-recuperar"></a>
## Operate and recover

- [MCP mounts](guides/mcp.md)
- [Legacy P6 recovery](legacy/docker-p6-recovery.md), only for identified P6 Docker installations

## Reference

- [Release notes](reference/release/README.md)
- [Slash commands](reference/slash-commands.md)
- [Interface inventory](reference/inventory.md)
- [CLI](reference/cli.md)
- [HTTP APIs](reference/api.md)
- [Capability contracts](reference/capabilities/README.md)
- [Agent tools](reference/capabilities/tools/README.md)

Troubleshooting guides are planned. The capability reference describes service contracts from the checkout; verify behavior against the installed release and its configuration.
