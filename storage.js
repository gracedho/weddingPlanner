// LocalStorage adapter that mimics the `window.storage` API the app expects.
// In the original Claude artifact environment, `window.storage` was provided
// by the host. Here we back it with localStorage so the same code runs in any
// modern browser.
//
// API contract (matches the artifact host):
//   await window.storage.get(key)    → { value: string } | null
//   await window.storage.set(key, v) → boolean (success)
//   await window.storage.delete(key) → boolean

const PREFIX = 'wt:';

const storage = {
  async get(key) {
    try {
      const value = localStorage.getItem(PREFIX + key);
      return value !== null ? { value } : null;
    } catch (err) {
      console.warn('storage.get failed:', err);
      return null;
    }
  },

  async set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, String(value));
      return true;
    } catch (err) {
      // QuotaExceededError lands here when localStorage is full
      // (typically 5–10MB depending on browser). Photos in base64 are the
      // most likely culprit.
      console.warn('storage.set failed (likely quota exceeded):', err);
      return false;
    }
  },

  async delete(key) {
    try {
      localStorage.removeItem(PREFIX + key);
      return true;
    } catch (err) {
      console.warn('storage.delete failed:', err);
      return false;
    }
  },
};

export default storage;
