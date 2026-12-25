/* A second lock: the service worker already gives the reader load rules that keep it from connecting. */
const NOT_NEEDED = [
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'WebTransport',
  'EventSource',
  'BroadcastChannel',
  'Worker',
  'indexedDB',
  'caches',
];
for (let scope = self as object; scope !== Object.prototype; scope = Object.getPrototypeOf(scope)) {
  for (const name of NOT_NEEDED) {
    if (scope === self || Object.hasOwn(scope, name)) {
      Object.defineProperty(scope, name, { value: undefined });
    }
  }
}
Object.defineProperty(navigator, 'storage', { value: undefined });
