import sys
from datetime import datetime, timedelta, timezone
sys.path.insert(0, "scripts")
from fetch_nba_sgo_props import normalize
now=datetime.now(timezone.utc)
t=now.isoformat()
event={"leagueID":"NBA","eventID":"test-event","status":{"startsAt":(now+timedelta(hours=3)).isoformat()},"players":{"player-1":{"names":{"display":"Example Player"}}},"odds":{"points-player-1-game-ou-over":{"statID":"points","statEntityID":"player-1","periodID":"game","betTypeID":"ou","sideID":"over","byBookmaker":{"draftkings":{"available":True,"odds":"-150","overUnder":"24.5","lastUpdatedAt":t,"altLines":[{"available":True,"odds":"-320","overUnder":"19.5","lastUpdatedAt":t}]}}}}}
rows=normalize({"success":True,"data":[event]},now)
assert len(rows)==2,rows
assert {(r["market"],r["point"]) for r in rows}=={("player_points",24.5),("player_points_alternate",19.5)}
assert all(r["player"]=="Example Player" for r in rows)
event["status"]["started"]=True
assert not normalize({"success":True,"data":[event]},now)

# PRA must be preserved as a distinct market, never mislabeled as points.
event["status"].pop("started")
event["odds"]["pra-player-1-game-ou-over"]={"statID":"points+rebounds+assists","statEntityID":"player-1","periodID":"game","betTypeID":"ou","sideID":"over","byBookmaker":{"fanduel":{"available":True,"odds":"-110","overUnder":"35.5","lastUpdatedAt":t}}}
rows=normalize({"success":True,"data":[event]},now)
assert len(rows)==3,rows
assert any(r["market"]=="player_points_rebounds_assists" and r["point"]==35.5 and r["selection"]=="Over" for r in rows)
print("SportsGameOdds NBA props normalizer PASS")

from fetch_nba_sgo_props import prop_line_coverage

base = dict(event_id="game", player_id="player", market="player_points", point=12.5,
            bookmaker="draftkings", selection="Over")
coverage = prop_line_coverage([
    base, base, dict(base, bookmaker="fanduel", selection="Under"),
    dict(base, point=14.5), dict(base, point=14.5, selection="Under"),
    dict(base, player_id="other", selection="Under")
])
assert coverage == {
    "draftkings": {"paired": 1, "over_only": 1, "under_only": 1},
    "fanduel": {"paired": 0, "over_only": 0, "under_only": 1}
}
