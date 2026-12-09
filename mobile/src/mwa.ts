import {
  transact,
  type Web3MobileWallet,
} from '@solana-mobile/mobile-wallet-adapter-protocol-web3js';
import { PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import type { SolanaCluster } from './types';

export const APP_IDENTITY = {
  name: 'PulseSeeker',
  uri: 'https://pulseseeker.app',
  icon: 'favicon.ico',
};

function toChainId(cluster: SolanaCluster): `solana:${string}` {
  return cluster === 'devnet' ? 'solana:devnet' : 'solana:mainnet';
}

function decodeBase64AddressToBase58(base64Address: string): string {
  const bytes = Buffer.from(base64Address, 'base64');
  return new PublicKey(bytes).toBase58();
}

export async function connectSeekerWallet(cluster: SolanaCluster): Promise<{
  address: string;
  authToken: string;
  label: string;
}> {
  return transact(async (wallet: Web3MobileWallet) => {
    const auth = await wallet.authorize({
      chain: toChainId(cluster),
      identity: APP_IDENTITY,
    });
    const account = auth.accounts[0];
    if (!account) {
      throw new Error('No Solana account returned by wallet.');
    }
    return {
      address: decodeBase64AddressToBase58(account.address),
      authToken: auth.auth_token,
      label: account.label || 'Seeker Wallet',
    };
  });
}

export async function signAndSendSentinelTx(params: {
  serializedTransactionBase64: string;
  cluster: SolanaCluster;
  authToken?: string | null;
}): Promise<{ signature: string; explorerUrl: string }> {
  const txBytes = Buffer.from(params.serializedTransactionBase64, 'base64');
  const tx = Transaction.from(txBytes);

  const signatures = await transact(async (wallet: Web3MobileWallet) => {
    await wallet.authorize({
      chain: toChainId(params.cluster),
      identity: APP_IDENTITY,
      auth_token: params.authToken || undefined,
    });

    return wallet.signAndSendTransactions({
      transactions: [tx],
    });
  });

  const sig = signatures[0];
  if (!sig) {
    throw new Error('Wallet did not return a transaction signature.');
  }

  const clusterQuery = params.cluster === 'devnet' ? '?cluster=devnet' : '';
  return {
    signature: sig,
    explorerUrl: `https://explorer.solana.com/tx/${sig}${clusterQuery}`,
  };
}

export async function signSentinelProofMessage(params: {
  address: string;
  cluster: SolanaCluster;
  authToken?: string | null;
  message: string;
}): Promise<{ signatureBase64: string; message: string }> {
  const base64Address = Buffer.from(new PublicKey(params.address).toBytes()).toString('base64');
  const payloadBytes = new Uint8Array(Buffer.from(params.message, 'utf-8'));

  const signedPayloads = await transact(async (wallet: Web3MobileWallet) => {
    const auth = await wallet.authorize({
      chain: toChainId(params.cluster),
      identity: APP_IDENTITY,
      auth_token: params.authToken || undefined,
    });
    const activeAddr = auth.accounts[0]?.address || base64Address;
    return wallet.signMessages({
      addresses: [activeAddr],
      payloads: [payloadBytes],
    });
  });

  const signed = signedPayloads[0];
  if (!signed) {
    throw new Error('Wallet did not return a message signature.');
  }

  return {
    signatureBase64: Buffer.from(signed).toString('base64'),
    message: params.message,
  };
}

export async function signAndSendVersionedSwapTx(params: {
  swapTransactionBase64: string;
  cluster: SolanaCluster;
  authToken?: string | null;
}): Promise<{ signature: string; explorerUrl: string }> {
  const txBytes = new Uint8Array(Buffer.from(params.swapTransactionBase64, 'base64'));
  const tx = VersionedTransaction.deserialize(txBytes);

  const signatures = await transact(async (wallet: Web3MobileWallet) => {
    await wallet.authorize({
      chain: toChainId(params.cluster),
      identity: APP_IDENTITY,
      auth_token: params.authToken || undefined,
    });
    return wallet.signAndSendTransactions({
      transactions: [tx],
    });
  });

  const sig = signatures[0];
  if (!sig) {
    throw new Error('Wallet did not return a swap transaction signature.');
  }

  const clusterQuery = params.cluster === 'devnet' ? '?cluster=devnet' : '';
  return {
    signature: sig,
    explorerUrl: `https://explorer.solana.com/tx/${sig}${clusterQuery}`,
  };
}
