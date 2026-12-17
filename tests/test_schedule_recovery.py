import json
import unittest
import tempfile
from unittest.mock import patch
from pathlib import Path
from datetime import datetime, timezone, timedelta
from scripts import fetch_nba_ml_schedule_evidence as source
from scripts.build_nba_ml_predictions import schedule_input

class Recovery(unittest.TestCase):
    def test_outage_keeps_old_time_and_stale_still_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp)/'schedule.json'
            now = datetime.now(timezone.utc)
            old = source.parse({'events':[]}, now-timedelta(hours=3))
            file.write_text(json.dumps(old))
            with patch.object(source.pathlib,'Path',return_value=file), patch.object(
                    source.urllib.request,'urlopen',side_effect=OSError('offline')):
                source.main()
            kept = json.loads(file.read_text())
            self.assertEqual(old,kept)
            with self.assertRaisesRegex(ValueError,'stale'):
                schedule_input(kept,{},now)
