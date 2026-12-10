export interface StoredDoc {
  id: string;
  title: string;
  blocks: unknown[];
  updatedAt: number;
}

const DB_NAME = "writedown";
const DB_VERSION = 1;
const STORE_NAME = "documents";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("updatedAt", "updatedAt");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("IndexedDB blocked"));
    });
  }
  return dbPromise;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  const db = await openDB();
  const transaction = db.transaction(STORE_NAME, mode);
  const done = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
  const result = await fn(transaction.objectStore(STORE_NAME));
  await done;
  return result;
}

export async function listDocs(): Promise<StoredDoc[]> {
  const docs = await withStore("readonly", (store) =>
    request(store.getAll() as IDBRequest<StoredDoc[]>),
  );
  return docs.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getDoc(id: string): Promise<StoredDoc | undefined> {
  return withStore("readonly", (store) =>
    request(store.get(id) as IDBRequest<StoredDoc | undefined>),
  );
}

export function putDoc(doc: StoredDoc): Promise<IDBValidKey> {
  return withStore("readwrite", (store) => request(store.put(doc)));
}

export function deleteDoc(id: string): Promise<undefined> {
  return withStore("readwrite", (store) => request(store.delete(id)));
}
