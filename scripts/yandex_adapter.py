#!/usr/bin/env python3
import argparse
import json
import os
import sys
from yandex_music import Client, Track

# Codecs requested from get-file-info, best first. The server picks one.
LOSSLESS_CODECS = ["flac", "flac-mp4", "mp3", "aac", "he-aac", "aac-mp4", "he-aac-mp4"]

def die(msg, code=1):
    print(json.dumps({"error": msg}, ensure_ascii=False))
    sys.exit(code)

def diag(where, exc):
    """Diagnostics go to stderr; stdout stays a single JSON document."""
    print(f"[yandex_adapter] {where}: {type(exc).__name__}", file=sys.stderr)

def get_client():
    token = os.environ.get('YANDEX_MUSIC_TOKEN')
    if not token:
        die('YANDEX_MUSIC_TOKEN is missing')
    # init() is not needed for catalog/stream calls and costs an API roundtrip.
    return Client(token)

def get_lossless_url(client, track_id):
    """FLAC direct URL via the library's tracks_file_info (raw transport).

    Returns (url, codec) only for FLAC codecs; None otherwise so the caller
    falls back to the MP3/AAC download-info path. The library signs the
    request itself (desktop sign key); verified equivalent to the previous
    hand-signed Android request. encraw is intentionally not used: the
    streaming proxy forwards bytes raw and cannot decrypt.
    """
    try:
        info = client.tracks_file_info(
            str(track_id), quality="lossless", codecs=LOSSLESS_CODECS, transport="raw"
        )
    except Exception as e:
        diag("tracks_file_info", e)
        return None
    di = getattr(info, "download_info", None) if info else None
    if not di:
        return None
    codec = str(getattr(di, "codec", "") or "")
    urls = getattr(di, "urls", None) or []
    url = getattr(di, "url", None) or (urls[0] if urls else None)
    if codec.startswith("flac") and url:
        return str(url), codec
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

def cover_url(uri):
    if not uri or not isinstance(uri, str):
        return None
    uri = uri.strip()
    if not uri:
        return None
    if not uri.startswith('http://') and not uri.startswith('https://'):
        uri = 'https://' + uri
    return uri.replace('%%', '400x400')

def short_id(s):
    tid = getattr(s, 'track_id', None)
    if tid:
        return str(tid)
    sid = getattr(s, 'id', None)
    aid = getattr(s, 'album_id', None)
    if sid and aid:
        return f"{sid}:{aid}"
    return str(sid) if sid else None

def fetch_page_tracks(client, shorts, offset, limit):
    page = shorts[offset:offset + limit]
    ids = [i for i in (short_id(s) for s in page) if i]
    if not ids:
        return []
    return [track_to_dict(t) for t in client.tracks(ids) if t]

def page_bounds(args):
    return max(0, args.offset or 0), max(1, args.limit or 50)

def album_card(a):
    return {
        'id': str(a.id),
        'title': a.title,
        'artist': ', '.join(x.name for x in (a.artists or []) if getattr(x, 'name', None)),
        'cover': cover_url(getattr(a, 'cover_uri', None)),
        'track_count': getattr(a, 'track_count', None),
    }

def artist_card(a):
    cover = None
    c = getattr(a, 'cover', None)
    if c is not None:
        cover = cover_url(getattr(c, 'uri', None))
    return {'id': str(a.id), 'name': a.name, 'cover': cover}

def playlist_card(p, owner=None):
    cover = getattr(p, 'cover', None)
    uri = getattr(cover, 'uri', None) if cover else None
    if not uri and cover is not None and getattr(cover, 'items_uri', None):
        uri = cover.items_uri[0]
    o = owner or getattr(getattr(p, 'owner', None), 'uid', None)
    return {
        'owner': str(o) if o is not None else '',
        'kind': str(p.kind),
        'title': p.title or 'Playlist',
        'track_count': getattr(p, 'track_count', None),
        'cover': cover_url(uri),
    }

