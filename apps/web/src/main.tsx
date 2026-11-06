import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@intranet/design-tokens/fonts.css';
import '@intranet/design-tokens/tokens.css';
import './global.css';
import { App } from './App';
import { AuthProvider } from './core/auth/AuthContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
