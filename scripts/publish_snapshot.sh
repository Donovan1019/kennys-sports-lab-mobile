#!/usr/bin/env bash
# Publish a single generated commit from a checkout of main. Never force a push.
set -euo pipefail
if [[ ${GITHUB_REF:-refs/heads/main} != refs/heads/main ]]; then
  echo "Snapshot publishing requires main" >&2
  exit 1
fi
git diff --quiet && git diff --cached --quiet || { echo "Uncommitted tracked work"; exit 1; }
# Only these reports are reproducible without contacting a provider.
# A raw odds, model, evidence or archive conflict still stops publication.
rebuild_reports() {
  local path full=false
  local -a conflicts=()
  mapfile -t conflicts < <(git diff --name-only --diff-filter=U)
  (( ${#conflicts[@]} > 0 )) || return 1
  for path in "${conflicts[@]}"; do
    case "$path" in
      feed/model_market_decisions.json) ;;
      feed/three_sport_pipeline_health.json|data/four_sport_odds_coverage.json|\
      data/market_edge_readiness.json|data/market_edges.json|data/verified_sportsbook_quotes.json)
        full=true ;;
      *) return 1 ;;
    esac
  done
  python -m scripts.build_model_market_decisions || return 1
  git add -- feed/model_market_decisions.json || return 1
  if [[ "$full" == true ]]; then
    local module
    for module in three_sport_pipeline_health four_sport_odds_coverage market_edge_readiness normalize_sportsbook_quotes join_verified_markets; do
      python -m "scripts.$module" || return 1
    done
    git add -- feed/three_sport_pipeline_health.json data/four_sport_odds_coverage.json \
      data/market_edge_readiness.json data/market_edges.json data/verified_sportsbook_quotes.json || return 1
  fi
}

base=$(git rev-parse HEAD^)
for attempt in 1 2 3 4 5; do
  if git push origin HEAD:refs/heads/main; then exit 0; fi
  git fetch --no-tags origin refs/heads/main
  remote=$(git rev-parse FETCH_HEAD)
  if git merge-base --is-ancestor HEAD "$remote"; then exit 0; fi
  # The checkout can be shallow. Only replay the commit made by this job.
  if [[ "$base" != "$remote" ]]; then
    if ! git rebase --onto "$remote" "$base"; then
      if [[ ${1:-} != --market-decisions ]] || ! rebuild_reports ||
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
