# Install a native release

The source build and manual installer support Linux x86-64 with glibc and AVX2. For a clean installation, use an account without a Positronic deployment. A different state directory in the same account still shares its launcher and systemd unit. See [Requirements](requirements.md) before installing. Public package publication is pending. The [macOS and Windows preview](#macos-and-windows-preview) documents the candidate installation and removal commands.

## Build a release

From a clean checkout, select the absolute path to Bun 1.4.2 and a new output directory outside the repository:

```sh
BUN=/absolute/path/to/bun
"$BUN" --version
BUILD_DIR="/tmp/positronic-native-$(date -u +%Y%m%dT%H%M%SZ)"
python3 positronic/scripts/positronic-native-build.py --bun "$BUN" --output "$BUILD_DIR"
```

The build requires a clean checkout for a candidate. `--allow-dirty` produces development output that the installer and packager reject. With `--version 0.1.1`, a clean build reports that version through the executable and in `build.json`. Without `--version`, it reports a local version that includes the commit and source digest. Review `"$BUILD_DIR/release/build.json"` and `"$BUILD_DIR/build-record.json"` for the version, commit, platform, runtime requirements, and inventory.

## Prepare a distribution candidate

From the checkout, run the packager against a clean build:

```sh
python3 positronic/scripts/positronic-native-package.py pack \
  --release "$BUILD_DIR/release" --output "$BUILD_DIR/package"
```

`package-record.json` records the SHA-256 of the archive and separately lists the hashes of the executable and the release inventory. The record identifies the package as a local candidate and lists pending installation or removal components. Packaging for publication requires all installation and removal components. The distribution digest covers the exact archive tested and uploaded.

| Target | Archive | Executable in `release/` | Bundled native libraries |
| --- | --- | --- | --- |
| Linux x86-64 with glibc and AVX2 | `positronic-<version>-linux-x86_64.tar.gz` | `opencode`, exposed as `positronic` by the installer | `libopentui.so`, `libfff_c.so` |
| macOS Apple Silicon | `positronic-<version>-macos-arm64.pkg` | `positronic` | `libopentui.dylib`, `libfff_c.dylib` |
| Windows 11 x64 | `positronic-<version>-windows-x64.zip` | `positronic.exe` | `opentui.dll`, `fff_c.dll` |

The executables embed the terminal and file-search libraries. All payloads include the example configuration, templates, licenses, and `build.json`. The Linux payload includes the Python installer and its modules, the server wrapper, systemd unit, seed helper, and MCP reconciler. Linux requires the host tools and OpenSSL listed in [Requirements](requirements.md). The macOS payload is packaged with `pkgbuild` on macOS, and uses `pkgutil` for extraction and `launchctl` for optional login start. The Windows payload uses PowerShell and the Task Scheduler for its planned logon option. Git and ripgrep remain host tools. The candidate archives passed extraction and version checks on Ubuntu 24.04 x64, macOS 15 arm64, and Windows Server 2025 x64. Complete candidates also include per-user installers and removal commands. See the [macOS and Windows candidate instructions](#macos-and-windows-preview) for qualification limits.

## Verify versioned release assets

Use this procedure once an immutable release is published. Start with the explicit version and full commit SHA from the release announcement. Use Git, an authenticated GitHub CLI with `gh attestation verify`, Python 3.11 or newer, and the verifier from a trusted Positronic checkout.

In a fresh directory, download `native-release.json` and the asset you intend to use from the same tag. The guided entry is `install` on Linux and macOS or `install.ps1` on Windows. For manual installation, select the corresponding archive in the table above. All are available under `https://github.com/p-bean-labs/positronic/releases/download/v<version>/` when that version is published.

```sh
gh release download "v$VERSION" --repo github.com/p-bean-labs/positronic \
  --pattern native-release.json --pattern "$ASSET"
python3 "$CHECKOUT/positronic/scripts/positronic-native-release.py" verify-public \
  --version "$VERSION" --commit "$COMMIT" --manifest native-release.json --asset "$ASSET"
```

```powershell
gh release download "v$Version" --repo github.com/p-bean-labs/positronic `
  --pattern native-release.json --pattern $Asset
if ($LASTEXITCODE -ne 0) { throw 'Release download failed' }
py -3 "$Checkout\positronic\scripts\positronic-native-release.py" verify-public `
  --version $Version --commit $Commit --manifest native-release.json --asset $Asset
if ($LASTEXITCODE -ne 0) { throw 'Release verification failed' }
```

Continue only if verification succeeds. The verifier checks the manifest's GitHub Actions attestation for `p-bean-labs/positronic`, `.github/workflows/native-release.yml`, `refs/heads/main`, and the expected commit. It resolves `v<version>` to the same commit, checks immutability and the GitHub asset digests, and compares the selected file's SHA-256 with the attested manifest. [GitHub artifact attestation verification](https://cli.github.com/manual/gh_attestation_verify)

Use `sh ./install --describe` on Linux or macOS, or `.\install.ps1 -Describe` in PowerShell, to display the package identity without downloading it. When installing, the verified bootstrap displays the target, version, commit and hashes before download. It verifies the archive SHA-256, then verifies the extracted version, commit, target and inventory before invoking the packaged installer. The bootstrap supports `--verify-only` or `-VerifyOnly` to check the payload before making changes to the account.

For a published version, you can also verify and run `sh ./uninstall` on Linux or macOS, or `.\uninstall.ps1` on Windows. Select the asset from the version being removed. After a standard removal, read `version` and `commit` from the removed-installation record (`~/.config/positronic/native-removed.json` on Linux, `~/.positronic-native/native-removed.json` on macOS and Windows) and download that release's script. The script verifies its release archive and delegates to the packaged uninstaller, which uses the local record. Run it with `--purge` or `-Purge` and confirm in the terminal when you want to delete the preserved data. The scripts accept `--archive` or `-Archive` to verify and use a previously downloaded copy.

## Run the guided installer

After verifying the versioned script, run it in a terminal from your own account.

```sh
sh ./install
```

```powershell
.\install.ps1
```

Press Enter to use each displayed default. A new installation uses the `standalone` profile, port `4096`, and the account home as the parent of `Projects/`. The default state directory is `~/.positronic-new` on Linux and `~/.positronic-native/state` on macOS and Windows. You can select a private state directory directly under your account home. On Windows, select a new path so the installer can set its private ACL. The default starts the server immediately. Starting at login and, on Linux, enabling lingering are separate opt-ins. Linux login startup also starts the unit immediately. Docker on Linux requires a reachable Engine running Linux containers. Docker on macOS and Windows awaits qualification.

Linux flags use the same preflight as the prompts. This command selects standalone on port 4096 and starts the server.

```sh
sh ./install -- --profile standalone --port 4096 --start
```

Pass `--home` or `--projects` to select other paths. Use `--defer-start` to prepare the release and start it later, `--enable` for login startup, and `--linger` to enable service operation outside login sessions. For Docker, pass `--profile docker` and, when needed, `--docker-context` or `--docker-host`, with `--docker-engine` to require a specific Engine ID. PowerShell accepts `-StateDirectory`, `-Projects`, `-Port`, `-Login`, and `-DeferStart`. On macOS, the corresponding Unix flags include `--home`, `--projects`, `--port`, `--login`, and `--defer-start`.

For a registered installation, reexecution of the same release reuses its recorded paths, profile, port and startup policy. Reconcile sessions, pending inputs and jobs and stop the existing server before reexecuting. Use the [Linux manual upgrade procedure](#upgrade-an-existing-linux-installation) or the [macOS and Windows preview](#macos-and-windows-preview) for a newer package while guided upgrades await qualification. To return to a prior version, follow the applicable recovery procedure with the preserved release and backup.

If system policy blocks the script or executable, use the platform guidance in the [preview instructions](#macos-and-windows-preview) and follow your account administrator’s policy. After the server starts, open the installed launcher and use `/connect` in the first session to configure the provider.

## Verify and extract an archive

1. Select the explicit release version, commit, target, archive SHA-256, and inventory SHA-256 from a verified release record. For a local build, use the candidate record produced in the trusted build environment. For public releases, use [Verify versioned release assets](#verify-versioned-release-assets) on the archive and any separately downloaded install or uninstall script before using them.
2. Compare the archive SHA-256 before extracting. Use `sha256sum "$ARCHIVE"` on Linux, `shasum -a 256 "$ARCHIVE"` on macOS, or `Get-FileHash -Algorithm SHA256 -LiteralPath $Archive` in PowerShell. Stop on a mismatch.
3. Extract into a fresh private directory. Use `tar -xzf "$ARCHIVE" -C "$EXTRACT"` on Linux. On macOS, use `pkgutil --expand-full "$ARCHIVE" "$EXTRACT"` with a destination that does not exist yet. The payload is in `"$EXTRACT/Payload/release"`. On Windows, use `Expand-Archive -LiteralPath $Archive -DestinationPath $Extract`.
4. Check the extracted inventory and compare the platform, version, and commit with the verified record. With Python 3.11 or newer and the packager from the checkout, run the command below with the extracted `release/` path and values from step 1. Compare the reported `inventorySha256` with the verified record before executing the payload. Then compare the executable's `--version` output to the same record.

```sh
python3 positronic/scripts/positronic-native-package.py verify \
  --release "$RELEASE" --target "$TARGET" --version "$VERSION" --commit "$COMMIT"
```

## Install and start

On Linux, set `RELEASE` to the verified `release/` directory from the archive or the source build. Use an empty private state directory. This example uses the standalone profile and the account's home as the parent of `Projects/`.

```sh
mkdir -m 700 "$HOME/.positronic-new"
python3 "$RELEASE/positronic-native-install.py" \
  --release "$RELEASE" \
  --home "$HOME/.positronic-new" \
  --projects "$HOME" \
  --profile standalone \
  --start
```

The installer writes the user launcher, configuration and systemd unit and checks ownership and the server port. It starts the service with `--start` but does not enable startup at login or boot. `--enable` changes that policy; `--linger` additionally permits the user manager to run without a login. Choose these options deliberately. The default port is 4096; use `--port` if needed.

For a manually extracted Linux archive, pass `--archive-sha256 "$ARCHIVE_SHA256" --inventory-sha256 "$INVENTORY_SHA256"` with the verified digests. The versioned installer passes both after checking the archive and the extracted inventory. A source-build installation without an archive has no archive digest to record.

For Docker MCPs, use the `docker` profile and select the intended Engine using the installer's `--docker-context` or `--docker-host` and, where appropriate, `--docker-engine`. Confirm the Engine and account permissions first. Do not run another authority against the same home.

For an older Linux build directory that predates the packaged installer, use `positronic/scripts/positronic-native-install.py` from its matching checkout.

### Verify the installed release

```sh
positronic --version
systemctl --user status positronic-broker-native.service
positronic
```

If you deferred startup, run `systemctl --user start positronic-broker-native.service` first. The unit waits for an authenticated response from the configured loopback port and checks the server version and process that owns the state directory. Compare `positronic --version` with the build record, then open the TUI. See [First session](first-session.md) to configure a provider. If Docker MCPs are configured, check their readiness separately.

The local `native.json` records the prepared release. After the expected server passes authenticated readiness, `~/.local/share/positronic/native/deployment.lock` records the last healthy archive activation, including version, commit, operating system, architecture, and archive SHA-256. Preparing another release or failing to activate it leaves the last healthy record in place.

The installed supervisor checks the account lock used by installation, upgrade, and removal. An interrupted install leaves `~/.local/share/positronic/native/.install-pending` pointing to a backup. If the candidate is still running, use `positronic reconcile-activation` to recheck its identity, service policy, and readiness and finish recording the activation. If the check fails, stop the candidate, confirm that it released the state directory, and compare the unit, launchers, configuration, database, and startup policy with the backup's `deployment.json`. Restore the previous deployment as needed and reload the user manager before clearing the marker. Resume an interrupted removal with the verified uninstaller and the original purge option.

## Upgrade an existing Linux installation

1. Verify the new release and record the currently installed version, its verified release directory, and the existing deployment settings from `~/.config/positronic/native.json`. Identify the state home, projects directory, OpenCode configuration, port, startup policy, and any explicitly enabled Journal support.
2. Reconcile active sessions, pending inputs and jobs, then stop the authority with `systemctl --user stop positronic-broker-native.service`. Confirm that the service has stopped and the account has a consistent backup and its previous release available for recovery. For Docker installations, reconcile the Engine and managed MCP resources through the supported interfaces before switching releases.
3. Run the installer from the new verified `release/` with `--upgrade`, `--release`, `--home` set to the registered state directory, and `--start`. Preserve any explicit options from the existing deployment. This path requires the existing database and does not adopt a different state directory. Record the backup path the installer reports.
4. Check the version and service, and reopen the TUI to verify the existing data. If activation fails, check the installer's rollback result before retrying. Use the previous release and a compatible backup for recovery if the upgrade modified the database.

## Remove an existing Linux installation

For an installation whose account record includes `installationInventory`, use a verified, separately extracted copy of the installed release.

```sh
"$RELEASE/uninstall"
```

The uninstaller reconciles open sessions, pending inputs, and jobs. When that work is idle, it stops the identified user service and continues only after the authority has released the state directory and the unit is inactive. It disables login startup for that unit, removes the unit, launchers, and the active release directory named by the inventory, and checks that the managed process and its startup entries are gone, including on-demand startup for that unit. The account linger policy stays as it was. Other user services stay in place. A socket or path unit beside the Positronic unit stays for the manual procedure.

When sessions, pending inputs, or jobs are still open, or that work cannot be confirmed, the uninstaller leaves the installation unchanged.

Default removal keeps the agent HOME, the database and its session history, OpenCode configuration, installer backups, and projects. It also keeps earlier release directories, the account lock, and the account linger policy. It removes the active reference to the release that was just uninstalled: `~/.config/positronic/native.json` and `~/.local/share/positronic/native/deployment.lock`, plus the release directory named by that record.

It writes `~/.config/positronic/native-removed.json`. That file is a removed installation. It keeps the home, database, configuration, backups, projects, and service choices needed to reinstall with the preserved state or to delete that state later. When `deployment.lock` recorded a healthy archive, the file keeps that metadata in `activation`. The record stays a removed installation when that metadata is present. Read `version`, `commit`, and `archiveSha256` at the top of the file to identify the removed release. `activation` can name an earlier archive when a later release was prepared and then removed before it became the healthy activation.

The uninstaller prints the installed version, the user service, the removal scope, and the path of `native-removed.json`.

Reinstall with a verified installer for the release you select. It reuses the recorded state directory, database, configuration, and projects. After the new deployment is published, `native-removed.json` is retired.

The `uninstall` copy inside the removed release is deleted with that release. To delete the preserved data later, download and verify the uninstall script of the removed release:

1. From `native-removed.json`, take `version` and `commit`, and `archiveSha256` when it is present.
2. Follow [Verify versioned release assets](#verify-versioned-release-assets) for that version and commit. Download `native-release.json` and the `uninstall` asset from the same tag. The asset URL is `https://github.com/p-bean-labs/positronic/releases/download/v<version>/uninstall` when that version is published.
3. Continue only after verification succeeds. `sh ./uninstall --describe` shows the package identity. `sh ./uninstall --verify-only` checks the archive and stops before changing the account. Then run `sh ./uninstall --purge`, review the listed paths, and type `PURGE`.

To delete managed data during the original removal, while the extracted package is still on disk, run `"$RELEASE/uninstall" --purge`. The uninstaller lists the exact paths and the categories it will delete: database, history, configuration, state, and backups that this installation recorded. It states that the deletion is irreversible and waits for `PURGE` in the terminal before it changes the installation. Canceling, or running without a terminal, leaves the installation unchanged. Deletion is limited to that proven database, history, configuration, state, and backups. Projects, external configuration, credentials, Docker, Percival, and shared MCP resources stay. If a protected item is inside a selected directory, a link or redirect is unsafe, or ownership cannot be confirmed, that path is kept and the message explains how to resolve it. When managed MCP servers or executions still depend on the state being deleted, the uninstaller uses `positronic mcp server list`, `positronic mcp server deactivate`, and `positronic mcp server recover-runs` before removing that state. Those commands keep Docker images and shared MCP data.

If `installationInventory` is missing or does not agree with the registered unit, launchers, release, and managed data, or a recorded path was modified and its ownership cannot be confirmed, the uninstaller leaves the installation in place. Create the inventory with the qualified upgrade below, or follow the manual procedure. Keep any path whose ownership you cannot confirm.

A verified rerun creates the inventory for an older deployment that already has a registered state directory and database. Stop the service, then run the installer from that verified release with `--upgrade`, `--release`, and `--home` set to the registered state directory. This includes a same-version rerun. The installer rewrites the account record and adds `installationInventory`.

For a deployment that has no registered state identity, or when you cannot confirm that a path belongs to this installation, use the manual procedure.

1. Identify the unit and its overrides, the two account launchers, the registered release directory, and the Positronic state and backup paths. Confirm that each belongs to this installation. Keep a private record of the state and configuration paths for reinstatement.
2. Reconcile sessions, pending inputs and jobs. Stop the Positronic user service, disable it if enabled, and confirm that the authority released its state directory. Keep the account's `linger` setting.
3. Remove the confirmed installation's `~/.config/systemd/user/positronic-broker-native.service`, `~/.local/bin/positronic`, `~/.local/bin/positronic-server-cli`, and its verified release directory. Reload the user manager with `systemctl --user daemon-reload`. Confirm that the managed unit and launchers are gone. Keep the state directory, project files, backups, and deployment details for future recovery. Keep any component whose ownership is uncertain.
4. To also delete Positronic data manually, first review the exact registered state and backup paths, verify ownership, and check them for links, mount points, projects, externally managed configuration, and credential files. Reconcile managed MCPs that rely on this state. After explicitly choosing permanent removal, delete only the confirmed Positronic-managed data paths. Keep protected or ambiguous paths, including projects, external credentials, and shared Docker or Percival resources.

## macOS and Windows preview

These commands apply to complete candidates on macOS Apple Silicon and Windows x64. Verify the package first using [Verify and extract an archive](#verify-and-extract-an-archive). You need Python 3.11 or newer, Git, and ripgrep. On Windows, make sure `py -3` uses a supported Python. Use your regular account.

The candidate installation, removal, reinstall, and interactive purge passed on macOS 15 ARM64 and Windows Server 2025 x64. Qualification of public downloads on Windows 11 and macOS is pending.

Verify the GitHub build attestation and SHA-256 hashes before running an installer. The macOS package ships without Developer ID signing or notarization. The Windows executable ships without Authenticode. Gatekeeper, SmartScreen, and local PowerShell policy can still affect execution. Use the existing system protections and respect restrictions set by your administrator.

### Install and start

Use the version, commit, archive hash, and inventory hash from the verified record. The macOS example sets `RELEASE` to the extracted `Payload/release` directory. The Windows example sets `$Release` to the extracted `release` directory.

```sh
"$RELEASE/positronic-native-install" \
  --version "$VERSION" --commit "$COMMIT" \
  --archive-sha256 "$ARCHIVE_SHA256" --inventory-sha256 "$INVENTORY_SHA256"
"$HOME/.positronic-native/positronic" --version
"$HOME/.positronic-native/positronic"
```

```powershell
& "$Release\positronic-native-install.ps1" -Version $Version -Commit $Commit `
  -ArchiveSha256 $ArchiveSha256 -InventorySha256 $InventorySha256
& "$env:USERPROFILE\.positronic-native\positronic.cmd" --version
& "$env:USERPROFILE\.positronic-native\positronic.cmd"
```

The candidate installs the standalone profile under `.positronic-native` in your user profile. Projects use the account home as the parent of `Projects/`. The server listens on loopback port 4096 by default. On a fresh install, use `--port` on macOS or `-Port` on Windows if that port is occupied.

Use `--login` on macOS or `-Login` on Windows to opt in to start at login. With `--defer-start` or `-DeferStart`, you can compare the installed launcher's `--version` with the build record while the server is stopped. Run the launcher with `start` to activate it. The command waits for authenticated readiness from the registered supervisor's server before recording the activation. Open the launcher and use `/connect` to configure your model provider.

Under `~/.positronic-native`, `native.json` records the prepared release and `deployment.lock` records the last healthy archive activation. A deferred or failed activation preserves the existing lock. If an installation was interrupted while a healthy candidate was running, run the installed launcher with `reconcile-activation`. The command checks the supervisor and health again before completing the activation record. If it fails, compare `install-pending.json` with the installed launcher and the LaunchAgent or scheduled task. Stop the candidate and confirm it released the state directory before restoring the previous registration and, if needed, its recorded SQLite backup. Clear the marker only after the registration, launcher, and data agree. Resume an interrupted removal with the verified uninstaller and the original purge option.

### Upgrade

Verify the higher version's package and retain the previous verified package for recovery. Reconcile active sessions, pending inputs and jobs, then run the installed launcher with `stop`. Rerun the installation command from the newer package with its version, commit, and hashes. The installer reuses the registered state and startup settings and takes a SQLite backup when a database exists. Check the reported version, then reopen the TUI and verify your sessions.

### Uninstall and optionally delete data

For an installation whose account record includes `installationInventory`, use a separately extracted, verified copy of the installed package.

```sh
"$RELEASE/uninstall"
```

```powershell
& "$Release\uninstall.ps1"
```

The uninstaller reconciles open sessions, pending inputs, and jobs. When that work is idle, it stops the identified LaunchAgent or scheduled task and continues only after the authority has released the state directory and that service is stopped. It removes that supervisor entry, the launcher, and the active release named by `installationInventory`, and checks that the managed process and its login startup entry are gone. Other agents and tasks stay in place. The plist and the scheduled-task definition stay unchanged until that entry is removed.

When sessions, pending inputs, or jobs are still open, or that work cannot be confirmed, the uninstaller leaves the installation unchanged.

Default removal keeps the agent HOME, the database and its session history, configuration, backups, and projects. It retains the account lock. It removes the active reference to the release that was just uninstalled: `~/.positronic-native/native.json` and `~/.positronic-native/deployment.lock`, plus the launcher and the release directory named by that record.

It writes `~/.positronic-native/native-removed.json`. That file is a removed installation. It keeps the home, database, configuration, backups, projects, and login choice needed to reinstall with the preserved state or to delete that state later. When `deployment.lock` recorded a healthy archive, the file keeps that metadata in `activation`. The record stays a removed installation when that metadata is present. Read `version`, `commit`, and `archiveSha256` at the top of the file to identify the removed release.

The uninstaller prints the installed version, the LaunchAgent or scheduled task, the removal scope, and the path of `native-removed.json`.

Reinstall with a verified installer for the release you select. It reuses the recorded state directory, configuration, and projects. After the new deployment is published, `native-removed.json` is retired.

The removal command inside the removed release is deleted with that release. To delete the preserved data later, download and verify the uninstall script of the removed release. Use [Verify versioned release assets](#verify-versioned-release-assets) with the `version` and `commit` from `native-removed.json`. Download `native-release.json` and `uninstall` on macOS, or `uninstall.ps1` on Windows, from that tag. Continue only after verification succeeds. `sh ./uninstall --describe` or `.\uninstall.ps1 -Describe` shows the package identity. `sh ./uninstall --verify-only` or `.\uninstall.ps1 -VerifyOnly` checks the archive and stops before changing the account. Then run `sh ./uninstall --purge` or `.\uninstall.ps1 -Purge`, review the listed paths, and type `PURGE`.

To delete managed data during the original removal, while the extracted package is still on disk, add `--purge` on macOS or `-Purge` on Windows. The uninstaller lists the exact paths and the categories it will delete: database, history, configuration, state, and backups that this installation recorded. It states that the deletion is irreversible and waits for `PURGE` in the terminal before it changes the installation. Canceling, or running without a terminal, leaves the installation unchanged. Deletion is limited to that proven database, history, configuration, state, and backups. Projects, external configuration, credentials, Docker, Percival, and shared MCP resources stay. If a protected item is inside a selected directory, a link or redirect is unsafe, or ownership cannot be confirmed, that path is kept and the message explains how to resolve it. When managed MCP servers or executions still depend on the state being deleted, the uninstaller uses `positronic mcp server list`, `positronic mcp server deactivate`, and `positronic mcp server recover-runs` before removing that state. Those commands keep Docker images and shared MCP data.

If `installationInventory` is missing or does not agree with the registered launcher, release, supervisor, and state identity, or a recorded path was modified and its ownership cannot be confirmed, the uninstaller leaves the installation in place. A same-version rerun of the verified installer writes the inventory when the deployment already has a state identity. Stop the service with the installed launcher, then run the installer again from the verified package of that version, with its version, commit, and hashes. When the inventory already agrees, that rerun leaves the installation unchanged. When the record has no state identity, the installer stops and points here.

For a deployment without that identity, or when ownership of a path cannot be confirmed, remove it manually.

On macOS:

1. Identify `~/.positronic-native/positronic`, the LaunchAgent `com.positronicbean.positronic.native`, and the release directory under `~/.positronic-native/releases`. The plist is `~/Library/LaunchAgents/com.positronicbean.positronic.native.plist` when start at login is enabled, and `~/.positronic-native/com.positronicbean.positronic.native.plist` otherwise. Confirm that each path belongs to this installation.
2. Reconcile sessions, pending inputs, and jobs. Stop the service with the launcher's `stop`. If the loaded agent is this installation, remove it from launchd with `launchctl bootout gui/<uid>/com.positronicbean.positronic.native`, replacing `<uid>` with your user id. Keep projects and `~/.positronic-native/installation.lock`.
3. Remove only the confirmed launcher, plist, and release directory. Keep the state directory, backups, projects, and any path whose ownership you cannot confirm.
4. To delete data manually, review the registered state and backup paths, verify ownership, and check for links, projects, and external configuration. Delete only the confirmed managed paths.

On Windows:

1. Identify `%USERPROFILE%\.positronic-native\positronic.cmd`, the scheduled task `com.positronicbean.positronic.native.<SID>`, and the release directory under `.positronic-native\releases`. `<SID>` is the current account's security identifier. Confirm that the task belongs to this installation before unregistering it.
2. Reconcile sessions, pending inputs, and jobs. Stop the service with the launcher's `stop`. Unregister that task only when it is this installation's task: `Unregister-ScheduledTask -TaskName 'com.positronicbean.positronic.native.<SID>' -Confirm:$false`.
3. Remove only the confirmed launcher and release directory. Keep the state directory, projects, `installation.lock`, and any path whose ownership you cannot confirm.
4. To delete data manually, review the registered state and backup paths, verify ownership, and check for links, projects, and external configuration. Delete only the confirmed managed paths.
