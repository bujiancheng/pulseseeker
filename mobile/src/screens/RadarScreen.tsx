import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  fetchJupiterQuote,
  fetchPoolOhlcv,
  fetchRadarPools,
  requestJupiterSwapTx,
  requestSentinelMemoTx,
  searchRadarPools,
} from '../api';
import { type OhlcvPoint, SparklineChart } from '../components/SparklineChart';
import { signAndSendSentinelTx, signAndSendVersionedSwapTx } from '../mwa';
import { COLORS, formatPct, formatUsd, shortenAddress } from '../theme';
import type { PoolCategory, RadarPool, SolanaCluster } from '../types';

interface Props {
  apiBaseUrl: string;
  walletAddress: string | null;
  authToken: string | null;
  cluster: SolanaCluster;
  onRequestConnect: () => void;
}

type FilterTab = 'all' | PoolCategory | 'low_risk' | 'watched';

export function RadarScreen({
  apiBaseUrl,
  walletAddress,
  authToken,
  cluster,
  onRequestConnect,
}: Props) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [watchedAddresses, setWatchedAddresses] = useState<string[]>([]);
  const [pools, setPools] = useState<RadarPool[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<RadarPool | null>(null);
  const [signing, setSigning] = useState(false);

  // Live 24h OHLCV chart & Jupiter quote state inside modal
  const [candles, setCandles] = useState<OhlcvPoint[]>([]);
  const [loadingChart, setLoadingChart] = useState(false);
  const [swapSol, setSwapSol] = useState<number>(0.05);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quote, setQuote] = useState<{
    outAmountRaw: string;
    priceImpactPct: number;
    routeLabels: string[];
    rawQuote: Record<string, unknown>;
  } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);

  const loadPools = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);
        const q = searchQuery.trim();
        if (q.length >= 2) {
          const res = await searchRadarPools(apiBaseUrl, q);
          setPools(res.pools);
        } else {
          const apiCat: PoolCategory | 'all' =
            filter === 'trending' || filter === 'new' ? filter : 'all';
          const res = await fetchRadarPools(apiBaseUrl, apiCat);
          let list = res.pools;
          if (filter === 'low_risk') {
            list = list.filter((p) => p.riskLevel === 'LOW');
          } else if (filter === 'watched') {
            list = list.filter((p) => watchedAddresses.includes(p.poolAddress));
          }
          setPools(list);
        }
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiBaseUrl, filter, searchQuery, watchedAddresses]
  );

  const toggleWatch = (poolAddr: string) => {
    Haptics.selectionAsync();
    setWatchedAddresses((prev) =>
      prev.includes(poolAddr) ? prev.filter((a) => a !== poolAddr) : [...prev, poolAddr]
    );
  };

  useEffect(() => {
    loadPools(false);
  }, [loadPools]);

  useEffect(() => {
    if (!selected) {
      setCandles([]);
      setQuote(null);
      setQuoteError(null);
      return;
    }

    let active = true;
    setLoadingChart(true);
    fetchPoolOhlcv(apiBaseUrl, selected.poolAddress)
      .then((res) => {
        if (active) setCandles(res.candles || []);
      })
      .catch(() => {
        if (active) setCandles([]);
      })
      .finally(() => {
        if (active) setLoadingChart(false);
      });

    return () => {
      active = false;
    };
  }, [apiBaseUrl, selected]);

  useEffect(() => {
    if (!selected || !selected.baseTokenAddress) return;
    let active = true;
    setQuoteLoading(true);
    setQuoteError(null);
    fetchJupiterQuote(apiBaseUrl, selected.baseTokenAddress, swapSol)
      .then((res) => {
        if (active) setQuote(res);
      })
      .catch((err) => {
        if (active) {
          setQuote(null);
          setQuoteError((err as Error).message);
        }
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });

    return () => {
      active = false;
    };
  }, [apiBaseUrl, selected, swapSol]);

  const handleJupiterSwap = async (pool: RadarPool) => {
    if (!walletAddress) {
      setSelected(null);
      onRequestConnect();
      return;
    }
    if (!quote?.rawQuote) {
      Alert.alert('Quote Unavailable', 'Waiting for Jupiter route quote.');
      return;
    }
    try {
      setSwapping(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      const txRes = await requestJupiterSwapTx(apiBaseUrl, quote.rawQuote, walletAddress);
      const sent = await signAndSendVersionedSwapTx({
        swapTransactionBase64: txRes.swapTransactionBase64,
        cluster: 'mainnet-beta',
        authToken,
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        'Jupiter Swap Sent via Seed Vault',
        `Swapped ${swapSol} SOL -> ${pool.baseSymbol}\nTx: ${shortenAddress(sent.signature, 8)}`,
        [
          { text: 'View Explorer', onPress: () => Linking.openURL(sent.explorerUrl) },
          { text: 'Done' },
        ]
      );
    } catch (err) {
      Alert.alert('Swap Cancelled or Failed', (err as Error).message);
    } finally {
      setSwapping(false);
    }
  };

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
      <View style={styles.searchBarRow}>
        <TextInput
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={() => loadPools(false)}
          placeholder="Search any Solana token (e.g. JUP, BONK, WIF)…"
          placeholderTextColor={COLORS.textMuted}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity
            style={styles.clearBtn}
            onPress={() => {
              setSearchQuery('');
            }}
          >
            <Text style={styles.clearBtnText}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.filterRow}>
        {(
          [
            ['all', 'All'],
            ['trending', 'Trending'],
            ['new', 'New'],
            ['low_risk', 'Low Risk'],
            ['watched', `★ (${watchedAddresses.length})`],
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
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{selected.name}</Text>
                  <Text style={styles.muted}>
                    DEX: {selected.dex} • Pool {shortenAddress(selected.poolAddress, 6)}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.starBtn}
                  onPress={() => toggleWatch(selected.poolAddress)}
                >
                  <Text style={styles.starBtnText}>
                    {watchedAddresses.includes(selected.poolAddress) ? '★ Watched' : '☆ Watch'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setSelected(null)}>
                  <Text style={styles.closeText}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 520 }}>
                {loadingChart ? (
                  <View style={styles.chartLoading}>
                    <ActivityIndicator size="small" color={COLORS.solanaGreen} />
                    <Text style={styles.muted}>Loading 24h CoinGecko OHLCV…</Text>
                  </View>
                ) : (
                  <SparklineChart candles={candles} />
                )}

                <View style={styles.modalStats}>
                  <View style={styles.statBox}>
                    <Text style={styles.metricLabel}>Sentinel Score</Text>
                    <Text
                      style={[
                        styles.modalStatVal,
                        { color: renderRiskColor(selected.riskLevel) },
                      ]}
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
                            selected.priceChange24h >= 0
                              ? COLORS.solanaGreen
                              : COLORS.danger,
                        },
                      ]}
                    >
                      {formatPct(selected.priceChange24h)}
                    </Text>
                  </View>
                </View>

                <View style={styles.jupBox}>
                  <View style={styles.jupHeader}>
                    <Text style={styles.jupTitle}>Jupiter Instant Swap Quote</Text>
                    <View style={styles.solPillRow}>
                      {[0.05, 0.1, 0.25].map((amt) => (
                        <TouchableOpacity
                          key={amt}
                          style={[styles.solPill, swapSol === amt && styles.solPillActive]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setSwapSol(amt);
                          }}
                        >
                          <Text
                            style={[
                              styles.solPillText,
                              swapSol === amt && styles.solPillTextActive,
                            ]}
                          >
                            {amt} SOL
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  {quoteLoading ? (
                    <Text style={styles.muted}>Fetching live Jupiter route…</Text>
                  ) : quote ? (
                    <View style={{ gap: 4 }}>
                      <Text style={styles.jupMeta}>
                        Route: {quote.routeLabels.slice(0, 3).join(' → ')}
                      </Text>
                      <Text style={styles.jupMeta}>
                        Price Impact:{' '}
                        <Text
                          style={{
                            color:
                              quote.priceImpactPct > 3
                                ? COLORS.danger
                                : COLORS.solanaGreen,
                            fontWeight: '700',
                          }}
                        >
                          {quote.priceImpactPct.toFixed(2)}%
                        </Text>
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.muted}>
                      {quoteError ? 'No active Jupiter route for this micro-pool.' : '—'}
                    </Text>
                  )}

                  <TouchableOpacity
                    style={[styles.primaryBtn, { marginTop: 10 }]}
                    disabled={swapping || !quote}
                    onPress={() => handleJupiterSwap(selected)}
                  >
                    <Text style={styles.primaryBtnText}>
                      {swapping
                        ? 'Awaiting Seed Vault Signature…'
                        : walletAddress
                          ? `Swap ${swapSol} SOL → ${selected.baseSymbol} (Jupiter)`
                          : 'Connect Seeker Wallet to Swap'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.secondaryActionBtn}
                  disabled={signing}
                  onPress={() => handlePinWatchOnChain(selected)}
                >
                  <Text style={styles.secondaryActionText}>
                    {signing
                      ? 'Awaiting Seed Vault Signature…'
                      : `Pin Sentinel Watch On-Chain (${cluster})`}
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginTop: 10,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    paddingVertical: 10,
  },
  clearBtn: { padding: 6 },
  clearBtnText: { color: COLORS.textMuted, fontSize: 14, fontWeight: '700' },
  starBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.warning,
    marginRight: 8,
  },
  starBtnText: { color: COLORS.warning, fontSize: 11, fontWeight: '700' },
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
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  modalTitle: { color: COLORS.text, fontSize: 18, fontWeight: '800' },
  closeText: { color: COLORS.textMuted, fontSize: 20, paddingHorizontal: 6 },
  chartLoading: {
    height: 110,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  modalStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  statBox: {
    width: '47%',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 10,
    padding: 10,
  },
  modalStatVal: { color: COLORS.text, fontSize: 14, fontWeight: '700', marginTop: 2 },
  jupBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(20, 241, 149, 0.3)',
    marginBottom: 10,
  },
  jupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  jupTitle: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  solPillRow: { flexDirection: 'row', gap: 6 },
  solPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  solPillActive: {
    borderColor: COLORS.solanaGreen,
    backgroundColor: 'rgba(20, 241, 149, 0.14)',
  },
  solPillText: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  solPillTextActive: { color: COLORS.solanaGreen },
  jupMeta: { color: COLORS.text, fontSize: 12 },
  primaryBtn: {
    backgroundColor: COLORS.solanaGreen,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#04120B', fontSize: 13, fontWeight: '800' },
  secondaryActionBtn: {
    backgroundColor: 'rgba(153, 69, 255, 0.18)',
    borderWidth: 1,
    borderColor: COLORS.solanaPurple,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  secondaryActionText: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
});
