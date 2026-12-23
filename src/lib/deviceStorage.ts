/* Small settings on this device. Private browsing can refuse storage; the app then works without it. */
export function readLocal(name: string): string | null {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}
export function writeLocal(name: string, value: string | number) {
  try {
    localStorage.setItem(name, String(value));
  } catch {
    // not remembered on this device
  }
}
export function removeLocal(name: string) {
  try {
    localStorage.removeItem(name);
  } catch {
    // nothing was stored
  }
}
export function readLocalJson<T>(name: string): T | null {
  try {
    return JSON.parse(readLocal(name) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
