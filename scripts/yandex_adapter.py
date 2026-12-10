#!/usr/bin/env python3
import argparse
import base64
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from yandex_music import Client
from yandex_music.utils.sign_request import DEFAULT_SIGN_KEY

GET_FILE_INFO_URL = "https://api.music.yandex.net/get-file-info"
MUSIC_CLIENT_HEADERS = {
    "User-Agent": "Yandex-Music-API",
    "X-Yandex-Music-Client": "YandexMusicAndroid/24023621",
}
LOSSLESS_CODECS = "flac,flac-mp4,mp3,aac,he-aac,aac-mp4,he-aac-mp4"

def die(msg, code=1):
    print(json.dumps({"error": msg}, ensure_ascii=False))
    sys.exit(code)

def get_client():
    token = os.environ.get('YANDEX_MUSIC_TOKEN')
    if not token:
        die('YANDEX_MUSIC_TOKEN is missing')
    return Client(token).init()

def get_lossless_url(track_id):
    """Signed get-file-info request for a FLAC direct URL. None if unavailable."""
    token = os.environ.get('YANDEX_MUSIC_TOKEN')
    if not token:
        return None
    try:
        params = {
            "ts": int(time.time()),
            "trackId": str(track_id),
            "quality": "lossless",
            "codecs": LOSSLESS_CODECS,
            "transports": "raw",
        }
        message = "".join(str(v) for v in params.values()).replace(",", "")
        digest = hmac.new(DEFAULT_SIGN_KEY.encode(), message.encode(), hashlib.sha256).digest()
        params["sign"] = base64.b64encode(digest).decode()[:-1]
        headers = dict(MUSIC_CLIENT_HEADERS)
        headers["Authorization"] = f"OAuth {token}"
        url = GET_FILE_INFO_URL + "?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=10) as resp:
            body = json.loads(resp.read().decode('utf-8'))
        info = (body.get("result") or {}).get("downloadInfo") or {}
        codec = str(info.get("codec", ""))
        urls = info.get("urls") or []
        if codec.startswith("flac") and urls:
            return str(urls[0]), codec
    except Exception:
        pass
    return None

def track_to_dict(t):
    artists = ', '.join(a.name for a in (t.artists or []) if getattr(a, 'name', None))
    albums = t.albums or []
    album = albums[0] if albums else None
    cover = None
    og = getattr(t, 'og_image', None) or getattr(t, 'cover_uri', None)
    if not og and albums:
        og = getattr(albums[0], 'cover_uri', None) or getattr(albums[0], 'og_image', None)
    if isinstance(og, str) and og:
        og = og.strip()
        if og.startswith('http://') or og.startswith('https://'):
            cover = og.replace('%%', '400x400')
        else:
            cover = 'https://' + og.replace('%%', '400x400')
    duration_ms = getattr(t, 'duration_ms', None)
    return {
        'id': str(t.id),
        'track_id': str(t.id),
        'album_id': str(album.id) if album and getattr(album, 'id', None) else None,
        'title': getattr(t, 'title', None) or f'Track {t.id}',
        'artist': artists or 'Unknown Artist',
        'album': getattr(album, 'title', None) if album else None,
        'duration_ms': duration_ms,
        'duration_sec': int(duration_ms/1000) if duration_ms else None,
        'cover': cover,
        'available': bool(getattr(t, 'available', True)),
    }

def cmd_search(args):
    client = get_client()
    res = client.search(args.query, type_='track', page=0)
    tracks = []
    if res and res.tracks and res.tracks.results:
        for t in res.tracks.results[:args.limit]:
            tracks.append(track_to_dict(t))
    print(json.dumps({'tracks': tracks}, ensure_ascii=False))

def cmd_liked(args):
    client = get_client()
    likes = client.users_likes_tracks()
    tracks = []
    # users_likes_tracks() returns TracksList or list-like; fetch tracks in batch
    short = list(likes)[:args.limit] if likes else []
    ids = []
    for s in short:
        # TrackShort.track_id is already "trackId:albumId"
        tid = getattr(s, 'track_id', None)
        if not tid:
            sid = getattr(s, 'id', None)
            aid = getattr(s, 'album_id', None)
            tid = f"{sid}:{aid}" if sid and aid else (str(sid) if sid else None)
        if tid:
            ids.append(str(tid))
    if ids:
        full = client.tracks(ids)
        for t in full:
            if t:
                tracks.append(track_to_dict(t))
    print(json.dumps({'tracks': tracks}, ensure_ascii=False))

def cmd_resolve(args):
    client = get_client()
    tracks = client.tracks([args.track])
    if not tracks or not tracks[0]:
        die('track not found')
    t = tracks[0]

    # Prefer lossless (FLAC) via signed get-file-info; fall back to mp3/aac.
    lossless = get_lossless_url(args.track)
    if lossless:
        direct, codec = lossless
        out = {
            'track': track_to_dict(t),
            'direct_url': direct,
            'codec': codec,
            'bitrate_in_kbps': None,
            'lossless': True,
        }
        print(json.dumps(out, ensure_ascii=False))
        return

    infos = t.get_download_info(get_direct_links=True)
    if not infos:
        die('no download info')
    # pick highest bitrate mp3/aac available; do not transcode
    def key(i):
        br = getattr(i, 'bitrate_in_kbps', 0) or 0
        codec = (getattr(i, 'codec', '') or '').lower()
        # prefer mp3/aac original, then others; higher bitrate
        pref = 1 if codec in ('mp3','aac') else 0
        return (pref, br)
    infos_sorted = sorted(infos, key=key, reverse=True)
    chosen = infos_sorted[0]
    direct = getattr(chosen, 'direct_link', None)
    if not direct:
        # fallback: try get_direct_link()
        try:
            direct = chosen.get_direct_link()
        except Exception:
            direct = None
    if not direct:
        die('no direct link')
    out = {
        'track': track_to_dict(t),
        'direct_url': direct,
        'codec': getattr(chosen, 'codec', None),
        'bitrate_in_kbps': getattr(chosen, 'bitrate_in_kbps', None),
        'lossless': False,
        'gain': getattr(chosen, 'gain', None),
        'preview': getattr(chosen, 'preview', None),
        'download_info_count': len(infos_sorted),
        'all': [
            {
                'codec': getattr(i,'codec',None),
                'bitrate_in_kbps': getattr(i,'bitrate_in_kbps',None),
                'direct_link_present': bool(getattr(i,'direct_link',None)),
            } for i in infos_sorted
        ]
    }
    print(json.dumps(out, ensure_ascii=False))

def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest='cmd', required=True)
    s = sub.add_parser('search'); s.add_argument('query'); s.add_argument('--limit', type=int, default=20); s.set_defaults(func=cmd_search)
    l = sub.add_parser('liked'); l.add_argument('--limit', type=int, default=30); l.set_defaults(func=cmd_liked)
    r = sub.add_parser('resolve'); r.add_argument('track'); r.set_defaults(func=cmd_resolve)
    args = p.parse_args()
    args.func(args)

if __name__ == '__main__':
    main()
