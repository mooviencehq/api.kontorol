import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

/**
 * AES-256-GCM encryption for secrets stored in the database (payment keys,
 * marketplace API keys). The key comes from DATA_ENCRYPTION_KEY; if that is
 * not set it is derived from JWT_SECRET so existing deployments keep working,
 * but production should set a dedicated key.
 */
const PREFIX = 'enc:v1:';

function key(): Buffer {
  const material = process.env.DATA_ENCRYPTION_KEY || process.env.JWT_SECRET || 'kontorol-dev-only-key';
  return createHash('sha256').update(material).digest();
}

export function encryptSecret(plain: string | null | undefined): string | null {
  if (plain === null || plain === undefined || plain === '') return plain ?? null;
  if (plain.startsWith(PREFIX)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, data]).toString('base64');
}

export function decryptSecret(stored: string | null | undefined): string | null {
  if (!stored) return stored ?? null;
  if (!stored.startsWith(PREFIX)) return stored; // legacy plaintext
  const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}

/** Show only the last 4 characters of a secret. */
export function maskSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  const plain = value.startsWith(PREFIX) ? decryptSecret(value) || '' : value;
  return plain.length <= 4 ? '••••' : `••••${plain.slice(-4)}`;
}