def cmd_search(args):
    client = get_client()
    kind = getattr(args, 'type', None) or 'track'
    page = max(0, getattr(args, 'page', 0) or 0)
    res = client.search(args.query, type_=kind, page=page)
    limit = max(1, args.limit or 20)
    if kind == 'album':
        items = [album_card(a) for a in ((getattr(res, 'albums', None).results if res and getattr(res, 'albums', None) else []) or [])[:limit]]
        key = 'albums'
    elif kind == 'artist':
        items = [artist_card(a) for a in ((getattr(res, 'artists', None).results if res and getattr(res, 'artists', None) else []) or [])[:limit]]
        key = 'artists'
    elif kind == 'playlist':
        items = [playlist_card(pl) for pl in ((getattr(res, 'playlists', None).results if res and getattr(res, 'playlists', None) else []) or [])[:limit]]
        key = 'playlists'
    elif kind == 'podcast':
        # Audiobooks/podcasts are Album models in the Yandex API; chapters are tracks.
        items = [album_card(a) for a in ((getattr(res, 'podcasts', None).results if res and getattr(res, 'podcasts', None) else []) or [])[:limit]]
        key = 'podcasts'
    else:
        items = [track_to_dict(t) for t in ((res.tracks.results if res and res.tracks else []) or [])[:limit]]
        key = 'tracks'
    result = getattr(res, key, None) if res else None
    total = getattr(result, 'total', None) if result is not None else None
    print(json.dumps({key: items, 'total': total if total is not None else len(items)}, ensure_ascii=False))

def cmd_liked(args):
    client = get_client()
    likes = client.users_likes_tracks()
    tracks = []
    # users_likes_tracks() returns TracksList or list-like; fetch tracks in batch
    offset, limit = page_bounds(args)
    short = list(likes)[offset:offset + limit] if likes else []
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
    print(json.dumps({'tracks': tracks, 'total': len(likes) if likes else 0}, ensure_ascii=False))

def cmd_resolve(args):
    client = get_client()
    tracks = client.tracks([args.track])
    if not tracks or not tracks[0]:
        die('track not found')
    t = tracks[0]

    # Prefer lossless (FLAC) via the library get-file-info; fall back to mp3/aac.
    lossless = get_lossless_url(client, args.track)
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

def cmd_liked_albums(args):
    client = get_client()
    likes = client.users_likes_albums() or []
    offset, limit = page_bounds(args)
    page = likes[offset:offset + limit]
    albums = [album_card(l.album) for l in page if getattr(l, 'album', None)]
    print(json.dumps({'albums': albums, 'total': len(likes)}, ensure_ascii=False))

def cmd_liked_artists(args):
    client = get_client()
    likes = client.users_likes_artists() or []
    offset, limit = page_bounds(args)
    page = likes[offset:offset + limit]
    artists = [artist_card(l.artist) for l in page if getattr(l, 'artist', None)]
    print(json.dumps({'artists': artists, 'total': len(likes)}, ensure_ascii=False))

def cmd_liked_playlists(args):
    client = get_client()
    likes = client.users_likes_playlists() or []
    offset, limit = page_bounds(args)
    page = likes[offset:offset + limit]
    playlists = [playlist_card(l.playlist) for l in page if getattr(l, 'playlist', None)]
    print(json.dumps({'playlists': playlists, 'total': len(likes)}, ensure_ascii=False))

def cmd_playlists(args):
    client = get_client()
    items = client.users_playlists_list() or []
    offset, limit = page_bounds(args)
    page = items[offset:offset + limit]
    playlists = [playlist_card(p) for p in page]
    print(json.dumps({'playlists': playlists, 'total': len(items)}, ensure_ascii=False))

