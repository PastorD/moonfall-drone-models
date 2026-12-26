#!/usr/bin/env bash
# Bootstrap this public repository and GitHub Pages once, from the project root.
set -euo pipefail
cd "$(dirname "$0")/.."
repo="PastorD/moonfall-drone-models"
url="https://github.com/$repo.git"
command -v gh >/dev/null || { echo "Install the GitHub CLI (gh) first." >&2; exit 1; }
login=$(gh api --hostname github.com user --jq '.login')
[[ "$login" == "PastorD" ]] || { echo "Sign in to GitHub CLI as PastorD first." >&2; exit 1; }
ghgit() { git -c credential.helper= -c 'credential.helper=!gh auth git-credential' "$@"; }

if [[ ! -e .git ]]; then
  git init -b main
  git add -- .github/workflows/pages.yml .gitignore LICENSE NOTICE.md README.md requirements.txt glb mujoco previews ros2 scripts tests usd web
  git -c user.name="$login" -c user.email="$login@users.noreply.github.com" commit -m "Add MoonFall models, MuJoCo flight and hop optimization"
fi
[[ "$(git branch --show-current)" == main && -z "$(git status --porcelain)" ]] || {
  echo "Use a clean main branch. Check git status before publishing." >&2; exit 1; }
if ! gh repo view "$repo" >/dev/null 2>&1; then
  gh repo create "$repo" --public --description "MoonFall lunar drone models, interactive MuJoCo flight and fuel-optimal surface hops"
fi
[[ "$(gh repo view "$repo" --json visibility --jq .visibility)" == PUBLIC ]] || {
  echo "The existing repository is not public. Stopping without changes." >&2; exit 1; }
if ! git remote get-url origin >/dev/null 2>&1; then git remote add origin "$url"; fi
heads=$(ghgit ls-remote --heads "$url")
if [[ -n "$heads" ]]; then
  # Only resume a partially completed publish of exactly the same main commit.
  [[ "$(printf '%s\n' "$heads" | awk '$2=="refs/heads/main" {print $1}')" == "$(git rev-parse HEAD)" ]] || {
    echo "The remote already has other work. Stopping without overwriting it." >&2; exit 1; }
else
  ghgit push "$url" HEAD:refs/heads/main
fi
pages="repos/$repo/pages"
if type=$(gh api "$pages" --jq .build_type 2>/dev/null); then
  if [[ "$type" != workflow ]]; then gh api --silent --method PUT "$pages" -f build_type=workflow; fi
else
  gh api --silent --method POST "$pages" -f build_type=workflow
fi
# Dispatch if the initial push did not start a build or it failed before Pages was enabled.
for i in {1..12}; do
  if gh workflow view pages.yml --repo "$repo" >/dev/null 2>&1; then break; fi
  sleep 3
done
status=$(gh run list -R "$repo" --workflow pages.yml --branch main --limit 1 --json status,conclusion --jq '.[0] | .conclusion // .status')
case "$status" in
  queued|waiting|pending|in_progress|success) ;;
  *) gh workflow run pages.yml --repo "$repo" --ref main ;;
esac
printf 'Track deployment at https://github.com/%s/actions/workflows/pages.yml\n' "$repo"
gh api "$pages" --jq .html_url
