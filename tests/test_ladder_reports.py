from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import unittest
from scripts.ladder_reports import screen, pending

NOW = datetime(2026, 12, 18, 18, tzinfo=timezone.utc)


class LadderReports(unittest.TestCase):
    def test_screen_no_diagnoses_no_assumed_actives(self):
        entry = dict(athlete=dict(displayName='Test Player', id='9'), status='Day-To-Day',
                     date='2026-12-17T13:00Z', longComment='not published')
        team = dict(id='4', displayName='Hosts', injuries=[entry,entry,dict(entry, date='2026-12-19T13:00Z')])
        result = screen(dict(injuries=[team]), 'nhl', NOW)
        self.assertEqual(result['teams'], {'Hosts':[dict(name='Test Player',status='Day-To-Day',id='9')]})
        self.assertEqual(result['invalid'], 1)
        self.assertTrue(result['source'].endswith('/hockey/nhl/injuries'))
        for data in [dict(injuries=[]), {}, dict(injuries=[dict(team,displayName=None)])]:
            with self.assertRaises(ValueError):
                screen(data,'nhl',NOW)

    def test_eligible_slate_et(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root/'basketball_nba_line_movement.json'
            self.assertFalse(pending('nba',NOW,root))
            (root/'nba_props.json').write_text(json.dumps(dict(sport='basketball_nba',status='ok',odds=[{}])))
            for time,expected in [('2026-12-18T18:00Z',False),('2026-12-19T04:59Z',True),
                                  ('2026-12-19T05:00Z',False),('bad',False)]:
                path.write_text(json.dumps(dict(current_slate=[dict(event_start=time,schedule_source='ESPN scoreboard')])))
                self.assertEqual(pending('nba',NOW,root),expected)

class LadderScoreboard(unittest.TestCase):
    def test_final_only_and_no_live_rows(self):
        from scripts.ladder_slate import parse
        c = dict(id='123', date='2026-12-17T20:00Z',
                 status=dict(type=dict(name='STATUS_IN_PROGRESS',state='in',completed=False)),
                 competitors=[dict(homeAway=side,team=dict(displayName=side,id=str(i)),score=dict(value=90+i))
                              for i,side in enumerate(('away','home'))])
        self.assertIsNone(parse({},c)[0])
        c['status']['type'].update(state='post',completed=True)
        state,row=parse({},c)
        self.assertEqual((state,row['home_score'],row['away_score']),('post',91,90))

    def test_uncertain_bout_time_rejected(self):
        from scripts.ladder_slate import rows
        fight=dict(id='99',competitors=[dict(athlete=dict(id=str(i),displayName=str(i))) for i in (1,2)],
                   status=dict(type=dict(name='STATUS_SCHEDULED',state='pre')))
        card=dict(events=[dict(date='2026-12-19T22:00Z',competitions=[fight])])
        self.assertEqual(list(rows(card,True)),[])
        fight['date']='2026-12-19T22:20Z'
        self.assertEqual(list(rows(card,True))[0][0],'pre')
