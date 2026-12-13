import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import App from './App'
import { installTheme } from './theme'
import './styles.css'
import './workspace.css'
import './prototype.css'
import './campus.css'
import './immersive.css'
import './decision-tools.css'
import './signals.css'
import './solution.css'
import './university.css'

installTheme()
createRoot(document.getElementById('root')!).render(<App />)
