import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useAppStore } from '../../store/useAppStore'
import { useUiStore } from '../../store/useUiStore'
import { BUILT_IN_UI_TEMPLATES, RANGES, sameUi, type UiSettings, type UiTemplate } from '../../lib/uiSettings'
import { SettingRow, ToggleSwitch } from './SettingsControls'
import { t as tr } from '../../i18n'

/** Settings → Interface: panel style, sidebar and note list, layout, and templates. */
export function InterfaceSection() {
  const { ui: saved, templates, setUi, saveTemplate, deleteTemplate } = useUiStore()
  const { sidebarOpen, noteSidebarMode } = useAppStore()
  // These two can also be toggled outside Settings, so show what's really on screen.
  const ui: UiSettings = { ...saved, showSidebar: sidebarOpen, noteList: noteSidebarMode }
  const [name, setName] = useState('')

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    saveTemplate(name)
    setName('')
  }

  return (
    <div className="space-y-7">
      <Group title={tr('settings.templates')}>
        <div className="grid grid-cols-4 gap-2">
          {[...BUILT_IN_UI_TEMPLATES, ...templates].map((t) => (
            <TemplateCard
              key={t.id}
              template={t}
              active={sameUi(ui, t.settings)}
              onApply={() => setUi(t.settings)}
              onDelete={t.id.startsWith('builtin:') ? undefined : () => deleteTemplate(t.id)}
            />
          ))}
        </div>
        <form onSubmit={save} className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr('settings.nameThisLook')}
            aria-label={tr('settings.templateName')}
            maxLength={40}
            className="flex-1 min-w-0 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-accent/60"
          />
          <button
            type="submit"
            disabled={!name.trim()}
            className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground hover:opacity-90 disabled:opacity-40"
          >
            {tr('settings.saveAsTemplate')}
          </button>
        </form>
      </Group>

      <Group title={tr('settings.panels')}>
        <SettingRow label={tr('settings.style')} description={tr('settings.flatColumnsOrSeparateFloating')}>
          <Segmented
            label={tr('settings.panelStyle')}
            value={ui.panelStyle}
            options={[['flat', tr('settings.option.flat')], ['floating', tr('settings.option.floating')]]}
            onChange={(panelStyle) => setUi({ panelStyle })}
          />
        </SettingRow>
        {ui.panelStyle === 'floating' && (
          <>
            <Slider label={tr('settings.spacing')} unit="px" value={ui.panelGap} {...RANGES.panelGap} onChange={(panelGap) => setUi({ panelGap })} />
            <Slider label={tr('settings.cornerRadius')} unit="px" value={ui.panelRadius} {...RANGES.panelRadius} onChange={(panelRadius) => setUi({ panelRadius })} />
            <Slider label={tr('settings.sidebarOpacity')} unit="%" value={ui.panelOpacity} {...RANGES.panelOpacity} onChange={(panelOpacity) => setUi({ panelOpacity })} />
            <SettingRow label={tr('settings.shadow')}>
              <Segmented
                label={tr('settings.shadow')}
                value={ui.panelShadow}
                options={[['none', tr('settings.option.none')], ['soft', tr('settings.option.soft')], ['strong', tr('settings.option.strong')]]}
                onChange={(panelShadow) => setUi({ panelShadow })}
              />
            </SettingRow>
          </>
        )}
      </Group>

      <Group title={tr('settings.sidebarNoteList')}>
        <SettingRow label={tr('settings.density')} description={tr('settings.howMuchRoomEachRow')}>
          <Segmented
            label={tr('settings.density')}
            value={ui.density}
            options={[['compact', tr('settings.option.compact')], ['default', tr('settings.option.default')], ['comfortable', tr('settings.option.comfortable')]]}
            onChange={(density) => setUi({ density })}
          />
        </SettingRow>
        <SettingRow label={tr('settings.previewLines')} description={tr('settings.linesOfTextShownUnder')}>
          <Segmented
            label={tr('settings.previewLines')}
            value={ui.previewLines}
            options={[[0, tr('settings.option.none')], [1, '1'], [2, '2'], [3, '3']]}
            onChange={(previewLines) => setUi({ previewLines })}
          />
        </SettingRow>
        <SettingRow label={tr('settings.colourBars')} description={tr('settings.aStripeBesideEachNote')}>
          <ToggleSwitch label={tr('settings.colourBars')} checked={ui.colorBars} onChange={(colorBars) => setUi({ colorBars })} />
        </SettingRow>
        <SettingRow label={tr('settings.dividers')} description={tr('settings.aLineBetweenNotesIn')}>
          <ToggleSwitch label={tr('settings.dividers')} checked={ui.noteDividers} onChange={(noteDividers) => setUi({ noteDividers })} />
        </SettingRow>
        <SettingRow label={tr('settings.largeNewNoteButton')} description={tr('settings.aProminentButtonAtThe')}>
          <ToggleSwitch label={tr('settings.largeNewNoteButton')} checked={ui.newNoteButton} onChange={(newNoteButton) => setUi({ newNoteButton })} />
        </SettingRow>
      </Group>

      <Group title={tr('settings.layout')}>
        <SettingRow label={tr('settings.showSidebar')}>
          <ToggleSwitch label={tr('settings.showSidebar')} checked={ui.showSidebar} onChange={(showSidebar) => setUi({ showSidebar })} />
        </SettingRow>
        <SettingRow label={tr('settings.sidebarPosition')}>
          <Segmented
            label={tr('settings.sidebarPosition')}
            value={ui.sidebarSide}
            options={[['left', tr('settings.option.left')], ['right', tr('settings.option.right')]]}
            onChange={(sidebarSide) => setUi({ sidebarSide })}
          />
        </SettingRow>
        <SettingRow label={tr('settings.openNotesAs')} description={tr('settings.aColumnListingYourNotes')}>
          <Segmented
            label={tr('settings.openNotesAs')}
            value={ui.noteList}
            options={[['list', tr('settings.option.list')], ['tabs', tr('settings.option.tabs')]]}
            onChange={(noteList) => setUi({ noteList })}
          />
        </SettingRow>
        <Slider label={tr('settings.sidebarWidth')} unit="px" value={ui.sidebarWidth} {...RANGES.sidebarWidth} onChange={(sidebarWidth) => setUi({ sidebarWidth })} />
        {ui.noteList === 'list' && (
          <Slider label={tr('settings.noteListWidth')} unit="px" value={ui.noteListWidth} {...RANGES.noteListWidth} onChange={(noteListWidth) => setUi({ noteListWidth })} />
        )}
      </Group>
    </div>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-tertiary">{title}</h3>
      {children}
    </section>
  )
}

