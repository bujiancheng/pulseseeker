import type {
  PoolCategory,
  PortfolioResponse,
  RadarPool,
  SentinelAlert,
  SolanaCluster,
} from './types';

export const DEFAULT_API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, '') || 'https://pulseseeker-api.vercel.app';

async function apiGet<T>(baseUrl: string, path: string): Promise<T> {
  const url = `${baseUrl.replace(/\/$/, '')}${path}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${text.slice(0, 140)}`);
  }
  return (await res.json()) as T;
}

async function apiPost<T>(baseUrl: string, path: string, body: unknown): Promise<T> {
  const url = `${baseUrl.replace(/\/$/, '')}${path}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${text.slice(0, 140)}`);
  }
  return (await res.json()) as T;
}

export async function fetchHealth(baseUrl: string) {
  return apiGet<{ ok: boolean; coingeckoTier: string; attribution: string }>(
    baseUrl,
    '/api/health'
  );
}

export async function fetchRadarPools(
  baseUrl: string,
  category: PoolCategory | 'all' = 'all'
): Promise<{ pools: RadarPool[]; attribution: string; fetchedAt: string }> {
  return apiGet(baseUrl, `/api/radar/pools?category=${encodeURIComponent(category)}`);
}

export async function fetchAnomalies(
  baseUrl: string,
  minLiquidityUsd: number,
  volatilityPct: number
): Promise<{ alerts: SentinelAlert[]; attribution: string; fetchedAt: string }> {
  return apiGet(
    baseUrl,
    `/api/radar/anomalies?minLiquidityUsd=${minLiquidityUsd}&volatilityPct=${volatilityPct}`
  );
}

export async function fetchPortfolio(
  baseUrl: string,
  wallet: string,
  cluster: SolanaCluster
): Promise<PortfolioResponse> {
  return apiGet(
    baseUrl,
    `/api/portfolio/${encodeURIComponent(wallet)}?cluster=${encodeURIComponent(cluster)}`
  );
}

export async function requestSentinelMemoTx(
  baseUrl: string,
  payload: {
    walletAddress: string;
    cluster: SolanaCluster;
    symbol: string;
    poolAddress: string;
    sentinelScore: number;
    action: 'WATCH' | 'ACK_ALERT';
  }
): Promise<{
  serializedTransactionBase64: string;
  memoText: string;
  cluster: SolanaCluster;
}> {
  return apiPost(baseUrl, '/api/alerts/build-memo-tx', payload);
}
