import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { HouseholdProvider } from './data/HouseholdContext';
import { isNativeApp } from './lib/nativeAuth';
import { applyTheme, watchSystemTheme } from './lib/theme';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/theme.css';

applyTheme();
watchSystemTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <HouseholdProvider>
        <App />
      </HouseholdProvider>
    </BrowserRouter>
  </StrictMode>,
);

// Installable app + notifications (production only, so local dev always shows fresh code).
// Not in the iPhone app: it ships its own files, and web push doesn't run there.
if (import.meta.env.PROD && !isNativeApp() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
