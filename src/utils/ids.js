import crypto from 'node:crypto';

export function id(prefix = 'x') {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}
