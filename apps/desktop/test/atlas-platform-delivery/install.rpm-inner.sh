#!/usr/bin/env bash
set -euo pipefail
test "$(id -u)" != 0
test "$(uname -m)" = x86_64
export PATH="$(dirname "$ATLAS_NATIVE_NODE"):$(dirname "$ATLAS_NATIVE_BUN"):$PATH"
id > "$ATLAS_DELIVERY_EVIDENCE/rpm-user.txt"
cat /etc/os-release > "$ATLAS_DELIVERY_EVIDENCE/rpm-os-release.txt"
unshare -Ur true
"$ATLAS_NATIVE_BUN" test/atlas-platform-delivery/install.ts 2>&1 | tee "$ATLAS_DELIVERY_EVIDENCE/install.log"
rpm -qa --qf '%{NAME}\t%{VERSION}-%{RELEASE}\t%{ARCH}\n' | sort > "$ATLAS_DELIVERY_EVIDENCE/rpm-installed-packages.txt"
export ATLAS_DELIVERY_INSTALL_RECEIPT="$ATLAS_DELIVERY_EVIDENCE/INSTALL-RECEIPT.json"
xvfb-run -a -s '-screen 0 1600x1200x24 -nolisten tcp' dbus-run-session -- \
  "$ATLAS_NATIVE_NODE" "$ATLAS_NATIVE_DRIVER" 2>&1 | tee "$ATLAS_DELIVERY_EVIDENCE/journey.log"