def cmd_playlist(args):
    client = get_client()
    parts = str(args.playlist).split(':')
    if len(parts) != 2:
        die('playlist id must be owner:kind')
    owner, kind = parts
    pl = client.users_playlists(kind, user_id=owner)
    if isinstance(pl, list):
        pl = pl[0] if pl else None
    if not pl:
        die('playlist not found')
    shorts = pl.fetch_tracks() or []
    offset, limit = page_bounds(args)
    tracks = fetch_page_tracks(client, list(shorts), offset, limit)
    card = playlist_card(pl, owner)
    print(json.dumps({'tracks': tracks, 'total': len(shorts), 'title': card['title'], 'cover': card['cover']}, ensure_ascii=False))

def cmd_album(args):
    client = get_client()
    album = client.albums_with_tracks(args.album)
    if not album:
        die('album not found')
    all_tracks = []
    for volume in album.volumes or []:
        all_tracks.extend(volume if isinstance(volume, list) else getattr(volume, 'tracks', []) or [])
    offset, limit = page_bounds(args)
    page = all_tracks[offset:offset + limit]
    tracks = [track_to_dict(t) for t in page if t]
    print(json.dumps({'tracks': tracks, 'total': len(all_tracks), 'title': album.title, 'cover': cover_url(getattr(album, 'cover_uri', None))}, ensure_ascii=False))

def cmd_artist(args):
    client = get_client()
    offset, limit = page_bounds(args)
    page_size = min(limit, 100)
    page = offset // max(page_size, 1)
    data = client.artists_tracks(args.artist, page=page, page_size=page_size)
    if not data:
        die('artist tracks not found')
    tracks = [track_to_dict(t) for t in (data.tracks or []) if t]
    art = getattr(data, 'artist', None)
    art_cover = getattr(getattr(art, 'cover', None), 'uri', None) if art is not None else None
    title = getattr(art, 'name', None)
    if not title:
        try:
            info = client.artists(args.artist)
            if isinstance(info, list):
                info = info[0] if info else None
            title = getattr(info, 'name', None)
            art_cover = art_cover or getattr(getattr(info, 'cover', None), 'uri', None)
        except Exception:
            pass
    print(json.dumps({'tracks': tracks, 'total': len(tracks), 'title': title, 'cover': cover_url(art_cover)}, ensure_ascii=False))

def history_ids(client):
    h = client.music_history()
    ids, seen = [], set()
    for tab in (getattr(h, 'history_tabs', None) or []):
        for group in (getattr(tab, 'items', None) or []):
            for it in (getattr(group, 'tracks', None) or []):
                d = getattr(it, 'data', None)
                iid = getattr(d, 'item_id', None) if d else None
                if isinstance(iid, dict):
                    tid, aid = iid.get('track_id'), iid.get('album_id')
                else:
                    tid, aid = getattr(iid, 'track_id', None), getattr(iid, 'album_id', None)
                if not tid:
                    continue
                key = f"{tid}:{aid}" if aid else str(tid)
                if key not in seen:
                    seen.add(key)
                    ids.append(key)
    return ids

def _wave_state_path():
    cache_dir = os.environ.get('WMB_CACHE_DIR') or '.cache'
    return os.path.join(cache_dir, 'yandex-wave-session.json')

def _wave_state_load():
    try:
        with open(_wave_state_path(), encoding='utf-8') as fh:
            state = json.load(fh)
        if isinstance(state, dict) and isinstance(state.get('stations'), dict):
            return state
    except Exception:
        pass
    return {'stations': {}, 'active_station': None}

def _wave_state_save(state):
    path = _wave_state_path()
    try:
        os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
        tmp = path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as fh:
            json.dump(state, fh)
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, path)
    except Exception as e:
        diag('wave_state_save', e)

def _seq_tracks(client, seq, seen, out):
    """Append track dicts from a rotor sequence; returns newly added ids."""
    added = []
    for entry in seq or []:
        etype = entry.get('type') if isinstance(entry, dict) else getattr(entry, 'type', None)
        t = entry.get('track') if isinstance(entry, dict) else getattr(entry, 'track', None)
        if etype != 'track' or not t:
            continue
        if isinstance(t, dict):
            try:
                t = Track.de_json(t, client)
            except Exception as e:
                diag('wave_track_parse', e)
                continue
        tid = getattr(t, 'id', None)
        if not tid or str(tid) in seen:
            continue
        seen.add(str(tid))
        added.append(str(tid))
        out.append(track_to_dict(t))
    return added

