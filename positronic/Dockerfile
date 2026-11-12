FROM docker.io/library/docker:29.9.2-cli@sha256:5e6baf67325a79f64ed3bed6863954d5e05d0f3d4e57cbdb14809346814bbfdb AS docker-cli

FROM docker.io/library/golang:1.27.4-bookworm@sha256:fb7cceb528b47141eccd9b60bf3cbd27d5ef5f8cf5b7d338bec866da495b50dc AS docker-tools
ARG TARGETARCH
RUN test "$TARGETARCH" = amd64 && mkdir -p /out && \
    git clone --depth 1 --branch v0.39.0 https://github.com/docker/buildx.git /src/buildx && \
    cd /src/buildx && \
    test "$(git rev-parse HEAD)" = 360040a78d6113dc84e5d4dcdf0f438e1be7a41f && \
    go mod edit -require=github.com/moby/go-archive@v0.3.3 && \
    go mod edit -require=golang.org/x/net@v0.62.0 && \
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -mod=mod -trimpath \
      -ldflags='-w -X github.com/docker/buildx/version.Version=v0.39.0 -X github.com/docker/buildx/version.Revision=360040a78d6113dc84e5d4dcdf0f438e1be7a41f -X github.com/docker/buildx/version.Package=github.com/docker/buildx' \
      -o /out/docker-buildx ./cmd/buildx && \
    git clone --depth 1 --branch v5.7.1 https://github.com/docker/compose.git /src/compose && \
    cd /src/compose && \
    test "$(git rev-parse HEAD)" = fb1fd129f86828359335477f82821525201d4a8c && \
    go mod edit -require=golang.org/x/net@v0.62.0 && \
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -mod=mod -trimpath \
      -ldflags='-w -X github.com/docker/compose/v5/internal.Version=v5.7.1' \
      -o /out/docker-compose ./cmd

FROM docker.io/oven/bun:1.3.14-debian@sha256:431b37ce1acfed987e4f5b6c86a9f210ff63285a912fc5f21e18aeac0cb067ef AS build
USER root
COPY positronic/build/debian-snapshot.sh /build-debian.sh
COPY positronic/build/debian-snapshot.txt /debian-snapshot.txt
RUN sh /build-debian.sh gcc libc6-dev libssl-dev binutils git ca-certificates curl
WORKDIR /build
RUN printf 'Types: deb-src\nURIs: https://snapshot.debian.org/archive/debian/%s/\nSuites: trixie\nComponents: main\nSigned-By: /usr/share/keyrings/debian-archive-keyring.pgp\nCheck-Valid-Until: no\n' "$(cat /debian-snapshot.txt)" > /etc/apt/sources.list.d/debian-src.sources && \
    apt-get -o Acquire::Retries=3 update && \
    apt-get install -y --no-install-recommends dpkg-dev make patch xz-utils && \
    apt-get source tar && apt-get build-dep -y tar
