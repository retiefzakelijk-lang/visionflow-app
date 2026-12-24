import type { FastifyInstance } from 'fastify';
import { adminRoutes } from './admin';
import { assistantRoutes } from './assistant';
import { authRoutes } from './auth';
import { campaignRoutes } from './campaigns';
import { dealRoutes } from './deals';
import { discoveryRoutes } from './discovery';
import { legalRoutes } from './legal';
import { matchRoutes } from './match';
import { messageRoutes } from './messages';
import { profileRoutes } from './profiles';
import { sandboxRoutes } from './sandbox';
import { securityRoutes } from './security';
import { sessionRoutes } from './sessions';
import { statsRoutes } from './stats';
import { supportRoutes } from './support';
import { uploadRoutes } from './uploads';
import { webhookRoutes } from './webhooks';

export async function registerRoutes(app: FastifyInstance) {
  await app.register(
    async (v1) => {
      await v1.register(authRoutes);
      await v1.register(securityRoutes);
      await v1.register(sessionRoutes);
      await v1.register(discoveryRoutes);
      await v1.register(profileRoutes);
      await v1.register(legalRoutes);
      await v1.register(matchRoutes);
      await v1.register(assistantRoutes);
      await v1.register(campaignRoutes);
      await v1.register(dealRoutes);
      await v1.register(messageRoutes);
      await v1.register(uploadRoutes);
      await v1.register(webhookRoutes);
      await v1.register(supportRoutes);
      await v1.register(statsRoutes);
      await v1.register(adminRoutes);
    },
    { prefix: '/v1' },
  );
  await app.register(sandboxRoutes);
}
