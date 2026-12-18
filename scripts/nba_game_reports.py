"""Collect dated NBA game reports. Never infer availability from a missing player."""
import bisect
import json
import re
import subprocess
import unicodedata
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1] / "feed"
EAST = ZoneInfo("America/New_York")
PDF = re.compile(r"https://ak-static\.cms\.nba\.com/referee/injury/Injury-Report_(\d{4}-\d\d-\d\d_\d\d_\d\d[AP]M)\.pdf")
CODES = {"GS":"GSW", "NY":"NYK", "NO":"NOP", "SA":"SAS", "UTAH":"UTA", "WSH":"WAS"}
STATES = {"Out", "Doubtful", "Questionable", "Probable", "Available"}


def stamp(s):
    return datetime.strptime(s, "%Y-%m-%d_%I_%M%p").replace(tzinfo=EAST)


def norm(name):
    return re.sub("[^a-z0-9]", "", unicodedata.normalize("NFKD", name.lower()))


def candidates(html, now):
    found = set()
    for match in PDF.finditer(html):
        try:
            published = stamp(match[1])
        except ValueError:
            continue
        if timedelta(0) <= now - published <= timedelta(hours=4):
            found.add((published, match[0]))
    return sorted(found, reverse=True)


def public_reports(index, now):
    """Use the dated public PDFs if the season index is unavailable or stale."""
    try:
        linked = candidates(read(index, 4_000_000).decode("utf-8"), now)
    except (OSError, ValueError) as err:
        print("NBA season index unavailable:", type(err).__name__)
        linked = []
    if linked and now - linked[0][0] < timedelta(minutes=30):
        return linked[:3]
    utc = now.astimezone(timezone.utc)
    quarter = utc.replace(minute=(utc.minute//15)*15, second=0, microsecond=0)
    choices = set(linked[:2])
    for delta in [0, 15, 30, 45, 60]:
        published = (quarter - timedelta(minutes=delta)).astimezone(EAST)
        path = published.strftime("%Y-%m-%d_%I_%M%p")
        url = f"https://ak-static.cms.nba.com/referee/injury/Injury-Report_{path}.pdf"
        choices.add((published, url))
    return sorted(choices, reverse=True)


def page_rows(xml, published):
    """Separate table cells by x position. Wrap reasons onto the closest player row on the same page."""
    pages = ET.fromstring(xml).findall(".//{*}page")
    if not 1 <= len(pages) <= 60:
        raise ValueError("Invalid page count")
    columns = None
    for page in pages:
        width, height = float(page.get("width")), float(page.get("height"))
        lines = {}
        for word in page.findall(".//{*}word"):
            x = float(word.get("xMin")) * 842 / width
            y = round(float(word.get("yMin")) * 595 / height)
            lines.setdefault(y, []).append((x, word.text or ""))
        heading = " ".join(t for y in sorted(lines) if y < 68 for _,t in sorted(lines[y]))
        if published.strftime("%m/%d/%y %I:%M %p") not in heading:
            raise ValueError("Report timestamp mismatch")
        rows, reasons = [], []
        for y, words in sorted(lines.items()):
            if y < 68 or y > 526:
                continue
            words.sort()
            text = " ".join(w for _,w in words)
            if text.startswith("Game Date") and "Current Status" in text:
                labels = {t: x for x,t in words}
                columns = [labels[key] - 5 for key in ("Matchup", "Team", "Player", "Current", "Reason")]
                if columns != sorted(columns) or len(set(columns)) != 5:
                    raise ValueError("Unknown columns")
                continue
            if not columns:
                raise ValueError("Missing report columns")
            cells = [[] for _ in range(6)]
            for x, word in words:
                cells[bisect.bisect_right(columns,x)].append(word)
            cells = [" ".join(a).strip() for a in cells]
            reason = cells.pop()
            if any(cells):
                rows.append((y,cells,[]))
            if reason:
                reasons.append((y,reason))
        # A wrapped diagnosis can land between two unambiguous status rows.
        # Suppress the page's prose in that case. Never drop a submission marker.
        redact = False
        for y,reason in reasons:
            near = sorted((abs(y-r[0]),i) for i,r in enumerate(rows))
            if not near or near[0][0]>19 or (len(near)>1 and near[0][0]==near[1][0]):
                if "SUBMITTED" in reason or "NOT YET" in reason:
                    raise ValueError("Ambiguous submission status")
                redact = True
                continue
            rows[near[0][1]][2].append(reason)
        for _,row,reason in rows:
            note = " ".join(reason)
            if redact and note != "NOT YET SUBMITTED":
                note = ""
            yield (*row, note)


def collect(rows, directory, published, url):
    teams = {CODES.get(t["abbreviation"],t["abbreviation"]): t for t in directory["teams"]}
    games, seen = {}, set()
    day = clock = game = team = None
    for when,pair,name,raw,status,reason in rows:
        if when:
            date = re.search(r"\d\d/\d\d/\d{4}",when)
            hour = re.search(r"\d{1,2}:\d\d",when)
            if date:
                day = datetime.strptime(date[0],"%m/%d/%Y").date().isoformat()
                clock = None
            if hour:
                clock = datetime.strptime(hour[0],"%I:%M").strftime("%I:%M")
            if not pair or not hour:
                raise ValueError("Orphan date or time")
        if pair:
            if not day or not clock or pair.count("@")!=1:
                raise ValueError("Incomplete fixture")
            away,home = pair.split("@")
            key=(day,away,home)
            if key in games or away==home or not all(k in teams for k in (away,home)):
                raise ValueError("Ambiguous matchup "+pair)
            game = games[key] = dict(date_et=day, clock_et=clock, away=teams[away]["displayName"],
                                     home=teams[home]["displayName"], teams={})
            team=None
        if name:
            if not game:
                raise ValueError("Missing matchup")
            expected = [t for t in (teams[away],teams[home]) if norm(t["displayName"])==norm(name)]
            if len(expected)!=1 or name in game["teams"]:
                raise ValueError("Team and matchup disagree: "+name)
            team = expected[0]
            entries = game["teams"][name] = {"submitted":reason!="NOT YET SUBMITTED","players":[]}
        if not team:
            raise ValueError("No team context for "+repr((when,pair,name,raw,status)))
        if not raw and not status and reason=="NOT YET SUBMITTED" and name:
            continue
        if not raw or status not in STATES or not entries["submitted"]:
            raise ValueError("Incomplete status for "+str(raw))
        parts = raw.split(",",1)
        player = " ".join(s.strip() for s in reversed(parts))
        key = (day,pair or (away+"@"+home),team["id"],norm(player))
        if key in seen:
            raise ValueError("Duplicate player report")
        seen.add(key)
        roster=directory["rosters"].get(str(team["id"]),{}).get("players",[])
        ids={str(p["id"]) for p in roster if p.get("id") and norm(p.get("displayName",""))==norm(player)}
        entries["players"].append(dict(player=player,player_id=next(iter(ids)) if len(ids)==1 else None,
                                      status=status,reason=reason if reason!="-" else ""))
    if not games or not seen or any(len(g["teams"])!=2 for g in games.values()):
        raise ValueError("Empty or incomplete report")
    return dict(schema=1,source=url,published_at=published.isoformat(),games=list(games.values()))


def read(url, limit):
    with urllib.request.urlopen(url,timeout=20) as response:
        data=response.read(limit+1)
        if not data or len(data)>limit:
            raise ValueError("Unexpected response size")
        return data


def generate(dest=None):
    now=datetime.now(timezone.utc)
    local=now.astimezone(EAST)
    season=local.year if local.month>=9 else local.year-1
    index=f"https://official.nba.com/nba-injury-report-{season}-{str(season+1)[-2:]}-season/"
    dest=dest or ROOT/"nba_injury_reports.json"
    existing=json.loads(dest.read_text()) if dest.exists() else {}
    directory=json.loads((ROOT/"team_directory_nba.json").read_text())
    for published,url in public_reports(index,now):
        if existing.get("published_at") and published<=datetime.fromisoformat(existing["published_at"]):
            print("Retaining latest validated report",existing["published_at"])
            return
        try:
            pdf=read(url,8_000_000)
            if not pdf.startswith(b"%PDF-"):
                raise ValueError("Not a report PDF")
            xml=subprocess.run(["pdftotext","-bbox-layout","-","-"],input=pdf,capture_output=True,
                               check=True,timeout=20).stdout
            result=collect(page_rows(xml,published),directory,published,url)
        except Exception as err:
            print("Rejected",url,err)
            continue
        tmp=dest.with_suffix(".tmp")
        tmp.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
        tmp.replace(dest)
        print("Published",published,len(result["games"]),"NBA games")
        return
    raise RuntimeError("No fresh verified NBA report. Retaining previous snapshot.")


if __name__=="__main__":
    generate()
