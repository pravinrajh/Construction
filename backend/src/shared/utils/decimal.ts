/**
 * Exact decimal arithmetic for money and quantities. Values travel as strings
 * ("1234.50") and are computed as scaled BigInts, so no float rounding leaks in.
 */

function toScaled(value: string, scale: number): bigint {
  const trimmed = value.trim();
  const negative = trimmed.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? trimmed.slice(1) : trimmed).split('.');
  const digits = `${whole}${fraction.padEnd(scale, '0').slice(0, scale)}`;
  const scaled = BigInt(digits || '0');
  return negative ? -scaled : scaled;
}

function fromScaled(value: bigint, scale: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  return `${negative ? '-' : ''}${whole}${scale > 0 ? `.${fraction}` : ''}`;
}

/** Divides and rounds half away from zero. */
function divideRounded(numerator: bigint, divisor: bigint): bigint {
  const quotient = numerator / divisor;
  const remainder = numerator % divisor;
  const twice = (remainder < 0n ? -remainder : remainder) * 2n;
  if (twice >= divisor) {
    return quotient + (numerator < 0n ? -1n : 1n);
  }
  return quotient;
}

/** quantity (3 dp) x rate (2 dp) rounded to 2 dp. */
export function lineAmount(quantity: string, rate: string): string {
  const product = toScaled(quantity, 3) * toScaled(rate, 2);
  return fromScaled(divideRounded(product, 1000n), 2);
}

export function sumMoney(values: readonly string[]): string {
  return fromScaled(
    values.reduce((total, value) => total + toScaled(value, 2), 0n),
    2,
  );
}

/** amount (2 dp) x percent (2 dp) / 100 rounded to 2 dp. */
export function percentOf(amount: string, percent: string): string {
  return fromScaled(divideRounded(toScaled(amount, 2) * toScaled(percent, 2), 10000n), 2);
}

export function subtractMoney(left: string, right: string): string {
  return fromScaled(toScaled(left, 2) - toScaled(right, 2), 2);
}

export function normalizeQuantity(value: string): string {
  return fromScaled(toScaled(value, 3), 3);
}

export function normalizeMoney(value: string): string {
  return fromScaled(toScaled(value, 2), 2);
}

/** estimated value x probability% for weighted pipeline. */
export function weighted(amount: string, probability: number): string {
  return percentOf(amount, String(probability));
}

export function sumQuantity(values: readonly string[]): string {
  return fromScaled(
    values.reduce((total, value) => total + toScaled(value, 3), 0n),
    3,
  );
}

export function subtractQuantity(left: string, right: string): string {
  return fromScaled(toScaled(left, 3) - toScaled(right, 3), 3);
}

export function compareQuantity(left: string, right: string): number {
  const difference = toScaled(left, 3) - toScaled(right, 3);
  return difference === 0n ? 0 : difference > 0n ? 1 : -1;
}

/** quantity (3 dp) x percent (2 dp) / 100 rounded to 3 dp. */
export function quantityPercentOf(quantity: string, percent: string): string {
  return fromScaled(divideRounded(toScaled(quantity, 3) * toScaled(percent, 2), 10000n), 3);
}

export function compareMoney(left: string, right: string): number {
  const difference = toScaled(left, 2) - toScaled(right, 2);
  return difference === 0n ? 0 : difference > 0n ? 1 : -1;
}

/** amount (2 dp) x part / whole (both 2 dp) rounded to 2 dp. */
export function prorate(amount: string, part: string, whole: string): string {
  const divisor = toScaled(whole, 2);
  return divisor === 0n ? '0.00' : fromScaled(divideRounded(toScaled(amount, 2) * toScaled(part, 2), divisor), 2);
}
