import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { fetchRadarPools, requestSentinelMemoTx } from '../api';
import { signAndSendSentinelTx } from '../mwa';
import { COLORS, formatPct, formatUsd, shortenAddress } from '../theme';
import type { PoolCategory, RadarPool, SolanaCluster } from '../types';

interface Props {
  apiBaseUrl: string;
  walletAddress: string | null;
  authToken: string | null;
  cluster: SolanaCluster;
  onRequestConnect: () => void;
}

type FilterTab = 'all' | PoolCategory | 'low_risk';

export function RadarScreen({
  apiBaseUrl,
  walletAddress,
  authToken,
  cluster,
  onRequestConnect,
}: Props) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [pools, setPools] = useState<RadarPool[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<RadarPool | null>(null);
  const [signing, setSigning] = useState(false);

  const loadPools = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);
        const apiCat: PoolCategory | 'all' =
          filter === 'trending' || filter === 'new' ? filter : 'all';
        const res = await fetchRadarPools(apiBaseUrl, apiCat);
        const list =
          filter === 'low_risk'
            ? res.pools.filter((p) => p.riskLevel === 'LOW')
            : res.pools;
        setPools(list);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiBaseUrl, filter]
  );

  useEffect(() => {
    loadPools(false);
  }, [loadPools]);

  const handlePinWatchOnChain = async (pool: RadarPool) => {
    if (!walletAddress) {
      setSelected(null);
      onRequestConnect();
      return;
    }
    try {
      setSigning(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const txPayload = await requestSentinelMemoTx(apiBaseUrl, {
        walletAddress,
        cluster,
        symbol: pool.baseSymbol,
        poolAddress: pool.poolAddress,
        sentinelScore: pool.sentinelScore,
        action: 'WATCH',
      });
      const result = await signAndSendSentinelTx({
        serializedTransactionBase64: txPayload.serializedTransactionBase64,
        cluster,
        authToken,
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        'Sentinel Watch Anchored On-Chain',
        `Memo signed via Seed Vault / MWA on ${cluster}.\n\nTx: ${shortenAddress(result.signature, 8)}`,
        [
          { text: 'View Explorer', onPress: () => Linking.openURL(result.explorerUrl) },
          { text: 'Done' },
        ]
      );
    } catch (err) {
      Alert.alert('Signing Failed', (err as Error).message);
    } finally {
      setSigning(false);
    }
  };

  const renderRiskColor = (risk: RadarPool['riskLevel']) => {
    if (risk === 'LOW') return COLORS.solanaGreen;
    if (risk === 'MEDIUM') return COLORS.warning;
    return COLORS.danger;
  };

  const renderItem = ({ item }: { item: RadarPool }) => {
    const pctColor = item.priceChange1h >= 0 ? COLORS.solanaGreen : COLORS.danger;
    const riskColor = renderRiskColor(item.riskLevel);

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.85}
        onPress={() => {
          Haptics.selectionAsync();
          setSelected(item);
        }}
      >
        <View style={styles.cardHeader}>
          <View style={styles.titleWrap}>
            <Text style={styles.symbol}>{item.baseSymbol}</Text>
            <Text style={styles.pair}>/ {item.quoteSymbol}</Text>
            <View style={[styles.catBadge, item.category === 'new' && styles.catBadgeNew]}>
              <Text style={styles.catBadgeText}>
                {item.category === 'new' ? 'NEW' : 'TRENDING'}
              </Text>
            </View>
          </View>
          <View style={[styles.scorePill, { borderColor: riskColor }]}>
            <Text style={[styles.scoreValue, { color: riskColor }]}>{item.sentinelScore}</Text>
            <Text style={styles.scoreLabel}>SCORE</Text>
          </View>
        </View>

        <View style={styles.metricsRow}>
          <View style={styles.metricCol}>
            <Text style={styles.metricLabel}>Price</Text>
            <Text style={styles.metricValue}>{formatUsd(item.priceUsd)}</Text>
          </View>
          <View style={styles.metricCol}>
            <Text style={styles.metricLabel}>1h</Text>
            <Text style={[styles.metricValue, { color: pctColor }]}>
              {formatPct(item.priceChange1h)}
            </Text>
          </View>
          <View style={styles.metricCol}>
            <Text style={styles.metricLabel}>Liquidity</Text>
            <Text style={styles.metricValue}>{formatUsd(item.liquidityUsd)}</Text>
          </View>
          <View style={styles.metricCol}>
            <Text style={styles.metricLabel}>24h Vol</Text>
            <Text style={styles.metricValue}>{formatUsd(item.volume24hUsd)}</Text>
          </View>
        </View>

        {item.signals.length > 0 && (
          <View style={styles.signalRow}>
            {item.signals.slice(0, 3).map((sig) => (
              <View
                key={`${item.poolAddress}-${sig.code}`}
                style={[
                  styles.signalChip,
                  sig.severity === 'critical' && styles.signalCritical,
                  sig.severity === 'warning' && styles.signalWarning,
                ]}
              >
                <Text style={styles.signalText}>{sig.label}</Text>
              </View>
            ))}
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.filterRow}>
        {(
          [
            ['all', 'All Pools'],
            ['trending', 'Trending'],
            ['new', 'New Pools'],
            ['low_risk', 'Low Risk'],
          ] as Array<[FilterTab, string]>
        ).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.filterChip, filter === key && styles.filterChipActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setFilter(key);
            }}
          >
            <Text style={[styles.filterText, filter === key && styles.filterTextActive]}>
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading && pools.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.solanaGreen} />
          <Text style={styles.muted}>Scanning Solana long-tail pools via CoinGecko…</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
          <Text style={styles.muted}>Backend: {apiBaseUrl}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => loadPools(false)}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={pools}
          keyExtractor={(item) => item.poolAddress}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadPools(true)}
              tintColor={COLORS.solanaGreen}
            />
          }
          ListFooterComponent={
            <Text style={styles.attribution}>
              Data powered by CoinGecko API • Pull down to refresh
            </Text>
          }
        />
      )}

      <Modal
        visible={!!selected}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <View style={styles.modalOverlay}>
          {selected && (
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>{selected.name}</Text>
                  <Text style={styles.muted}>
                    DEX: {selected.dex} • Pool {shortenAddress(selected.poolAddress, 6)}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setSelected(null)}>
                  <Text style={styles.closeText}>✕</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.modalStats}>
                <View style={styles.statBox}>
                  <Text style={styles.metricLabel}>Sentinel Score</Text>
                  <Text
                    style={[styles.modalStatVal, { color: renderRiskColor(selected.riskLevel) }]}
                  >
                    {selected.sentinelScore} / 100 ({selected.riskLevel})
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.metricLabel}>1h Order Flow</Text>
                  <Text style={styles.modalStatVal}>
                    {selected.buys1h} Buys / {selected.sells1h} Sells
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.metricLabel}>FDV / Liquidity</Text>
                  <Text style={styles.modalStatVal}>
                    {formatUsd(selected.fdvUsd)} / {formatUsd(selected.liquidityUsd)}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.metricLabel}>24h Change</Text>
                  <Text
                    style={[
                      styles.modalStatVal,
                      {
                        color:
                          selected.priceChange24h >= 0 ? COLORS.solanaGreen : COLORS.danger,
                      },
                    ]}
                  >
                    {formatPct(selected.priceChange24h)}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.primaryBtn}
                disabled={signing}
                onPress={() => handlePinWatchOnChain(selected)}
              >
                <Text style={styles.primaryBtnText}>
                  {signing
                    ? 'Awaiting Seed Vault Signature…'
                    : walletAddress
                      ? `Pin Sentinel Watch On-Chain (${cluster})`
                      : 'Connect Seeker Wallet to Pin On-Chain'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterChipActive: {
    backgroundColor: 'rgba(20, 241, 149, 0.14)',
    borderColor: COLORS.solanaGreen,
  },
  filterText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  filterTextActive: { color: COLORS.solanaGreen },
  listContent: { paddingHorizontal: 14, paddingBottom: 28, gap: 10 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  symbol: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  pair: { color: COLORS.textMuted, fontSize: 13 },
  catBadge: {
    backgroundColor: 'rgba(153, 69, 255, 0.2)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  catBadgeNew: { backgroundColor: 'rgba(56, 189, 248, 0.2)' },
  catBadgeText: { color: COLORS.text, fontSize: 10, fontWeight: '700' },
  scorePill: {
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: 'center',
  },
  scoreValue: { fontSize: 15, fontWeight: '800' },
  scoreLabel: { color: COLORS.textMuted, fontSize: 9, fontWeight: '700' },
  metricsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  metricCol: { flex: 1 },
  metricLabel: { color: COLORS.textMuted, fontSize: 11, marginBottom: 2 },
  metricValue: { color: COLORS.text, fontSize: 13, fontWeight: '600' },
  signalRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  signalChip: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  signalWarning: { backgroundColor: 'rgba(245, 158, 11, 0.18)' },
  signalCritical: { backgroundColor: 'rgba(239, 68, 68, 0.22)' },
  signalText: { color: COLORS.text, fontSize: 11, fontWeight: '600' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  muted: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center' },
  errorText: { color: COLORS.danger, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  retryBtn: {
    marginTop: 6,
    backgroundColor: COLORS.solanaGreen,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryBtnText: { color: '#04120B', fontWeight: '700' },
  attribution: {
    color: COLORS.textMuted,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  modalTitle: { color: COLORS.text, fontSize: 18, fontWeight: '800' },
  closeText: { color: COLORS.textMuted, fontSize: 20, paddingHorizontal: 6 },
  modalStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 },
  statBox: {
    width: '47%',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 10,
    padding: 10,
  },
  modalStatVal: { color: COLORS.text, fontSize: 14, fontWeight: '700', marginTop: 2 },
  primaryBtn: {
    backgroundColor: COLORS.solanaGreen,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#04120B', fontSize: 14, fontWeight: '800' },
});
