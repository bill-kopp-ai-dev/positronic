# Requirements

The native build and installer currently target **Linux x86-64 with glibc and AVX2**. Other systems and architectures are not covered by this procedure. A systemd user manager and Python 3.11 or newer are required for installation and service supervision. The release also needs OpenSSL 3 (`libcrypto.so.3`), Git, ripgrep and OpenSSL; the build records its runtime library requirements in `build.json`.

Building from source additionally requires a clean Git checkout and Bun **1.4.2**. The Linux build also needs a C compiler, `pkg-config` and the OpenSSL 3 development files. If several OpenSSL versions are installed, set `PKG_CONFIG_PATH` to the directory containing the OpenSSL 3 `libcrypto.pc`. The build installs the dependencies pinned by the checkout's lockfile. A network connection may be needed to obtain them. Use a unique output directory outside the checkout.

The `standalone` profile does not require Docker and cannot be used with configured Docker MCP servers or pending Docker MCP ownership state. The `docker` profile requires an accessible Docker CLI and Engine; managed MCP servers continue to run in containers. An account and credentials for a supported model provider are needed to use a model. Provider availability and costs depend on the provider.

Read [Security and trust](../concepts/security-and-trust.md) before giving the agent access to a host or exposing the server.
