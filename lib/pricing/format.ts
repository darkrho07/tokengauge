export function formatCurrency(value: number, options?: { exact?: boolean }): string {
  const abs = Math.abs(value);
  const maxDigits = options?.exact ? 2 : abs >= 1000 ? 0 : abs >= 10 ? 2 : abs >= 1 ? 2 : 4;
  const minDigits = options?.exact ? 2 : abs >= 1000 ? 0 : 2;
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: minDigits,
    maximumFractionDigits: Math.max(minDigits, maxDigits),
  }).format(abs);
  return value < 0 ? `-${formatted}` : formatted;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

export function formatPerMillion(price: number | null): string {
  if (price === null) return 'Unavailable';
  if (price < 0.01) return `$${price.toFixed(4)}/1M`;
  if (price < 1) return `$${price.toFixed(3).replace(/0$/, '')}/1M`;
  return `$${price.toFixed(2)}/1M`;
}
