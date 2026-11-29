#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# -lt 4 || $3 != -- ]]; then
  printf '%s\n' 'Usage: with-hosted-custody.sh <protected-receipts-directory> <canonical-checkout> -- <operation> [args...]' >&2
  exit 2
fi

receipts=$(realpath -e -- "$1")
checkout=$(realpath -e -- "$2")
shift 3
if [[ ! -d "$receipts" || ! -d "$checkout" || "$receipts" == "$checkout" || "$receipts" == "$checkout/"* ]]; then
  printf '%s\n' 'Hosted custody requires a protected directory outside the canonical checkout.' >&2
  exit 2
fi

lock="$receipts/.workflow-custody.lock"
if ! mkdir -m 700 -- "$lock"; then
  printf '%s\n' 'Hosted custody is unavailable. Retry after the current holder exits.' >&2
  exit 1
fi
trap 'rmdir -- "$lock"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"$@"
