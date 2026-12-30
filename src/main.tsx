import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerServiceWorker } from './services/serviceWorkerRegistration';
import { installBackgroundLogListeners } from './services/backgroundLogService';

if (typeof window !== 'undefined') {
  installBackgroundLogListeners();
}

createRoot(document.getElementById('root')!).render(<App />);

if (typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    registerServiceWorker();
  });
}
