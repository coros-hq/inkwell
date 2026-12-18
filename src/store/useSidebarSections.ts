import { create } from 'zustand'

const KEY = 'inkwell-sidebar-sections'

interface Saved { collapsed: Record<string, boolean>; heights: Record<string, number> }

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>
    return { collapsed: raw.collapsed ?? {}, heights: raw.heights ?? {} }
  } catch { return { collapsed: {}, heights: {} } }
}
const save = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify({ collapsed: s.collapsed, heights: s.heights })) } catch { /* ignore */ } }

interface State extends Saved {
  toggle: (id: string) => void
  /** null returns the section to its automatic size. */
  setHeight: (id: string, h: number | null) => void
}

/** Which sidebar sections are folded away, and how tall the user made each list. Remembered across launches. */
export const useSidebarSections = create<State>((set, get) => ({
  ...load(),
  toggle: (id) => {
    const collapsed = { ...get().collapsed, [id]: !get().collapsed[id] }
    set({ collapsed }); save({ collapsed, heights: get().heights })
  },
  setHeight: (id, h) => {
    const heights = { ...get().heights }
    if (h === null) delete heights[id]; else heights[id] = Math.round(h)
    set({ heights }); save({ collapsed: get().collapsed, heights })
  },
}))
