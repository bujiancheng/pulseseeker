import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import { getSolUsdPrice, getSolanaTokenPrices } from './coingecko.js';
import type { PortfolioResponse, SolanaCluster, WalletHolding } from './types.js';

const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

// Official Solana Mobile Seeker Genesis Token (SGT) constants
const SGT_MINT_AUTHORITY = 'GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4';
const SGT_GROUP_ADDRESS = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te';

const KNOWN_SYMBOLS: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
  So11111111111111111111111111111111111111112: 'wSOL',
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: 'JUP',
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: 'BONK',
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: 'WIF',
  SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: 'SKR',
};

export function getConnection(cluster: SolanaCluster): Connection {
  const endpoint =
    cluster === 'devnet'
      ? process.env.SOLANA_DEVNET_RPC || 'https://api.devnet.solana.com'
      : process.env.SOLANA_MAINNET_RPC || 'https://api.mainnet-beta.solana.com';
  return new Connection(endpoint, 'confirmed');
}

export async function getWalletPortfolio(
  walletAddress: string,
  cluster: SolanaCluster = 'mainnet-beta'
): Promise<PortfolioResponse> {
  const pubkey = new PublicKey(walletAddress);
  const connection = getConnection(cluster);

  const [lamports, splAccounts, token2022Accounts, solPriceInfo] = await Promise.all([
    connection.getBalance(pubkey),
    connection.getParsedTokenAccountsByOwner(pubkey, { programId: TOKEN_PROGRAM_ID }),
    connection.getParsedTokenAccountsByOwner(pubkey, { programId: TOKEN_2022_PROGRAM_ID }),
    getSolUsdPrice().catch(() => ({ priceUsd: 0, change24h: null })),
  ]);

  const solBalance = lamports / LAMPORTS_PER_SOL;
  const rawTokens: Array<{
    mint: string;
    amount: number;
    decimals: number;
    program: 'spl-token' | 'token-2022';
  }> = [];

  let hasSeekerGenesisToken = false;
  let sgtMint: string | null = null;

  const parseAccountList = (
    list: typeof splAccounts.value,
    program: 'spl-token' | 'token-2022'
  ) => {
    for (const item of list) {
      const info = item.account.data.parsed?.info;
      if (!info) continue;
      const mint = String(info.mint || '');
      const uiAmount = Number(info.tokenAmount?.uiAmount || 0);
      const decimals = Number(info.tokenAmount?.decimals || 0);
      if (uiAmount <= 0 || !mint) continue;

      rawTokens.push({ mint, amount: uiAmount, decimals, program });
    }
  };

  parseAccountList(splAccounts.value, 'spl-token');
  parseAccountList(token2022Accounts.value, 'token-2022');

  // Check Token-2022 NFTs (amount === 1, decimals === 0) for official Seeker Genesis Token
  const nftCandidates = rawTokens
    .filter((t) => t.program === 'token-2022' && t.decimals === 0 && t.amount === 1)
    .slice(0, 10);

  if (nftCandidates.length > 0 && cluster === 'mainnet-beta') {
    const mintInfos = await connection
      .getMultipleParsedAccounts(nftCandidates.map((c) => new PublicKey(c.mint)))
      .catch(() => null);

    if (mintInfos?.value) {
      mintInfos.value.forEach((acc, idx) => {
        if (!acc || !('parsed' in acc.data)) return;
        const parsedInfo = (acc.data as { parsed?: { info?: Record<string, unknown> } }).parsed?.info;
        if (!parsedInfo) return;
        const mintAuthority = String(parsedInfo.mintAuthority || '');
        const rawJson = JSON.stringify(parsedInfo);
        if (mintAuthority === SGT_MINT_AUTHORITY || rawJson.includes(SGT_GROUP_ADDRESS)) {
          hasSeekerGenesisToken = true;
          sgtMint = nftCandidates[idx].mint;
        }
      });
    }
  }

  // Enrich fungible SPL tokens with CoinGecko prices
  const fungibleMints = rawTokens.filter((t) => t.decimals > 0).map((t) => t.mint);
  const priceMap =
    fungibleMints.length > 0
      ? await getSolanaTokenPrices(fungibleMints).catch(() => ({} as Record<string, { priceUsd: number; change24h: number | null }>))
      : {};

  const holdings: WalletHolding[] = [
    {
      mint: 'So11111111111111111111111111111111111111112',
      symbol: 'SOL',
      amount: Number(solBalance.toFixed(4)),
      decimals: 9,
      priceUsd: solPriceInfo.priceUsd || null,
      valueUsd: solPriceInfo.priceUsd ? Number((solBalance * solPriceInfo.priceUsd).toFixed(2)) : null,
      priceChange24h: solPriceInfo.change24h,
      program: 'native',
    },
  ];

  for (const t of rawTokens) {
    if (t.decimals === 0 && t.amount === 1) continue; // skip NFTs in fungible list
    const priceInfo = priceMap[t.mint];
    const priceUsd = priceInfo?.priceUsd ?? null;
    const valueUsd = priceUsd !== null ? Number((t.amount * priceUsd).toFixed(2)) : null;

    holdings.push({
      mint: t.mint,
      symbol: KNOWN_SYMBOLS[t.mint] || `${t.mint.slice(0, 4)}…${t.mint.slice(-3)}`,
      amount: Number(t.amount.toFixed(4)),
      decimals: t.decimals,
      priceUsd,
      valueUsd,
      priceChange24h: priceInfo?.change24h ?? null,
      program: t.program,
    });
  }

  holdings.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  const totalValueUsd = Number(
    holdings.reduce((acc, h) => acc + (h.valueUsd ?? 0), 0).toFixed(2)
  );

  return {
    wallet: walletAddress,
    cluster,
    solBalance: Number(solBalance.toFixed(4)),
    solPriceUsd: solPriceInfo.priceUsd || null,
    totalValueUsd,
    hasSeekerGenesisToken,
    sgtMint,
    holdings,
    attribution: 'Powered by CoinGecko API',
    fetchedAt: new Date().toISOString(),
  };
}

export async function buildSentinelMemoTransaction(params: {
  walletAddress: string;
  cluster: SolanaCluster;
  symbol: string;
  poolAddress: string;
  sentinelScore: number;
  action: 'WATCH' | 'ACK_ALERT';
}): Promise<{
  serializedTransactionBase64: string;
  memoText: string;
  blockhash: string;
  lastValidBlockHeight: number;
  cluster: SolanaCluster;
}> {
  const payer = new PublicKey(params.walletAddress);
  const connection = getConnection(params.cluster);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');

  const memoText = `PulseSeeker|${params.action}|${params.symbol}|score=${params.sentinelScore}|pool=${params.poolAddress.slice(0, 12)}|ts=${Math.floor(Date.now() / 1000)}`;

  const memoIx = new TransactionInstruction({
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    programId: MEMO_PROGRAM_ID,
    data: Buffer.from(memoText, 'utf-8'),
  });

  const tx = new Transaction({
    feePayer: payer,
    blockhash,
    lastValidBlockHeight,
  }).add(memoIx);

  const serialized = tx.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  return {
    serializedTransactionBase64: serialized.toString('base64'),
    memoText,
    blockhash,
    lastValidBlockHeight,
    cluster: params.cluster,
  };
}
