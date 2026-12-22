import { t } from '../i18n'
import { formatDate } from '../i18n/format'
// Note templates. Built-ins live here; the user's own are ordinary notes in the
// vault's "Templates" folder, so they can be edited and deleted like any note.

export const TEMPLATES_FOLDER = 'Templates'

export interface NoteTemplate {
  id: string
  name: string
  description: string
  content: string
  /** Title given to a new note made from this template (placeholders allowed). */
  title: string
  /** One per day: making it again opens the existing note. */
  daily?: boolean
}

export const BUILT_IN_TEMPLATES: NoteTemplate[] = [
  {
    id: 'builtin:meeting',
    get name() { return t('templates.meetingNotes') },
    get description() { return t('templates.attendeesAgendaDecisionsAndAction') },
    title: 'Meeting {{date}}',
    content: '# {{title}}\n\n**Date:** {{date}} {{time}}\n**Attendees:** \n\n## Agenda\n\n- \n\n## Notes\n\n\n## Decisions\n\n- \n\n## Action items\n\n- [ ] \n',
  },
  {
    id: 'builtin:todo',
    name: 'To-do list',
    get description() { return t('templates.tasksSplitIntoTodayAnd') },
    title: 'To-do {{date}}',
    content: '# {{title}}\n\n## Today\n\n- [ ] \n\n## Later\n\n- [ ] \n',
  },
  {
    id: 'builtin:daily',
    get name() { return t('templates.dailyNote') },
    get description() { return t('templates.focusTasksAndNotesFor') },
    title: '{{date}}',
    daily: true,
    content: '# {{title}}\n\n*{{day}}*\n\n## Focus\n\n\n## Tasks\n\n- [ ] \n\n## Notes\n\n',
  },
]

/** Replaces {{title}}, {{date}}, {{time}} and {{day}}; anything else is left as typed. */
export function fillTemplate(text: string, title: string, now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const values: Record<string, string> = {
    title,
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    day: formatDate(now, { weekday: 'long' }),
  }
  return text.replace(/\{\{\s*(title|date|time|day)\s*\}\}/gi, (_, key: string) => values[key.toLowerCase()])
}
