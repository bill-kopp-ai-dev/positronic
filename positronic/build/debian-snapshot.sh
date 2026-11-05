#!/bin/sh
set -eu
# CVE-2026-109518 requires retries during package downloads. Keep this
# mitigation in both build stages and in the immutable runtime configuration.
printf 'Acquire::Retries "0";\n' > /etc/apt/apt.conf.d/99positronic-no-retries
# Snapshot mirrors can return transient 503s. Retry in a fresh APT process
# only after removing all cached archives/partial hardlinks.
apt_get() {
  for attempt in 1 2 3 4; do
    if apt-get -o Acquire::Retries=0 "$@"; then return 0; fi
    apt-get clean
    if [ "$attempt" = 4 ]; then return 1; fi
    sleep 2
  done
}
# Signed Debian snapshot. Package versions and archive hashes are frozen by date.
snapshot="$(cat /debian-snapshot.txt)"
printf '%s\n' "$snapshot" | grep -Eq '^[0-9]{8}T[0-9]{6}Z$'
cat > /etc/apt/sources.list.d/debian.sources <<SOURCES
Types: deb
URIs: http://snapshot.debian.org/archive/debian/${snapshot}/
Suites: trixie trixie-updates
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp
Check-Valid-Until: no

Types: deb
URIs: http://snapshot.debian.org/archive/debian-security/${snapshot}/
Suites: trixie-security
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp
Check-Valid-Until: no
SOURCES
# The pinned Bun bases have no CA bundle. Bootstrap just the signed CA
# package, then require TLS for every remaining archive/source download.
apt_get --error-on=any update
DEBIAN_FRONTEND=noninteractive apt_get install -y --no-install-recommends ca-certificates
sed -i 's|http://snapshot.debian.org|https://snapshot.debian.org|g' /etc/apt/sources.list.d/debian.sources
apt_get --error-on=any update
# Refresh inherited packages too: installing git alone leaves base-image libraries vulnerable.
DEBIAN_FRONTEND=noninteractive apt_get upgrade -y --no-install-recommends --with-new-pkgs
DEBIAN_FRONTEND=noninteractive apt_get install -y --no-install-recommends "$@"
mkdir -p /usr/share/positronic-build
dpkg-query -W > /usr/share/positronic-build/debian-packages.tsv
sha256sum /var/lib/apt/lists/*InRelease /var/lib/apt/lists/*Packages* > /usr/share/positronic-build/debian-indices.sha256
rm -rf /var/lib/apt/lists/*
