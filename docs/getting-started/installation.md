# Install a native release

This procedure creates a **new native installation under a user account that does not already have a Positronic deployment** on a supported Linux host. The installer writes that account’s launcher and systemd unit, so choosing a new home alone does not isolate it from an existing deployment. It does not migrate an existing Positronic home or an OCI installation. See [Requirements](requirements.md) first. Native distribution and all deployment combinations are not yet generally qualified; validate the release and its recovery path in your environment.

## Build a release

From a clean checkout, select the absolute path to Bun 1.4.2 and a new output directory outside the repository:

```sh
BUN=/absolute/path/to/bun
"$BUN" --version
BUILD_DIR="/tmp/positronic-native-$(date -u +%Y%m%dT%H%M%SZ)"
python3 positronic/scripts/positronic-native-build.py --bun "$BUN" --output "$BUILD_DIR"
```

The build refuses a dirty checkout unless `--allow-dirty` is used; dirty output is a development artifact that the installer will not accept. Review `"$BUILD_DIR/release/build.json"` and `"$BUILD_DIR/build-record.json"`, including the version, commit, platform and requirements. Keep the release and build record together.

## Install and start

Use a dedicated, empty directory for a new Positronic home. The example uses the standalone profile and the account's home as the parent of `Projects/`:

```sh
install -d -m 700 "$HOME/.positronic-new"
python3 positronic/scripts/positronic-native-install.py \
  --release "$BUILD_DIR/release" \
  --home "$HOME/.positronic-new" \
  --projects "$HOME" \
  --profile standalone \
  --start
```

The installer writes the user launcher, configuration and systemd unit and checks ownership and the server port. It starts the service with `--start` but does not enable startup at login or boot. `--enable` changes that policy; `--linger` additionally permits the user manager to run without a login. Choose these options deliberately. The default port is 4096; use `--port` if needed.

For Docker MCPs, use the `docker` profile and select the intended Engine using the installer's `--docker-context` or `--docker-host` and, where appropriate, `--docker-engine`. Confirm the Engine and account permissions first. Do not run another authority against the same home.

## Verify

```sh
positronic --version
systemctl --user status positronic-broker-native.service
positronic
```

Check that the version matches the build record and that the TUI connects. See [First session](first-session.md) to configure a provider. A running systemd unit alone does not prove that all MCPs or user flows are healthy. For an existing installation, preserve its configuration, database, credentials and a consistent backup, and use a procedure qualified for that deployment before upgrading or migrating it.
