import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './index.css';
import './styles/dashboard.css';

import App from './App.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { LanguageProvider } from './context/LanguageContext.jsx';
import { installSiteSessionCleanup } from './api/session.js';

// Parcels drawn in this tab are deleted on the backend when the tab closes.
installSiteSessionCleanup();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </ThemeProvider>
  </StrictMode>,
);