import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ProjectorProvider } from './components/ProjectorMode';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProjectorProvider>
      <App />
    </ProjectorProvider>
  </StrictMode>,
);
