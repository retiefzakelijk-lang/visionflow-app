import type { AppContext } from '../context';

/** Security notice after a password change or reset. Holds no code or link, so it is safe to log. */
export async function sendPasswordChangedEmail(ctx: AppContext, to: string, fullName: string, how: 'changed' | 'reset'): Promise<void> {
  try {
    await ctx.email.send({
      to,
      template: 'password_changed',
      subject: 'Your password was changed',
      body: `Hi ${fullName},\n\nYour password was ${how === 'reset' ? 'reset' : 'changed'} and every device was signed out. If this was you, no action is needed.\n\nIf it was not you, reset your password now from the sign-in screen and contact support.`,
    });
  } catch {
    /* ignored on purpose */
  }
}

/**
 * Security notice for a sign-in from a device label the account has not used before
 * (NIST SP 800-63B-4 asks that people are told about authenticator events they may not have caused).
 * Holds no code or link, so it is safe to log. A mail failure never blocks the sign-in.
 */
export async function sendNewDeviceEmail(ctx: AppContext, to: string, fullName: string, device: string): Promise<void> {
  try {
    await ctx.email.send({
      to,
      template: 'new_device_signin',
      subject: 'New sign-in to your account',
      body: `Hi ${fullName},\n\nYour account was just signed in to from a device we have not seen before: ${device}. If this was you, no action is needed.\n\nIf it was not you, reset your password now from the sign-in screen. That signs every device out. Then contact support.`,
    });
  } catch {
    /* ignored on purpose */
  }
}

/**
 * Security notice after two-step sign-in (an authenticator app) is switched on for a staff account
 * (NIST SP 800-63B-4: tell the person when an authenticator is added). Holds no code or secret, so it is safe to log.
 */
export async function sendMfaEnabledEmail(ctx: AppContext, to: string, fullName: string): Promise<void> {
  try {
    await ctx.email.send({
      to,
      template: 'mfa_enabled',
      subject: 'Two-step sign-in was turned on',
      body: `Hi ${fullName},\n\nTwo-step sign-in with an authenticator app was just turned on for your account. If this was you, no action is needed.\n\nIf it was not you, reset your password now from the sign-in screen. That signs every device out. Then contact support.`,
    });
  } catch {
    /* ignored on purpose */
  }
}
