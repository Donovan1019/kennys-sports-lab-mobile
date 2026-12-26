import unittest
from scripts.ufc_skill_ratings import build

class RatingsTest(unittest.TestCase):
    def test_future_fights_leave_archived_prime_intact(self):
        rows=[]
        for day in range(1,5):
            for i in range(12):
                values=[(10+i,40),(20,40),(0,0),(1,900),(2,4),(300,900),(0,20),(0,0)]
                rows.append((f'2020-01-0{day}','Lightweight',str(i),str(i^1),values))
        before=build(rows)
        self.assertEqual(before['fighters'][0]['prime']['bouts'],4)
        self.assertIsNone(before['fighters'][0]['current']['metrics'][2])
        after=build(rows+[('2020-02-01','Lightweight','new','0',rows[0][-1])])
        self.assertEqual(before['fighters'][0],after['fighters'][0])
        self.assertIsNone(after['fighters'][-1]['prime'])
