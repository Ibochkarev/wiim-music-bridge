#!/usr/bin/env python3
"""WiiM command matrix validation against a real device via the Web API.

Requires the bridge running and a WiiM renderer selected. The bridge URL is
taken from WMB_BASE (default https://127.0.0.1:8443). TLS verification is
disabled because LAN deployments often use a self-signed certificate.

Usage:
    WMB_BASE=https://192.0.2.10:8443 python3 tests/hardware/wiim-matrix.py
"""
import json
import os
import ssl
import time
import urllib.error
import urllib.request

BASE = os.environ.get('WMB_BASE', 'https://127.0.0.1:8443').rstrip('/')
CTX = ssl._create_unverified_context()
results = []


def call(method, path, body=None, timeout=90):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
            return r.status, json.loads(r.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or '{}')


def state():
    _, d = call('GET', '/api/playback/state')
    s = d.get('state', {})
    return {
        'transport': (s.get('transport') or {}).get('state'),
        'uri': (s.get('track') or {}).get('uri', ''),
        'pos': s.get('positionSec'),
        'vol': s.get('volume'),
        'muted': s.get('muted'),
    }


def wait_state(predicate, timeout=20):
    deadline = time.time() + timeout
    last = state()
    while time.time() < deadline:
        last = state()
        if predicate(last):
            return last, True
        time.sleep(1)
    return last, False


def record(cmd, expected, actual, ok):
    results.append({'command': cmd, 'expected': expected, 'actual': actual, 'status': 'PASS' if ok else 'FAIL'})
    print(f"{'PASS' if ok else 'FAIL'} {cmd}: expected={expected} actual={actual}")


def track_id(uri):
    return uri.rsplit('/', 1)[-1] if uri else ''


def main():
    _, before = call('GET', '/api/playback/queue')
    orig_items = [i['id'] for i in before.get('items', [])]
    print('queue before:', len(orig_items), 'items, index', before.get('currentIndex'))

    _, _ = call('POST', '/api/playback/queue/play', {'trackId': '158480148', 'title': 'snake', 'artist': 'skyfall beats', 'album': 'snake'})
    st, ok = wait_state(lambda x: x['transport'] == 'PLAYING' and track_id(x['uri']) == '158480148')
    record('Play Now', 'PLAYING + uri 158480148', f"{st['transport']} {track_id(st['uri'])}", ok)

    _, q1 = call('POST', '/api/playback/queue', {'trackId': '35505245', 'title': 'I Got Love', 'artist': 'Miyagi & Эндшпиль'})
    _, q2 = call('POST', '/api/playback/queue', {'trackId': '61429990', 'title': 'Miyagi', 'artist': 'Terrell Matheny'})
    added = [q1.get('item', {}).get('id'), q2.get('item', {}).get('id')]
    _, qnow = call('GET', '/api/playback/queue')
    record('Add to queue', '2 new items', f"items={len(qnow.get('items', []))}", len(qnow.get('items', [])) == len(orig_items) + 3)

    call('POST', '/api/playback/next')
    st, ok = wait_state(lambda x: x['transport'] == 'PLAYING' and track_id(x['uri']) == '35505245')
    record('Next', 'PLAYING + uri 35505245', f"{st['transport']} {track_id(st['uri'])}", ok)

    call('POST', '/api/playback/previous')
    st, ok = wait_state(lambda x: x['transport'] == 'PLAYING' and track_id(x['uri']) == '158480148')
    record('Previous', 'PLAYING + uri 158480148', f"{st['transport']} {track_id(st['uri'])}", ok)

    wait_state(lambda x: x['transport'] == 'PLAYING')
    call('POST', '/api/playback/seek', {'positionSec': 30})
    time.sleep(2)
    st = state()
    record('Seek 30s', 'position ~30', f"{st['transport']} pos={st['pos']}", st['pos'] is not None and 25 <= int(st['pos']) <= 40)

    call('POST', '/api/playback/pause')
    time.sleep(1.5)
    st = state()
    record('Pause', 'PAUSED_PLAYBACK', st['transport'], st['transport'] == 'PAUSED_PLAYBACK')

    call('POST', '/api/playback/play')
    time.sleep(1.5)
    st = state()
    record('Resume', 'PLAYING', st['transport'], st['transport'] == 'PLAYING')

    orig_volume = st['vol']
    call('POST', '/api/playback/volume', {'volume': 60})
    time.sleep(1)
    st = state()
    record('Set Volume 60', '60', st['vol'], st['vol'] == 60)

    call('POST', '/api/playback/mute', {'muted': True})
    time.sleep(1)
    st = state()
    record('Mute', 'muted=true', st['muted'], st['muted'] is True)

    call('POST', '/api/playback/mute', {'muted': False})
    time.sleep(1)
    st = state()
    record('Unmute', 'muted=false', st['muted'], st['muted'] is False)

    call('POST', '/api/playback/stop')
    time.sleep(1.5)
    st = state()
    record('Stop', 'STOPPED', st['transport'], st['transport'] == 'STOPPED')

    call('POST', '/api/playback/volume', {'volume': orig_volume if orig_volume is not None else 68})
    for qid in added:
        if qid:
            call('DELETE', f'/api/playback/queue/{qid}')
    _, after = call('GET', '/api/playback/queue')
    print('queue after cleanup:', len(after.get('items', [])), 'items, index', after.get('currentIndex'))

    print()
    print(json.dumps(results, ensure_ascii=False, indent=2))
    passed = sum(1 for r in results if r['status'] == 'PASS')
    print(f'SUMMARY: {passed}/{len(results)} PASS')


if __name__ == '__main__':
    main()
