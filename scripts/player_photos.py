"""Collect official fighter image URLs for names in the app, without copying image files."""
import concurrent.futures
import json
import re
import unicodedata
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path


OUT = Path('feed/fighter_photos.json')
PROFILES = {"UFC": "https://www.ufc.com/athlete/", "PFL": "https://pflmma.com/wt-fighter/"}
ALLOWED = {
    "UFC": re.compile(r"https://(?:www\.)?ufc\.com/images/styles/athlete_bio_full_body/s3/[\w./%?&=\-]+"),
    "PFL": re.compile(r"https://pflmma-prod\.s3(?:\.us-east-1)?\.amazonaws\.com/fighters/bodyshots/[\w.\-]+\.png")
}


def slug(name):
    latin = unicodedata.normalize("NFKD", name.lower()).encode("ascii", "ignore").decode()
    return re.sub('[^a-z0-9]+', '-', latin).strip('-')


class OfficialPhoto(HTMLParser):
    def __init__(self, league, name):
        super().__init__()
        self.league = league
        self.name = slug(name)
        self.match = False
        self.urls = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta' and attrs.get('property') == 'og:title':
            title = attrs.get('content', '').split('|')[0].split(' Fighter Bio')[0].strip()
            self.match = slug(title) == self.name
        if tag != 'img':
            return
        url = attrs.get('src', '')
        if not ALLOWED[self.league].fullmatch(url) or 'default' in url.lower():
            return
        if self.league == 'UFC':
            if slug(attrs.get('alt', '')) != self.name or 'hero-profile__image' not in attrs.get('class', ''):
                return
            self.match = True
        elif 'fighter-body' not in attrs.get('class', '').split():
            return
        self.urls.add(url)

    def result(self):
        if self.match and len(self.urls) == 1:
            return next(iter(self.urls))
        return None


def roster():
    ufc = json.loads(Path('feed/ufc_research.json').read_text())
    pfl = json.loads(Path('data/pfl/events.json').read_text())
    names = {"UFC": {}, "PFL": {}}
    for fight in ufc['fights']:
        for side in ('red', 'blue'):
            name = fight[side]
            names["UFC"][slug(name)] = name
    for event in pfl['events']:
        for bout in event['bouts']:
            for person in bout['fighters']:
                names["PFL"][person['slug']] = person['name']
    return names


def read_page(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'KennysSportsLab/1.0 player directory'})
    with urllib.request.urlopen(request, timeout=12) as result:
        return result.read(1_000_000).decode('utf-8', errors='replace')


def collect(item):
    league, key, name = item
    if not re.fullmatch('[a-z0-9-]+', key):
        return item, None
    url = PROFILES[league] + key
    try:
        page = OfficialPhoto(league, name)
        page.feed(read_page(url))
        image = page.result()
        if image:
            return item, {"name": name, "url": image, "profile": url}
    except (OSError, ValueError, TimeoutError):
        pass
    return item, None


def main():
    current = roster()
    prior = json.loads(OUT.read_text()) if OUT.exists() else {}
    out = {}
    for league, roster_names in current.items():
        old = prior.get(league, {})
        if not roster_names:
            out[league] = old
            continue
        entries = {k: old[k] for k, name in roster_names.items() if k in old and old[k]['name'] == name
                   and ALLOWED[league].fullmatch(old[k]['url'])}
        todo = [(league, k, name) for k, name in roster_names.items() if k not in entries]
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            for (_, key, _), photo in pool.map(collect, todo):
                if photo:
                    entries[key] = photo
        out[league] = {**old, **entries} if not entries else entries
        print(league, len(entries), 'official body photos from', len(roster_names), 'fighter profiles')
    if not any(out.values()):
        raise SystemExit('No verified photos. Retain the last snapshot.')
    if all(prior.get(k) == v for k, v in out.items()):
        return
    out["updated"] = datetime.now(timezone.utc).isoformat()
    tmp = OUT.with_suffix('.tmp')
    tmp.write_text(json.dumps(out, sort_keys=True, indent=2) + '\n')
    tmp.replace(OUT)


if __name__ == "__main__":
    main()
