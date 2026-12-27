// Saved settings and scores. When the browser denies storage they last for the current page.
const memory = new Map<string, string>();

export function load(key: string) {
  const kept = memory.get(key);
  if (kept !== undefined) return kept;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage is blocked or full: memory keeps it
  }
}
