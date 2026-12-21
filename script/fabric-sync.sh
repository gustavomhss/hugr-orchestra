#!/usr/bin/env bash
# Verify committed Git objects. --propose also builds a review commit in a private
# index. Neither operation checks out, builds or executes code from Fabric.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
repo=gustavomhss/hugr-fabric
lock=native/omni-source.json
path=native/omni

fail() {
  echo "::error::$*" >&2
  exit 1
}

verify() {
  local ref=$1 pin tree
  [[ $(git ls-tree "$ref" -- "$lock") == "100644 blob "* ]] || fail "Missing regular $lock in $ref"
  pin=$(git cat-file blob "$ref:$lock" | jq -ser --arg repo "$repo" '
    select(length == 1) | .[0] |
    select(keys == ["commit","repo","tree"] and .repo == $repo) |
    select([.commit,.tree] | all(type == "string" and length == 40 and test("^[a-f0-9]+$"))) |
    .commit + " " + .tree
  ') || fail "Invalid $lock in $ref"
  read -r pin tree <<< "$pin"
  [[ $(git cat-file -t "$pin") == commit ]] || fail "Invalid Fabric revision $pin"
  git log --first-parent --format=%H "$main" | grep -Fx "$pin" >/dev/null || fail "$pin is outside Fabric main"
  [[ $(git rev-parse "$pin^{tree}") == "$tree" ]] || fail "Incorrect Fabric tree for $pin"
  [[ $(git rev-parse "$ref:$path") == "$tree" ]] || fail "Edit $path upstream in $repo and sync the whole tree"
  echo "$pin"
}

git fetch --quiet --no-tags --no-recurse-submodules "https://github.com/$repo.git" refs/heads/main
main=$(git rev-parse 'FETCH_HEAD^{commit}')
current=$(verify HEAD)
echo "Verified $path at $repo@$current"
if [[ -n ${BASE_SHA:-} ]]; then
  entry=$(git ls-tree "$BASE_SHA" -- "$lock")
  if [[ -n $entry ]]; then
    previous=$(verify "$BASE_SHA")
    git merge-base --is-ancestor "$previous" "$current" || fail "Fabric pin must advance from $previous"
  else
    # Bootstrap only when the previously unpinned copy is already in Fabric history.
    old=$(git rev-parse "$BASE_SHA:$path")
    git log --format=%T "$current" | grep -Fx "$old" >/dev/null || fail "Unrecognized prior $path tree"
  fi
fi

case ${1:-} in
  --propose) [[ $current != "$main" ]] || exit 0 ;;
  --check-import) main=$current ;;
  "") exit 0 ;;
  *) fail "Unknown sync mode" ;;
esac
tree=$(git rev-parse "$main^{tree}")
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
export GIT_INDEX_FILE="$temp/index"
git read-tree HEAD
git ls-files -z -- "$path" | git update-index --force-remove -z --stdin
git read-tree --prefix="$path/" "$tree"
blob=$(jq -n --arg repo "$repo" --arg commit "$main" --arg tree "$tree" \
  '{repo: $repo, commit: $commit, tree: $tree}' | git hash-object -w --stdin)
git update-index --cacheinfo "100644,$blob,$lock"
proposal=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$(git write-tree)" -p HEAD -m "chore(fabric): consume $main")
[[ $(verify "$proposal") == "$main" ]] || fail "Refusing inconsistent proposal"
if [[ ${1:-} == --check-import ]]; then
  git diff --exit-code HEAD "$proposal" -- "$path"
  # Negative control: a deleted vendored file must invalidate a genuine pin.
  git update-index --force-remove -- "$path/Cargo.toml"
  drift=$(git write-tree)
  if error=$(verify "$drift" 2>&1); then fail "Accepted a modified Fabric tree"; fi
  [[ $error == *"Edit $path upstream"* ]] || fail "Unexpected rejection: $error"
  echo "Import reproduced the pin and rejected downstream drift."
  exit 0
fi
echo "commit=$proposal" >> "$GITHUB_OUTPUT"
echo "branch=fabric-$main" >> "$GITHUB_OUTPUT"
