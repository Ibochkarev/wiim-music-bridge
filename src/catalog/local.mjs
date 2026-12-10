import fs from 'node:fs';
import path from 'node:path';

const MIME_BY_EXT = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
};

// Simple local media catalog used for smoke testing the DLNA server.
/**
 * Local media catalog used for smoke testing the DLNA server.
 * @param {{ mediaDir: string }} deps
 */
export function createLocalCatalog({ mediaDir }) {
  function list() {
    if (!fs.existsSync(mediaDir)) return [];
    return fs
      .readdirSync(mediaDir)
      .filter((f) => MIME_BY_EXT[path.extname(f).toLowerCase()])
      .sort()
      .map((f, idx) => {
        const full = path.join(mediaDir, f);
        const st = fs.statSync(full);
        const ext = path.extname(f).toLowerCase();
        return {
          id: `track:${idx + 1}`,
          parentID: 'album:1',
          title: path.basename(f, ext),
          artist: 'Test Artist',
          album: 'Test Album',
          genre: 'Test',
          trackNumber: idx + 1,
          ext,
          mime: MIME_BY_EXT[ext],
          size: st.size,
          file: full,
          urlPath: `/media/${idx + 1}/${encodeURIComponent(f)}`,
          artPath: null,
        };
      });
  }

  function trackByMediaPath(urlPath) {
    const files = list();
    return files.find((t) => urlPath === t.urlPath) || files.find((t) => urlPath.startsWith(`/media/${t.id.split(':')[1]}/`));
  }

  return { list, trackByMediaPath };
}
