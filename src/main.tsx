import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { installBulkExport } from './lib/devBulkExport'
import './index.css'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

installBulkExport()

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
)