function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1 rounded-lg border border-border p-1">
      {options.map(([option, text]) => (
        <button
          key={option}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            'rounded-md px-2.5 py-1 text-xs transition-colors',
            value === option ? 'bg-active text-foreground font-medium' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

function Slider({ label, unit, value, min, max, onChange }: {
  label: string
  unit: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <SettingRow label={label}>
      <div className="flex w-48 items-center gap-2">
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1 accent-accent"
        />
        <span className="w-10 text-end text-[10px] tabular-nums text-tertiary">{value}{unit}</span>
      </div>
    </SettingRow>
  )
}

/** A template drawn as a miniature of the layout it produces, in the current theme. */
function TemplateCard({ template, active, onApply, onDelete }: {
  template: UiTemplate
  active: boolean
  onApply: () => void
  onDelete?: () => void
}) {
  const s = template.settings
  const floating = s.panelStyle === 'floating'
  const panel = cn('h-full', floating && 'rounded-[4px] border border-border')

  return (
    <div className="group relative">
      <button
        onClick={onApply}
        aria-pressed={active}
        title={template.description}
        className={cn(
          'w-full rounded-lg border p-1.5 text-start transition-colors',
          active ? 'border-accent ring-1 ring-accent' : 'border-border hover:border-border-strong',
        )}
      >
        <div
          aria-hidden
          className={cn(
            'flex h-14 overflow-hidden rounded-md border border-border',
            floating ? 'gap-1 bg-accent/20 p-1' : 'gap-px bg-border',
            s.sidebarSide === 'right' && 'flex-row-reverse',
          )}
        >
          {s.showSidebar && (
            <div className={cn(panel, 'w-1/5 bg-sidebar p-0.5')}>
              {s.newNoteButton && <div className="h-1.5 rounded-full bg-foreground" />}
            </div>
          )}
          {s.noteList === 'list' && (
            <div className={cn(panel, 'flex w-1/4 flex-col gap-1 bg-sidebar p-1')}>
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex h-2 gap-0.5">
                  {s.colorBars && <div className="w-0.5 rounded-full bg-accent" />}
                  <div className="flex-1 rounded-sm bg-border-strong" />
                </div>
              ))}
            </div>
          )}
          <div className={cn(panel, 'flex-1 bg-background')} />
        </div>
        <span className="mt-1.5 block truncate px-0.5 text-xs text-foreground">{template.name}</span>
      </button>
      {onDelete && (
        <button
          onClick={onDelete}
          aria-label={tr('settings.deleteTemplate', { name: template.name })}
          className="absolute end-2 top-2 rounded-md border border-border bg-background p-1 text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      )}
    </div>
  )
}