def _wave_legacy_tracks(client, station, limit):
    """Fallback: aggregate rotor_station_tracks batches (pre-session behaviour)."""
    tracks, seen = [], set()
    queue_token = None
    for _ in range(8):
        res = client.rotor_station_tracks(station, queue=queue_token) if queue_token else client.rotor_station_tracks(station)
        before = len(tracks)
        _seq_tracks(client, getattr(res, 'sequence', None) or [], seen, tracks)
        if tracks:
            queue_token = tracks[-1]['id']
        if len(tracks) >= limit or len(tracks) == before:
            break
    return tracks[:limit]

def _wave_session_tracks(client, station, limit):
    """Rotor-session wave: reuse the persisted session, create it once.

    Returns track dicts, or None when sessions are unavailable (caller falls
    back to the legacy aggregation). The session id/batch id and every issued
    track id are persisted so later adapter processes continue the same
    session instead of starting a new one per request.
    """
    state = _wave_state_load()
    entry = state['stations'].get(station)
    tracks, seen = [], set()
    session_id = entry.get('session_id') if entry else None
    issued = list(entry.get('issued') or []) if entry else []
    if session_id:
        try:
            for _ in range(4):
                res = client.rotor_session_tracks(session_id, queue=issued[-100:] or None)
                if not res or getattr(res, 'unknown_session', False):
                    session_id = None
                    break
                entry['batch_id'] = getattr(res, 'batch_id', None) or entry.get('batch_id')
                issued += _seq_tracks(client, getattr(res, 'sequence', None), seen, tracks)
                if len(tracks) >= limit or not getattr(res, 'sequence', None):
                    break
        except Exception as e:
            diag('rotor_session_tracks', e)
            session_id = None
    if not session_id:
        sess = client.rotor_session_new(station, queue=issued[-100:] or None)
        if not sess or not getattr(sess, 'radio_session_id', None) or not getattr(sess, 'sequence', None):
            return None
        session_id = sess.radio_session_id
        entry = {'session_id': session_id, 'batch_id': getattr(sess, 'batch_id', None), 'issued': [], 'sent': []}
        issued = []
        issued += _seq_tracks(client, sess.sequence, seen, tracks)
        entry['issued'] = issued
        # Top up from the fresh session until the requested limit is met.
        for _ in range(3):
            if len(tracks) >= limit:
                break
            res = client.rotor_session_tracks(session_id, queue=issued[-100:] or None)
            if not res or getattr(res, 'unknown_session', False) or not getattr(res, 'sequence', None):
                break
            entry['batch_id'] = getattr(res, 'batch_id', None) or entry.get('batch_id')
            issued += _seq_tracks(client, res.sequence, seen, tracks)
            entry['issued'] = issued
    else:
        entry['issued'] = issued[-500:]
    state['stations'][station] = entry
    state['active_station'] = station
    _wave_state_save(state)
    return tracks[:limit] if tracks else None

def cmd_wave(args):
    """My Wave tracks via a persisted rotor session, legacy fallback."""
    client = get_client()
    station = args.station or 'user:onyourwave'
    limit = max(1, args.limit or 10)
    tracks = None
    try:
        tracks = _wave_session_tracks(client, station, limit)
    except Exception as e:
        diag('wave_session', e)
        tracks = None
    if not tracks:
        tracks = _wave_legacy_tracks(client, station, limit)
    print(json.dumps({'tracks': tracks, 'total': len(tracks), 'station': station}, ensure_ascii=False))

