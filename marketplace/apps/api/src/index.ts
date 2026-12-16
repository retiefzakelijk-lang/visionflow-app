import { buildApp } from './server';
import { loadConfig } from './config';

const cfg = loadConfig();
const app = await buildApp({ cfg });
await app.listen({ port: cfg.PORT, host: cfg.HOST });
app.log.info(`Creator Marketplace API listening on ${cfg.PUBLIC_API_URL} (payments: ${app.ctx.payments.name}/${app.ctx.payments.mode})`);
