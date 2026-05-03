import React from 'react';
import ReactDOM from 'react-dom/client';
import storage from './storage.js';
import App from './App.jsx';
import './index.css';

// Provide the same window.storage API the app expects, backed by localStorage.
// This must run before App mounts so the very first useEffect that reads from
// storage finds the adapter ready.
window.storage = storage;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
