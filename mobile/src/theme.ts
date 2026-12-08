export const COLORS = {
  bg: '#070B12',
  surface: '#101726',
  surfaceAlt: '#162033',
  border: '#1F2D45',
  text: '#F3F7FF',
  textMuted: '#8DA0BE',
  solanaGreen: '#14F195',
  solanaPurple: '#9945FF',
  warning: '#F59E0B',
  danger: '#EF4444',
  info: '#38BDF8',
};

export function formatUsd(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  if (val >= 1) return `$${val.toFixed(2)}`;
  if (val >= 0.0001) return `$${val.toFixed(5)}`;
  if (val > 0) return `$${val.toExponential(2)}`;
  return '$0.00';
}

export function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '0.0%';
  const sign = val >= 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}

export function shortenAddress(addr: string, chars = 4): string {
  if (!addr || addr.length <= chars * 2 + 2) return addr;
  return `${addr.slice(0, chars)}…${addr.slice(-chars)}`;
}
