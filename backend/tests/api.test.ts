import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { extractAnomalies, scorePool } from '../src/scoring.js';
import type { RawGeckoPool } from '../src/types.js';

test('scorePool assigns high score and LOW risk to deep, healthy trending pool', () => {
  const raw: RawGeckoPool = {
    id: 'solana_poolHealthy123',
    attributes: {
      address: 'poolHealthy123',
      name: 'JUP / SOL',
      base_token_price_usd: '1.12',
      fdv_usd: '5000000',
      reserve_in_usd: '450000',
      pool_created_at: new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString(),
      price_change_percentage: { h1: '4.5', h24: '12.3' },
      volume_usd: { h24: '1200000' },
      transactions: { h1: { buys: 85, sells: 30 }, h24: { buys: 900, sells: 500 } },
    },
    relationships: {
      dex: { data: { id: 'raydium' } },
      base_token: { data: { id: 'solana_JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' } },
    },
  };

  const scored = scorePool(raw, 'trending');
  assert.equal(scored.baseSymbol, 'JUP');
  assert.equal(scored.riskLevel, 'LOW');
  assert.ok(scored.sentinelScore >= 75, `expected >= 75, got ${scored.sentinelScore}`);
  assert.ok(scored.signals.some((s) => s.code === 'DEEP_LIQUIDITY'));
  assert.ok(scored.signals.some((s) => s.code === 'BUY_PRESSURE'));
});

test('scorePool flags thin-liquidity dumping fresh pool as HIGH risk and extracts critical anomaly', () => {
  const raw: RawGeckoPool = {
    id: 'solana_poolRisky999',
    attributes: {
      address: 'poolRisky999',
      name: 'RUGX / SOL',
      base_token_price_usd: '0.00042',
      fdv_usd: '2500000',
      reserve_in_usd: '8500',
      pool_created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      price_change_percentage: { h1: '-28.4', h24: '-41.0' },
      volume_usd: { h24: '45000' },
      transactions: { h1: { buys: 10, sells: 55 }, h24: { buys: 120, sells: 210 } },
    },
    relationships: {
      dex: { data: { id: 'pumpswap' } },
      base_token: { data: { id: 'solana_RugTokenMint1111111111111111111111111111' } },
    },
  };

  const scored = scorePool(raw, 'new');
  assert.equal(scored.riskLevel, 'HIGH');
  assert.ok(scored.sentinelScore < 40, `expected < 40, got ${scored.sentinelScore}`);
  const alerts = extractAnomalies([scored], { minLiquidityUsd: 5000, volatilityPct: 10 });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].severity, 'critical');
  assert.match(alerts[0].headline, /RUGX/);
});

test('live HTTP smoke test: /api/health and /api/radar/pools return live CoinGecko Solana data', async () => {
  const app = createApp();
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; attribution: string };
    assert.equal(health.ok, true);
    assert.equal(health.attribution, 'Powered by CoinGecko API');

    const radarRes = await fetch(`${base}/api/radar/pools?category=trending`);
    assert.equal(radarRes.status, 200);
    const radar = (await radarRes.json()) as { count: number; pools: Array<{ poolAddress: string; sentinelScore: number }> };
    assert.ok(radar.count > 0, 'Expected live trending Solana pools from CoinGecko/GeckoTerminal');
    assert.ok(radar.pools[0].poolAddress.length > 10);
    assert.ok(radar.pools[0].sentinelScore >= 0 && radar.pools[0].sentinelScore <= 100);
  } finally {
    server.close();
  }
});
