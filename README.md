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

Positronic is a persistent agent for research and development teams. It keeps projects, authorized tools, reusable procedures and the record of the work in one place. The people doing the science keep the decision.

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

Release 0.1.1 installs on Linux x86-64 with glibc and AVX2, on macOS Apple Silicon, and on Windows x64. [Install](#install) records the evidence for each system. Managed MCP servers run in Docker. A native installation can run without Docker when it has no Docker MCP dependency and no pending Docker ownership. Whether a feature is available depends on the installed build, its configuration and its permissions.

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

## Install

Release **0.1.1** is published at [v0.1.1](https://github.com/p-bean-labs/positronic/releases/tag/v0.1.1). The tag is immutable and points at commit `1c9188cdbf16a866d991eff0de95ebc681261a0d`. Commits after that one sit outside this release.

Download the installer from that tag, check its SHA-256, and then run it. The script prints the target, version, commit and archive hash, checks the archive, and then starts the packaged installer. `sh ./positronic-install --describe` on Linux or macOS, and `.\install.ps1 -Describe` on Windows, prints that identity and stops before the download.

Linux needs Python 3.11.4 or newer to extract the archive, plus Git, ripgrep, glibc, AVX2 and OpenSSL 3 (`libcrypto.so.3`). macOS and Windows need Python 3.11 or newer, Git and ripgrep. The script's first check asks for Python 3.11 or newer. On Linux, extraction then requires 3.11.4.

A new installation uses the `standalone` profile, loopback port 4096, and the account home as the parent of `Projects/`. Press Enter to accept each default. Start at login is a separate choice. On Linux, leaving the service running outside the login session, lingering, is a separate choice. The `standalone` profile does not start Docker.

Removal keeps the agent home, the database, history, configuration, backups and projects. Deleting that preserved state uses the `uninstall` asset from the same tag and requires the word `PURGE` at the prompt.

### Linux x86-64

```sh
curl -fsSL --output positronic-install \
  https://github.com/p-bean-labs/positronic/releases/download/v0.1.1/install
printf '%s  %s\n' 73f91d56402e7932741a79d3fbf5e4d72ce1a1ad71c9fdd6db300c9d110a459b positronic-install | sha256sum -c -
sh ./positronic-install
```

The archive in this release is `positronic-0.1.1-linux-x86_64.tar.gz`, SHA-256 `2974ad5d8e49d9aed8e20fd75a2fb7779739b681bc83ad414f41f04034210a17`.

### macOS Apple Silicon

```sh
curl -fsSL --output positronic-install \
  https://github.com/p-bean-labs/positronic/releases/download/v0.1.1/install
printf '%s  %s\n' 73f91d56402e7932741a79d3fbf5e4d72ce1a1ad71c9fdd6db300c9d110a459b positronic-install | shasum -a 256 -c -
sh ./positronic-install
```

The archive is `positronic-0.1.1-macos-arm64.pkg`, SHA-256 `9e2568b873953266f139029e08129718377cdd2dad4cb4fcb2b43c1ea6180cf5`. The package is unsigned and unnotarized. The installer accepts Apple Silicon and refuses another Mac architecture.

### Windows x64

```powershell
Invoke-WebRequest -Uri https://github.com/p-bean-labs/positronic/releases/download/v0.1.1/install.ps1 -OutFile install.ps1
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath .\install.ps1).Hash
if ($hash -ne '4AF242654E8ADC23815711B15A3F025A7516D04E2919D5B235B40DA28258F1B8') { throw 'SHA-256 mismatch' }
powershell -NoProfile -File .\install.ps1
```

The archive is `positronic-0.1.1-windows-x64.zip`, SHA-256 `6f3b91db71b482ee75bae39c3b75b5e945098056fb945d83e300989ba7f82986`. The executable is unsigned. Local PowerShell policy can block the script.

### Evidence for 0.1.1

The interactive qualification of these published files is open on all three systems. The table separates the automated evidence for this commit from the checks that still need a person at the machine.

| System | Exercised on commit `1c9188cd` | Still open |
| --- | --- | --- |
| Linux x86-64, glibc and AVX2 | The release matrix on Ubuntu 24.04 built this archive and checked its identity: version, commit, inventory, bundled libraries and the executable version. Linux verify-download checked the attestation, the hashes and the installer with `--verify-only`. It did not run the installed lifecycle. A packed removal of this tar passed on a Linux host. The public download matched the tag. | A guided session on these bytes, with deferred start, start at login and a first terminal turn. That session exists for commit `a7cab5a4ba` on an Ubuntu 24.04.5 virtual machine. |
| macOS Apple Silicon | The same matrix, on a macOS 15 arm64 runner, ran the guided installer, the readiness check, the installed-session check, stop, reinstall, removal and purge. | Gatekeeper, a browser download, and the LaunchAgent after logout and login. |
| Windows x64 | The same matrix, on a Windows Server 2025 runner, ran that guided cycle and recorded the refusal under `ExecutionPolicy Restricted`. | An interactive Windows 11 session: SmartScreen, the browser mark `Zone.Identifier`, and the logon task after sign-in. |

The source build and the manual archive procedure are in the [installation guide](docs/getting-started/installation.md). Read the [requirements](docs/getting-started/requirements.md) before installing.

## Get started

- [Install release 0.1.1](#install)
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

**0.1.1** is the published release, commit `1c9188cdbf16a866d991eff0de95ebc681261a0d`. The [install section](#install) records which systems have exercised these files. The notes describe the changes prepared for this version and the relationship to OpenCode. The fork keeps a pinned OpenCode commit and applies selective backports. OpenCode v2.4.1 was the reference for the November refactor evaluation. [Release notes](docs/reference/realease/0.1.1.md)

## Development

The monorepo keeps the application and workspaces in `packages/`. Build and runtime support live in `positronic/`, development records in `positronic/docs/`, and upstream provenance in `positronic/upstream/`. Use Bun **1.4.2** for checkout work.

[Contributing](CONTRIBUTING.md) · [Agent instructions](AGENTS.md) · [Test guide](TEST-GUIDE.md)

<details>
<summary>How to read the figures</summary>

<br>

The banner, the icons and the wide cards are brand and concept art from the Positronic visual system. The terminal and the Journal Navigator are captures of the interface in development.

The conceptual cards label themselves as conceptual. They describe an intended shape for the work. Behavior of an installation is the behavior of that build, that configuration and those permissions. The [architecture guide](docs/concepts/architecture.md) and the [capability reference](docs/reference/capabilities/README.md) are the place to check a contract.

</details>
