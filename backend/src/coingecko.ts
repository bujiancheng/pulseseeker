import { scorePool } from './scoring.js';
import type { PoolCategory, RadarPool, RawGeckoPool } from './types.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCacheTtlMs(): number {
  const sec = Number(process.env.CACHE_TTL_SECONDS || 45);
  return (Number.isFinite(sec) && sec > 0 ? sec : 45) * 1000;
}

function readCache<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}

function writeCache<T>(key: string, value: T, ttlMs = getCacheTtlMs()): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function getCoinGeckoMode(): { tier: 'analyst-pro' | 'demo' | 'public-fallback'; hasKey: boolean } {
  const key = process.env.COINGECKO_API_KEY?.trim();
  const tierEnv = (process.env.COINGECKO_API_TIER || 'pro').toLowerCase();
  if (!key) return { tier: 'public-fallback', hasKey: false };
  return tierEnv === 'demo' ? { tier: 'demo', hasKey: true } : { tier: 'analyst-pro', hasKey: true };
}

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      ...headers,
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`CoinGecko HTTP ${res.status} for ${url}: ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

async function fetchOnchainEndpoint<T>(onchainPath: string): Promise<T> {
  const key = process.env.COINGECKO_API_KEY?.trim();
  const mode = getCoinGeckoMode();

  if (key && mode.tier === 'analyst-pro') {
    try {
      return await fetchJson<T>(`https://pro-api.coingecko.com/api/v3/onchain${onchainPath}`, {
        'x-cg-pro-api-key': key,
      });
    } catch (err) {
      console.warn('[CoinGecko Pro] Falling back to public GeckoTerminal API:', (err as Error).message);
    }
  } else if (key && mode.tier === 'demo') {
    try {
      return await fetchJson<T>(`https://api.coingecko.com/api/v3/onchain${onchainPath}`, {
        'x-cg-demo-api-key': key,
      });
    } catch (err) {
      console.warn('[CoinGecko Demo] Falling back to public GeckoTerminal API:', (err as Error).message);
    }
  }

  return fetchJson<T>(`https://api.geckoterminal.com/api/v2${onchainPath}`);
}

export async function getSolanaRadarPools(category: PoolCategory | 'all' = 'all'): Promise<RadarPool[]> {
  const cacheKey = `radar:${category}`;
  const cached = readCache<RadarPool[]>(cacheKey);
  if (cached) return cached;

  const tasks: Array<Promise<RadarPool[]>> = [];

  if (category === 'all' || category === 'trending') {
    tasks.push(
      fetchOnchainEndpoint<{ data?: RawGeckoPool[] }>('/networks/solana/trending_pools?page=1').then((res) =>
        (res.data || []).map((p) => scorePool(p, 'trending'))
      )
    );
  }

  if (category === 'all' || category === 'new') {
    tasks.push(
      fetchOnchainEndpoint<{ data?: RawGeckoPool[] }>('/networks/solana/new_pools?page=1').then((res) =>
        (res.data || []).map((p) => scorePool(p, 'new'))
      )
    );
  }

  const results = await Promise.all(tasks);
  const seen = new Set<string>();
  const merged: RadarPool[] = [];

  for (const list of results) {
    for (const pool of list) {
      if (seen.has(pool.poolAddress)) continue;
      seen.add(pool.poolAddress);
      merged.push(pool);
    }
  }

  writeCache(cacheKey, merged);
  return merged;
}

export async function getSolanaTokenDetail(tokenAddress: string): Promise<{
  address: string;
  name: string;
  symbol: string;
  priceUsd: number;
  fdvUsd: number | null;
  volume24hUsd: number;
  topPools: RadarPool[];
}> {
  const cacheKey = `token:${tokenAddress}`;
  const cached = readCache<{
    address: string;
    name: string;
    symbol: string;
    priceUsd: number;
    fdvUsd: number | null;
    volume24hUsd: number;
    topPools: RadarPool[];
  }>(cacheKey);
  if (cached) return cached;

  const [tokenRes, poolsRes] = await Promise.all([
    fetchOnchainEndpoint<{
      data?: {
        attributes?: {
          address?: string;
          name?: string;
          symbol?: string;
          price_usd?: string | null;
          fdv_usd?: string | null;
          volume_usd?: { h24?: string | null };
        };
      };
    }>(`/networks/solana/tokens/${encodeURIComponent(tokenAddress)}`),
    fetchOnchainEndpoint<{ data?: RawGeckoPool[] }>(
      `/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/pools?page=1`
    ).catch(() => ({ data: [] as RawGeckoPool[] })),
  ]);

  const attr = tokenRes.data?.attributes || {};
  const result = {
    address: attr.address || tokenAddress,
    name: attr.name || 'Unknown Token',
    symbol: attr.symbol || 'UNKNOWN',
    priceUsd: Number(attr.price_usd || 0) || 0,
    fdvUsd: attr.fdv_usd ? Number(attr.fdv_usd) : null,
    volume24hUsd: Number(attr.volume_usd?.h24 || 0) || 0,
    topPools: (poolsRes.data || []).slice(0, 5).map((p) => scorePool(p, 'trending')),
  };

  writeCache(cacheKey, result, 60_000);
  return result;
}

