import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, formatUsd } from '../theme';

export interface OhlcvPoint {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface Props {
  candles: OhlcvPoint[];
}

export function SparklineChart({ candles }: Props) {
  if (!candles || candles.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>No 24h OHLCV candles available for this pool yet.</Text>
      </View>
    );
  }

  const lows = candles.map((c) => c.low);
  const highs = candles.map((c) => c.high);
  const minVal = Math.min(...lows);
  const maxVal = Math.max(...highs);
  const span = maxVal - minVal || maxVal * 0.01 || 1;

  const firstClose = candles[0].open || candles[0].close;
  const lastClose = candles[candles.length - 1].close;
  const isUp = lastClose >= firstClose;
  const pct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;

  return (
    <View style={styles.wrapper}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>24h Price Action (CoinGecko OHLCV)</Text>
        <Text style={[styles.delta, { color: isUp ? COLORS.solanaGreen : COLORS.danger }]}>
          {pct >= 0 ? '+' : ''}
          {pct.toFixed(1)}%
        </Text>
      </View>

      <View style={styles.chartArea}>
        {candles.map((c) => {
          const normH = Math.max(8, Math.round(((c.close - minVal) / span) * 64));
          const barUp = c.close >= c.open;
          return (
            <View key={c.timestamp} style={styles.barSlot}>
              <View
                style={[
                  styles.bar,
                  {
                    height: normH,
                    backgroundColor: barUp ? COLORS.solanaGreen : COLORS.danger,
                  },
                ]}
              />
            </View>
          );
        })}
      </View>

      <View style={styles.footerRow}>
        <Text style={styles.rangeText}>Low: {formatUsd(minVal)}</Text>
        <Text style={styles.rangeText}>High: {formatUsd(maxVal)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  label: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  delta: { fontSize: 12, fontWeight: '800' },
  chartArea: {
    height: 70,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    paddingVertical: 2,
  },
  barSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  bar: { width: '78%', borderRadius: 3, opacity: 0.92 },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  rangeText: { color: COLORS.textMuted, fontSize: 10, fontWeight: '600' },
  emptyBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
    alignItems: 'center',
  },
  emptyText: { color: COLORS.textMuted, fontSize: 11 },
});
