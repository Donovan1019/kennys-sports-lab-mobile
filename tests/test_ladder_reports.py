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
