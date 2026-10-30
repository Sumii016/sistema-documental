import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { Toaster } from '@/components/ui/sonner';
import App from './App.tsx';
import { SesionProvider } from './sesion.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SesionProvider>
        <App />
        <Toaster richColors position="top=right" />
      </SesionProvider>
    </BrowserRouter>
  </StrictMode>,
);