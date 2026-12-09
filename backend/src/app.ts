import cors from 'cors';
import express from 'express';
import {
  getCoinGeckoMode,
  getSolanaPoolOhlcv,
  getSolanaRadarPools,
  getSolanaTokenDetail,
  searchSolanaPools,
} from './coingecko.js';
import { buildJupiterSwapTx, getJupiterQuote } from './jupiter.js';
import { extractAnomalies } from './scoring.js';
import { buildSentinelMemoTransaction, getWalletPortfolio } from './solana.js';
import type { PoolCategory, SolanaCluster } from './types.js';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.use((_req, res, next) => {
    res.setHeader('X-Powered-By', 'PulseSeeker');
    res.setHeader('X-Data-Provider', 'CoinGecko API');
    next();
  });

  app.get('/api/health', (_req, res) => {
    const cg = getCoinGeckoMode();
    res.json({
      ok: true,
      service: 'pulseseeker-backend',
      coingeckoTier: cg.tier,
      attribution: 'Powered by CoinGecko API',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/radar/pools', async (req, res) => {
    try {
      const rawCat = String(req.query.category || 'all').toLowerCase();
      const category: PoolCategory | 'all' =
        rawCat === 'trending' || rawCat === 'new' ? rawCat : 'all';
      const minScore = Number(req.query.minScore || 0);
      const risk = String(req.query.risk || '').toUpperCase();

      let pools = await getSolanaRadarPools(category);
      if (Number.isFinite(minScore) && minScore > 0) {
        pools = pools.filter((p) => p.sentinelScore >= minScore);
      }
      if (risk === 'LOW' || risk === 'MEDIUM' || risk === 'HIGH') {
        pools = pools.filter((p) => p.riskLevel === risk);
      }

      res.json({
        count: pools.length,
        category,
        attribution: 'Powered by CoinGecko API',
        fetchedAt: new Date().toISOString(),
        pools,
      });
    } catch (err) {
      res.status(502).json({
        error: 'Failed to fetch Solana radar pools from CoinGecko API',
        detail: (err as Error).message,
      });
    }
  });

  app.get('/api/radar/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q || q.length < 2) {
        res.status(400).json({ error: 'Query parameter q (min 2 chars) is required' });
        return;
      }
      const pools = await searchSolanaPools(q);
      res.json({
        query: q,
        count: pools.length,
        pools,
        attribution: 'Powered by CoinGecko API',
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(502).json({
        error: 'Failed to search Solana pools via CoinGecko API',
        detail: (err as Error).message,
      });
    }
  });

  app.get('/api/radar/anomalies', async (req, res) => {
    try {
      const minLiquidityUsd = Number(req.query.minLiquidityUsd || 10_000);
      const volatilityPct = Number(req.query.volatilityPct || 8);
      const pools = await getSolanaRadarPools('all');
      const alerts = extractAnomalies(pools, { minLiquidityUsd, volatilityPct });

      res.json({
        count: alerts.length,
        thresholds: { minLiquidityUsd, volatilityPct },
        attribution: 'Powered by CoinGecko API',
        fetchedAt: new Date().toISOString(),
        alerts,
      });
    } catch (err) {
      res.status(502).json({
        error: 'Failed to compute Sentinel anomalies',
        detail: (err as Error).message,
      });
    }
  });

  app.get('/api/token/:address', async (req, res) => {
    try {
      const address = req.params.address.trim();
      if (!address || address.length < 32) {
        res.status(400).json({ error: 'Invalid Solana token address' });
        return;
      }
      const detail = await getSolanaTokenDetail(address);
      res.json({
        ...detail,
        attribution: 'Powered by CoinGecko API',
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(502).json({
        error: 'Failed to inspect token via CoinGecko API',
        detail: (err as Error).message,
      });
    }
  });

  app.get('/api/portfolio/:wallet', async (req, res) => {
    try {
      const wallet = req.params.wallet.trim();
      const clusterParam = String(req.query.cluster || 'mainnet-beta').toLowerCase();
      const cluster: SolanaCluster = clusterParam === 'devnet' ? 'devnet' : 'mainnet-beta';
      const portfolio = await getWalletPortfolio(wallet, cluster);
      res.json(portfolio);
    } catch (err) {
      res.status(400).json({
        error: 'Failed to load Solana wallet portfolio',
        detail: (err as Error).message,
      });
    }
  });

  app.post('/api/alerts/build-memo-tx', async (req, res) => {
    try {
      const { walletAddress, cluster, symbol, poolAddress, sentinelScore, action } = req.body || {};
      if (!walletAddress || typeof walletAddress !== 'string') {
        res.status(400).json({ error: 'walletAddress is required' });
        return;
      }
      const safeCluster: SolanaCluster = cluster === 'mainnet-beta' ? 'mainnet-beta' : 'devnet';
      const safeAction = action === 'ACK_ALERT' ? 'ACK_ALERT' : 'WATCH';
      const txPayload = await buildSentinelMemoTransaction({
        walletAddress: walletAddress.trim(),
        cluster: safeCluster,
        symbol: String(symbol || 'SOL').slice(0, 16),
        poolAddress: String(poolAddress || 'unknown').slice(0, 64),
        sentinelScore: Number(sentinelScore || 50),
        action: safeAction,
      });
      res.json(txPayload);
    } catch (err) {
      res.status(400).json({
        error: 'Failed to build Solana Sentinel Memo transaction',
        detail: (err as Error).message,
      });
    }
  });

  app.get('/api/pool/:poolAddress/ohlcv', async (req, res) => {
    try {
      const poolAddress = req.params.poolAddress.trim();
      if (!poolAddress || poolAddress.length < 32) {
        res.status(400).json({ error: 'Invalid Solana pool address' });
        return;
      }
      const tf = String(req.query.timeframe || 'hour') === 'minute' ? 'minute' : 'hour';
      const limit = Number(req.query.limit || 24);
      const candles = await getSolanaPoolOhlcv(poolAddress, tf, limit);
      res.json({
        poolAddress,
        timeframe: tf,
        count: candles.length,
        candles,
        attribution: 'Powered by CoinGecko API',
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(502).json({
        error: 'Failed to fetch pool OHLCV from CoinGecko API',
        detail: (err as Error).message,
      });
    }
  });

  app.get('/api/swap/quote', async (req, res) => {
    try {
      const WSOL = 'So11111111111111111111111111111111111111112';
      const inputMint = String(req.query.inputMint || WSOL).trim();
      const outputMint = String(req.query.outputMint || '').trim();
      const amountSol = Number(req.query.amountSol || 0.05);
      const slippageBps = Number(req.query.slippageBps || 100);
      if (!outputMint || outputMint.length < 32) {
        res.status(400).json({ error: 'outputMint is required' });
        return;
      }
      const amountLamports = Math.max(100_000, Math.round(amountSol * 1_000_000_000));
      const quote = await getJupiterQuote({
        inputMint,
        outputMint,
        amountLamports,
        slippageBps,
      });
      res.json({
        ...quote,
        amountSol,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(502).json({
        error: 'Failed to fetch Jupiter swap quote',
        detail: (err as Error).message,
      });
    }
  });

  app.post('/api/swap/build-tx', async (req, res) => {
    try {
      const { quoteResponse, userPublicKey } = req.body || {};
      if (!quoteResponse || !userPublicKey || typeof userPublicKey !== 'string') {
        res.status(400).json({ error: 'quoteResponse and userPublicKey are required' });
        return;
      }
      const tx = await buildJupiterSwapTx({
        quoteResponse,
        userPublicKey: userPublicKey.trim(),
      });
      res.json(tx);
    } catch (err) {
      res.status(502).json({
        error: 'Failed to build Jupiter swap transaction',
        detail: (err as Error).message,
      });
    }
  });

  return app;
}
