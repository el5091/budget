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
for (const name of NOT_NEEDED) {
  Object.defineProperty(self, name, { value: undefined });
}
