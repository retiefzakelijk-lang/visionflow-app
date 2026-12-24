import type { FastifyInstance } from 'fastify';
import { audit } from '../lib/audit';
import { verifyAuditChain } from '../services/security';
import { requireStaff } from '../server';

/** Audit chain check for staff. Session routes are in sessions.ts. */
export async function securityRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  /** Staff: recomputes the audit hash chain and reports the first broken row, if any. */
  app.get('/admin/audit-chain', async (req) => {
    const staff = requireStaff(req, 'audit.view');
    const status = await verifyAuditChain(ctx.db.sql);
    await audit(ctx.db.sql, { id: staff.id, role: staff.role, ip: req.ip }, 'audit.chain_checked', 'audit', null, { ok: status.ok, checked: status.checked });
    return status;
  });
}
