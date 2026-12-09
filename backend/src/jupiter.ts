export interface JupiterQuoteSummary {
  inputMint: string;
  outputMint: string;
  inAmountLamports: string;
  outAmountRaw: string;
  priceImpactPct: number;
  slippageBps: number;
  routeLabels: string[];
  rawQuote: Record<string, unknown>;
}

const JUPITER_BASES = [
  'https://lite-api.jup.ag/swap/v1',
  'https://quote-api.jup.ag/v6',
];

export async function getJupiterQuote(params: {
  inputMint: string;
  outputMint: string;
  amountLamports: number;
  slippageBps?: number;
}): Promise<JupiterQuoteSummary> {
  const slippageBps = params.slippageBps ?? 100; // 1% default for long-tail tokens
  const qs = new URLSearchParams({
    inputMint: params.inputMint,
    outputMint: params.outputMint,
    amount: String(Math.floor(params.amountLamports)),
    slippageBps: String(slippageBps),
  });

  let lastErr: Error | null = null;
  for (const base of JUPITER_BASES) {
    try {
      const res = await fetch(`${base}/quote?${qs.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`Jupiter HTTP ${res.status}: ${txt.slice(0, 140)}`);
      }
      const data = (await res.json()) as {
        inputMint: string;
        outputMint: string;
        inAmount: string;
        outAmount: string;
        priceImpactPct?: string;
        slippageBps?: number;
        routePlan?: Array<{ swapInfo?: { label?: string } }>;
      };

      const labels = Array.from(
        new Set(
          (data.routePlan || [])
            .map((r) => r.swapInfo?.label)
            .filter((x): x is string => Boolean(x))
        )
      );

      return {
        inputMint: data.inputMint,
        outputMint: data.outputMint,
        inAmountLamports: data.inAmount,
        outAmountRaw: data.outAmount,
        priceImpactPct: Number(data.priceImpactPct || 0) || 0,
        slippageBps: data.slippageBps ?? slippageBps,
        routeLabels: labels.length > 0 ? labels : ['Jupiter Aggregator'],
        rawQuote: data as unknown as Record<string, unknown>,
      };
    } catch (err) {
      lastErr = err as Error;
    }
  }

  throw lastErr || new Error('Failed to fetch Jupiter swap quote');
}

export async function buildJupiterSwapTx(params: {
  quoteResponse: Record<string, unknown>;
  userPublicKey: string;
}): Promise<{ swapTransactionBase64: string; lastValidBlockHeight?: number }> {
  let lastErr: Error | null = null;
  for (const base of JUPITER_BASES) {
    try {
      const res = await fetch(`${base}/swap`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          quoteResponse: params.quoteResponse,
          userPublicKey: params.userPublicKey,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`Jupiter swap HTTP ${res.status}: ${txt.slice(0, 140)}`);
      }
      const data = (await res.json()) as {
        swapTransaction?: string;
        lastValidBlockHeight?: number;
      };
      if (!data.swapTransaction) {
        throw new Error('Jupiter did not return swapTransaction');
      }
      return {
        swapTransactionBase64: data.swapTransaction,
        lastValidBlockHeight: data.lastValidBlockHeight,
      };
    } catch (err) {
      lastErr = err as Error;
    }
  }

  throw lastErr || new Error('Failed to build Jupiter swap transaction');
}
