# Positronic public documentation

This tree organizes documentation by task. [Architecture](concepts/architecture.md) describes the product and its status. It describes the checkout and its supported interfaces; availability and behavior depend on the installed release and its configuration.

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
│   ├── slash-commands.md
│   └── capabilities/      # technical contracts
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

- [Slash commands](reference/slash-commands.md)
- [Capability contracts](reference/capabilities/README.md)

Troubleshooting guides are planned. The capability reference describes service contracts from the checkout; verify behavior against the installed release and its configuration.