export async function getSolanaTokenPrices(
  mintAddresses: string[]
): Promise<Record<string, { priceUsd: number; change24h: number | null }>> {
  const unique = Array.from(new Set(mintAddresses.filter(Boolean))).slice(0, 30);
  if (unique.length === 0) return {};

  const cacheKey = `prices:${unique.slice().sort().join(',')}`;
  const cached = readCache<Record<string, { priceUsd: number; change24h: number | null }>>(cacheKey);
  if (cached) return cached;

  const joined = unique.join(',');
  const res = await fetchOnchainEndpoint<{
    data?: {
      attributes?: {
        token_prices?: Record<string, string | null>;
        h24_price_change_percentage?: Record<string, string | null>;
      };
    };
  }>(`/simple/networks/solana/token_price/${encodeURIComponent(joined)}?include_24hr_price_change=true`);

  const prices = res.data?.attributes?.token_prices || {};
  const changes = res.data?.attributes?.h24_price_change_percentage || {};
  const out: Record<string, { priceUsd: number; change24h: number | null }> = {};

  for (const mint of unique) {
    const p = Number(prices[mint]);
    if (Number.isFinite(p) && p > 0) {
      const ch = changes[mint] !== undefined && changes[mint] !== null ? Number(changes[mint]) : null;
      out[mint] = {
        priceUsd: p,
        change24h: ch !== null && Number.isFinite(ch) ? ch : null,
      };
    }
  }

  writeCache(cacheKey, out, 30_000);
  return out;
}

export async function getSolUsdPrice(): Promise<{ priceUsd: number; change24h: number | null }> {
  const WSOL_MINT = 'So11111111111111111111111111111111111111112';
  const prices = await getSolanaTokenPrices([WSOL_MINT]);
  if (prices[WSOL_MINT]) return prices[WSOL_MINT];
  return { priceUsd: 0, change24h: null };
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export async function getSolanaPoolOhlcv(
  poolAddress: string,
  timeframe: 'minute' | 'hour' = 'hour',
  limit = 24
): Promise<OhlcvCandle[]> {
  const safeLimit = Math.max(6, Math.min(48, Math.floor(limit)));
  const cacheKey = `ohlcv:${poolAddress}:${timeframe}:${safeLimit}`;
  const cached = readCache<OhlcvCandle[]>(cacheKey);
  if (cached) return cached;

  const res = await fetchOnchainEndpoint<{
    data?: {
      attributes?: {
        ohlcv_list?: Array<[number, number, number, number, number, number]>;
      };
    };
  }>(
    `/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${timeframe}?aggregate=1&limit=${safeLimit}`
  );

  const list = res.data?.attributes?.ohlcv_list || [];
  const candles: OhlcvCandle[] = list
    .map(([ts, o, h, l, c, v]) => ({
      timestamp: Number(ts),
      open: Number(o),
      high: Number(h),
      low: Number(l),
      close: Number(c),
      volume: Number(v),
    }))
    .filter((c) => Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp);

  writeCache(cacheKey, candles, 60_000);
  return candles;
}

export async function searchSolanaPools(query: string): Promise<RadarPool[]> {
  const q = query.trim();
  if (!q) return [];
  const cacheKey = `search:${q.toLowerCase()}`;
  const cached = readCache<RadarPool[]>(cacheKey);
  if (cached) return cached;

  const res = await fetchOnchainEndpoint<{ data?: RawGeckoPool[] }>(
    `/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`
  );
  const pools = (res.data || []).slice(0, 15).map((p) => scorePool(p, 'trending'));
  writeCache(cacheKey, pools, 45_000);
  return pools;
}
