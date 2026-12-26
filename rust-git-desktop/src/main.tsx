import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { TooltipProvider } from '@/components/ui/tooltip'
import { App } from './App'
import { mac } from './platform'
import './styles.css'
import './theme.css'
import './desktop.css'
import './macos.css'
import './icon-labels.css'

// Include menus, tooltips and dialogs portalled outside the workbench.
document.documentElement.dataset.platform = mac ? 'macos' : 'windows'
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider delayDuration={550}>
      <App />
    </TooltipProvider>
  </StrictMode>,
)
