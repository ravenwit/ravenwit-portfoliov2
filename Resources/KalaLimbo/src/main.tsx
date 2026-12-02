import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { sharedAudioEngine } from './audio/synth';
import './styles/styles.css';

// Expose read-only synth trigger counter on window for deterministic browser smoke verification
declare global {
  interface Window {
    __KALALIMBO_SYNTH_TRIGGERS__?: number;
  }
}

if (typeof window !== 'undefined') {
  window.__KALALIMBO_SYNTH_TRIGGERS__ = 0;
  sharedAudioEngine.onSynthTrigger(() => {
    window.__KALALIMBO_SYNTH_TRIGGERS__ = (window.__KALALIMBO_SYNTH_TRIGGERS__ ?? 0) + 1;
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root was not found in index.html.');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
