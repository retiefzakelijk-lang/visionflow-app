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

/** Show only the last 3 digits of a number in a notice, so the email never carries the full number. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length <= 3 ? '***' : `${'*'.repeat(Math.min(digits.length - 3, 8))}${digits.slice(-3)}`;
}

/**
 * Security notice to the account's email when a verified mobile number is replaced (NIST SP 800-63B-4 authenticator events:
 * notify through a channel other than the one that changed). Holds no code; the number is masked. Best effort.
 */
export async function sendPhoneChangedEmail(ctx: AppContext, to: string, fullName: string, newPhone: string): Promise<void> {
  try {
    await ctx.email.send({
      to,
      template: 'phone_changed',
      subject: 'Your mobile number was changed',
      body: `Hi ${fullName},\n\nThe mobile number on your account was just changed to ${maskPhone(newPhone)}. If this was you, no action is needed.\n\nIf it was not you, reset your password now from the sign-in screen. That signs every device out. Then contact support.`,
    });
  } catch {
    /* ignored on purpose */
  }
}

/**
 * Security notice after the account owner signs out other devices (one device or all others).
 * Tells the owner through email so a session ended by someone else who knows the password is noticed.
 * Holds no code or link. Best effort.
 */
export async function sendSessionsEndedEmail(ctx: AppContext, to: string, fullName: string, scope: 'one' | 'others'): Promise<void> {
  try {
    await ctx.email.send({
      to,
      template: 'sessions_ended',
      subject: 'A device was signed out of your account',
      body: `Hi ${fullName},\n\n${scope === 'others' ? 'Every other device was' : 'A device was'} just signed out of your account. If this was you, no action is needed.\n\nIf it was not you, reset your password now from the sign-in screen. That signs every device out. Then contact support.`,
    });
  } catch {
    /* ignored on purpose */
  }
}

/**
 * Security notice after the account owner downloads a copy of their data (UAE PDPL right of access).
 * The file itself is never sent by email. Holds no code or link. Best effort.
 */
export async function sendDataExportEmail(ctx: AppContext, to: string, fullName: string): Promise<void> {
  try {
    await ctx.email.send({
      to,
      template: 'data_export',
      subject: 'A copy of your data was downloaded',
      body: `Hi ${fullName},\n\nA copy of the personal data on your account was just downloaded. If this was you, no action is needed.\n\nIf it was not you, reset your password now from the sign-in screen. That signs every device out. Then contact support.`,
    });
  } catch {
    /* ignored on purpose */
  }
}

/**
 * Confirmation to the address an account used, after the owner deleted it. Sent to the address the person
 * had before it was erased, so a deletion done by someone else who knew the password is noticed. Holds no code or link. Best effort.
 */
export async function sendAccountDeletedEmail(ctx: AppContext, to: string, fullName: string): Promise<void> {
  try {
    await ctx.email.send({
      to,
      template: 'account_deleted',
      subject: 'Your account was deleted',
      body: `Hi ${fullName},\n\nYour account was deleted and your personal details were erased. Records we must keep by law, such as payments, stay without your name or email.\n\nIf this was not you, contact support right away.`,
    });
  } catch {
    /* ignored on purpose */
  }
}