COPY packages/ packages/
COPY package.json bun.lock bunfig.toml tsconfig.json turbo.json LICENSE ./
COPY patches/ patches/
COPY .github/TEAM_MEMBERS .github/TEAM_MEMBERS
COPY script/ script/
COPY positronic/upstream/ positronic/upstream/
COPY positronic/share/ positronic/share/
COPY positronic/runtime/ positronic/runtime/
COPY positronic/build/ positronic/build/
COPY positronic/opencode.example.jsonc positronic/opencode.example.jsonc
ARG POSITRONIC_COMMIT
ARG POSITRONIC_FORK
ARG POSITRONIC_SOURCE_TREE
ARG POSITRONIC_VERSION
ARG TARGETARCH
ARG POSITRONIC_UPSTREAM
ARG POSITRONIC_PATCH_CATALOG
ENV POSITRONIC_COMMIT=${POSITRONIC_COMMIT} POSITRONIC_FORK=${POSITRONIC_FORK} POSITRONIC_VERSION=${POSITRONIC_VERSION} POSITRONIC_SOURCE_TREE=${POSITRONIC_SOURCE_TREE} POSITRONIC_UPSTREAM=${POSITRONIC_UPSTREAM}
RUN test "$TARGETARCH" = amd64 && test -n "$POSITRONIC_COMMIT" && test -n "$POSITRONIC_FORK" && test -n "$POSITRONIC_SOURCE_TREE" && test -n "$POSITRONIC_VERSION" && test "$(bun --version)" = 1.3.14
WORKDIR /build
# No prepare, electron downloads, node-gyp downloads or mutable lifecycle hooks.
# Selected locked packages include prebuilt native libraries; audit them below.
RUN sha256sum bun.lock > /tmp/bun-lock.sha256 && bun install --frozen-lockfile --ignore-scripts && sha256sum -c /tmp/bun-lock.sha256
RUN gzip -dc /build/positronic/build/models.dev.json.gz > /tmp/models.dev.json && cd /tmp && sha256sum -c /build/positronic/build/models.dev.sha256
ENV OPENCODE_VERSION=${POSITRONIC_VERSION} OPENCODE_CHANNEL=positronic-oci MODELS_DEV_API_JSON=/tmp/models.dev.json
RUN bun run packages/opencode/script/build.ts --single --skip-install --skip-embed-web-ui
RUN bun build --compile --target=bun-linux-x64 packages/positronic-mcp-docker/src/executor.ts --outfile /tmp/positronic-mcp-executor
WORKDIR /build
RUN mkdir -p /out/bin /out/runtime /out/build && \
    cp packages/opencode/dist/opencode-linux-x64/bin/opencode /out/bin/opencode && \
    cp /tmp/positronic-mcp-executor /out/bin/positronic-mcp-executor && \
    gcc -std=c11 -O2 -Wall -Wextra -Werror -o /out/bin/positronic-seed positronic/runtime/seed.c -lcrypto && \
    gcc -std=c11 -O2 -Wall -Wextra -Werror -o /out/bin/positronic-deployment-authority-launch positronic/runtime/deployment-authority-launch.c && \
    cp positronic/runtime/*.ts /out/runtime/ && \
    bun positronic/build/package.ts && \
    bun positronic/build/native-audit.ts && \
    cp /usr/share/positronic-build/debian-packages.tsv /out/build/debian-build-packages.tsv && \
    cp /usr/share/positronic-build/debian-indices.sha256 /out/build/debian-build-indices.sha256 && \
    cp positronic/build/models.dev.sha256 /out/build/ && \
    cp bun.lock /out/build/ && \
    cp LICENSE /out/LICENSE && \
    printf '#!/bin/sh\nexec /usr/local/bin/bun /opt/positronic/runtime/entrypoint.ts "$@"\n' > /out/bin/positronic && \
    printf '#!/bin/sh\nexec /usr/local/bin/bun /opt/positronic/runtime/healthcheck.ts\n' > /out/bin/positronic-healthcheck && \
    chmod 755 /out/bin/* && \
    readelf -h /out/bin/opencode > /out/build/elf.txt && \
    ldd /out/bin/opencode /out/bin/positronic-seed > /out/build/ldd-build.txt && \
    sed -i -E 's/0x[[:xdigit:]]+/ASLR/g' /out/build/ldd-build.txt
RUN tar_source="$(find /build -maxdepth 1 -type d -name 'tar-*' -print -quit)" && \
    test -n "$tar_source" && \
    patch -d "$tar_source" -p1 < /build/positronic/build/tar-cve-2026-5704.patch && \
    cd "$tar_source" && DEB_BUILD_OPTIONS=nocheck FORCE_UNSAFE_CONFIGURE=1 dpkg-buildpackage -b -uc -us && \
    tar_package="$(find /build -maxdepth 1 -type f -name 'tar_*_amd64.deb' -print -quit)" && \
    test -n "$tar_package" && dpkg-deb -x "$tar_package" /tmp/tar-package && \
    install -D -m 0755 /tmp/tar-package/usr/bin/tar /out/bin/tar && \
    install -m 0644 "$tar_package" /out/build/tar-cve-2026-5704.deb && \
    readelf -h /out/bin/tar > /out/build/tar-elf.txt && ldd /out/bin/tar > /out/build/tar-ldd.txt && \
    sed -i -E 's/0x[[:xdigit:]]+/ASLR/g' /out/build/tar-ldd.txt

FROM docker.io/oven/bun:1.3.14-slim@sha256:621f249399228db47cf34611ee662585e77e015250ed29d5d0932b2d3282f0b0 AS runtime
USER root
COPY positronic/build/debian-snapshot.sh /build-debian.sh
COPY positronic/build/debian-snapshot.txt /debian-snapshot.txt
RUN sh /build-debian.sh git ca-certificates ripgrep libstdc++6 libgcc-s1 && \
    find /usr/bin -maxdepth 1 -type f -name 'perl*' -perm /111 -exec chmod a-x {} + && \
    chmod a-x /usr/bin/dash /usr/bin/tar && ln -sf /bin/bash /bin/sh && \
    git config --system http.sslVersion tlsv1.2 && test "$(git config --system --get http.sslVersion)" = tlsv1.2 && \
    git --version && \
    ! perl -e 'exit 0' && ! dash -c true && /bin/sh -c 'test -n "$BASH_VERSION"' && \
    groupadd --gid 10001 positronic && useradd --uid 10001 --gid 10001 --home-dir /home/positronic --shell /bin/bash positronic && \
    install -d -m 0700 -o 10001 -g 10001 /home/positronic && rm /build-debian.sh /debian-snapshot.txt
COPY --from=build /out/ /opt/positronic/
COPY --from=docker-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker-tools /out/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
COPY --from=docker-tools /out/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
RUN --mount=type=bind,from=build,source=/native-files,target=/native-files,readonly \
    cp /usr/share/positronic-build/debian-packages.tsv /opt/positronic/build/debian-runtime-packages.tsv && \
    cp /usr/share/positronic-build/debian-indices.sha256 /opt/positronic/build/debian-runtime-indices.sha256 && \
    /opt/positronic/bin/tar --version && ! /usr/bin/tar --version && \
    ldd /opt/positronic/bin/opencode /opt/positronic/bin/positronic-seed /opt/positronic/bin/positronic-deployment-authority-launch /opt/positronic/bin/tar > /opt/positronic/build/ldd-runtime.txt && \
    ldd /native-files/* >> /opt/positronic/build/ldd-runtime.txt && \
    sed -i -E 's/0x[[:xdigit:]]+/ASLR/g' /opt/positronic/build/ldd-runtime.txt && \
    ! grep -q 'not found' /opt/positronic/build/ldd-runtime.txt && \
    sha256sum /usr/local/bin/docker /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-compose > /opt/positronic/build/docker-tools.sha256 && \
    docker --version && docker buildx version && docker compose version && \
    ln -s /opt/positronic/bin/positronic /usr/local/bin/positronic
ARG POSITRONIC_COMMIT
ARG POSITRONIC_VERSION
ARG POSITRONIC_FORK
ARG POSITRONIC_SOURCE_TREE
ARG POSITRONIC_UPSTREAM
ARG POSITRONIC_PATCH_CATALOG
LABEL org.opencontainers.image.source="https://github.com/bill-kopp-ai-dev/alternative-positronic" \
      org.opencontainers.image.revision="${POSITRONIC_COMMIT}" \
      org.opencontainers.image.version="${POSITRONIC_VERSION}" \
      org.opencontainers.image.licenses="MIT" \
      io.positronic.fork="${POSITRONIC_FORK}" \
      io.positronic.upstream="${POSITRONIC_UPSTREAM}" \
      io.positronic.source-tree="${POSITRONIC_SOURCE_TREE}" \
      io.positronic.source-layout="monorepo" \
      io.positronic.patch-catalog="${POSITRONIC_PATCH_CATALOG}" \
      io.positronic.policy-authority="ed25519-fd-v1" \
      io.positronic.contract="pblabs-agent-runtime-v0.1" \
      org.opencontainers.image.description="Positronic open source agent"
ENV HOME=/home/positronic PATH=/opt/positronic/bin:/usr/local/bin:/usr/bin:/bin \
    XDG_DATA_HOME=/home/positronic/.positronic/runtime/data \
    XDG_CONFIG_HOME=/home/positronic/.positronic/runtime/config \
    XDG_STATE_HOME=/home/positronic/.positronic/runtime/state \
    XDG_CACHE_HOME=/home/positronic/.positronic/runtime/cache \
    TMPDIR=/home/positronic/.positronic/runtime/tmp \
    BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 OPENCODE_DISABLE_AUTOUPDATE=true \
    POSITRONIC_IMMUTABLE_RUNTIME=true POSITRONIC_SERVER_PASSWORD_FILE=/run/secrets/server_password
WORKDIR /home/positronic
USER 10001:10001
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD ["/opt/positronic/bin/positronic-healthcheck"]
ENTRYPOINT ["/opt/positronic/bin/positronic"]
CMD ["server"]
