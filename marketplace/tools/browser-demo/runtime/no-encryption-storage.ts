import type { StorageProvider } from '../../../apps/api/src/providers/storage/types';

/**
 * The demo keeps files in memory inside the tab, so there is nothing at rest to encrypt and the
 * Node stream module is not available. The real server wraps storage with the encrypted version.
 */
export class EncryptedStorage {
  constructor(inner: StorageProvider) {
    return inner as unknown as EncryptedStorage;
  }
}
