<p align="center">
  <img src="docs/assets/readme/banner.webp" width="880" alt="Positronic. More science. Less busywork. Connected scientific intelligence.">
</p>

<p align="center">
  <a href="README.br.md">Português</a>
  &nbsp;·&nbsp;
  <a href="README.es.md">Español</a>
  &nbsp;·&nbsp;
  <a href="docs/README.md">Documentation</a>
  &nbsp;·&nbsp;
  <a href="LICENSE">MIT</a>
</p>

Positronic is a persistent Linux agent for research and development teams. It keeps projects, authorized tools, reusable procedures and the record of the work in one place. The people doing the science keep the decision.

The terminal connects to the configured `opencode serve` instance. That server owns sessions and the Positronic services. The interface below is a development capture of that terminal, ready for a request.

<p align="center">
  <img src="docs/assets/readme/launcher.webp" width="880" alt="Positronic terminal with an empty request field.">
</p>

## Built to keep the work together

Scientific work scatters documents, data, scripts, protocols and decisions. Positronic is the operational layer that holds them in a project context, with a person at both ends: the team sets the bounds, and the team reviews the result.

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <img src="docs/assets/readme/icon-connections.png" width="84" alt="Three connected nodes."><br><br>
      <strong>Capacity</strong><br>
      <sub>Projects, files and the tools a team authorizes share one working context.</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="docs/assets/readme/icon-modularity.png" width="84" alt="A grid of modules with one node in focus."><br><br>
      <strong>Method</strong><br>
      <sub>Reusable procedures live as skills. A proposed skill waits for human review.</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="docs/assets/readme/icon-knowledge.png" width="84" alt="A small knowledge graph."><br><br>
      <strong>Continuity</strong><br>
      <sub>The journal records the work. Global memory stores authorized evidence with scope and provenance.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/readme/fragmentado.webp" width="880" alt="Conceptual comparison of scattered research resources and the same resources linked by project context, ending in human review.">
</p>

<p align="center"><sub>Conceptual drawing. It proposes a way to coordinate work. It is not a capture of the application.</sub></p>

## What this checkout contains

The native build and installation guide targets Linux x86-64. Managed MCP servers run in Docker. A native installation can run without Docker when it has no Docker MCP dependency and no pending Docker ownership. Whether a feature is available depends on the installed build, its configuration and its permissions.

- **Projects and identity.** A registry and navigator select the project for a session. Global instructions and a project capsule carry context and policy.
- **Journal, memory and Dream.** The journal records notes. Global memory stores and retrieves evidence. Dream is opt-in consolidation of authorized sources.
- **Goals and routines.** A goal belongs to a session. Schedules persist work for later. An optional heartbeat repeats one instruction in its own global session.
- **Skills.** Skill Workshop stages changes for an operator to review before they are published.
- **Connected tools.** Managed MCP servers expose tools through a catalog and a lifecycle, with separate controls for host operations and policy.

<p align="center">
  <img src="docs/assets/readme/journal.webp" width="880" alt="Journal Navigator listing notes and the content of the selected note.">
</p>

<p align="center"><sub>Journal Navigator in a development build. What a deployment retains depends on its configuration. The screen does not establish an external audit.</sub></p>

[Projects](docs/reference/capabilities/projects/README.md) · [Journal, memory and Dream](docs/reference/capabilities/memory/README.md) · [Goals, schedules and heartbeat](docs/reference/capabilities/automation/README.md) · [Skills](docs/reference/capabilities/skills/README.md) · [Runtime and MCP](docs/reference/capabilities/runtime/README.md)

## How the work is shaped

The team defines the context. Modules help organize the execution. Scientists validate. The drawing is the conceptual architecture, in Portuguese, which is the first editorial language of the product. The [architecture guide](docs/concepts/architecture.md) describes the running system.

<p align="center">
  <img src="docs/assets/readme/arquitetura.webp" width="880" alt="Conceptual architecture: a team sets bounds, apps, skills and memory contribute to a documented output, and the team reviews the decision.">
</p>

A skill follows an explicit path. Proposal, human review, a planned check, human approval, then conditional use. The gates in the drawing describe the intended governance.

<p align="center">
  <img src="docs/assets/readme/skills.webp" width="880" alt="Conceptual skill path from proposal through human review, a planned test, human approval and conditional use.">
</p>

A result worth keeping can be traced from source, through tool and method, to parameters, a documented output and a human reading. The effective record depends on the workflow and on the deployment.

<p align="center">
  <img src="docs/assets/readme/rigor.webp" width="880" alt="Conceptual traceability flow from source and method to parameters, a documented output and human review.">
</p>

## Across fields of work

The same agent can be aimed at different scientific work. These marks are examples. They are not a published catalog of apps.

<table>
  <tr>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-literature.png" width="84" alt="Two documents joined by a node."><br><br>
      <strong>Literature</strong>
    </td>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-data.png" width="84" alt="A data field with a trend."><br><br>
      <strong>Data</strong>
    </td>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-planning.png" width="84" alt="A planning grid."><br><br>
      <strong>Experiments</strong>
    </td>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-modeling.png" width="84" alt="A model linked to a record."><br><br>
      <strong>Modeling</strong>
    </td>
  </tr>
</table>

## On your machines

The public distribution is free under the [MIT license](LICENSE). Model providers, infrastructure and optional services can have their own cost. Where files are stored and where a model processes them are separate choices. A local or private model, when configured, keeps scientific content off an external provider. A remote provider receives what that provider needs in order to run.

Read the [operator and trust model](docs/concepts/security-and-trust.md) before exposing the server or granting access.

## Get started

- [Requirements](docs/getting-started/requirements.md)
- [Build and install from source](docs/getting-started/installation.md)
- [Start your first session](docs/getting-started/first-session.md)
- [Configure the agent](docs/guides/configuration.md)
- [Security and trust](docs/concepts/security-and-trust.md)

## Documentation and release

- [Public documentation](docs/README.md)
- [Interface inventory](docs/reference/inventory.md)
- [Capabilities by domain](docs/reference/capabilities/README.md)
- [TUI slash commands](docs/reference/slash-commands.md), [CLI](docs/reference/cli.md) and [HTTP APIs](docs/reference/api.md)
- [Legacy OCI recovery](docs/legacy/docker-p6-recovery.md)

**0.1.1** is the first public release target. The release notes describe the prepared changes, the qualification status and the relationship to OpenCode. The fork keeps a pinned OpenCode commit and applies selective backports. OpenCode v2.4.1 was the reference for the November refactor evaluation. Publication of the final 0.1.1 artifact is still pending. [Release notes](docs/reference/realease/0.1.1.md)

## Development

The monorepo keeps the application and workspaces in `packages/`. Build and runtime support live in `positronic/`, development records in `positronic/docs/`, and upstream provenance in `positronic/upstream/`. Use Bun **1.4.2** for checkout work.

[Contributing](CONTRIBUTING.md) · [Agent instructions](AGENTS.md) · [Test guide](TEST-GUIDE.md)

<details>
<summary>How to read the figures</summary>

<br>

The banner, the icons and the wide cards are brand and concept art from the Positronic visual system. The terminal and the Journal Navigator are captures of the interface in development.

The conceptual cards label themselves as conceptual. They describe an intended shape for the work. Behavior of an installation is the behavior of that build, that configuration and those permissions. The [architecture guide](docs/concepts/architecture.md) and the [capability reference](docs/reference/capabilities/README.md) are the place to check a contract.

</details>
