// Persistencia local del proyecto de Video Studio en IndexedDB.
// Las imágenes/audios se guardan como Blob (IndexedDB los soporta de forma nativa).
const DB_NAME = "arnes_video_db";
const DB_VERSION = 1;
const STORE_NAME = "kv";
const PROJECT_KEY = "project_v1";

export const EMPTY_PROJECT = {
  slides: [],
  format: "horizontal",
  style: "tech",
  voice: "es-MX-JorgeNeural",
  topic: "",
  endTitle: "",
  endTitleV: 2,
  music: null, // { name, blob }
  musicVolume: 0.15,
};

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

export async function loadVideoProject() {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const req = db
        .transaction(STORE_NAME, "readonly")
        .objectStore(STORE_NAME)
        .get(PROJECT_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (val && typeof val === "object") {
          resolve({
            ...EMPTY_PROJECT,
            ...val,
            slides: Array.isArray(val.slides) ? val.slides : [],
          });
        } else {
          resolve({ ...EMPTY_PROJECT });
        }
      };
      req.onerror = () => resolve({ ...EMPTY_PROJECT });
    });
  } catch {
    return { ...EMPTY_PROJECT };
  }
}

// Devuelve true si se guardó; false si falló (cuota, modo privado, etc.).
export async function saveVideoProject(project) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const req = db
        .transaction(STORE_NAME, "readwrite")
        .objectStore(STORE_NAME)
        .put({ ...project, updatedAt: Date.now() }, PROJECT_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return true;
  } catch {
    return false;
  }
}

export async function clearVideoProject() {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const req = db
        .transaction(STORE_NAME, "readwrite")
        .objectStore(STORE_NAME)
        .delete(PROJECT_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignorar
  }
}
