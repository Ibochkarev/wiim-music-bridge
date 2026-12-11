#!/usr/bin/env python3
"""Deterministic fake provider adapter used by integration tests.

It follows the same stdout/stderr contract as scripts/yandex_adapter.py:
stdout carries exactly one JSON document, stderr carries diagnostics.
"""
import json
import os
import sys
import time


def count_call(name):
    counter = os.environ.get("FAKE_COUNTER")
    if counter:
        with open(counter, "a", encoding="utf-8") as fh:
            fh.write(name + "\n")


def main():
    args = sys.argv[1:]
    cmd = args[0] if args else ""
    count_call(cmd)

    if cmd == "resolve":
        track_id = args[1]
        time.sleep(float(os.environ.get("FAKE_RESOLVE_DELAY", "0.05")))
        print(json.dumps({
            "track": {"id": track_id, "title": f"Track {track_id}"},
            "direct_url": f"https://strm.test.yandex.net/{track_id}",
            "codec": "mp3",
            "bitrate_in_kbps": 320,
            "lossless": False,
        }, ensure_ascii=False))
        return

    if cmd == "wave":
        marker = os.environ.get("FAKE_FLAKY_MARKER")
        if marker and not os.path.exists(marker):
            open(marker, "w", encoding="utf-8").write("failed once")
            print(json.dumps({"error": "transient failure"}))
            sys.exit(1)
        print(json.dumps({"tracks": [{"id": "1", "title": "Wave"}], "total": 1}))
        return

    if cmd == "wave-feedback":
        # args: wave-feedback <event> <track> --played <sec> [--station <id>]
        count_call(f"wave-feedback {args[1]} {args[2]}")
        print(json.dumps({"ok": True}))
        return

    if cmd == "search":
        print(json.dumps({"tracks": [{"id": "1", "title": args[1] if len(args) > 1 else ""}], "total": 1}))
        return

    print(json.dumps({"error": f"unknown command: {cmd}"}))
    sys.exit(1)


if __name__ == "__main__":
    main()
