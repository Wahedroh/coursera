import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { applyColor, applyTheme, followDay, getColor, getTheme } from './theme'

applyTheme(getTheme())
applyColor(getColor())
followDay()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// ติดตั้งเป็นแอป + รับการแจ้งเตือน (ไม่มีผลกับการใช้งานปกติถ้าเบราว์เซอร์ไม่รองรับ)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
