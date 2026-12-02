import { create } from 'zustand';
import type { Guide } from './guides';

/**
 * Guides written in the prototype's editor. Front only: drafts and published guides live in this browser
 * (localStorage), and `guideById` reads from here before the built-in guides.
 */
type Picking = { guide: string; section: string };

type Authored = {
  drafts: Record<string, Guide>;
  published: Record<string, Guide>;
  /** pages whose guide was moved away and published somewhere else */
  retired: Record<string, true>;
  savedAt: Record<string, number>;
  /** the guide whose draft is being previewed in the CMS */
  preview: string | null;
  /** "Pick it on the page": which step is waiting for a spot */
  picking: Picking | null;
  v: number;
  saveDraft: (g: Guide) => void;
  /** put a draft on another CMS page; a live guide stays on the old page until the draft is published */
  moveDraft: (from: string, next: Guide) => void;
  publish: (id: string) => void;
  discardDraft: (id: string) => void;
  setPreview: (id: string | null) => void;
  setPicking: (p: Picking | null) => void;
};

const KEY = 'dwhelp.authored';
const read = (): Pick<Authored, 'drafts' | 'published' | 'savedAt' | 'retired'> => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { drafts: raw.drafts ?? {}, published: raw.published ?? {}, savedAt: raw.savedAt ?? {}, retired: raw.retired ?? {} };
  } catch {
    return { drafts: {}, published: {}, savedAt: {}, retired: {} };
  }
};

let timer: ReturnType<typeof setTimeout> | undefined;
const persist = () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const { drafts, published, savedAt, retired } = useAuthored.getState();
    try {
      localStorage.setItem(KEY, JSON.stringify({ drafts, published, savedAt, retired }));
    } catch {
      /* too big for localStorage (lots of screenshots): it still works until the page reloads */
    }
  }, 400);
};

export const useAuthored = create<Authored>((set, get) => ({
  ...read(),
  preview: null,
  picking: null,
  v: 0,
  saveDraft: (g) => {
    set({ drafts: { ...get().drafts, [g.id]: g }, savedAt: { ...get().savedAt, [g.id]: Date.now() }, v: get().v + 1 });
    persist();
  },
  moveDraft: (from, next) => {
    const s = get();
    const to = next.id;
    if (!s.drafts[from] || from === to || s.drafts[to]) return;
    const drafts = { ...s.drafts };
    delete drafts[from];
    const savedAt = { ...s.savedAt, [to]: Date.now() };
    delete savedAt[from];
    const leaves = s.drafts[from].movedFrom ?? from;
    drafts[to] = { ...next, movedFrom: leaves === to ? undefined : leaves };
    set({ drafts, savedAt, preview: null, v: s.v + 1 });
    persist();
  },
  publish: (id) => {
    const d = get().drafts[id];
    if (!d) return;
    const drafts = { ...get().drafts };
    delete drafts[id];
    const { movedFrom, ...rest } = d;
    const live: Guide = { ...rest, sample: false, updated: new Date().toISOString().slice(0, 10) };
    const published = { ...get().published, [id]: live };
    const retired = { ...get().retired };
    delete retired[id];
    // a moved guide leaves its old page now, not before
    if (movedFrom) {
      delete published[movedFrom];
      retired[movedFrom] = true;
    }
    set({ drafts, published, retired, preview: null, v: get().v + 1 });
    persist();
  },
  discardDraft: (id) => {
    const drafts = { ...get().drafts };
    delete drafts[id];
    set({ drafts, preview: get().preview === id ? null : get().preview, v: get().v + 1 });
    persist();
  },
  setPreview: (id) => set({ preview: id, v: get().v + 1 }),
  setPicking: (p) => set({ picking: p }),
}));

/** Re-render when anything authored changes. */
export const useAuthoredVersion = () => useAuthored((s) => s.v);
