/**
 * The ONLY configuration the app reads from the environment. No secrets live in the client.
 */
export const API_URL: string = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

/** Deep-link scheme (app.json `scheme`). The API's APP_RETURN_URL must use the same scheme. */
export const APP_SCHEME = 'creatormarketplace';
export const CHECKOUT_RETURN_URL = `${APP_SCHEME}://checkout/return`;
export const PAYOUT_RETURN_URL = `${APP_SCHEME}://payout/return`;