def cmd_wave_feedback(args):
    """Rotor feedback for a real playback event: started|finished|skip.

    Non-fatal by design: always exits 0 with an {"ok": ...} document so the
    Node tracker never retries playback feedback. Events already sent for a
    session+track are deduplicated via the persisted state.
    """
    client = get_client()
    event = args.event
    track_id = str(args.track)
    played = float(args.played or 0)
    state = _wave_state_load()
    station = getattr(args, 'station', None) or state.get('active_station')
    entry = state['stations'].get(station) if station else None
    if not entry or not entry.get('session_id'):
        print(json.dumps({'ok': False, 'error': 'no active wave session'}, ensure_ascii=False))
        return
    sent = entry.setdefault('sent', [])
    key = f'{track_id}:{event}'
    if key in sent:
        print(json.dumps({'ok': True, 'deduped': True}, ensure_ascii=False))
        return
    sid = entry['session_id']
    batch_id = entry.get('batch_id')
    try:
        if event == 'started':
            ok = client.rotor_session_feedback_track_started(sid, track_id, batch_id=batch_id)
        elif event == 'finished':
            ok = client.rotor_session_feedback_track_finished(sid, track_id, played, batch_id=batch_id)
        else:  # skip
            ok = client.rotor_session_feedback_skip(sid, track_id, played, batch_id=batch_id)
    except Exception as e:
        diag('wave_feedback', e)
        print(json.dumps({'ok': False, 'error': type(e).__name__}, ensure_ascii=False))
        return
    if ok:
        sent.append(key)
        entry['sent'] = sent[-500:]
        _wave_state_save(state)
    print(json.dumps({'ok': bool(ok)}, ensure_ascii=False))

def cmd_history(args):
    client = get_client()
    ids = history_ids(client)
    offset, limit = page_bounds(args)
    page = ids[offset:offset + limit]
    tracks = [track_to_dict(t) for t in client.tracks(page) if t] if page else []
    print(json.dumps({'tracks': tracks, 'total': len(ids)}, ensure_ascii=False))

def cmd_collection(args):
    """All Collection-tab sections in one process (one Client, fewer spawns)."""
    client = get_client()
    limit = max(1, args.limit or 25)
    out = {}
    try:
        likes = client.users_likes_tracks()
        shorts = list(likes)[:limit] if likes else []
        out['liked'] = {'tracks': fetch_page_tracks(client, shorts, 0, limit), 'total': len(likes) if likes else 0}
    except Exception as e:
        diag('collection:liked', e)
        out['liked'] = {'tracks': [], 'total': 0}
    try:
        albums = client.users_likes_albums() or []
        out['albums'] = {'albums': [album_card(l.album) for l in albums[:limit] if getattr(l, 'album', None)], 'total': len(albums)}
    except Exception as e:
        diag('collection:albums', e)
        out['albums'] = {'albums': [], 'total': 0}
    try:
        artists = client.users_likes_artists() or []
        out['artists'] = {'artists': [artist_card(l.artist) for l in artists[:limit] if getattr(l, 'artist', None)], 'total': len(artists)}
    except Exception as e:
        diag('collection:artists', e)
        out['artists'] = {'artists': [], 'total': 0}
    try:
        pls = client.users_playlists_list() or []
        out['playlists'] = {'playlists': [playlist_card(p) for p in pls[:limit]], 'total': len(pls)}
    except Exception as e:
        diag('collection:playlists', e)
        out['playlists'] = {'playlists': [], 'total': 0}
    try:
        ids = history_ids(client)
        page = ids[:limit]
        out['history'] = {'tracks': [track_to_dict(t) for t in client.tracks(page) if t] if page else [], 'total': len(ids)}
    except Exception as e:
        diag('collection:history', e)
        out['history'] = {'tracks': [], 'total': 0}
    print(json.dumps(out, ensure_ascii=False))

def cmd_new_releases(args):
    client = get_client()
    nr = client.new_releases()
    ids = list(getattr(nr, 'new_releases', None) or []) if nr else []
    offset, limit = page_bounds(args)
    page = [str(i) for i in ids[offset:offset + limit]]
    albums = client.albums(page) if page else []
    cards = [album_card(a) for a in albums if a]
    print(json.dumps({'albums': cards, 'total': len(ids)}, ensure_ascii=False))

