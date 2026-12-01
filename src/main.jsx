import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { initMonitoring, ErrorBoundary } from './lib/monitoring'
import CrashScreen, { CrashTest } from './components/CrashScreen'

initMonitoring()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary fallback={({ resetError }) => <CrashScreen resetError={resetError} />}>
      <CrashTest />
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
