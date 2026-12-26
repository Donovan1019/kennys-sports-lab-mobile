"""Build division-relative UFC skill profiles from paired, dated round records."""
import argparse
import csv
import json
import re
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from datetime import date, datetime
from itertools import groupby
from pathlib import Path

SKILLS = ['Strike accuracy', 'Strike defense', 'Takedown accuracy', 'Takedowns / 15 min',
          'Takedown defense', 'Control share', 'Knockdowns / 100 sig. strikes', 'Late-round pace change']
# Prior exposure per measure: attempts, seconds, landed strikes, or minutes.
PRIOR = [50, 50, 6, 900, 6, 900, 100, 10]
SCALE = [100, 100, 100, 900, 100, 100, 100, 1]
DIVISION = re.compile(r"(Women's )?(Strawweight|Flyweight|Bantamweight|Featherweight|Lightweight|Welterweight|Middleweight|Light Heavyweight|Heavyweight) Bout$")


def read(folder, name):
    with (folder / (name + '.csv')).open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def clock(s):
    m, sec = map(int, s.split(':'))
    if m < 0 or not 0 <= sec < 60:
        raise ValueError('invalid clock')
    return m * 60 + sec


def pair(s):
    a, b = map(int, s.split(' of '))
    if not 0 <= a <= b:
        raise ValueError('invalid counts')
    return a, b


def history(folder):
    dates = {e['EVENT'].strip(): datetime.strptime(e['DATE'].strip(), '%B %d, %Y').date().isoformat()
             for e in read(folder, 'event_details')}
    identities = Counter(' '.join((x['FIRST']+' '+x['LAST']).split()) for x in read(folder,'fighter_details'))
    groups = defaultdict(list)
    for row in read(folder, 'fight_stats'):
        groups[row['EVENT'].strip(), row['BOUT'].strip()].append(row)
    output = []
    results = read(folder, 'fight_results')
    keys = Counter((r['EVENT'].strip(), r['BOUT'].strip()) for r in results)
    for r in results:
        key = r['EVENT'].strip(), r['BOUT'].strip()
        division = DIVISION.search(r['WEIGHTCLASS'].replace('Title ', ''))
        day = dates.get(key[0])
        if not division or not day or day > date.today().isoformat() or keys[key] != 1:
            continue
        if r['OUTCOME'].strip() not in ('W/L','L/W','D/D') or not re.fullmatch(r'[35] Rnd \(5(?:-5){2,4}\)', r['TIME FORMAT'].strip()):
            continue
        try:
            last = int(r['ROUND'])
            remainder = clock(r['TIME'])
            if not 1 <= last <= int(r['TIME FORMAT'][0]) or remainder > 300:
                continue
            duration = (last-1)*300 + remainder
            names = [n.strip() for n in key[1].split(' vs. ')]
            if len(set(names)) != 2 or any(identities[n] != 1 for n in names) or duration <= 0:
                continue
            rows = groups[key]
            sides = {}
            for row in rows:
                i = int(row['ROUND'].removeprefix('Round '))
                n = row['FIGHTER'].strip()
                sig, att = pair(row['SIG.STR.'])
                td, tries = pair(row['TD'])
                kd = int(row['KD'].removesuffix('.0'))
                ctrl = None if row['CTRL'].strip() in ('--','---','') else clock(row['CTRL'])
                if (n,i) in sides or kd < 0 or kd > sig or (ctrl is not None and ctrl > (remainder if i==last else 300)):
                    raise ValueError('invalid round')
                sides[n,i] = (sig,att,td,tries,kd,ctrl)
            if set(sides) != {(n,i) for n in names for i in range(1,last+1)}:
                continue
            totals = {}
            for n in names:
                rounds = [sides[n,i] for i in range(1,last+1)]
                totals[n] = [sum(col) if None not in col else None for col in zip(*rounds)]
            div = ''.join(x or '' for x in division.groups())
            for n, opp in (names,names[::-1]):
                s,a,t,b,k,c = totals[n]
                os,oa,ot,ob,_,_ = totals[opp]
                late = duration-600
                pace = (0,0)
                if late >= 60:
                    early = sides[n,1][1]+sides[n,2][1]
                    pace = (a-early-(early/10)*(late/60),late/60)
                output.append((day,div,n,opp,[(s,a),(oa-os,oa),(t,b),(t,duration),
                                              (ob-ot,ob),(c or 0,duration if c is not None else 0),(k,s),pace]))
        except (ValueError, KeyError):
            continue
    return sorted(output)


