import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import QuickApp from './QuickApp'
import WidgetApp from './WidgetApp'
import './styles.css'

const mode = new URLSearchParams(window.location.search).get('mode')
document.documentElement.dataset.mode = mode ?? 'main'

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
root.render(
  <React.StrictMode>
    {mode === 'quick' ? <QuickApp /> : mode === 'widget' ? <WidgetApp /> : <App />}
  </React.StrictMode>
)
