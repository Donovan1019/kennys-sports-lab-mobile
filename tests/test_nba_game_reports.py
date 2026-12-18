import unittest
from unittest.mock import patch
from datetime import timedelta
from scripts.nba_game_reports import collect, candidates, stamp, page_rows, public_reports

NOW=stamp("2026-12-16_09_00PM")
URL="https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-16_09_00PM.pdf"
TEAMS={"teams":[{"id":"1","abbreviation":"GS","displayName":"Golden State Warriors"},
                {"id":"2","abbreviation":"CHI","displayName":"Chicago Bulls"}],
       "rosters":{"1":{"players":[{"id":"22","displayName":"Álex Test"}]}}}
A=("12/17/2026 07:00 (ET)","GSW@CHI","Golden State Warriors","Test, Alex","Out","G League - Two-Way")
B=("","","Chicago Bulls","","","NOT YET SUBMITTED")


def fixture():
    def line(y, *text):
        return "".join(f'<word xMin="{x}" yMin="{y}">{t}</word>' for x,t in text)
    title=line(38,(230,"Injury Report: 12/16/26 09:00 PM"))
    header=line(104,(24,"Game Date"),(201,"Matchup"),(265,"Team"),(426,"Player"),(587,"Current"),(625,"Status"),(667,"Reason"))
    r=line(128,(24,A[0]),(201,A[1]),(265,A[2]),(426,A[3]),(587,"Out"))
    page='<page width="842" height="595">'
    return ("<doc>"+page+title+header+line(121,(667,"G League -"))+r+
            line(135,(667,"Two-Way"))+"</page>"+page+title+
            line(90,(265,B[2]),(667,B[5]))+"</page></doc>")


class Games(unittest.TestCase):
    def test_multiline_reason_and_carryover(self):
        rows=list(page_rows(fixture(),NOW))
        self.assertEqual(rows,[A,B])
        game=collect(rows,TEAMS,NOW,URL)["games"][0]
        self.assertEqual(game["date_et"],"2026-12-17")
        self.assertEqual(game["teams"][A[2]]["players"][0]["player_id"],"22")
        self.assertFalse(game["teams"][B[2]]["submitted"])

    def test_reject_broken_rows(self):
        for rows in [[],[A],[A,A,B],[A,("","","Other Team","","","NOT YET SUBMITTED")],
                     [(*A[:4],"Active",""),B],[A,B,("","","","Test, Alex","Out","")]]:
            with self.assertRaises(ValueError):
                collect(rows,TEAMS,NOW,URL)

    def test_ambiguous_identity_never_gets_a_badge(self):
        d=dict(TEAMS,rosters={"1":{"players":[{"id":"1","displayName":"Alex Test"},
                                             {"id":"2","displayName":"Alex Test"}]}})
        g=collect([A,B],d,NOW,URL)["games"][0]
        self.assertIsNone(g["teams"][A[2]]["players"][0]["player_id"])

    def test_ignore_stale_future_and_spoofed_sources(self):
        self.assertEqual(candidates(URL,NOW),[(NOW,URL)])
        for now in (NOW+timedelta(hours=5),NOW-timedelta(minutes=1)):
            self.assertEqual(candidates(URL,now),[])
        self.assertEqual(candidates(URL.replace("nba.com","example.com"),NOW),[])
        with self.assertRaises(ValueError):
            list(page_rows(fixture(),NOW+timedelta(minutes=15)))


    def test_direct_public_report_times_when_index_unavailable(self):
        for failure in [OSError('Index unavailable'), ValueError('No index')]:
            with patch('scripts.nba_game_reports.read',side_effect=failure):
                now=stamp('2026-12-18_12_07AM')
                links=public_reports('index',now)
                self.assertEqual(len(links),5)
                self.assertTrue(links[0][1].endswith('2026-12-18_12_00AM.pdf'))
                self.assertTrue(links[1][1].endswith('2026-12-17_11_45PM.pdf'))
                for when,url in links:
                    self.assertEqual(candidates(url,now),[(when,url)])
        with patch('scripts.nba_game_reports.read',return_value=URL.encode()):
            self.assertEqual(public_reports('index',NOW),[(NOW,URL)])


    def test_discard_ambiguous_prose_but_keep_unambiguous_status(self):
        extra = ('<word xMin="426" yMin="154">Smith, Ana</word>'
                 '<word xMin="587" yMin="154">Available</word>'
                 '<word xMin="667" yMin="141">Wrapped detail</word>')
        xml=fixture().replace('</page>',extra+'</page>',1)
        rows=list(page_rows(xml,NOW))
        self.assertEqual(rows[0],(*A[:5],''))
        self.assertEqual(rows[1],('','','','Smith, Ana','Available',''))
        self.assertEqual(rows[2],B)
        game=collect(rows,TEAMS,NOW,URL)['games'][0]
        self.assertEqual([x['status'] for x in game['teams'][A[2]]['players']],['Out','Available'])
        with self.assertRaises(ValueError):
            list(page_rows(xml.replace('Wrapped detail','NOT YET SUBMITTED'),NOW))
