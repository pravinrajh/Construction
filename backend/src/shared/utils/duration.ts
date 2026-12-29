const UNITS = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
} as const;

export function durationToMs(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value);

  if (!match) {
    throw new Error(`Unsupported duration "${value}". Use a value such as 15m or 7d.`);
  }

  const amount = match[1];
  const unit = match[2];

  if (!amount || !unit || !(unit in UNITS)) {
    throw new Error(`Unsupported duration "${value}".`);
  }

  return Number(amount) * UNITS[unit as keyof typeof UNITS];
}
