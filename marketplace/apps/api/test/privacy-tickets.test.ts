import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { call, createAdmin, createCreator, setupApp } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
});
afterAll(async () => app?.close());

type Created = { id: string; reference: string };
type Err = { error: { code: string } };

describe('personal data requests through support', () => {
  it('opens a privacy ticket already escalated to a person', async () => {
    const creator = await createCreator(app, admin);
    const res = await call<Created>(app, 'POST', '/v1/support/tickets', creator.token, {
      subject: 'Correct my display name',
      category: 'privacy',
      body: 'Please correct the spelling of my name on my account.',
    });
    expect(res.status).toBe(201);
    const row = await app.ctx.db.sql.one<{ status: string; category: string }>(`SELECT status, category FROM support_tickets WHERE id=$1`, [res.body.id]);
    expect(row).toEqual({ status: 'escalated', category: 'privacy' });
  });

  it('keeps ordinary account tickets open, refuses unknown categories and anonymous callers', async () => {
    const creator = await createCreator(app, admin);
    const ok = await call<Created>(app, 'POST', '/v1/support/tickets', creator.token, { subject: 'Question about login', category: 'account', body: 'How do I change my phone number?' });
    const row = await app.ctx.db.sql.one<{ status: string }>(`SELECT status FROM support_tickets WHERE id=$1`, [ok.body.id]);
    expect(row.status).toBe('open');
    const bad = await call<Err>(app, 'POST', '/v1/support/tickets', creator.token, { subject: 'Odd category here', category: 'secret_staff', body: 'This category does not exist.' });
    expect(bad.status).toBe(400);
    const anon = await call<Err>(app, 'POST', '/v1/support/tickets', undefined, { subject: 'No sign in here', category: 'privacy', body: 'I am not signed in at all.' });
    expect(anon.status).toBe(401);
  });
});
