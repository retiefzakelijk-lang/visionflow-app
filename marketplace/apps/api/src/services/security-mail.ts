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