def cmd_chart(args):
    client = get_client()
    ch = client.chart()
    pl = getattr(ch, 'chart', None)
    shorts = list(pl.fetch_tracks()) if pl is not None and hasattr(pl, 'fetch_tracks') else []
    offset, limit = page_bounds(args)
    tracks = fetch_page_tracks(client, shorts, offset, limit)
    print(json.dumps({'tracks': tracks, 'total': len(shorts)}, ensure_ascii=False))

def cmd_like(args):
    client = get_client()
    ok = client.users_likes_tracks_add(args.track)
    print(json.dumps({'ok': bool(ok), 'liked': True, 'track': args.track}, ensure_ascii=False))

def cmd_unlike(args):
    client = get_client()
    ok = client.users_likes_tracks_remove(args.track)
    print(json.dumps({'ok': bool(ok), 'liked': False, 'track': args.track}, ensure_ascii=False))

def cmd_personal(args):
    client = get_client()
    land = client.landing(['personalplaylists'])
    out = []
    for block in (land or []):
        for entity in (getattr(block, 'entities', None) or []):
            generated = getattr(entity, 'data', None)
            pl = getattr(generated, 'data', None) if generated is not None else None
            if pl is None or getattr(pl, 'kind', None) is None:
                continue
            out.append(playlist_card(pl, owner=getattr(getattr(pl, 'owner', None), 'uid', None)))
    limit = max(1, args.limit or 20)
    print(json.dumps({'playlists': out[:limit], 'total': len(out)}, ensure_ascii=False))

def cmd_discovery(args):
    """One process for the whole Discovery tab (avoids three adapter runs)."""
    client = get_client()
    out = {"new_releases": [], "chart": [], "personal": []}
    try:
        nr = client.new_releases()
        ids = [str(i) for i in (getattr(nr, 'new_releases', None) or [])[:args.limit]]
        albums = client.albums(ids) if ids else []
        out["new_releases"] = [album_card(a) for a in albums if a]
    except Exception as e:
        diag('discovery:new_releases', e)
    try:
        ch = client.chart()
        pl = getattr(ch, 'chart', None)
        shorts = list(pl.fetch_tracks()) if pl is not None and hasattr(pl, 'fetch_tracks') else []
        page = shorts[:args.limit]
        ids = [i for i in (short_id(s) for s in page) if i]
        out["chart"] = [track_to_dict(t) for t in client.tracks(ids) if t] if ids else []
    except Exception as e:
        diag('discovery:chart', e)
    try:
        land = client.landing(['personalplaylists'])
        pls = []
        for block in (land or []):
            for entity in (getattr(block, 'entities', None) or []):
                generated = getattr(entity, 'data', None)
                pl = getattr(generated, 'data', None) if generated is not None else None
                if pl is not None and getattr(pl, 'kind', None) is not None:
                    pls.append(playlist_card(pl, owner=getattr(getattr(pl, 'owner', None), 'uid', None)))
        out["personal"] = pls[:args.limit]
    except Exception as e:
        diag('discovery:personal', e)
    print(json.dumps(out, ensure_ascii=False))

def cmd_track_info(args):
    client = get_client()
    tracks = client.tracks([args.track])
    if not tracks or not tracks[0]:
        die('track not found')
    print(json.dumps({'track': track_to_dict(tracks[0])}, ensure_ascii=False))

def icon_info(icon):
    """(background color, image url) from a Yandex Icon model or dict."""
    if icon is None:
        return None, None
    if isinstance(icon, dict):
        return icon.get('background_color'), cover_url(icon.get('image_url'))
    return getattr(icon, 'background_color', None), cover_url(getattr(icon, 'image_url', None))

