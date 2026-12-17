import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { purgeIdDocuments } from '../src/services/legal';
import { call, createAdmin, createCreator, expectOk, setupApp, submitCreatorLegal } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
});
afterAll(async () => app?.close());

describe('ID document protection', () => {
  it('stores the file encrypted, serves it intact, and deletes it after the retention period', async () => {
    const u = await createCreator(app, admin, { legal: 'none' });
    await expectOk(submitCreatorLegal(app, u.token));
    const doc = await app.ctx.db.sql.one<{ id: string; upload_id: string; storage_key: string }>(
      `SELECT d.id, d.upload_id, up.storage_key FROM verification_documents d JOIN uploads up ON up.id=d.upload_id WHERE d.user_id=$1 AND d.kind='identity'`,
      [u.userId],
    );
    const onDisk = await readFile(path.join(app.ctx.cfg.STORAGE_DIR, doc.storage_key));
    expect(onDisk.subarray(0, 6).toString()).toBe('CMENC1');
    // Staff still open the original file.
    const opened = await expectOk(call<{ url: string }>(app, 'POST', `/v1/admin/verification-documents/${doc.id}/open`, admin.token, {}));
    const served = await app.inject({ method: 'GET', url: opened.url.replace(/^https?:\/\/[^/]+/, '') });
    expect(served.statusCode).toBe(200);
    expect(served.rawPayload.subarray(0, 4).toString('hex')).toBe('89504e47');

    // Nothing is deleted while the decision is pending.
    expect(await purgeIdDocuments(app.ctx)).toBe(0);
    await app.ctx.db.sql.exec(`UPDATE verification_documents SET status='accepted' WHERE id=$1`, [doc.id]);
    await app.ctx.db.sql.exec(`UPDATE uploads SET created_at = now() - interval '40 days' WHERE id=$1`, [doc.upload_id]);
    expect(await purgeIdDocuments(app.ctx)).toBeGreaterThanOrEqual(1);
    await expect(readFile(path.join(app.ctx.cfg.STORAGE_DIR, doc.storage_key))).rejects.toThrow();
    expect((await app.inject({ method: 'GET', url: opened.url.replace(/^https?:\/\/[^/]+/, '') })).statusCode).toBe(404);
    expect(await app.ctx.db.sql.maybe(`SELECT 1 FROM audit_logs WHERE action='verification_document.purged' AND subject_id=$1`, [doc.upload_id])).toBeTruthy();
  });
});
