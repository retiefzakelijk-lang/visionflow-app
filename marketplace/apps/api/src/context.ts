import type { IdentityCheckProvider } from './providers/identity-check';
import type { Config } from './config';
import type { Database } from './db';
import type { TokenService } from './auth/tokens';
import type { StorageProvider } from './providers/storage/types';
import type { PaymentProvider } from './providers/payments/types';
import type { EmailProvider } from './providers/email';
import type { LicenceCheckProvider } from './providers/licence-check';
import type { DiditClient } from './providers/didit';
import type { LicenceReader } from './providers/licence-reader';
import type { PhoneProvider } from './providers/phone';
import type { PushProvider } from './providers/push';
import type { UrlSigner } from './lib/signed-urls';
import type { AssistantModel } from './providers/assistant-model';
import type { BriefReader } from './providers/brief-reader';
import type { ContentAdvisor, SpellChecker } from './providers/content-review';
import type { SocialVerificationProvider } from './providers/social';
import type { UaePassProvider } from './providers/uaepass';

export interface AppContext {
  cfg: Config;
  db: Database;
  tokens: TokenService;
  storage: StorageProvider;
  payments: PaymentProvider;
  email: EmailProvider;
  phone: PhoneProvider;
  licenceCheck: LicenceCheckProvider;
  identityCheck: IdentityCheckProvider;
  /** Reads uploaded trade licences. Null until ANTHROPIC_API_KEY is set. */
  licenceReader: LicenceReader | null;
  /** Hosted ID check (Didit). Null until its keys are set. */
  didit: DiditClient | null;
  push: PushProvider;
  signer: UrlSigner;
  spell: SpellChecker;
  contentAdvisor: ContentAdvisor;
  briefReader: BriefReader;
  assistantModel: AssistantModel;
  socialVerification: SocialVerificationProvider;
  uaePass: UaePassProvider;
  log: { info: (m: string) => void; warn: (m: string) => void; error: (m: string | object) => void };
}

/** Authenticated principal, loaded fresh from the DB on every request (suspensions apply instantly). */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'business' | 'creator' | 'admin' | 'support';
  status: 'active' | 'restricted' | 'suspended' | 'deleted';
  permissions: string[];
  emailVerified: boolean;
  mfa: boolean;
  businessId: string | null;
  creatorId: string | null;
}
