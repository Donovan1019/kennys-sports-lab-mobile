#!/usr/bin/env bash
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/publish_snapshot.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GITHUB_REF=refs/heads/main GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=$GIT_AUTHOR_NAME GIT_COMMITTER_EMAIL=$GIT_AUTHOR_EMAIL
cd "$tmp"
git init -q -b main --bare remote
git init -q -b main writer
git -C writer remote add origin "$tmp/remote"
echo start > writer/feed
git -C writer add feed
git -C writer commit -qm initial
git -C writer push -q origin main
git clone -q --depth 1 "file://$tmp/remote" job
echo updated >job/feed
git -C job commit -qam update
echo unrelated >writer/other
git -C writer add other
git -C writer commit -qm other
git -C writer push -q origin main
(cd job && bash "$script")
test "$(git -C remote show main:feed)" = updated
test "$(git -C remote show main:other)" = unrelated
git -C writer pull -q --ff-only origin main
echo newer >writer/feed
git -C writer commit -qam newer
git -C writer push -q origin main
echo older >job/feed
git -C job commit -qam old
if (cd job && bash "$script"); then exit 1; fi
test "$(git -C remote show main:feed)" = newer
test "$(git -C job show HEAD:feed)" = older
echo "Concurrent publication and conflict protection passed"
