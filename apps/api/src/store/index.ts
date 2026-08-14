import { config } from '../config.js';
import { MemoryStore } from './memory.js';
import type { Store } from './types.js';

let instance: Store | null = null;

/** Called once during boot. Firebase is imported lazily so `memory` mode never needs creds. */
export async function initStore(): Promise<Store> {
  if (instance) return instance;

  if (config.storageDriver === 'firebase') {
    const { FirebaseStore } = await import('./firebase.js');
    instance = new FirebaseStore();
  } else {
    instance = new MemoryStore();
  }
  return instance;
}

export function getStore(): Store {
  if (!instance) throw new Error('Store used before initStore() — check the boot order in index.ts');
  return instance;
}

export * from './types.js';
