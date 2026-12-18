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

# Reproduce the two odds writers racing while publishing different inputs.
cd writer
git rm -q feed
mkdir -p feed scripts
echo initial > feed/model_market_decisions.json
echo old > feed/first
echo old > feed/second
cat > scripts/build_model_market_decisions.py <<'PY'
from pathlib import Path
root = Path('feed')
(root / 'model_market_decisions.json').write_text(
    (root / 'first').read_text().strip() + '+' + (root / 'second').read_text())
PY
git add feed scripts
git commit -qm fixtures
git push -q origin main
git clone -q --depth 1 "file://$tmp/remote" ../batch
echo first > feed/first
echo rival > feed/model_market_decisions.json
git commit -qam rival
git push -q origin main
cd ../batch
echo second > feed/second
echo local > feed/model_market_decisions.json
git commit -qam batch
bash "$script" --market-decisions
test "$(git -C ../remote show main:feed/model_market_decisions.json)" = first+second
echo "Regenerated decisions from both writers"

# A queued follow-up races a full batch. All six outputs must use the new inputs.
cd ../writer
git pull -q --ff-only origin main
mkdir -p data
reports=(feed/model_market_decisions.json feed/three_sport_pipeline_health.json
  data/four_sport_odds_coverage.json data/market_edge_readiness.json
  data/verified_sportsbook_quotes.json data/market_edges.json)
for file in "${reports[@]:1}"; do
  echo initial > "$file"
  module=$(basename "$file" .json)
  case "$module" in
    verified_sportsbook_quotes) module=normalize_sportsbook_quotes ;;
    market_edges) module=join_verified_markets ;;
  esac
  echo "from pathlib import Path; Path('$file').write_text(Path('feed/model_market_decisions.json').read_text())" > "scripts/$module.py"
done
git add data feed scripts
git commit -qm reports
git push -q origin main
git clone -q --depth 1 "file://$tmp/remote" ../followup
echo latest > feed/first
for file in "${reports[@]}"; do
  echo upstream > "$file"
  echo stale > "../followup/$file"
done
git commit -qam latest
git push -q origin main
cd ../followup
git commit -qam delayed
bash "$script" --market-decisions
for file in "${reports[@]}"; do
  test "$(git -C ../remote show "main:$file")" = latest+second
done
echo "Rebuilt all six derived reports from latest sources"
cd ../writer
git pull -q --ff-only origin main
echo newer > feed/first
echo current > feed/model_market_decisions.json
git commit -qam competing
git push -q origin main
cd ../followup
echo older > feed/first
echo stale > feed/model_market_decisions.json
git commit -qam stale
if bash "$script" --market-decisions; then exit 1; fi
test "$(git -C ../remote show main:feed/first)" = newer
test "$(git -C ../remote show main:feed/model_market_decisions.json)" = current
echo "Rejected mixed source and derived conflicts"
