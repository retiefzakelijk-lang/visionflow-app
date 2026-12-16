import { ProviderUnavailableError, WebhookVerificationError, type PaymentProvider } from './types';

/** Used when no approved provider is configured. Every money action fails safely. */
export class UnavailablePaymentProvider implements PaymentProvider {
  readonly name = 'none';
  readonly mode = 'live' as const;
  readonly supportedMethods = [];
  readonly walletSupported = false;
  private fail(): never {
    throw new ProviderUnavailableError('No approved payment provider is configured');
  }
  createCheckoutSession(): never { return this.fail(); }
  getPaymentStatus(): never { return this.fail(); }
  verifyWebhook(): never { throw new WebhookVerificationError('No provider configured'); }
  createRefund(): never { return this.fail(); }
  createTransferOrPayout(): never { return this.fail(); }
  getConnectedAccountStatus(): never { return this.fail(); }
  createConnectedAccountOnboardingLink(): never { return this.fail(); }
}
