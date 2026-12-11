/** Validates a 4-digit PIN: digits only, not all equal and not a run of +1 or -1 steps. */
export function validatePin(
  pin: string,
): { ok: true } | { ok: false; reason: 'FORMAT' | 'TOO_SIMPLE' } {
  if (!/^[0-9]{4}$/.test(pin)) return { ok: false, reason: 'FORMAT' };
  const digits = pin.split('').map(Number);
  const steps = digits.slice(1).map((d, i) => d - (digits[i] ?? 0));
  const first = steps[0];
  const uniform = steps.every((s) => s === first);
  if (uniform && (first === 0 || first === 1 || first === -1)) {
    return { ok: false, reason: 'TOO_SIMPLE' };
  }
  return { ok: true };
}
