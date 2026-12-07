#!/usr/bin/env bash
set -euo pipefail
test "$CI" = true
test "$GITHUB_ACTIONS" = true
test "$ATLAS_NATIVE_CELL" = linux-x64-rpm
repo=$(git rev-parse --show-toplevel)
scripts="$repo/apps/desktop/test/atlas-platform-delivery"
test "$(git rev-parse HEAD)" = "$ATLAS_DELIVERY_SOURCE"
docker pull docker.io/library/fedora:43 2>&1 | tee "$ATLAS_DELIVERY_EVIDENCE/rpm-base-pull.log"
base=$(docker image inspect docker.io/library/fedora:43 --format '{{index .RepoDigests 0}}')
[[ "$base" =~ @sha256:[0-9a-f]{64}$ ]]
docker image inspect "$base" > "$ATLAS_DELIVERY_EVIDENCE/rpm-base-image.json"
docker version --format '{{json .}}' > "$ATLAS_DELIVERY_EVIDENCE/rpm-docker-version.json"
docker info --format '{{json .SecurityOptions}}' > "$ATLAS_DELIVERY_EVIDENCE/rpm-docker-security.json"
cp "$scripts/install.rpm-policy.json" "$scripts/install.rpm-seccomp.json" "$scripts/install.rpm-seccomp-upstream.json" "$scripts/install.rpm.Dockerfile" "$ATLAS_DELIVERY_EVIDENCE/"
image="atlas-native-rpm:${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
docker build --build-arg "BASE_IMAGE=$base" --build-arg "ATLAS_UID=$(id -u)" --build-arg "ATLAS_GID=$(id -g)" \
  -t "$image" -f "$scripts/install.rpm.Dockerfile" "$scripts" 2>&1 | tee "$ATLAS_DELIVERY_EVIDENCE/rpm-image-build.log"
docker image inspect "$image" > "$ATLAS_DELIVERY_EVIDENCE/rpm-derived-image.json"
node_root=$(dirname "$(dirname "$(command -v node)")")
bun_binary=$(command -v bun)
node_binary=$(command -v node)
export ATLAS_RPM_IMAGE_DIGEST="$base"
export ATLAS_RPM_DERIVED_IMAGE
ATLAS_RPM_DERIVED_IMAGE=$(docker image inspect "$image" --format '{{.Id}}')
# No --privileged, additional capability, or unconfined profile. The app must pass userns and its own argv checks.
docker run --rm --init --user atlas --shm-size=1g \
  --security-opt "seccomp=$scripts/install.rpm-seccomp.json" \
  --mount "type=bind,source=$repo,target=$repo" \
  --mount "type=bind,source=$RUNNER_TEMP,target=$RUNNER_TEMP" \
  --mount "type=bind,source=$node_root,target=$node_root,readonly" \
  --mount "type=bind,source=$bun_binary,target=$bun_binary,readonly" \
  --workdir "$repo/apps/desktop" \
  -e CI -e GITHUB_ACTIONS -e GITHUB_SHA -e GITHUB_RUN_ID -e GITHUB_RUN_ATTEMPT -e GITHUB_ENV -e RUNNER_TEMP \
  -e ATLAS_DELIVERY_SOURCE -e ATLAS_DELIVERY_EVIDENCE -e ATLAS_DELIVERY_PROFILE -e ATLAS_NATIVE_CELL \
  -e ATLAS_NATIVE_TREE -e ATLAS_NATIVE_PACKAGE -e ATLAS_NATIVE_DRIVER -e MODELS_DEV_API_SHA256 \
  -e ATLAS_RPM_IMAGE_DIGEST -e ATLAS_RPM_DERIVED_IMAGE \
  -e "ATLAS_NATIVE_BUN=$bun_binary" -e "ATLAS_NATIVE_NODE=$node_binary" \
  "$image" bash "$scripts/install.rpm-inner.sh"
