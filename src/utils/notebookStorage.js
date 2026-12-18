const DB_NAME = "arnes_notebook_db";
const DB_VERSION = 1;
const STORE_NAME = "kv";
const DATA_KEY = "workspace_data_v1";

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB no disponible"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadNotebookDataState() {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DATA_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (val && typeof val === "object") {
          resolve({
            datasets: Array.isArray(val.datasets) ? val.datasets : [],
            copilotSummary:
              typeof val.copilotSummary === "string" ? val.copilotSummary : "",
            copilotSuggestions: Array.isArray(val.copilotSuggestions)
              ? val.copilotSuggestions
              : [],
          });
        } else {
          resolve({ datasets: [], copilotSummary: "", copilotSuggestions: [] });
        }
      };
      req.onerror = () =>
        resolve({ datasets: [], copilotSummary: "", copilotSuggestions: [] });
    });
  } catch {
    return { datasets: [], copilotSummary: "", copilotSuggestions: [] };
  }
}

export async function saveNotebookDataState({
  datasets,
  copilotSummary,
  copilotSuggestions,
}) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(
        {
          datasets: Array.isArray(datasets) ? datasets : [],
          copilotSummary: copilotSummary || "",
          copilotSuggestions: Array.isArray(copilotSuggestions)
            ? copilotSuggestions
            : [],
          updatedAt: Date.now(),
        },
        DATA_KEY
      );
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore storage quota or private-browsing IndexedDB restrictions
  }
}

export async function clearNotebookDataState() {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(DATA_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore errors
  }
}
