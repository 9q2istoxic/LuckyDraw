const UNITS = {
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
};

/**
 * Throws an Error carrying a machine-readable `code` (rather than a
 * hardcoded English message) so callers can translate it via i18n. Earlier
 * versions of this function threw plain English strings, which meant a
 * duration validation error was one of the few messages in the bot that
 * could never be translated no matter what language the server was set to.
 */
function invalidDuration(code) {
  const error = new Error(code);
  error.code = code;
  throw error;
}

export function parseDuration(input) {
  const value = String(input).trim().toLowerCase();
  if (/^\d+$/.test(value)) {
    const ms = Number(value) * 60_000;
    if (ms > 31 * 86_400_000) invalidDuration('tooLong');
    return ms;
  }

  const match = value.match(/^(\d+)\s*([smhdw])$/);
  if (!match) invalidDuration('invalid');
  const ms = Number(match[1]) * UNITS[match[2]];
  if (ms < 60_000) invalidDuration('tooShort');
  if (ms > 31 * 86_400_000) invalidDuration('tooLong');
  return ms;
}

export function formatDuration(ms) {
  let remaining = Math.max(0, ms);
  const parts = [];
  const units = [[86_400_000, 'd'], [3_600_000, 'h'], [60_000, 'm'], [1_000, 's']];
  for (const [size, label] of units) {
    const amount = Math.floor(remaining / size);
    if (amount) {
      parts.push(`${amount}${label}`);
      remaining %= size;
    }
  }
  return parts.join(' ') || '0s';
}