def build(rows):
    histories = defaultdict(list)
    pool = defaultdict(lambda:[[0,0] for _ in SKILLS])
    current, prime = {}, {}
    errors = defaultdict(lambda:[0,0,0,0])
    career = defaultdict(lambda:[[0,0] for _ in SKILLS])
    for day, batch in groupby(rows, key=lambda x:x[0]):
        batch = list(batch)
        touched = set()
        for _, div, name, opponent, values in batch:
            key = div,name
            previous = current.get(key)
            for i,(value, exposure) in enumerate(values):
                base, count = pool[div][i]
                if previous and exposure and count and previous['metrics'][i]:
                    rate = previous['metrics'][i][2]
                    observed = value/exposure*SCALE[i]
                    e = errors[i]
                    e[0] += abs(rate-observed)
                    e[1] += abs(base/count*SCALE[i]-observed)
                    prior_value, prior_sample = career[key][i]
                    e[2] += abs(prior_value/prior_sample*SCALE[i]-observed)
                    e[3] += 1
            adjusted = []
            for i,(value,exposure) in enumerate(values):
                delta = 0
                # Center strike accuracy for the opponent's prior defense.
                if i==0 and (div,opponent) in current and pool[div][1][1]:
                    defense = current[div,opponent]['metrics'][1]
                    if defense:
                        delta = defense[2]/100-pool[div][1][0]/pool[div][1][1]
                adjusted.append((value,exposure,delta))
            histories[key].append((day,adjusted))
            touched.add(key)
        for _,div,name,_,values in batch:
            for i,(value,exposure) in enumerate(values):
                pool[div][i][0] += value
                pool[div][i][1] += exposure
                career[div,name][i][0] += value
                career[div,name][i][1] += exposure
        for key in sorted(touched):
            window = histories[key][-5:]
            metrics = []
            for i in range(len(SKILLS)):
                base,count = pool[key[0]][i]
                num=den=raw=sample=0
                for age,(_,values) in enumerate(reversed(window)):
                    a,b,delta = values[i]
                    weight = 0.8**age
                    num += (a+delta*b)*weight
                    den += b*weight
                    raw += a
                    sample += b
                if not den or not count:
                    metrics.append(None)
                    continue
                rate = (num+PRIOR[i]*base/count)/(den+PRIOR[i])*SCALE[i]
                if i in (0,1,2,4,5):
                    rate = min(100,max(0,rate))
                metrics.append([None,round(raw/sample*SCALE[i],2),round(rate,3),round(sample,1)])
            current[key] = dict(start=window[0][0],end=day,bouts=len(window),metrics=metrics)
        for div in {k[0] for k in touched}:
            peers = [v for (d,_),v in current.items() if d==div and v['bouts']>=3]
            refs = [sorted(v['metrics'][i][2] for v in peers if v['metrics'][i]) for i in range(len(SKILLS))]
            for key in (k for k in sorted(touched) if k[0]==div):
                profile = current[key]
                for m,ref in zip(profile['metrics'],refs):
                    if m and len(ref)>=10:
                        m[0]=round(50*(bisect_left(ref,m[2])+bisect_right(ref,m[2]))/len(ref))
                # Fixed core dimensions keep the prime criterion consistent across windows.
                core=[profile['metrics'][i] for i in (0,1,3)]
                if profile['bouts']>=3 and all(m and m[0] is not None for m in core):
                    quality=sum(m[0] for m in core)
                    if key not in prime or quality>=prime[key][0]:
                        prime[key]=quality,profile
    return dict(skills=SKILLS,through=rows[-1][0],fighters=[
        dict(name=n,division=d,current=v,prime=prime.get((d,n),(0,None))[1])
        for (d,n),v in sorted(current.items())],validation=[
            dict(skill=SKILLS[i],n=n,mae=round(a/n,3),division_mae=round(b/n,3),career_mae=round(c/n,3))
            for i,(a,b,c,n) in sorted(errors.items()) if n])


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    rows=history(args.folder)
    if len(rows)<1000:
        raise SystemExit('Incomplete historical input')
    args.output.write_text(json.dumps(build(rows),separators=(',',':'))+'\n')
