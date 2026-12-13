const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** 1000 -> "$10.00". Prices stay in integer cents everywhere else. */
export function formatCents(cents: number): string {
  return usd.format(cents / 100);
}
