import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

// Enforce Arabic RTL at runtime in addition to index.html attributes
document.documentElement.lang = 'ar';
document.documentElement.dir = 'rtl';

// Register PWA service worker safely (ignored cleanly if unsupported)
try {
  registerSW({
    immediate: true,
    onOfflineReady() {
      // Static assets cached; API remains NetworkOnly for Always-Online mode
    },
  });
} catch {
  // Ignore SW registration failures in non-secure / embedded test contexts
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
