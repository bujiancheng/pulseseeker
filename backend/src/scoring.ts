import type {
  PoolCategory,
  RadarPool,
  RawGeckoPool,
  RiskLevel,
  SentinelAlert,
  SentinelSignal,
} from './types.js';

function num(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const parsed = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

function stripSolanaPrefix(tokenId?: string): string {
  if (!tokenId) return '';
  return tokenId.replace(/^solana_/, '');
}

function parseSymbols(poolName: string): { base: string; quote: string } {
  const parts = poolName.split('/').map((s) => s.trim());
  return {
    base: parts[0] || 'UNKNOWN',
    quote: (parts[1] || 'SOL').split(' ')[0],
  };
}

export function scorePool(raw: RawGeckoPool, category: PoolCategory): RadarPool {
  const attr = raw.attributes || {};
  const poolAddress = attr.address || stripSolanaPrefix(raw.id);
  const name = attr.name || 'UNKNOWN / SOL';
  const { base, quote } = parseSymbols(name);
  const baseTokenAddress = stripSolanaPrefix(raw.relationships?.base_token?.data?.id);
  const dex = raw.relationships?.dex?.data?.id || 'solana-dex';

  const priceUsd = num(attr.base_token_price_usd);
  const priceChange1h = num(attr.price_change_percentage?.h1);
  const priceChange24h = num(attr.price_change_percentage?.h24);
  const volume24hUsd = num(attr.volume_usd?.h24);
  const liquidityUsd = num(attr.reserve_in_usd);
  const fdvUsd = attr.fdv_usd ? num(attr.fdv_usd) : null;

  const buys1h = attr.transactions?.h1?.buys ?? 0;
  const sells1h = attr.transactions?.h1?.sells ?? 0;
  const buys24h = attr.transactions?.h24?.buys ?? 0;
  const sells24h = attr.transactions?.h24?.sells ?? 0;

  const poolCreatedAt = attr.pool_created_at || null;
  let ageHours: number | null = null;
  if (poolCreatedAt) {
    const createdMs = Date.parse(poolCreatedAt);
    if (!Number.isNaN(createdMs)) {
      ageHours = Math.max(0, (Date.now() - createdMs) / (1000 * 60 * 60));
    }
  }

  let score = 50;
  const signals: SentinelSignal[] = [];

  // 1. Liquidity depth
  if (liquidityUsd >= 250_000) {
    score += 18;
    signals.push({ code: 'DEEP_LIQUIDITY', label: 'Deep Liquidity', severity: 'info' });
  } else if (liquidityUsd >= 50_000) {
    score += 8;
  } else if (liquidityUsd > 0 && liquidityUsd < 15_000) {
    score -= 22;
    signals.push({ code: 'THIN_LIQUIDITY', label: 'Thin Liquidity (<$15k)', severity: 'critical' });
  } else if (liquidityUsd === 0) {
    score -= 25;
  }

  // 2. Volume-to-liquidity turnover (healthy activity vs dead pool)
  const turnover = liquidityUsd > 0 ? volume24hUsd / liquidityUsd : 0;
  if (turnover >= 2 && liquidityUsd >= 25_000) {
    score += 14;
    signals.push({ code: 'VOLUME_SPIKE', label: `Vol/Liq ${turnover.toFixed(1)}x`, severity: 'info' });
  } else if (volume24hUsd >= 100_000) {
    score += 8;
  } else if (volume24hUsd < 5_000) {
    score -= 10;
  }

  // 3. 1h order flow imbalance (buy vs sell pressure)
  const totalTx1h = buys1h + sells1h;
  if (totalTx1h >= 20) {
    const buyRatio = buys1h / totalTx1h;
    if (buyRatio >= 0.65) {
      score += 10;
      signals.push({
        code: 'BUY_PRESSURE',
        label: `Buy Flow ${Math.round(buyRatio * 100)}%`,
        severity: 'info',
      });
    } else if (buyRatio <= 0.35) {
      score -= 12;
      signals.push({
        code: 'SELL_PRESSURE',
        label: `Sell Pressure ${Math.round((1 - buyRatio) * 100)}%`,
        severity: 'warning',
      });
    }
  }

  // 4. Volatility detection
  if (Math.abs(priceChange1h) >= 15 || Math.abs(priceChange24h) >= 45) {
    signals.push({
      code: 'HIGH_VOLATILITY',
      label: `1h ${priceChange1h >= 0 ? '+' : ''}${priceChange1h.toFixed(1)}%`,
      severity: priceChange1h <= -15 ? 'critical' : 'warning',
    });
    if (priceChange1h <= -15) {
      score -= 15;
    } else if (priceChange1h >= 15 && liquidityUsd >= 30_000) {
      score += 6;
    }
  }

  // 5. Pool age
  if (ageHours !== null && ageHours < 24) {
    score -= 8;
    signals.push({
      code: 'FRESH_POOL',
      label: ageHours < 1 ? 'New (<1h)' : `New (${Math.round(ageHours)}h)`,
      severity: 'warning',
    });
  } else if (ageHours !== null && ageHours >= 168) {
    score += 6;
  }

  // 6. FDV / Liquidity stretch (rug / thin-float warning)
  if (fdvUsd && liquidityUsd > 0 && fdvUsd / liquidityUsd > 80) {
    score -= 14;
    signals.push({
      code: 'FDV_LIQ_STRETCH',
      label: 'High FDV/Liq Ratio',
      severity: 'warning',
    });
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  let riskLevel: RiskLevel = 'MEDIUM';
  if (clampedScore >= 68 && liquidityUsd >= 50_000) {
    riskLevel = 'LOW';
  } else if (clampedScore < 42 || liquidityUsd < 15_000) {
    riskLevel = 'HIGH';
  }

  return {
    id: raw.id,
    poolAddress,
    name,
    baseSymbol: base,
    quoteSymbol: quote,
    baseTokenAddress,
    dex,
    category,
    priceUsd,
    priceChange1h,
    priceChange24h,
    volume24hUsd,
    liquidityUsd,
    fdvUsd,
    buys1h,
    sells1h,
    buys24h,
    sells24h,
    poolCreatedAt,
    ageHours: ageHours !== null ? Number(ageHours.toFixed(1)) : null,
    sentinelScore: clampedScore,
    riskLevel,
    signals,
  };
}

export function extractAnomalies(
  pools: RadarPool[],
  options: { minLiquidityUsd?: number; volatilityPct?: number } = {}
): SentinelAlert[] {
  const minLiq = options.minLiquidityUsd ?? 10_000;
  const volThreshold = options.volatilityPct ?? 8;
  const now = new Date().toISOString();
  const alerts: SentinelAlert[] = [];

  for (const pool of pools) {
    if (pool.liquidityUsd < minLiq && pool.riskLevel !== 'HIGH') continue;

    const abs1h = Math.abs(pool.priceChange1h);
    const hasSellDump = pool.signals.some((s) => s.code === 'SELL_PRESSURE');
    const hasThinLiq = pool.signals.some((s) => s.code === 'THIN_LIQUIDITY');
    const hasVolSpike = pool.signals.some((s) => s.code === 'VOLUME_SPIKE');
    const hasBuyFlow = pool.signals.some((s) => s.code === 'BUY_PRESSURE');

    if (pool.priceChange1h <= -volThreshold || (hasSellDump && pool.priceChange1h < -3)) {
      alerts.push({
        id: `dump-${pool.poolAddress}`,
        poolAddress: pool.poolAddress,
        tokenAddress: pool.baseTokenAddress,
        symbol: pool.baseSymbol,
        poolName: pool.name,
        severity: 'critical',
        headline: `${pool.baseSymbol} sharp 1h drawdown (${pool.priceChange1h.toFixed(1)}%)`,
        detail: `1h sells (${pool.sells1h}) vs buys (${pool.buys1h}) with $${Math.round(pool.liquidityUsd).toLocaleString()} liquidity on ${pool.dex}.`,
        priceUsd: pool.priceUsd,
        priceChange1h: pool.priceChange1h,
        liquidityUsd: pool.liquidityUsd,
        volume24hUsd: pool.volume24hUsd,
        sentinelScore: pool.sentinelScore,
        detectedAt: now,
      });
    } else if (pool.priceChange1h >= volThreshold || (hasVolSpike && hasBuyFlow)) {
      alerts.push({
        id: `surge-${pool.poolAddress}`,
        poolAddress: pool.poolAddress,
        tokenAddress: pool.baseTokenAddress,
        symbol: pool.baseSymbol,
        poolName: pool.name,
        severity: abs1h >= 20 ? 'critical' : 'warning',
        headline: `${pool.baseSymbol} momentum breakout (${pool.priceChange1h >= 0 ? '+' : ''}${pool.priceChange1h.toFixed(1)}% 1h)`,
        detail: `24h vol $${Math.round(pool.volume24hUsd).toLocaleString()} across $${Math.round(pool.liquidityUsd).toLocaleString()} liquidity (${pool.buys1h} buys / ${pool.sells1h} sells in 1h).`,
        priceUsd: pool.priceUsd,
        priceChange1h: pool.priceChange1h,
        liquidityUsd: pool.liquidityUsd,
        volume24hUsd: pool.volume24hUsd,
        sentinelScore: pool.sentinelScore,
        detectedAt: now,
      });
    } else if (hasThinLiq && pool.category === 'new') {
      alerts.push({
        id: `risk-${pool.poolAddress}`,
        poolAddress: pool.poolAddress,
        tokenAddress: pool.baseTokenAddress,
        symbol: pool.baseSymbol,
        poolName: pool.name,
        severity: 'warning',
        headline: `${pool.baseSymbol} fresh pool with thin liquidity`,
        detail: `New ${pool.dex} pool has only $${Math.round(pool.liquidityUsd).toLocaleString()} reserve. High slippage / rug risk.`,
        priceUsd: pool.priceUsd,
        priceChange1h: pool.priceChange1h,
        liquidityUsd: pool.liquidityUsd,
        volume24hUsd: pool.volume24hUsd,
        sentinelScore: pool.sentinelScore,
        detectedAt: now,
      });
    }
  }

  return alerts
    .sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
      return Math.abs(b.priceChange1h) - Math.abs(a.priceChange1h);
    })
    .slice(0, 25);
}
