#!/usr/bin/env bash
# Administrator provisioning on the dedicated GitHub-hosted Stop runner.
set -euo pipefail

supervisor=${1:?usage: stop-provision.sh PACKAGED_SUPERVISOR DESKTOP_UID}
uid=${2:?desktop UID is required}
[[ "$uid" =~ ^[1-9][0-9]*$ ]]
unit="orchestra-omni-${uid}"
binary="/usr/local/libexec/${unit}"
cgroup="/sys/fs/cgroup/${unit}"
socket="/run/orchestra/omni/${uid}.sock"
workload_user="orchestra-qa-workload"

if ! getent group "$workload_user" >/dev/null; then
  sudo groupadd --gid 62001 "$workload_user"
fi
if ! getent passwd "$workload_user" >/dev/null; then
  sudo useradd --uid 62000 --gid "$workload_user" --no-create-home --shell /usr/sbin/nologin "$workload_user"
fi

sudo install -d -m 0755 -o root -g root /run/orchestra/omni /usr/local/libexec
sudo install -m 0755 -o root -g root "$supervisor" "$binary"
sudo mkdir "$cgroup"
printf '+pids\n' | sudo tee "$cgroup/cgroup.subtree_control" >/dev/null
sudo tee "/run/systemd/system/${unit}.socket" >/dev/null <<UNIT
[Socket]
ListenStream=$socket
SocketUser=$uid
SocketMode=0600
Accept=yes
MaxConnections=4
RemoveOnStop=yes
UNIT
sudo tee "/run/systemd/system/${unit}@.service" >/dev/null <<UNIT
[Service]
Type=exec
User=root
ExecStart=$binary --isolated-peer-uid $uid
StandardInput=socket
StandardOutput=journal
StandardError=journal
NoNewPrivileges=yes
Environment=HUGR_OMNI_ISOLATION_ROOT=$cgroup
Environment=HUGR_OMNI_ISOLATION_UID=62000
Environment=HUGR_OMNI_ISOLATION_GID=62001
Environment=HUGR_OMNI_ISOLATION_EXECUTABLES=/usr/bin/sleep:/usr/bin/tail
UNIT
sudo systemctl daemon-reload
sudo systemctl start "${unit}.socket"
test -S "$socket"
if [[ -n "${GITHUB_ENV:-}" ]]; then
  printf '%s\n' 'ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES=["/usr/bin/sleep","/usr/bin/tail"]' >> "$GITHUB_ENV"
fi
