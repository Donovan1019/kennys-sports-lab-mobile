from urllib.request import urlopen, Request
from urllib.parse import urljoin
from html.parser import HTMLParser
import json
class Links(HTMLParser):
    def __init__(self): super().__init__(); self.links=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag in ("a","script"):
            v=a.get("href") or a.get("src")
            if v: self.links.append(v)
sources={"the_margin":"https://marginforecasts.com/","dimers":"https://www.dimers.com/nba","statz":"https://statz.ai/","nbascope":"https://nbascope.com/","hoopmodel":"https://www.hoopmodel.com/"}
for name,url in sources.items():
    try:
        with urlopen(Request(url,headers={"User-Agent":"KennySportsLab/1.0"}),timeout=20) as f: html=f.read(2500000).decode("utf-8","replace")
        parser=Links();parser.feed(html)
        print(name,json.dumps([urljoin(url,x) for x in parser.links if any(k in x.lower() for k in ("predict","forecast","api","data","nba","_next","json","terms"))][:80]))
    except Exception as e: print(name,str(e))
