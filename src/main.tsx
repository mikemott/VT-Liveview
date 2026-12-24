import { createRoot } from 'react-dom/client';
import './styles/design-system.css'; // Must be first - provides CSS variables
import './index.css';
import App from './App';
import { initInstallExperience } from './utils/installApp';
import { queryToHash, queryWithoutViewState } from './utils/sharePreview';

// A shared link carries the view in its query string (for link previews,
// VTL-70); the app reads it from the hash, so move it there before the map starts
const sharedHash = queryToHash(window.location.search, window.location.hash);
if (sharedHash) {
  const search = queryWithoutViewState(window.location.search);
  window.history.replaceState(null, '', `${window.location.pathname}${search}${sharedHash}`);
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found in index.html');
}

// Capture browser install readiness before the map starts loading.
initInstallExperience();
createRoot(rootElement).render(<App />);
