import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import scheduler as clock


class ScheduleTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.enterContext(patch.object(clock, "ROOT", Path(folder.name)))
        self.time = self.enterContext(patch.object(clock, "now"))
        self.launch = self.enterContext(patch.object(clock, "launch"))
        self.time.return_value = datetime(2026, 12, 24, 16, tzinfo=clock.TZ)
        self.task = clock.update(
            "save",
            {
                "name": "日报",
                "prompt": "test",
                "cwd": "~",
                "days": list(range(5)),
                "time": "09:00",
            },
        )[0]

    def tick(self, day, hour, minute=0):
        self.time.return_value = datetime(2026, 12, day, hour, minute, tzinfo=clock.TZ)
        return clock.update("tick", {})[0]

    def test_weekend_and_deduplication(self):
        clock.update("toggle", self.task)
        self.tick(25, 8, 59)
        self.launch.assert_not_called()
        self.assertEqual(self.tick(25, 9)["next"], "2026-12-28T09:00:00+08:00")
        self.tick(25, 9, 1)
        self.launch.assert_called_once()

    def test_long_sleep(self):
        clock.update("toggle", self.task)
        self.tick(28, 9, 30)
        self.launch.assert_called_once()

    def test_missed(self):
        clock.update("toggle", self.task)
        self.assertEqual(self.tick(25, 10, 1)["skipped"], "12-25 09:00")
        self.launch.assert_not_called()

    def test_paused_and_invalid(self):
        self.tick(25, 9)
        self.launch.assert_not_called()
        for invalid in [{"days": []}, {"time": "25:00"}, {"prompt": ""}]:
            with self.assertRaises(ValueError):
                clock.update("save", self.task | invalid)
        self.assertEqual(clock.update("delete", self.task), [])

    def test_weekly(self):
        clock.update("save", self.task | {"days": [4], "time": "16:30"})
        task = clock.update("toggle", self.task)[0]
        self.assertEqual(task["next"], "2026-12-25T16:30:00+08:00")
        self.assertEqual(self.tick(25, 16, 30)["next"], "2027-01-01T16:30:00+08:00")
