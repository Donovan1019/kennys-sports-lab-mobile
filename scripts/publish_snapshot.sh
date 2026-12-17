#!/usr/bin/env bash
# Publish a single generated commit from a checkout of main. Never force a push.
set -euo pipefail
if [[ ${GITHUB_REF:-refs/heads/main} != refs/heads/main ]]; then
  echo "Snapshot publishing requires main" >&2
  exit 1
fi
git diff --quiet && git diff --cached --quiet || { echo "Uncommitted tracked work"; exit 1; }
base=$(git rev-parse HEAD^)
for attempt in 1 2 3 4 5; do
  if git push origin HEAD:refs/heads/main; then exit 0; fi
  git fetch --no-tags origin refs/heads/main
  remote=$(git rev-parse FETCH_HEAD)
  if git merge-base --is-ancestor HEAD "$remote"; then exit 0; fi
  # The checkout can be shallow. Only replay the commit made by this job.
  if [[ "$base" != "$remote" ]]; then
    if ! git rebase --onto "$remote" "$base"; then
      # Only this derived file is reproducible from the replayed inputs.
      # All other conflicts (including odds and archives) remain hard failures.
      target=feed/model_market_decisions.json
      if [[ ${1:-} != --market-decisions || $(git diff --name-only --diff-filter=U) != "$target" ]] ||
         ! python -m scripts.build_model_market_decisions ||
         ! git add -- "$target" ||
         ! GIT_EDITOR=true git rebase --continue; then
        git rebase --abort
        echo '::error::Concurrent change to the snapshot. Kept the remote version.'
        exit 1
      fi
    fi
    base=$remote
  fi
  sleep "$attempt"
done
echo '::error::Snapshot publication failed after five attempts'
exit 1
