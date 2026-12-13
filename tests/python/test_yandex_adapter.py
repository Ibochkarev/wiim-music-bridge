"""Unit tests for scripts/yandex_adapter.py (mocked Yandex client).

Run: python3 -m unittest discover -s tests/python -v
"""
import argparse
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

ADAPTER = Path(__file__).resolve().parents[2] / "scripts" / "yandex_adapter.py"
spec = importlib.util.spec_from_file_location("yandex_adapter", ADAPTER)
adapter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)


def fake_client(**overrides):
    client = SimpleNamespace()
    for name, fn in overrides.items():
        setattr(client, name, fn)
    return client


def file_info(codec, url="https://cdn.example/track.flac"):
    di = SimpleNamespace(codec=codec, url=url, urls=[url], bitrate=0)
    return SimpleNamespace(download_info=di)


class LosslessUrlTest(unittest.TestCase):
    def test_flac_returned(self):
        c = fake_client(tracks_file_info=lambda *a, **k: file_info("flac-mp4"))
        url, codec = adapter.get_lossless_url(c, "42")
        self.assertEqual(codec, "flac-mp4")
        self.assertTrue(url.endswith("track.flac"))

    def test_non_flac_falls_through(self):
        # Server returns best available (aac) for a non-lossless track:
        # gate must decline so the caller uses the MP3/AAC fallback path.
        c = fake_client(tracks_file_info=lambda *a, **k: file_info("aac-mp4"))
        self.assertIsNone(adapter.get_lossless_url(c, "42"))

    def test_api_error_returns_none(self):
        def boom(*a, **k):
            raise RuntimeError("429")
        c = fake_client(tracks_file_info=boom)
        self.assertIsNone(adapter.get_lossless_url(c, "42"))

    def test_no_download_info(self):
        c = fake_client(tracks_file_info=lambda *a, **k: SimpleNamespace(download_info=None))
        self.assertIsNone(adapter.get_lossless_url(c, "42"))


class SeqTracksTest(unittest.TestCase):
    def _track(self, tid):
        return SimpleNamespace(
            id=tid, title=f"T{tid}", artists=[], albums=[],
            og_image=None, cover_uri=None, duration_ms=None, available=True,
        )

    def test_dedupes_and_skips_non_tracks(self):
        seq = [
            {"type": "track", "track": {"id": 1}},
            {"type": "ad", "track": {"id": 2}},
            {"type": "track", "track": {"id": 1}},
            {"type": "track", "track": {"id": 3}},
        ]
        orig = adapter.Track.de_json
        try:
            adapter.Track.de_json = staticmethod(lambda data, client: self._track(data["id"]))
            out, seen = [], set()
            added = adapter._seq_tracks(object(), seq, seen, out)
        finally:
            adapter.Track.de_json = orig
        self.assertEqual(added, ["1", "3"])
        self.assertEqual([t["id"] for t in out], ["1", "3"])


class WaveFeedbackTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.old_cache = os.environ.get("WMB_CACHE_DIR")
        os.environ["WMB_CACHE_DIR"] = self.tmp
        self.calls = []
        self.client = fake_client(
            rotor_session_feedback_track_started=lambda *a, **k: self.calls.append(("started", a, k)) or True,
            rotor_session_feedback_track_finished=lambda *a, **k: self.calls.append(("finished", a, k)) or True,
            rotor_session_feedback_skip=lambda *a, **k: self.calls.append(("skip", a, k)) or True,
        )
        self.old_get_client = adapter.get_client
        adapter.get_client = lambda: self.client

    def tearDown(self):
        adapter.get_client = self.old_get_client
        if self.old_cache is None:
            os.environ.pop("WMB_CACHE_DIR", None)
        else:
            os.environ["WMB_CACHE_DIR"] = self.old_cache

    def _seed_session(self):
        state = {
            "active_station": "user:onyourwave",
            "stations": {"user:onyourwave": {"session_id": "sess-1", "batch_id": "batch-1", "issued": ["10"], "sent": []}},
        }
        Path(self.tmp, "yandex-wave-session.json").write_text(json.dumps(state), encoding="utf-8")

    def _run_feedback(self, event, track="10", played=0):
        args = argparse.Namespace(event=event, track=track, played=played, station=None)
        adapter.cmd_wave_feedback(args)

    def test_sends_once_and_dedupes(self):
        self._seed_session()
        self._run_feedback("started")
        self._run_feedback("started")  # duplicate must not reach the API
        self._run_feedback("finished", played=180)
        self.assertEqual([c[0] for c in self.calls], ["started", "finished"])
        self.assertEqual(self.calls[1][1][2], 180)

    def test_no_session_is_ok_false_without_api_call(self):
        self._run_feedback("started")
        self.assertEqual(self.calls, [])


class MainErrorHandlingTest(unittest.TestCase):
    def test_api_error_becomes_json_document(self):
        import contextlib
        import io

        def boom(*a, **k):
            raise RuntimeError("upstream exploded")

        old_get_client = adapter.get_client
        old_argv = sys.argv
        adapter.get_client = lambda: fake_client(tracks=boom)
        sys.argv = ["yandex_adapter.py", "track-info", "42"]
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                with self.assertRaises(SystemExit) as cm:
                    adapter.main()
        finally:
            adapter.get_client = old_get_client
            sys.argv = old_argv
        self.assertEqual(cm.exception.code, 1)
        doc = json.loads(out.getvalue())
        self.assertIn("upstream exploded", doc["error"])


class PodcastSearchTest(unittest.TestCase):
    def test_podcast_search_maps_albums(self):
        import contextlib
        import io

        album = SimpleNamespace(
            id=22265729, title="Мастер и Маргарита. Аудиоспектакль",
            artists=[SimpleNamespace(name="Михаил Булгаков")],
            cover_uri="avatars.yandex.net/get-music-content/1/cover%%",
            track_count=39,
        )
        fake = fake_client(
            search=lambda *a, **k: SimpleNamespace(
                podcasts=SimpleNamespace(results=[album], total=21)
            )
        )
        old = adapter.get_client
        adapter.get_client = lambda: fake
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                adapter.cmd_search(argparse.Namespace(query="Мастер", type="podcast", page=0, limit=20))
        finally:
            adapter.get_client = old
        doc = json.loads(out.getvalue())
        self.assertEqual(doc["total"], 21)
        self.assertEqual(len(doc["podcasts"]), 1)
        self.assertEqual(doc["podcasts"][0]["id"], "22265729")
        self.assertEqual(doc["podcasts"][0]["track_count"], 39)
        self.assertIn("400x400", doc["podcasts"][0]["cover"])


if __name__ == "__main__":
    unittest.main()
