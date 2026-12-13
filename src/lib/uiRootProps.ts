import type { CSSProperties } from 'react'
import { cn, glassAlpha, glassTint } from './utils'
import type { UiSettings } from './uiSettings'

/** Classes and CSS variables for the app's root element (styles in globals.css). */
export function uiRootProps(ui: UiSettings, glass: boolean, glassIntensity: number, theme: 'light' | 'dark') {
  const floating = ui.panelStyle === 'floating'
  return {
    className: cn(
      'flex h-full w-full overflow-hidden',
      !glass && 'bg-background',
      floating && 'ui-floating',
      // With native glass on, the desktop is the backdrop, so don't paint one.
      floating && !glass && 'ui-backdrop',
      ui.sidebarSide === 'right' && 'ui-sidebar-right',
    ),
    'data-panel-shadow': ui.panelShadow,
    style: {
      '--ui-gap': `${ui.panelGap}px`,
      '--ui-radius': `${ui.panelRadius}px`,
      '--ui-opacity': ui.panelOpacity / 100,
      // With native glass there's no painted backdrop, but the gaps between floating
      // panels still need the theme's colour. It stacks under theirs, so it stays light.
      ...(floating && glass && { backgroundColor: glassTint('sidebar', glassAlpha(glassIntensity, 0.2), theme) }),
    } as CSSProperties,
  }
}
