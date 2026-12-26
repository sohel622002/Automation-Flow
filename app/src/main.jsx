import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Feedback from './components/Feedback';
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Feedback>
      <App />
    </Feedback>
  </StrictMode>,
)
