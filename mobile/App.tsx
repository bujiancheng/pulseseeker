import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { DEFAULT_API_BASE_URL } from './src/api';
import { AlertsScreen } from './src/screens/AlertsScreen';
import { RadarScreen } from './src/screens/RadarScreen';
import { WalletScreen } from './src/screens/WalletScreen';
import { COLORS, shortenAddress } from './src/theme';
import type { SolanaCluster } from './src/types';

type TabKey = 'radar' | 'alerts' | 'wallet';

export default function App() {
  const [tab, setTab] = useState<TabKey>('radar');
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(DEFAULT_API_BASE_URL);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [hasSgt, setHasSgt] = useState<boolean>(false);
  const [cluster, setCluster] = useState<SolanaCluster>('mainnet-beta');

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar style="light" backgroundColor={COLORS.bg} />

        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>PulseSeeker</Text>
            <Text style={styles.subtitle}>Solana Long-Tail Sentinel • CoinGecko API</Text>
          </View>
          <TouchableOpacity
            style={[styles.walletPill, walletAddress && styles.walletPillConnected]}
            onPress={() => setTab('wallet')}
          >
            <Text style={styles.walletPillText}>
              {walletAddress ? shortenAddress(walletAddress, 4) : 'Connect'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.body}>
          {tab === 'radar' && (
            <RadarScreen
              apiBaseUrl={apiBaseUrl}
              walletAddress={walletAddress}
              authToken={authToken}
              cluster={cluster}
              onRequestConnect={() => setTab('wallet')}
            />
          )}
          {tab === 'alerts' && (
            <AlertsScreen
              apiBaseUrl={apiBaseUrl}
              walletAddress={walletAddress}
              authToken={authToken}
              cluster={cluster}
              hasSgt={hasSgt}
              onRequestConnect={() => setTab('wallet')}
            />
          )}
          {tab === 'wallet' && (
            <WalletScreen
              apiBaseUrl={apiBaseUrl}
              onChangeApiBaseUrl={setApiBaseUrl}
              walletAddress={walletAddress}
              authToken={authToken}
              cluster={cluster}
              onChangeCluster={setCluster}
              onConnected={({ address, authToken: tok, hasSgt: sgt }) => {
                setWalletAddress(address);
                if (tok) setAuthToken(tok);
                setHasSgt(sgt);
              }}
              onDisconnect={() => {
                setWalletAddress(null);
                setAuthToken(null);
                setHasSgt(false);
              }}
            />
          )}
        </View>

        <View style={styles.navBar}>
          {(
            [
              ['radar', 'Radar'],
              ['alerts', 'Sentinel'],
              ['wallet', 'Wallet'],
            ] as Array<[TabKey, string]>
          ).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={styles.navBtn}
              onPress={() => setTab(key)}
            >
              <Text style={[styles.navText, tab === key && styles.navTextActive]}>
                {label}
              </Text>
              {tab === key && <View style={styles.navIndicator} />}
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brand: { color: COLORS.text, fontSize: 20, fontWeight: '900', letterSpacing: 0.3 },
  subtitle: { color: COLORS.textMuted, fontSize: 11, marginTop: 1 },
  walletPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.solanaPurple,
  },
  walletPillConnected: {
    borderColor: COLORS.solanaGreen,
    backgroundColor: 'rgba(20, 241, 149, 0.14)',
  },
  walletPillText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  body: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingVertical: 10,
  },
  navBtn: { flex: 1, alignItems: 'center', gap: 4 },
  navText: { color: COLORS.textMuted, fontSize: 13, fontWeight: '700' },
  navTextActive: { color: COLORS.solanaGreen },
  navIndicator: {
    width: 24,
    height: 3,
    borderRadius: 999,
    backgroundColor: COLORS.solanaGreen,
  },
});
