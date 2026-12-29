import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { startUpdates } from './app/update.ts';
import './ui/tokens.css';
import './ui/base.css';

// Without any touch listener iOS never applies :active.
document.addEventListener('touchstart', () => {}, { passive: true });
void startUpdates();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
