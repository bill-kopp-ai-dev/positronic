#!/bin/sh
set -eu
# Signed Debian snapshot. Package versions and archive hashes are frozen by date.
cat > /etc/apt/sources.list.d/debian.sources <<'SOURCES'
Types: deb
URIs: http://snapshot.debian.org/archive/debian/20261018T000000Z/
Suites: trixie trixie-updates
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp
Check-Valid-Until: no

Types: deb
URIs: http://snapshot.debian.org/archive/debian-security/20261018T000000Z/
Suites: trixie-security
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp
Check-Valid-Until: no
SOURCES
apt-get -o Acquire::Retries=3 update
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "$@"
mkdir -p /usr/share/positronic-build
dpkg-query -W > /usr/share/positronic-build/debian-packages.tsv
sha256sum /var/lib/apt/lists/*InRelease /var/lib/apt/lists/*Packages* > /usr/share/positronic-build/debian-indices.sha256
rm -rf /var/lib/apt/lists/*
