/**
 * Branded email templates following the Kontorol design system.
 *
 * Design tokens (mirrored from kontorol-saas-development/app/globals.css):
 *   primary          #4300bf
 *   primary-foreground #ffffff
 *   accent           #8053d4
 *   foreground       #231d2c
 *   muted-foreground #827d89
 *   border           #ece9ef
 *   secondary        #f6f3fa
 *   accent-light     #f4effb
 *   destructive      #c84048
 *   radius           12px
 *   font             Figtree, system-ui, sans-serif
 */

const PRIMARY = '#4300bf';
const PRIMARY_DARK = '#37009e';
const ACCENT = '#8053d4';
const FOREGROUND = '#231d2c';
const MUTED = '#827d89';
const BORDER = '#ece9ef';
const SECONDARY = '#f6f3fa';
const ACCENT_LIGHT = '#f4effb';
const BG = '#f7f5f9';
const FONT = "'Figtree', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export interface BrandedEmailOptions {
  preheader?: string;
  title: string;
  greeting?: string;
  paragraphs?: string[];
  code?: string;
  codeLabel?: string;
  codeExpiryMinutes?: number;
  note?: string;
  cta?: { label: string; url: string };
  footer?: string;
}

export function renderBrandedEmail(opts: BrandedEmailOptions): string {
  const {
    preheader,
    title,
    greeting,
    paragraphs = [],
    code,
    codeLabel,
    codeExpiryMinutes,
    note,
    cta,
    footer,
  } = opts;

  const codeBlock = code
    ? `
      <tr>
        <td style="padding:8px 32px 24px;">
          ${codeLabel ? `<p style="margin:0 0 12px;font-size:13px;font-weight:600;color:${MUTED};text-align:center;letter-spacing:.3px;">${escapeHtml(codeLabel)}</p>` : ''}
          <div style="margin:0 auto;max-width:320px;padding:20px 24px;border-radius:12px;background:${ACCENT_LIGHT};border:1px solid ${BORDER};text-align:center;">
            <span style="font-family:${FONT};font-size:34px;font-weight:800;letter-spacing:8px;color:${PRIMARY};">${escapeHtml(code)}</span>
          </div>
          ${codeExpiryMinutes ? `<p style="margin:14px 0 0;font-size:12px;color:${MUTED};text-align:center;">This code expires in <strong style="color:${FOREGROUND};">${codeExpiryMinutes} minutes</strong>.</p>` : ''}
        </td>
      </tr>`
    : '';

  const bodyParagraphs = paragraphs
    .map(
      (p) =>
        `<tr><td style="padding:0 32px 14px;"><p style="margin:0;font-size:15px;line-height:1.65;color:${FOREGROUND};">${p}</p></td></tr>`,
    )
    .join('');

  const ctaBlock = cta
    ? `<tr><td style="padding:8px 32px 24px;text-align:center;">
        <a href="${escapeAttr(cta.url)}" style="display:inline-block;padding:12px 28px;border-radius:9px;background:${PRIMARY};color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;box-shadow:0 4px 12px ${PRIMARY}21;">${escapeHtml(cta.label)}</a>
      </td></tr>`
    : '';

  const noteBlock = note
    ? `<tr><td style="padding:0 32px 20px;"><p style="margin:0;font-size:12px;line-height:1.6;color:${MUTED};">${note}</p></td></tr>`
    : '';

  const greetingBlock = greeting
    ? `<tr><td style="padding:0 32px 12px;"><p style="margin:0;font-size:15px;line-height:1.65;color:${FOREGROUND};">${greeting}</p></td></tr>`
    : '';

  const footerText =
    footer ||
    'Kontorol &middot; Secure business operations platform<br/>If you did not request this email, you can safely ignore it.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(title)}</title>
  ${preheader ? `<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}</span>` : ''}
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&display=swap');
    body { margin:0; padding:0; background:${BG}; }
    a { color:${PRIMARY}; }
    @media (prefers-color-scheme: dark) {
      body { background:${BG}; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${BG};font-family:${FONT};-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BG};padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid ${BORDER};border-radius:16px;overflow:hidden;box-shadow:0 12px 32px ${PRIMARY}12;">
          <!-- Header -->
          <tr>
            <td style="padding:28px 32px;background:linear-gradient(145deg,${PRIMARY},${ACCENT});">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <span style="display:inline-block;width:32px;height:32px;border-radius:9px;background:#ffffff;color:${PRIMARY};font-weight:800;font-size:16px;line-height:32px;text-align:center;vertical-align:middle;">K</span>
                    <span style="margin-left:10px;font-size:20px;font-weight:800;letter-spacing:-0.8px;color:#ffffff;vertical-align:middle;">Kontorol</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Title -->
          <tr>
            <td style="padding:28px 32px 8px;">
              <h1 style="margin:0;font-size:22px;font-weight:800;letter-spacing:-0.6px;color:${FOREGROUND};line-height:1.2;">${escapeHtml(title)}</h1>
            </td>
          </tr>
          ${greetingBlock}
          ${bodyParagraphs}
          ${codeBlock}
          ${ctaBlock}
          ${noteBlock}
          <!-- Footer -->
          <tr>
            <td style="padding:20px 32px;border-top:1px solid ${BORDER};background:${SECONDARY};">
              <p style="margin:0;font-size:11px;line-height:1.6;color:${MUTED};text-align:center;">${footerText}</p>
            </td>
          </tr>
        </table>
        <p style="margin:18px 0 0;font-size:11px;color:${MUTED};text-align:center;">&copy; ${new Date().getFullYear()} Kontorol Limited. All rights reserved.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(s: string): string {
  return String(s).replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// ─── Convenience builders ─────────────────────────────────────────────

export type OtpPurpose = 'password_reset' | 'email_verification' | 'login';

const OTP_META: Record<OtpPurpose, { subject: string; title: string; codeLabel: string; intro: string }> = {
  password_reset: {
    subject: 'Reset your Kontorol password',
    title: 'Reset your password',
    codeLabel: 'Your password reset code',
    intro: 'We received a request to reset the password for your Kontorol account. Use the code below to continue.',
  },
  email_verification: {
    subject: 'Verify your Kontorol email',
    title: 'Verify your email address',
    codeLabel: 'Your verification code',
    intro: 'Welcome to Kontorol! Please verify your email address to activate your account. Use the code below to confirm.',
  },
  login: {
    subject: 'Your Kontorol login code',
    title: 'Your login code',
    codeLabel: 'Your one-time login code',
    intro: 'Use the code below to complete signing in to your Kontorol account.',
  },
};

export function buildOtpEmail(
  code: string,
  purpose: OtpPurpose,
  ttlMinutes: number,
): { subject: string; html: string; text: string } {
  const meta = OTP_META[purpose];
  const html = renderBrandedEmail({
    preheader: `Your Kontorol code is ${code}`,
    title: meta.title,
    greeting: 'Hello,',
    paragraphs: [meta.intro],
    code,
    codeLabel: meta.codeLabel,
    codeExpiryMinutes: ttlMinutes,
    note: 'For your security, never share this code with anyone. Kontorol staff will never ask for it.',
  });
  const text = `Your ${purpose.replace('_', ' ')} code is: ${code}\n\nThis code expires in ${ttlMinutes} minutes.\n\nIf you did not request this, you can ignore this email.`;
  return { subject: meta.subject, html, text };
}

export function buildInviteEmail(
  firstName: string,
  tempPassword: string,
): { subject: string; html: string; text: string } {
  const html = renderBrandedEmail({
    preheader: 'You have been invited to join a Kontorol team',
    title: 'You have been invited',
    greeting: `Hello ${escapeHtml(firstName)},`,
    paragraphs: [
      'You have been invited to join a team on Kontorol. Your temporary password is shown below.',
      'Please sign in and change your password immediately.',
    ],
    code: tempPassword,
    codeLabel: 'Your temporary password',
    note: 'Keep this password safe. It will not be shown again.',
  });
  const text = `Hello ${firstName},\n\nYou have been invited to join a team on Kontorol.\n\nYour temporary password is: ${tempPassword}\n\nPlease sign in and change your password immediately.`;
  return { subject: 'You have been invited to Kontorol', html, text };
}
