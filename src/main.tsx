import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

// Online-only migration cleanup: unregister any previously installed Servixa
// service worker and delete old static-shell caches from earlier PWA builds.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then(regs => Promise.all(regs.map(reg => reg.unregister().catch(() => false))))
    .catch(() => { /* ignore cleanup errors in restricted browser contexts */ });
}
if ('caches' in window) {
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('servixa-')).map(k => caches.delete(k).catch(() => false))))
    .catch(() => { /* ignore cleanup errors in restricted browser contexts */ });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
