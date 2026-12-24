export type TerminalPanels = Partial<Record<string, 'hidden' | 'docked' | 'maximized'>>
export type TerminalAction = 'toggle' | 'hide' | 'toggleMaximize' | 'restore'

export function terminalModeFor(panels: TerminalPanels, path: string) {
  return panels[path] ?? 'hidden'
}

export function updateTerminalPanel(
  panels: TerminalPanels,
  path: string,
  action: TerminalAction,
): TerminalPanels {
  const current = terminalModeFor(panels, path)
  let next = current
  if (action === 'toggle') next = current === 'hidden' ? 'docked' : 'hidden'
  if (action === 'hide') next = 'hidden'
  if (action === 'toggleMaximize' && current !== 'hidden')
    next = current === 'maximized' ? 'docked' : 'maximized'
  if (action === 'restore' && current === 'maximized') next = 'docked'
  return next === current ? panels : { ...panels, [path]: next }
}
