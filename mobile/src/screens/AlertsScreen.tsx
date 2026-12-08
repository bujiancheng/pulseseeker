import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { fetchAnomalies, requestSentinelMemoTx } from '../api';
import { signAndSendSentinelTx } from '../mwa';
import { triggerSentinelPulse } from '../notifications';
import { COLORS, formatPct, formatUsd, shortenAddress } from '../theme';
import type { SentinelAlert, SolanaCluster } from '../types';

interface Props {
  apiBaseUrl: string;
  walletAddress: string | null;
  authToken: string | null;
  cluster: SolanaCluster;
  hasSgt: boolean;
  onRequestConnect: () => void;
}

export function AlertsScreen({
  apiBaseUrl,
  walletAddress,
  authToken,
  cluster,
  hasSgt,
  onRequestConnect,
}: Props) {
  const [volatilityPct, setVolatilityPct] = useState(hasSgt ? 5 : 10);
  const [alerts, setAlerts] = useState<SentinelAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ackingId, setAckingId] = useState<string | null>(null);

  const loadAlerts = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);
        const res = await fetchAnomalies(apiBaseUrl, 10_000, volatilityPct);
        setAlerts(res.alerts);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiBaseUrl, volatilityPct]
  );

  useEffect(() => {
    loadAlerts(false);
  }, [loadAlerts]);

  const handleTriggerHapticDemo = async (alertItem: SentinelAlert) => {
    await triggerSentinelPulse(alertItem);
  };

  const handleAckOnChain = async (alertItem: SentinelAlert) => {
    if (!walletAddress) {
      onRequestConnect();
      return;
    }
    try {
      setAckingId(alertItem.id);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      const txPayload = await requestSentinelMemoTx(apiBaseUrl, {
        walletAddress,
        cluster,
        symbol: alertItem.symbol,
        poolAddress: alertItem.poolAddress,
        sentinelScore: alertItem.sentinelScore,
        action: 'ACK_ALERT',
      });
      const res = await signAndSendSentinelTx({
        serializedTransactionBase64: txPayload.serializedTransactionBase64,
        cluster,
        authToken,
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        'Alert Acknowledged On-Chain',
        `Signed via Seeker Seed Vault / MWA.\nTx: ${shortenAddress(res.signature, 8)}`,
        [
          { text: 'Explorer', onPress: () => Linking.openURL(res.explorerUrl) },
          { text: 'OK' },
        ]
      );
    } catch (err) {
      Alert.alert('Signature Cancelled or Failed', (err as Error).message);
    } finally {
      setAckingId(null);
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.sgtBanner, hasSgt && styles.sgtBannerUnlocked]}>
        <Text style={styles.sgtTitle}>
          {hasSgt
            ? 'Seeker Genesis Token (SGT) Verified — Pro Sentinel Active'
            : 'Seeker Genesis Token (SGT) Bonus Tier'}
        </Text>
        <Text style={styles.sgtDesc}>
          {hasSgt
            ? 'Ultra-sensitive 5% 1h anomaly threshold & haptic pulse rules unlocked.'
            : 'Connect a Seeker wallet holding SGT to unlock 5% micro-anomaly thresholds.'}
        </Text>
      </View>

      <View style={styles.thresholdRow}>
        <Text style={styles.thresholdLabel}>1h Anomaly Trigger:</Text>
        {[5, 8, 15].map((pct) => {
          const locked = pct === 5 && !hasSgt;
          return (
            <TouchableOpacity
              key={pct}
              style={[
                styles.pctChip,
                volatilityPct === pct && styles.pctChipActive,
                locked && styles.pctChipLocked,
              ]}
              onPress={() => {
                if (locked) {
                  Alert.alert(
                    'SGT Pro Threshold',
                    '5% high-frequency anomaly detection unlocks automatically when your connected Seeker wallet holds a Seeker Genesis Token (SGT).'
                  );
                  return;
                }
                Haptics.selectionAsync();
                setVolatilityPct(pct);
              }}
            >
              <Text
                style={[styles.pctText, volatilityPct === pct && styles.pctTextActive]}
              >
                ±{pct}%{locked ? ' 🔒' : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading && alerts.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.solanaPurple} />
          <Text style={styles.muted}>Analyzing live Solana volatility & order flow…</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : (
        <FlatList
          data={alerts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadAlerts(true)}
              tintColor={COLORS.solanaGreen}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.muted}>
                No anomalies above ±{volatilityPct}% 1h right now. Pull to refresh.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View
              style={[
                styles.alertCard,
                item.severity === 'critical' && styles.alertCardCritical,
              ]}
            >
              <View style={styles.alertTop}>
                <Text
                  style={[
                    styles.sevTag,
                    item.severity === 'critical' ? styles.sevCritical : styles.sevWarning,
                  ]}
                >
                  {item.severity.toUpperCase()}
                </Text>
                <Text style={styles.muted}>
                  {formatUsd(item.priceUsd)} ({formatPct(item.priceChange1h)} 1h)
                </Text>
              </View>
              <Text style={styles.headline}>{item.headline}</Text>
              <Text style={styles.detail}>{item.detail}</Text>

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.pulseBtn}
                  onPress={() => handleTriggerHapticDemo(item)}
                >
                  <Text style={styles.pulseBtnText}>Pulse Alert (Haptic)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.ackBtn}
                  disabled={ackingId === item.id}
                  onPress={() => handleAckOnChain(item)}
                >
                  <Text style={styles.ackBtnText}>
                    {ackingId === item.id ? 'Signing…' : 'Ack On-Chain'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  sgtBanner: {
    marginHorizontal: 14,
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(153, 69, 255, 0.14)',
    borderWidth: 1,
    borderColor: COLORS.solanaPurple,
  },
  sgtBannerUnlocked: {
    backgroundColor: 'rgba(20, 241, 149, 0.14)',
    borderColor: COLORS.solanaGreen,
  },
  sgtTitle: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  sgtDesc: { color: COLORS.textMuted, fontSize: 11, marginTop: 3 },
  thresholdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  thresholdLabel: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  pctChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pctChipActive: { borderColor: COLORS.solanaGreen, backgroundColor: 'rgba(20,241,149,0.12)' },
  pctChipLocked: { opacity: 0.65 },
  pctText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
  pctTextActive: { color: COLORS.solanaGreen },
  listContent: { paddingHorizontal: 14, paddingBottom: 28, gap: 10 },
  alertCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  alertCardCritical: { borderColor: 'rgba(239, 68, 68, 0.55)' },
  alertTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  sevTag: { fontSize: 10, fontWeight: '800', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  sevCritical: { backgroundColor: 'rgba(239,68,68,0.22)', color: COLORS.danger },
  sevWarning: { backgroundColor: 'rgba(245,158,11,0.22)', color: COLORS.warning },
  headline: { color: COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 4 },
  detail: { color: COLORS.textMuted, fontSize: 12, lineHeight: 17, marginBottom: 10 },
  actionRow: { flexDirection: 'row', gap: 8 },
  pulseBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pulseBtnText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  ackBtn: {
    flex: 1,
    backgroundColor: 'rgba(20, 241, 149, 0.16)',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.solanaGreen,
  },
  ackBtnText: { color: COLORS.solanaGreen, fontSize: 12, fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  muted: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center' },
  errorText: { color: COLORS.danger, fontSize: 13, textAlign: 'center' },
});
