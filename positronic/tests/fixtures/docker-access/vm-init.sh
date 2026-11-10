#!/bin/sh
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
mount -t proc proc /proc
mount -t sysfs sysfs /sys
mount -t devtmpfs devtmpfs /dev
exec >/dev/ttyS0 2>&1
set -x
chmod 755 /hostlib/ld-linux-x86-64.so.2
/usr/local/bin/ldconfig
mkdir -p /dev/pts /run /sys/fs/cgroup /var/lib/docker /var/lib/containerd
mount -t devpts devpts /dev/pts
mount -t tmpfs tmpfs /run
mount -t cgroup2 cgroup2 /sys/fs/cgroup
mount -t tmpfs tmpfs /var/lib/docker
mount -t tmpfs tmpfs /var/lib/containerd
for module in overlay bridge br_netfilter veth nf_nat iptable_nat iptable_filter xt_MASQUERADE xt_conntrack; do /usr/local/bin/modprobe "$module"; done
ip link set lo up
/usr/local/bin/dockerd --host unix:///run/docker.sock --group 966 > /dockerd.log 2>&1 &
daemon=$!
i=0
while ! docker info >/dev/null 2>&1; do i=$((i+1)); if [ "$i" -gt 60 ]; then cat /dockerd.log; poweroff -f; fi; sleep 1; done
echo VM_ENGINE_READY
set -e
trap 'cat /dockerd.log; cat /dockerd-after.log; poweroff -f' EXIT
mkdir -p /fixture
# Import an isolated client rootfs with Docker 29 CLI.
docker import /client.tar p2-client >/dev/null
engine=$(docker info --format '{{.ID}}')
cid=$(docker run -d --user 1000:1000 --group-add 966 --mount type=bind,src=/run/docker.sock,dst=/var/run/docker.sock --entrypoint /bin/sleep p2-client 600)
docker exec "$cid" docker info --format '{{.ID}}' > /fixture/engine-before
[ "$(cat /fixture/engine-before)" = "$engine" ] || echo VM_FAIL_ENGINE
before=$(stat -c '%d:%i:%g' /run/docker.sock)
echo VM_SOCKET_BEFORE="$before"
# Stop the actual daemon. Its default policy stops containers; restart policies
# are deliberately absent in this disposable fixture.
kill -TERM "$daemon"
wait "$daemon"
if docker info >/dev/null 2>&1; then echo VM_FAIL_UNAVAILABLE; fi
/usr/local/bin/dockerd --host unix:///run/docker.sock --group 967 > /dockerd-after.log 2>&1 &
daemon=$!
i=0
while ! docker info >/dev/null 2>&1; do i=$((i+1)); if [ "$i" -gt 60 ]; then cat /dockerd-after.log; poweroff -f; fi; sleep 1; done
after=$(stat -c '%d:%i:%g' /run/docker.sock)
echo VM_SOCKET_AFTER="$after"
[ "$before" != "$after" ] || echo VM_FAIL_SOCKET_CHANGE
[ "$(docker info --format '{{.ID}}')" = "$engine" ] || echo VM_FAIL_ENGINE_CHANGED
docker start "$cid" >/dev/null
if docker exec "$cid" docker info >/fixture/stale.out 2>&1; then echo VM_FAIL_OLD_GID_ALLOWED; else echo VM_OLD_GID_DENIED; fi
docker rm -f "$cid" >/dev/null
cid=$(docker run -d --user 1000:1000 --group-add 967 --mount type=bind,src=/run/docker.sock,dst=/var/run/docker.sock --entrypoint /bin/sleep p2-client 600)
[ "$(docker exec "$cid" docker info --format '{{.ID}}')" = "$engine" ] || echo VM_FAIL_RECOVERY
docker rm -f "$cid" >/dev/null
echo VM_RESTART_PASS
kill -TERM "$daemon"
wait "$daemon"
poweroff -f
