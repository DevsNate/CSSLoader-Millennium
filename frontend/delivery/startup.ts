// Keeps the backend's startup script where the served CreatePopup hook reads it:
// localStorage of Steam's main context (backend/main.lua STARTUP_HOOK). The hook
// reads it synchronously, from memory, so windows Steam opens before the
// frontend loads have their styles at first paint without a network request.
const STARTUP_KEY = 'css-loader:startup';

let saving: Promise<void> | null = null;
let again = false;

async function save(): Promise<void> {
  const script = await backend.get_startup_script();
  try {
    if (typeof script === 'string' && script) localStorage.setItem(STARTUP_KEY, script);
    else localStorage.removeItem(STARTUP_KEY);
  } catch (error) {
    // Full or unavailable: no startup styles beats stale ones.
    try {
      localStorage.removeItem(STARTUP_KEY);
    } catch {}
    console.warn('[CSS Loader] Could not keep the startup styles', error);
  }
}

// One save at a time; a request during a save runs once more after it, so the
// last change is what's kept.
export function saveStartup(): Promise<void> {
  if (saving) {
    again = true;
    return saving;
  }
  saving = (async () => {
    try {
      do {
        again = false;
        await save();
      } while (again);
    } catch (error) {
      console.warn('[CSS Loader] Could not read the startup styles', error);
    } finally {
      saving = null;
    }
  })();
  return saving;
}
