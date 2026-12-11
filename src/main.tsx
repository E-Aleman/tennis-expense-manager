import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import { setDbNameSource } from './storage/db.ts';
import { activeDbName } from './storage/profiles.ts';
import { ErrorBoundary } from './ui/ErrorBoundary.tsx';
import { ProfileGate } from './ui/ProfileGate.tsx';
import './ui/global.css';

// Cada perfil abre su propia base de datos local.
setDbNameSource(activeDbName);

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró el elemento #root');

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <ProfileGate>
        <App />
      </ProfileGate>
    </ErrorBoundary>
  </StrictMode>,
);
