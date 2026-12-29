// Inside Electron the preload script provides window.api. In a plain browser
// (dev only) the same calls go over HTTP to the dev backend (src/main/devServer.js).
const DEV_API = 'http://127.0.0.1:3001/api';

function createHttpApi() {
  const listeners = new Set();
  // Connect up front so no run events are missed.
  const events = new EventSource(`${DEV_API}/events`);
  events.onmessage = (message) => {
    const payload = JSON.parse(message.data);
    listeners.forEach((listener) => listener(payload));
  };

  const call =
    (channel) =>
    async (...args) => {
      let response;
      try {
        response = await fetch(`${DEV_API}/invoke`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel, args }),
        });
      } catch {
        throw new Error('Dev backend is not reachable. Start it with "npm run dev:backend".');
      }
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      return body.result;
    };

  const group = (prefix, names) => Object.fromEntries(names.map((n) => [n, call(`${prefix}:${n}`)]));

  // Mirrors the shape exposed by preload.js.
  return {
    flows: group('flows', ['list', 'get', 'create', 'update', 'delete', 'setSyncAccount']),
    accounts: group('accounts', ['list', 'save', 'delete']),
    entries: group('entries', ['list', 'create', 'updateData', 'delete', 'setApplicationNo', 'setPayment', 'setDocuments']),
    sheet: group('sheet', ['status', 'setUrl', 'resend', 'copyScript']),
    run: {
      ...group('run', ['start', 'get', 'sync', 'report', 'resume', 'stop']),
      onEvent: (callback) => {
        listeners.add(callback);
        return () => listeners.delete(callback);
      },
    },
    report: group('report', ['show']),
    browserView: group('browserView', ['setBounds', 'hide', 'zoomIn', 'zoomOut', 'zoomReset', 'getZoom']),
    hierarchy: group('hierarchy', ['list', 'create', 'delete', 'syncedAt']),
  };
}

// import.meta.env.DEV is false in production builds, so the HTTP client is left out of the exe.
export const isBrowserMode = import.meta.env.DEV && typeof window !== 'undefined' && !window.api;

const api = isBrowserMode ? createHttpApi() : window.api;

export default api;
