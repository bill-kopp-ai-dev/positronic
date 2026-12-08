# Install a native release

The source build and manual installer support Linux x86-64 with glibc and AVX2. For a clean installation, use an account without a Positronic deployment. A different state directory in the same account still shares its launcher and systemd unit. See [Requirements](requirements.md) before installing. Public package publication is pending. The [macOS and Windows preview](#macos-and-windows-preview) describes the planned installation and removal procedures.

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

The executables embed the terminal and file-search libraries. All payloads include the example configuration, templates, licenses, and `build.json`. The Linux payload includes the Python installer and its modules, the server wrapper, systemd unit, seed helper, and MCP reconciler. Linux requires the host tools and OpenSSL listed in [Requirements](requirements.md). The macOS payload is packaged with `pkgbuild` on macOS, and uses `pkgutil` for extraction and `launchctl` for optional login start. The Windows payload uses PowerShell and the Task Scheduler for its planned logon option. Git and ripgrep remain host tools. The candidate archives passed extraction and version checks on Ubuntu 24.04 x64, macOS 15 arm64, and Windows Server 2025 x64. The macOS and Windows account installers and installed-service qualification are pending.

## Verify and extract an archive

1. Select the explicit release version, commit, target, and archive SHA-256 from a verified release record. For a local build, use the candidate record produced in the trusted build environment. For public releases, verify the manifest attestation against the expected Positronic repository, release workflow, main ref, and commit, and confirm that the version tag resolves to that commit. Verify the SHA-256 of any separately downloaded install or uninstall script against the same manifest before running it.
2. Compare the archive SHA-256 before extracting. Use `sha256sum "$ARCHIVE"` on Linux, `shasum -a 256 "$ARCHIVE"` on macOS, or `Get-FileHash -Algorithm SHA256 -LiteralPath $Archive` in PowerShell. Stop on a mismatch.
3. Extract into a fresh private directory. Use `tar -xzf "$ARCHIVE" -C "$EXTRACT"` on Linux. On macOS, use `pkgutil --expand-full "$ARCHIVE" "$EXTRACT"` with a destination that does not exist yet. The payload is in `"$EXTRACT/Payload/release"`. On Windows, use `Expand-Archive -LiteralPath $Archive -DestinationPath $Extract`.
4. Check the extracted inventory and compare the platform, version, and commit with the verified record. With Python 3.11 or newer and the packager from the checkout, run the command below with the extracted `release/` path and values from step 1. After verification, compare the executable's `--version` output to the same record.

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

For Docker MCPs, use the `docker` profile and select the intended Engine using the installer's `--docker-context` or `--docker-host` and, where appropriate, `--docker-engine`. Confirm the Engine and account permissions first. Do not run another authority against the same home.

For an older Linux build directory that predates the packaged installer, use `positronic/scripts/positronic-native-install.py` from its matching checkout.

### Verify the installed release

```sh
positronic --version
systemctl --user status positronic-broker-native.service
positronic
```

Check that the version matches the build record and that the TUI connects. See [First session](first-session.md) to configure a provider. If Docker MCPs are configured, check their readiness separately.

## Upgrade an existing Linux installation

1. Verify the new release and record the currently installed version, its verified release directory, and the existing deployment settings from `~/.config/positronic/native.json`. Identify the state home, projects directory, OpenCode configuration, port, startup policy, and any explicitly enabled Journal support.
2. Reconcile active sessions, pending inputs and jobs, then stop the authority with `systemctl --user stop positronic-broker-native.service`. Confirm that the service has stopped and the account has a consistent backup and its previous release available for recovery. For Docker installations, reconcile the Engine and managed MCP resources through the supported interfaces before switching releases.
3. Run the installer from the new verified `release/` with `--upgrade`, `--release`, `--home` set to the registered state directory, and `--start`. Preserve any explicit options from the existing deployment. This path requires the existing database and does not adopt a different state directory. Record the backup path the installer reports.
4. Check the version and service, and reopen the TUI to verify the existing data. If activation fails, check the installer's rollback result before retrying. Use the previous release and a compatible backup for recovery if the upgrade modified the database.

## Remove an existing Linux installation

The versioned uninstall commands and their ownership inventory are pending. Until they are available, an operator can reconcile and remove a legacy Linux deployment manually using its deployment record.

1. Identify the unit and its overrides, the two account launchers, the registered release directory, and the Positronic state and backup paths. Confirm that each belongs to this installation. Keep a private record of the state and configuration paths for reinstatement.
2. Reconcile sessions, pending inputs and jobs. Stop the Positronic user service, disable it if enabled, and confirm that the authority released its state directory. Keep the account's `linger` setting.
3. Remove the confirmed installation's `~/.config/systemd/user/positronic-broker-native.service`, `~/.local/bin/positronic`, `~/.local/bin/positronic-server-cli`, and its verified release directory. Reload the user manager with `systemctl --user daemon-reload`. Confirm that the managed unit and launchers are gone. Keep the state directory, project files, backups, and deployment details for future recovery. Keep any component whose ownership is uncertain.
4. To also delete Positronic data manually, first review the exact registered state and backup paths, verify ownership, and check them for links, mount points, projects, externally managed configuration, and credential files. Reconcile managed MCPs that rely on this state. After explicitly choosing permanent removal, delete only the confirmed Positronic-managed data paths. Keep protected or ambiguous paths, including projects, external credentials, and shared Docker or Percival resources.

## macOS and Windows preview

Use the candidate archives for verification and inspection. The account installers, removal scripts, and installed lifecycle checks are pending. The steps below describe the planned procedures for complete releases on macOS Apple Silicon and Windows 11 x64.

The planned public releases use the GitHub build attestation and SHA-256 verification. The macOS package will ship without Developer ID signing or notarization, and the Windows executable without Authenticode. Gatekeeper, SmartScreen, or local PowerShell policy may warn or block execution even after you verify the download. Follow the instructions qualified for your platform and respect any restrictions set by your administrator.

### Install and start

1. Select the release for your platform and follow [Verify and extract an archive](#verify-and-extract-an-archive). The macOS account installer will be `positronic-native-install` in `Payload/release/`. The Windows account installer will be `positronic-native-install.ps1` in `release\`.
2. Run the verified account installer with the installation settings for your user. For a fresh install, choose a private, empty state directory, the parent directory for `Projects/`, the standalone profile, and port 4096 unless it is already in use. The guided entry points will be `positronic/scripts/install` on macOS and `positronic/scripts/install.ps1` on Windows.
3. Choose when to start the server. For automatic start at login, opt in to the macOS LaunchAgent or the Windows logon task. If you defer startup, finish activation on the first healthy start.
4. Compare `positronic --version` with the build record. Check server readiness, then open `positronic` and connect to the server. Close and reopen the TUI to verify that the session persists.

### Upgrade

1. Verify the newer release and retain the previous verified package for recovery. Reconcile active sessions, pending inputs, and jobs before stopping the current authority. Confirm that it released the state directory and that a consistent backup is available.
2. Run the installer from the newer verified release for the registered installation. Keep the state directory, projects location, configuration, credential references, and startup policy. Rerunning the same release preserves the registered settings and data.
3. Check server readiness and compare the installed version and `deployment.lock` with the selected release. Reopen the TUI and verify that existing sessions are available. If activation fails, confirm recovery of the previous release and restore a compatible backup if the database was migrated.

### Uninstall and optionally delete data

1. Reconcile active sessions, pending inputs, and jobs. Verify and extract the package for the installed release, then review the installation record before running its removal script.
2. Run `uninstall` from the macOS payload or `uninstall.ps1` from the Windows payload. The script will use the installation inventory to stop the server and remove the managed launchers, binaries, and any registered LaunchAgent or logon task. By default, the state directory, database, history, settings, backups, and projects are kept for reinstall.
3. To permanently delete managed data, run the same script with `--purge` on macOS or `-Purge` on Windows. Review the exact paths shown and confirm in the terminal. Projects, external configuration and credentials, and shared Docker, Percival, and MCP resources are preserved. Reconcile any managed MCP resources that still depend on the state before deleting it.

To delete data after a standard uninstall, download and verify the package for the removed release again. Run its removal script with the purge option against the retained installation record.
