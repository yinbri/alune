import '@fontsource-variable/geist/index.css'
import '@fontsource-variable/geist-mono/index.css'
import { MotionConfig } from 'motion/react'
import { createRoot } from 'react-dom/client'
import type { CompanionApi } from '../../shared/types'
import { App } from './App'
import { Overlay } from './Overlay'
import './style.css'
import { startTheme } from './theme'

declare global { interface Window { companion: CompanionApi } }

const overlay = location.hash === '#overlay'
if (overlay) document.documentElement.classList.add('overlay')
else {
  startTheme()
  // Nothing should animate behind a game.
  const away = () => document.documentElement.classList.toggle('away', !document.hasFocus())
  addEventListener('focus', away)
  addEventListener('blur', away)
}
createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user">{overlay ? <Overlay /> : <App />}</MotionConfig>)
