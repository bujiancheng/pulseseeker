import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { fetchHealth, fetchPortfolio, requestSentinelMemoTx } from '../api';
import {
  connectSeekerWallet,
  signAndSendSentinelTx,
  signSentinelProofMessage,
} from '../mwa';
import { COLORS, formatPct, formatUsd, shortenAddress } from '../theme';
import type { PortfolioResponse, SolanaCluster } from '../types';

interface Props {
  apiBaseUrl: string;
  onChangeApiBaseUrl: (url: string) => void;
  walletAddress: string | null;
  authToken: string | null;
  cluster: SolanaCluster;
  onChangeCluster: (cluster: SolanaCluster) => void;
  onConnected: (info: { address: string; authToken: string; hasSgt: boolean }) => void;
  onDisconnect: () => void;
}

export function WalletScreen({
  apiBaseUrl,
  onChangeApiBaseUrl,
  walletAddress,
  authToken,
  cluster,
  onChangeCluster,
  onConnected,
  onDisconnect,
}: Props) {
  const [connecting, setConnecting] = useState(false);
  const [loadingPortfolio, setLoadingPortfolio] = useState(false);
  const [portfolio, setPortfolio] = useState<PortfolioResponse | null>(null);
  const [signingProof, setSigningProof] = useState(false);
  const [lastProofSig, setLastProofSig] = useState<string | null>(null);
  const [signingTest, setSigningTest] = useState(false);
  const [urlDraft, setUrlDraft] = useState(apiBaseUrl);
  const [backendStatus, setBackendStatus] = useState<string | null>(null);

  const loadPortfolio = useCallback(
    async (addr: string) => {
      try {
        setLoadingPortfolio(true);
        const res = await fetchPortfolio(apiBaseUrl, addr, cluster);
        setPortfolio(res);
        onConnected({
          address: addr,
          authToken: authToken || '',
          hasSgt: res.hasSeekerGenesisToken,
        });
      } catch (err) {
        Alert.alert('Portfolio Load Failed', (err as Error).message);
      } finally {
        setLoadingPortfolio(false);
      }
    },
    [apiBaseUrl, authToken, cluster, onConnected]
  );

  useEffect(() => {
    if (walletAddress) {
      loadPortfolio(walletAddress);
    }
  }, [walletAddress, cluster, apiBaseUrl]);

  const handleConnect = async () => {
    try {
      setConnecting(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await connectSeekerWallet(cluster);
      onConnected({ address: res.address, authToken: res.authToken, hasSgt: false });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      Alert.alert(
        'Mobile Wallet Adapter Error',
        `${(err as Error).message}\n\nMake sure Seed Vault, Phantom, Solflare, or Fake Wallet is installed on this Android device.`
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleSignProofZeroGas = async () => {
    if (!walletAddress) return;
    try {
      setSigningProof(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const msg = `PulseSeeker Sentinel Proof\nWallet: ${walletAddress}\nCluster: ${cluster}\nSGT: ${portfolio?.hasSeekerGenesisToken ? 'VERIFIED' : 'STANDARD'}\nTimestamp: ${new Date().toISOString()}`;
      const res = await signSentinelProofMessage({
        address: walletAddress,
        cluster,
        authToken,
        message: msg,
      });
      setLastProofSig(res.signatureBase64);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        'Signed via Seed Vault (0 Gas)',
        `Cryptographic proof signed with zero SOL required.\n\nSig: ${res.signatureBase64.slice(0, 28)}…`
      );
    } catch (err) {
      Alert.alert('Message Signing Failed', (err as Error).message);
    } finally {
      setSigningProof(false);
    }
  };

  const handleSignTestCheckpoint = async () => {
    if (!walletAddress) return;
    try {
      setSigningTest(true);
      const txPayload = await requestSentinelMemoTx(apiBaseUrl, {
        walletAddress,
        cluster,
        symbol: 'SEEKER',
        poolAddress: 'PulseSeekerHeartbeat',
        sentinelScore: 99,
        action: 'WATCH',
      });
      const res = await signAndSendSentinelTx({
        serializedTransactionBase64: txPayload.serializedTransactionBase64,
        cluster,
        authToken,
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        'Signed via Seed Vault / MWA',
        `Signature:\n${res.signature}`,
        [
          { text: 'Open Solana Explorer', onPress: () => Linking.openURL(res.explorerUrl) },
          { text: 'Done' },
        ]
      );
    } catch (err) {
      Alert.alert('Transaction Failed', (err as Error).message);
    } finally {
      setSigningTest(false);
    }
  };

  const handleCheckBackend = async () => {
    const cleaned = urlDraft.trim().replace(/\/$/, '');
    if (!cleaned) return;
    onChangeApiBaseUrl(cleaned);
    try {
      const h = await fetchHealth(cleaned);
      setBackendStatus(`Connected (${h.coingeckoTier})`);
    } catch (err) {
      setBackendStatus(`Error: ${(err as Error).message}`);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.clusterRow}>
        {(['mainnet-beta', 'devnet'] as SolanaCluster[]).map((c) => (
          <TouchableOpacity
            key={c}
            style={[styles.clusterBtn, cluster === c && styles.clusterBtnActive]}
            onPress={() => {
              Haptics.selectionAsync();
              onChangeCluster(c);
            }}
          >
            <Text style={[styles.clusterText, cluster === c && styles.clusterTextActive]}>
              {c === 'mainnet-beta' ? 'Mainnet-Beta' : 'Devnet'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {!walletAddress ? (
        <View style={styles.connectCard}>
          <Text style={styles.title}>Connect Solana Seeker Wallet</Text>
          <Text style={styles.desc}>
            Uses native Solana Mobile Wallet Adapter (MWA) to connect Seed Vault, inspect
            your SPL holdings with live CoinGecko USD prices, verify Seeker Genesis Token
            (SGT), and sign on-chain Sentinel checkpoints.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            disabled={connecting}
            onPress={handleConnect}
          >
            <Text style={styles.primaryBtnText}>
              {connecting ? 'Opening Wallet…' : 'Connect via Mobile Wallet Adapter'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.walletCard}>
          <View style={styles.walletHeader}>
            <View>
              <Text style={styles.muted}>Connected ({cluster})</Text>
              <Text style={styles.addressText}>{shortenAddress(walletAddress, 8)}</Text>
            </View>
            <TouchableOpacity style={styles.disconnectBtn} onPress={onDisconnect}>
              <Text style={styles.disconnectText}>Disconnect</Text>
            </TouchableOpacity>
          </View>

          {portfolio?.hasSeekerGenesisToken && (
            <View style={styles.sgtBadge}>
              <Text style={styles.sgtBadgeText}>✓ Seeker Genesis Token Verified</Text>
            </View>
          )}

          <View style={styles.balanceRow}>
            <View>
              <Text style={styles.muted}>Estimated Portfolio (CoinGecko)</Text>
              <Text style={styles.totalUsd}>
                {portfolio ? formatUsd(portfolio.totalValueUsd) : '—'}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.refreshBtn}
              onPress={() => loadPortfolio(walletAddress)}
            >
              <Text style={styles.refreshBtnText}>Refresh</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.primaryBtn}
            disabled={signingProof}
            onPress={handleSignProofZeroGas}
          >
            <Text style={styles.primaryBtnText}>
              {signingProof
                ? 'Awaiting Seed Vault Signature…'
                : 'Sign Sentinel Proof (0 Gas / Seed Vault)'}
            </Text>
          </TouchableOpacity>

          {lastProofSig && (
            <View style={styles.proofBox}>
              <Text style={styles.proofLabel}>✓ Last 0-Gas Seed Vault Signature</Text>
              <Text style={styles.proofSig} numberOfLines={2}>
                {lastProofSig}
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={styles.signBtn}
            disabled={signingTest}
            onPress={handleSignTestCheckpoint}
          >
            <Text style={styles.signBtnText}>
              {signingTest
                ? 'Awaiting Seed Vault Signature…'
                : `Sign On-Chain Memo Tx (${cluster})`}
            </Text>
          </TouchableOpacity>

          {loadingPortfolio ? (
            <ActivityIndicator color={COLORS.solanaGreen} style={{ marginTop: 16 }} />
          ) : (
            portfolio?.holdings.map((h) => (
              <View key={`${h.program}-${h.mint}`} style={styles.holdingRow}>
                <View>
                  <Text style={styles.holdingSym}>{h.symbol}</Text>
                  <Text style={styles.muted}>{h.amount} tokens</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.holdingVal}>{formatUsd(h.valueUsd)}</Text>
                  {h.priceChange24h !== null && (
                    <Text
                      style={{
                        fontSize: 11,
                        color: h.priceChange24h >= 0 ? COLORS.solanaGreen : COLORS.danger,
                      }}
                    >
                      {formatPct(h.priceChange24h)} 24h
                    </Text>
                  )}
                </View>
              </View>
            ))
          )}
        </View>
      )}

      <View style={styles.settingsCard}>
        <Text style={styles.settingsTitle}>Backend Proxy Endpoint</Text>
        <Text style={styles.muted}>
          CoinGecko API key stays strictly on the backend proxy — never bundled in this APK.
        </Text>
        <TextInput
          style={styles.input}
          value={urlDraft}
          onChangeText={setUrlDraft}
          placeholder="https://your-pulseseeker-api.example.com"
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TouchableOpacity style={styles.secondaryBtn} onPress={handleCheckBackend}>
          <Text style={styles.secondaryBtnText}>Save & Test Connection</Text>
        </TouchableOpacity>
        {backendStatus && <Text style={styles.statusText}>{backendStatus}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 14, gap: 14, paddingBottom: 32 },
  clusterRow: { flexDirection: 'row', gap: 10 },
  clusterBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  clusterBtnActive: {
    borderColor: COLORS.solanaPurple,
    backgroundColor: 'rgba(153, 69, 255, 0.16)',
  },
  clusterText: { color: COLORS.textMuted, fontWeight: '700', fontSize: 13 },
  clusterTextActive: { color: COLORS.text },
  connectCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  title: { color: COLORS.text, fontSize: 18, fontWeight: '800' },
  desc: { color: COLORS.textMuted, fontSize: 13, lineHeight: 19 },
  primaryBtn: {
    backgroundColor: COLORS.solanaGreen,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#04120B', fontWeight: '800', fontSize: 14 },
  walletCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  walletHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addressText: { color: COLORS.text, fontSize: 16, fontWeight: '800', marginTop: 2 },
  disconnectBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
  },
  disconnectText: { color: COLORS.danger, fontSize: 12, fontWeight: '700' },
  sgtBadge: {
    backgroundColor: 'rgba(20, 241, 149, 0.14)',
    borderColor: COLORS.solanaGreen,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
  },
  sgtBadgeText: { color: COLORS.solanaGreen, fontSize: 12, fontWeight: '700' },
  balanceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalUsd: { color: COLORS.text, fontSize: 26, fontWeight: '800', marginTop: 2 },
  refreshBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceAlt,
  },
  refreshBtnText: { color: COLORS.text, fontSize: 12, fontWeight: '600' },
  signBtn: {
    backgroundColor: 'rgba(153, 69, 255, 0.22)',
    borderWidth: 1,
    borderColor: COLORS.solanaPurple,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  signBtnText: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  proofBox: {
    backgroundColor: 'rgba(20, 241, 149, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(20, 241, 149, 0.4)',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  proofLabel: { color: COLORS.solanaGreen, fontSize: 11, fontWeight: '700' },
  proofSig: { color: COLORS.textMuted, fontSize: 11, fontFamily: 'monospace' },
  holdingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  holdingSym: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  holdingVal: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  settingsCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  settingsTitle: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 13,
  },
  secondaryBtn: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryBtnText: { color: COLORS.solanaGreen, fontSize: 13, fontWeight: '700' },
  statusText: { color: COLORS.info, fontSize: 12, fontWeight: '600' },
  muted: { color: COLORS.textMuted, fontSize: 12 },
});
