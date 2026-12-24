import type { PanelEdits, Settings } from './workspace.ts'
export type Panels = Pick<Settings, 'left' | 'right' | 'details'>
export type Drawer = 'left' | 'right' | null

// Narrow drawers are temporary. Stacked details and desktop details are independent
// per-workspace preferences. Applying a font change must not promote either to a default.
export function applyPanelSettings(
  global: Settings,
  visible: Panels,
  draft: Settings,
  width: number,
  reset: boolean,
) {
  const narrow = width < 600
  const stacked = !narrow && width < 970
  const edits: PanelEdits = {}
  const next = { ...draft }
  const leftChanged = draft.left !== visible.left
  const rightChanged = draft.right !== visible.right
  const detailsChanged = draft.details !== visible.details
  if (narrow || !leftChanged) next.left = reset ? true : global.left
  if (narrow || !rightChanged) next.right = reset ? true : global.right
  if (stacked || !detailsChanged) next.details = reset ? true : global.details
  if (!narrow) {
    if (leftChanged) edits.showLeft = draft.left
    if (rightChanged) edits.showRight = draft.right
  }
  if (detailsChanged || (reset && stacked && draft.details)) {
    if (stacked) edits.stackedDetails = draft.details
    else if (!reset || !draft.details) edits.details = draft.details
  }
  if (reset) {
    if (!narrow) {
      next.left = draft.left
      next.right = draft.right
    }
    if (!stacked) next.details = draft.details
  }
  const drawer: Drawer = narrow ? (draft.left ? 'left' : draft.right ? 'right' : null) : null
  return { next, edits, drawer }
}