def wave_presets(client):
    """Selectable wave presets: context chips first, then the station catalog."""
    out, seen = [], set()

    def add(typ, tag, name, color=None, icon=None):
        if not typ or not tag:
            return
        sid = f"{typ}:{tag}"
        if sid in seen:
            return
        seen.add(sid)
        out.append({'id': sid, 'name': name or sid, 'color': color, 'icon': icon})

    try:
        ws = client.rotor_wave_settings()
        for block in (getattr(ws, 'blocks', None) or []):
            items = (block.get('items') if isinstance(block, dict) else getattr(block, 'items', None)) or []
            for it in items:
                iid = it.get('id') if isinstance(it, dict) else getattr(it, 'id', None)
                name = it.get('name') if isinstance(it, dict) else getattr(it, 'name', None)
                icon = it.get('icon') if isinstance(it, dict) else getattr(it, 'icon', None)
                typ = iid.get('type') if isinstance(iid, dict) else getattr(iid, 'type', None)
                tag = iid.get('tag') if isinstance(iid, dict) else getattr(iid, 'tag', None)
                add(typ, tag, name, *icon_info(icon))
    except Exception:
        pass
    try:
        for st in client.rotor_stations_list() or []:
            inner = getattr(st, 'station', None)
            iid = getattr(inner, 'id', None) if inner is not None else None
            typ = iid.get('type') if isinstance(iid, dict) else getattr(iid, 'type', None)
            tag = iid.get('tag') if isinstance(iid, dict) else getattr(iid, 'tag', None)
            add(typ, tag, getattr(inner, 'name', None) or getattr(st, 'rup_title', None), *icon_info(getattr(inner, 'icon', None)))
    except Exception:
        pass
    return out

def cmd_genres(args):
    """Genre tree joined with playable wave presets (`genre:<id>` stations).

    Only ids that exist as rotor stations are playable; the rest keep
    presetId=null so the UI/DLNA layers can hide or disable them.
    """
    client = get_client()
    # The library prints schema-mismatch reports for /genres; keep stdout clean.
    real_stdout = sys.stdout
    try:
        sys.stdout = sys.stderr
        preset_ids = {p['id'] for p in wave_presets(client)}
        genre_list = client.genres() or []
    finally:
        sys.stdout = real_stdout
    out = []
    for g in genre_list:
        gid = getattr(g, 'id', None)
        if not gid:
            continue
        subs = []
        for s in (getattr(g, 'sub_genres', None) or []):
            sid = getattr(s, 'id', None)
            if not sid:
                continue
            pid = f'genre:{sid}'
            subs.append({'id': sid, 'title': getattr(s, 'title', sid), 'presetId': pid if pid in preset_ids else None})
        pid = f'genre:{gid}'
        out.append({
            'id': gid,
            'title': getattr(g, 'title', gid),
            'presetId': pid if pid in preset_ids else None,
            'subs': subs,
        })
    print(json.dumps({'genres': out}, ensure_ascii=False))

def cmd_wave_presets(args):
    client = get_client()
    presets = wave_presets(client)
    offset, limit = page_bounds(args)
    print(json.dumps({'presets': presets[offset:offset + limit], 'total': len(presets)}, ensure_ascii=False))

def cmd_wave_shake(args):
    client = get_client()
    ok = bool(client.rotor_wave_last_reset())
    print(json.dumps({'ok': ok}, ensure_ascii=False))

