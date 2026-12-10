<p align="center">
  <img src="docs/assets/readme/banner.webp" width="880" alt="Positronic wordmark. Scientific R&D operating system. More science. Less busywork. Connected scientific intelligence.">
</p>

<h1 align="center">Positronic</h1>

<p align="center">
  <strong>A persistent agent for research and development teams.</strong><br>
  Projects, authorized tools, reusable procedures and the record of the work stay in one place, and the people doing the science keep the decision.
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

<p align="center">
  <a href="https://github.com/p-bean-labs/positronic/actions/workflows/check.yml"><img src="https://github.com/p-bean-labs/positronic/actions/workflows/check.yml/badge.svg" alt="check workflow status"></a>
  <a href="https://github.com/p-bean-labs/positronic/releases/latest"><img src="https://img.shields.io/github/v/release/p-bean-labs/positronic?label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/p-bean-labs/positronic" alt="MIT license"></a>
</p>

<p align="center">
  <strong>Release 0.1.1</strong> · Linux x86-64 · macOS Apple Silicon · Windows x64 · <a href="#install">Install</a> · <a href="docs/README.md">Documentation</a>
</p>

> **Scope.** This page describes the product and the published release. What an installation does depends on its build, its configuration and its permissions; the [architecture guide](docs/concepts/architecture.md) and the [capability reference](docs/reference/capabilities/README.md) are where a contract is stated. Release **0.1.1** is the published install, and [Install](#install) records what has and has not been exercised on those files.

The terminal connects to the configured `opencode serve` instance, the server that owns sessions and the Positronic services. The interface below is a development capture of that terminal, ready for a request.

<p align="center">
  <img src="docs/assets/readme/launcher.webp" width="880" alt="Positronic terminal with an empty request field.">
</p>

## What Positronic does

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

> Conceptual drawing. It proposes a way to coordinate work; it is not a capture of the application.

- **Projects and identity.** A registry and navigator select the project for a session. Global instructions and a project capsule carry context and policy.
- **Journal, memory and Dream.** The journal records notes. Global memory stores and retrieves evidence. Dream is opt-in consolidation of authorized sources.
- **Goals and routines.** A goal belongs to a session. Schedules persist work for later. An optional heartbeat repeats one instruction in its own global session.
- **Skills.** Skill Workshop stages changes for an operator to review before they are published.
- **Connected tools.** Managed MCP servers expose tools through a catalog and a lifecycle, with separate controls for host operations and policy.

<p align="center">
  <img src="docs/assets/readme/journal.webp" width="880" alt="Journal Navigator listing notes and the content of the selected note.">
</p>

> Journal Navigator in a development build. What a deployment retains depends on its configuration; the screen does not establish an external audit.

[Projects](docs/reference/capabilities/projects/README.md) · [Journal, memory and Dream](docs/reference/capabilities/memory/README.md) · [Goals, schedules and heartbeat](docs/reference/capabilities/automation/README.md) · [Skills](docs/reference/capabilities/skills/README.md) · [Runtime and MCP](docs/reference/capabilities/runtime/README.md)

## A session, end to end

1. Run `positronic` to open the terminal connected to the configured server.
2. Enter `/connect` and follow the provider's authentication flow. Keep credentials private, and review the provider's terms and costs.
3. Enter `/models` and select an available model.
4. Start with a small request, such as asking the agent to explain what it can access. Review its proposed or completed actions and the effective permissions.
5. Use `/projects-navigator` to select a registered project, or `/project-create` to create one with the agent.

Type `/` to discover the commands available in the current context. [Start your first session](docs/getting-started/first-session.md) has the same steps with the notes that matter on a real machine.

## How the work is shaped

The team defines the context. Modules help organize the execution. Scientists validate. The drawing is the conceptual architecture, in Portuguese, which is the first editorial language of the product. The [architecture guide](docs/concepts/architecture.md) describes the running system.

<p align="center">
  <img src="docs/assets/readme/arquitetura.webp" width="880" alt="Conceptual architecture: a team sets bounds, apps, skills and memory contribute to a documented output, and the team reviews the decision.">
</p>

> Conceptual representation. The components illustrate an architecture view; they do not prove published features.

A skill follows an explicit path: proposal, human review, a planned check, human approval, then conditional use. The gates in the drawing describe the intended governance.

<p align="center">
  <img src="docs/assets/readme/skills.webp" width="880" alt="Conceptual skill path from proposal through human review, a planned test, human approval and conditional use.">
</p>

> Conceptual drawing of the intended governance of a skill. It is not a capture of the application.

A result worth keeping can be traced from source, through tool and method, to parameters, a documented output and a human reading. The effective record depends on the workflow and on the deployment.

<p align="center">
  <img src="docs/assets/readme/rigor.webp" width="880" alt="Conceptual traceability flow from source and method to parameters, a documented output and human review.">
</p>

> Conceptual drawing of traceability. The effective record depends on the workflow and on the deployment.

## Install

Release **0.1.1** installs on Linux x86-64 with glibc and AVX2, on macOS Apple Silicon, and on Windows x64. Managed MCP servers run in Docker; a native installation can run without Docker when it has no Docker MCP dependency and no pending Docker ownership.

The tag [v0.1.1](https://github.com/p-bean-labs/positronic/releases/tag/v0.1.1) is immutable and points at commit `1c9188cdbf16a866d991eff0de95ebc681261a0d`. Commits after that one sit outside this release. Download the installer from that tag, check its SHA-256, and then run it: the script prints the target, version, commit and archive hash, checks the archive, and starts the packaged installer. `sh ./positronic-install --describe` on Linux or macOS, and `.\install.ps1 -Describe` on Windows, prints that identity and stops before the download.

| System | Required to install 0.1.1 | Note |
| --- | --- | --- |
| Linux x86-64, glibc and AVX2 | A systemd user manager, Python 3.11.4 or newer, OpenSSL 3 (`libcrypto.so.3`), Git and ripgrep. | The installer's first check asks for Python 3.11 or newer; extracting the tar then needs 3.11.4. |
| macOS Apple Silicon | Python 3.11 or newer, Git and ripgrep. | Extraction uses `pkgutil`; optional login start uses `launchctl`. The package is unsigned and unnotarized. |
| Windows x64 | Python 3.11 or newer available as `py -3`, Git, ripgrep and PowerShell. | Extraction expands a zip; optional logon start uses Task Scheduler. The executable is unsigned. |

A new installation uses the `standalone` profile, loopback port 4096, and the account home as the parent of `Projects/`. Press Enter to accept each default. Start at login is a separate choice; on Linux, leaving the service running outside the login session, lingering, is a separate choice. The `standalone` profile does not start Docker and cannot be used with configured Docker MCP servers. Using a model needs an account and credentials for a supported provider. Read the [requirements](docs/getting-started/requirements.md) before installing.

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

### What has been exercised on 0.1.1

The interactive qualification of these published files is open on all three systems. The full table, including the Linux session that exists for commit `a7cab5a4ba` on an Ubuntu 24.04.5 virtual machine, is in [Evidence for 0.1.1](docs/getting-started/installation.md#evidence-for-011).

| System | Exercised on commit `1c9188cd` | Still open |
| --- | --- | --- |
| Linux x86-64, glibc and AVX2 | The release matrix on Ubuntu 24.04 built the archive and checked its identity; verify-download checked the attestation, the hashes and the installer with `--verify-only`; a packed removal of this tar passed on a Linux host. | A guided session on these bytes: deferred start, start at login and a first terminal turn. |
| macOS Apple Silicon | The same matrix, on a macOS 15 arm64 runner, ran the guided installer, the readiness check, the installed session, stop, reinstall, removal and purge. | Gatekeeper, a browser download, and the LaunchAgent after logout and login. |
| Windows x64 | The same matrix, on a Windows Server 2025 runner, ran that guided cycle and recorded the refusal under `ExecutionPolicy Restricted`. | An interactive Windows 11 session: SmartScreen, the browser mark `Zone.Identifier`, and the logon task after sign-in. |

### Verify, remove and upgrade

**Verify.** The digests above cover the installer and the archive. The published files also carry a GitHub build attestation, which you can check yourself after downloading an archive:

```sh
gh attestation verify positronic-0.1.1-linux-x86_64.tar.gz --repo p-bean-labs/positronic
gh attestation verify positronic-0.1.1-macos-arm64.pkg --repo p-bean-labs/positronic
gh attestation verify positronic-0.1.1-windows-x64.zip --repo p-bean-labs/positronic
```

The [verification procedure](docs/getting-started/installation.md#verify-versioned-release-assets) checks the manifest, the attestation and the archive before anything runs.

**Remove.** Removal keeps the agent home, the database, history, configuration, backups and projects. For an installation whose record includes `installationInventory`, run the packaged uninstaller from a verified copy of the installed release:

```sh
"$RELEASE/uninstall"
```

```powershell
& "$Release\uninstall.ps1"
```

To delete the preserved state as well, add `--purge` or `-Purge` and type `PURGE` at the prompt. The [removal procedure](docs/getting-started/installation.md#remove-an-existing-linux-installation) describes what is kept, what is deleted and when the uninstaller leaves the installation unchanged.

**Upgrade.** Guided upgrade from one published package to a newer one awaits a recorded qualification. Until then, follow the [Linux upgrade procedure](docs/getting-started/installation.md#upgrade-an-existing-linux-installation) or the [macOS and Windows procedure](docs/getting-started/installation.md#macos-and-windows): verify the newer package, keep the previous one for recovery, reconcile sessions, pending inputs and jobs, and stop the service before switching.

## Cost, data and trust

The public distribution is free under the [MIT license](LICENSE). Model providers, infrastructure and optional services can have their own cost. Where files are stored and where a model processes them are separate choices: a local or private model, when configured, keeps scientific content off an external provider, and a remote provider receives what it needs in order to run.

Positronic does not include usage analytics or crash reporting. The runtime makes one periodic request on its own: about once an hour it refreshes its model catalog from `models.opencode.ai`, sending no content beyond a User-Agent that names the version and the client. Set `OPENCODE_DISABLE_MODELS_FETCH=1` in the server's environment to turn it off. Model providers and MCP servers are contacted when you configure or use them, and an OpenTelemetry exporter stays off until you set `OTEL_EXPORTER_OTLP_ENDPOINT`.

Read the [operator and trust model](docs/concepts/security-and-trust.md) before exposing the server or granting access.

## Relationship to OpenCode

Positronic is built on a selectively maintained fork of [OpenCode](https://github.com/anomalyco/opencode). The fork keeps a pinned upstream commit and applies audited backports; `opencode serve` is the server the terminal connects to.

| Reference | Role |
| --- | --- |
| Positronic **0.1.1** | Positronic's own public version, at commit `1c9188cdbf16a866d991eff0de95ebc681261a0d`. |
| OpenCode commit `3dd1b3053979971d8eb03ef37b29de07b892d95c` | Pinned source base in the [patch catalog](positronic/upstream/patches.json). |
| OpenCode **v2.4.1** | Reference release for the November 25 refactor evaluation. |

The two version lines are independent and do not imply feature parity. The [release notes](docs/reference/release/0.1.1.md#relationship-to-opencode) have the full table and the limits of the evaluation.

## Documentation

- [Public documentation](docs/README.md)
- [Requirements](docs/getting-started/requirements.md) and [installation guide](docs/getting-started/installation.md)
- [First session](docs/getting-started/first-session.md) and [configuration](docs/guides/configuration.md)
- [Architecture](docs/concepts/architecture.md) and [operator and trust model](docs/concepts/security-and-trust.md)
- [Interface inventory](docs/reference/inventory.md) and [capabilities by domain](docs/reference/capabilities/README.md)
- [TUI slash commands](docs/reference/slash-commands.md), [CLI](docs/reference/cli.md) and [HTTP APIs](docs/reference/api.md)
- [Release notes](docs/reference/release/README.md), including [0.1.1](docs/reference/release/0.1.1.md)
- [Legacy OCI recovery](docs/legacy/docker-p6-recovery.md)

## Development

The monorepo keeps the application and workspaces in `packages/`. Build and runtime support live in `positronic/`, development records in `positronic/docs/`, and upstream provenance in `positronic/upstream/`. Use Bun **1.4.2** for checkout work.

[Contributing](CONTRIBUTING.md) · [Agent instructions](positronic/AGENTS.md) · [Test guide](TEST-GUIDE.md)

`CONTRIBUTING.md` and `TEST-GUIDE.md` are written in Portuguese; the public documentation under `docs/` is in English.

Maintained by Bill Kopp for Positronic Bean Labs.

<details>
<summary>How to read the figures and the claims</summary>

<br>

The banner, the icons and the wide cards are brand and concept art from the Positronic visual system. The terminal and the Journal Navigator are captures of the interface in development. The conceptual cards identify themselves as conceptual, describe an intended shape for the work, and are written in Portuguese, the first editorial language of the product.

The behaviour of an installation is the behaviour of that build, that configuration and those permissions. The [architecture guide](docs/concepts/architecture.md), the [capability reference](docs/reference/capabilities/README.md) and the [release notes](docs/reference/release/0.1.1.md) are where a contract or a limit is stated.

</details>
