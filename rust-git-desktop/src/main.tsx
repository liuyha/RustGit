import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { TooltipProvider } from '@/components/ui/tooltip'
import { App } from './App'
import './styles.css'
import './theme.css'
import './desktop.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider delayDuration={550}>
      <App />
    </TooltipProvider>
  </StrictMode>,
)