def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest='cmd', required=True)
    s = sub.add_parser('search'); s.add_argument('query'); s.add_argument('--limit', type=int, default=20); s.add_argument('--page', type=int, default=0); s.add_argument('--type', default='track'); s.set_defaults(func=cmd_search)
    l = sub.add_parser('liked'); l.add_argument('--limit', type=int, default=30); l.add_argument('--offset', type=int, default=0); l.set_defaults(func=cmd_liked)
    r = sub.add_parser('resolve'); r.add_argument('track'); r.set_defaults(func=cmd_resolve)
    la = sub.add_parser('liked-albums'); la.add_argument('--limit', type=int, default=50); la.add_argument('--offset', type=int, default=0); la.set_defaults(func=cmd_liked_albums)
    lart = sub.add_parser('liked-artists'); lart.add_argument('--limit', type=int, default=50); lart.add_argument('--offset', type=int, default=0); lart.set_defaults(func=cmd_liked_artists)
    lp = sub.add_parser('liked-playlists'); lp.add_argument('--limit', type=int, default=50); lp.add_argument('--offset', type=int, default=0); lp.set_defaults(func=cmd_liked_playlists)
    pls = sub.add_parser('playlists'); pls.add_argument('--limit', type=int, default=50); pls.add_argument('--offset', type=int, default=0); pls.set_defaults(func=cmd_playlists)
    pl = sub.add_parser('playlist'); pl.add_argument('playlist'); pl.add_argument('--limit', type=int, default=100); pl.add_argument('--offset', type=int, default=0); pl.set_defaults(func=cmd_playlist)
    al = sub.add_parser('album'); al.add_argument('album'); al.add_argument('--limit', type=int, default=100); al.add_argument('--offset', type=int, default=0); al.set_defaults(func=cmd_album)
    ar = sub.add_parser('artist'); ar.add_argument('artist'); ar.add_argument('--limit', type=int, default=50); ar.add_argument('--offset', type=int, default=0); ar.set_defaults(func=cmd_artist)
    hi = sub.add_parser('history'); hi.add_argument('--limit', type=int, default=50); hi.add_argument('--offset', type=int, default=0); hi.set_defaults(func=cmd_history)
    co = sub.add_parser('collection'); co.add_argument('--limit', type=int, default=25); co.set_defaults(func=cmd_collection)
    nr = sub.add_parser('new-releases'); nr.add_argument('--limit', type=int, default=50); nr.add_argument('--offset', type=int, default=0); nr.set_defaults(func=cmd_new_releases)
    ch = sub.add_parser('chart'); ch.add_argument('--limit', type=int, default=50); ch.add_argument('--offset', type=int, default=0); ch.set_defaults(func=cmd_chart)
    di = sub.add_parser('discovery'); di.add_argument('--limit', type=int, default=20); di.set_defaults(func=cmd_discovery)
    w = sub.add_parser('wave'); w.add_argument('--station', default='user:onyourwave'); w.add_argument('--limit', type=int, default=10); w.set_defaults(func=cmd_wave)
    wf = sub.add_parser('wave-feedback'); wf.add_argument('event', choices=['started', 'finished', 'skip']); wf.add_argument('track'); wf.add_argument('--played', type=float, default=0); wf.add_argument('--station', default=None); wf.set_defaults(func=cmd_wave_feedback)
    wp = sub.add_parser('wave-presets'); wp.add_argument('--limit', type=int, default=50); wp.add_argument('--offset', type=int, default=0); wp.set_defaults(func=cmd_wave_presets)
    gr = sub.add_parser('genres'); gr.set_defaults(func=cmd_genres)
    wsh = sub.add_parser('wave-shake'); wsh.set_defaults(func=cmd_wave_shake)
    lk = sub.add_parser('like'); lk.add_argument('track'); lk.set_defaults(func=cmd_like)
    ul = sub.add_parser('unlike'); ul.add_argument('track'); ul.set_defaults(func=cmd_unlike)
    pe = sub.add_parser('personal'); pe.add_argument('--limit', type=int, default=20); pe.set_defaults(func=cmd_personal)
    ti = sub.add_parser('track-info'); ti.add_argument('track'); ti.set_defaults(func=cmd_track_info)
    args = p.parse_args()
    try:
        args.func(args)
    except SystemExit:
        raise
    except Exception as e:
        # Expected API failures become a clean {"error": ...} document on
        # stdout (exit 1) instead of a Python traceback on stderr.
        diag('adapter_error', e)
        die(str(e)[:300] or type(e).__name__)

if __name__ == '__main__':
    main()
