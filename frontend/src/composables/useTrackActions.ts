import type { MusicItem } from '../types/api';
import { api } from '../services/api';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import { usePlayer } from './usePlayer';
import { useToast } from './useToast';

/** Shared track-list actions: play with list context, queue, Zvuk like/radio. */
export function useTrackActions() {
  const player = usePlayer();
  const toast = useToast();
  const { t } = useI18n();

  /** Plays the clicked track with its list context queued (Next walks the list). */
  function playFrom(list: MusicItem[]) {
    return (item: MusicItem): void => {
      const valid = list.filter((i): i is MusicItem & { trackId: string } => Boolean(i.trackId && i.title));
      const idx = valid.findIndex((x) => x === item || (x.id === item.id && x.trackId === item.trackId));
      if (idx >= 0) void player.playList(valid, idx);
    };
  }

  /** Appends one item to the server queue. */
  function addToQueue(item: MusicItem): void {
    if (item.trackId) void player.addToQueue({ ...item, trackId: item.trackId });
  }

  /** Adds/removes a Zvuk track in the user's collection and flips the flag. */
  async function toggleZvukLike(item: MusicItem): Promise<void> {
    if (!item.trackId) return;
    try {
      if (item.liked) {
        await api.zvukUnlike(item.trackId);
        item.liked = false;
        toast.success(item.title);
      } else {
        await api.zvukLike(item.trackId);
        item.liked = true;
        toast.success(`${item.title} ♥`);
      }
    } catch (e: any) {
      toast.error(friendlyError(e, t));
    }
  }

  /** Plays entity radio for one Zvuk track. */
  async function playTrackRadio(item: MusicItem): Promise<void> {
    if (!item.trackId) return;
    try {
      const res = await api.zvukRadio('TRACK', item.trackId);
      if (!res.items.length) return;
      const context = { kind: 'radio', type: 'TRACK', id: item.trackId, session: res.session };
      await player.playList(res.items.map((i) => ({ ...i, zvukWave: context })), 0);
    } catch (e: any) {
      toast.error(friendlyError(e, t));
    }
  }

  return { playFrom, addToQueue, toggleZvukLike, playTrackRadio };
}
