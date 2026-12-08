import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';
import { createBridge, type VsCodeApi } from './bridge.ts';

declare function acquireVsCodeApi(): VsCodeApi;

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <StrictMode>
      <App bridge={createBridge(acquireVsCodeApi())} />
    </StrictMode>,
  );
}
