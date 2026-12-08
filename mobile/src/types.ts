export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type PoolCategory = 'trending' | 'new';
export type SolanaCluster = 'mainnet-beta' | 'devnet';

export interface SentinelSignal {
  code: string;
  label: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface RadarPool {
  id: string;
  poolAddress: string;
  name: string;
  baseSymbol: string;
  quoteSymbol: string;
  baseTokenAddress: string;
  dex: string;
  category: PoolCategory;
  priceUsd: number;
  priceChange1h: number;
  priceChange24h: number;
  volume24hUsd: number;
  liquidityUsd: number;
  fdvUsd: number | null;
  buys1h: number;
  sells1h: number;
  buys24h: number;
  sells24h: number;
  poolCreatedAt: string | null;
  ageHours: number | null;
  sentinelScore: number;
  riskLevel: RiskLevel;
  signals: SentinelSignal[];
}

export interface SentinelAlert {
  id: string;
  poolAddress: string;
  tokenAddress: string;
  symbol: string;
  poolName: string;
  severity: 'warning' | 'critical';
  headline: string;
  detail: string;
  priceUsd: number;
  priceChange1h: number;
  liquidityUsd: number;
  volume24hUsd: number;
  sentinelScore: number;
  detectedAt: string;
}

export interface WalletHolding {
  mint: string;
  symbol: string;
  amount: number;
  decimals: number;
  priceUsd: number | null;
  valueUsd: number | null;
  priceChange24h: number | null;
  program: 'native' | 'spl-token' | 'token-2022';
}

export interface PortfolioResponse {
  wallet: string;
  cluster: SolanaCluster;
  solBalance: number;
  solPriceUsd: number | null;
  totalValueUsd: number;
  hasSeekerGenesisToken: boolean;
  sgtMint: string | null;
  holdings: WalletHolding[];
  attribution: string;
  fetchedAt: string;
}
