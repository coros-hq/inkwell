import { setLanguage, SYSTEM, t, useI18n } from '../../i18n'
import { LANGUAGES, PSEUDO_LANGUAGE } from '../../i18n/config'
import { rememberSettingsSection } from '../../lib/guide/bus'
import { Select } from '../ui/Select'
import { SettingRow } from './SettingsControls'

export function LanguageSetting() {
  const setting = useI18n((s) => s.setting)
  const options = [
    { value: SYSTEM, label: t('settings.language.system') },
    // Each language is listed under its own name, so it can be found from any other.
    ...LANGUAGES.map((l) => ({ value: l.code as string, label: l.name as string })),
    ...(import.meta.env.DEV ? [{ value: PSEUDO_LANGUAGE, label: 'Pseudo (en-XA)' }] : []),
  ]
  return (
    <SettingRow label={t('settings.language.label')} description={t('settings.language.description')}>
      <Select value={setting} onChange={(v) => {
        rememberSettingsSection('appearance') // the new language re-mounts the app; come back to this tab
        void setLanguage(v)
      }} options={options} className="min-w-44 w-auto" />
    </SettingRow>
  )
}
