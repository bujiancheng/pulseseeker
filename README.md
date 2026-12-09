# PulseSeeker — Solana Long-Tail Token & Portfolio Sentinel for Solana Seeker

> Built for the **CoinGecko × Superteam Long Tail Hackathon (Seeker Mobile Apps Track)** — Dec 2026.  
> **Data powered by [CoinGecko API](https://www.coingecko.com/en/api).**

PulseSeeker is a **native Android app** (Expo / React Native) purpose-built for **Solana Seeker**. It turns your phone into a real-time pocket sentinel for Solana long-tail pools and wallet holdings—combining **CoinGecko Onchain API** analytics, hardware **haptic & push alerts**, **Seeker Genesis Token (SGT)** pro tier verification, and one-tap **Mobile Wallet Adapter (MWA) / Seed Vault** on-chain signing.

---

## Why Mobile-First (Built for Solana Seeker)
- **Pocket-Ready Haptic & Push Sentinel:** Instant hardware vibration pulses (`expo-haptics`) and high-priority Android notifications (`expo-notifications`) when long-tail liquidity or 1h order flow breaks out or dumps.
- **24h CoinGecko OHLCV Price Charts & Jupiter Instant Swap:** Tap any pool to inspect live 24-hour CoinGecko OHLCV candle charts, real-time Jupiter Swap quotes (route DEXs & price impact), and one-tap VersionedTransaction signing via Seed Vault.
- **Native Seed Vault & MWA Flow:** Connect your Seeker wallet and sign both 0-gas cryptographic Sentinel Proofs (`signMessages`) and on-chain Memo checkpoints directly inside the native Android app—no browser extension required.
- **Seeker Genesis Token (SGT) Bonus Tier:** Automatically verifies Token-2022 SGT ownership on-chain to unlock high-sensitivity (±5% 1h) micro-anomaly alerts.
- **Zero Secrets in APK:** All CoinGecko API calls run through a lightweight TypeScript backend proxy; no API key is ever bundled inside the Android APK.

---

## Architecture

```mermaid
flowchart LR
    APK["PulseSeeker Android APK\n(Expo / React Native + MWA)"] -->|HTTPS REST| API["PulseSeeker Backend Proxy\n(Node.js + Express + TTL Cache)"]
    APK <-->|Native Android Intent| MWA["Solana Seeker Seed Vault\n/ Mobile Wallet Adapter"]
    API -->|x-cg-pro-api-key| CG["CoinGecko Onchain & Price API"]
    API -->|JSON-RPC| SOL["Solana Mainnet-Beta / Devnet"]
```

---

## How CoinGecko API Is Used
PulseSeeker relies on the **CoinGecko API** (server-side only via `backend/src/coingecko.ts`) as its core intelligence layer:
1. **Long-Tail Pool Discovery (`/onchain/networks/solana/trending_pools` & `/new_pools`):** Fetches live Solana trending and newly launched DEX pools (price, 1h/24h price change, 24h volume, liquidity reserves, FDV, 1h/24h buy & sell counts, pool age).
2. **Sentinel Risk & Momentum Engine (`backend/src/scoring.ts`):** Computes a 0–100 **Sentinel Score**, risk tier (`LOW` / `MEDIUM` / `HIGH`), and live anomaly alerts (buy/sell flow imbalance, thin liquidity rug risk, FDV/liquidity stretch, sharp 1h drawdowns, and volume spikes).
3. **Token Deep Inspection (`/onchain/networks/solana/tokens/{address}`):** Inspects individual Solana token metrics and top liquidity pools.
4. **Wallet Portfolio Valuation (`/onchain/simple/networks/solana/token_price/{addresses}`):** Enriches connected Seeker SPL & Token-2022 balances with live USD prices and 24h changes.

*Attribution: Market & on-chain pool data provided by [CoinGecko API](https://www.coingecko.com/en/api).*

---

## How Solana Is Used
1. **Native Mobile Wallet Adapter (MWA):** `mobile/src/mwa.ts` integrates `@solana-mobile/mobile-wallet-adapter-protocol-web3js` for native Seeker Seed Vault / Phantom / Solflare / Fake Wallet authorization and transaction signing.
2. **SPL & Token-2022 Portfolio Reader:** `backend/src/solana.ts` queries live SOL, SPL Token, and Token-2022 balances on both **Mainnet-Beta** and **Devnet**.
3. **Seeker Genesis Token (SGT) Verification:** Inspects Token-2022 NFT mints against the official SGT mint authority (`GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4`) and group (`GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te`) to unlock Pro Sentinel thresholds.
4. **On-Chain Sentinel Checkpoints (Memo Program):** Builds real Solana Memo (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) transactions (`PulseSeeker|WATCH|...` / `PulseSeeker|ACK_ALERT|...`) signed via MWA/Seed Vault, returning verifiable Solana Explorer links.

---

## Installable APK, Live API & Screenshots
- **Installable Android APK (v1.2.0, Seeker / Android):** [Download PulseSeeker-latest.apk (GitHub Release)](https://github.com/bujiancheng/pulseseeker/releases/latest/download/PulseSeeker-latest.apk) *(standalone signed APK; connects directly to the live HTTPS proxy below with zero API keys bundled inside the APK)*
- **Live Backend Proxy:** [https://pulseseeker-api.vercel.app/api/health](https://pulseseeker-api.vercel.app/api/health)
- **Demo Video (1m 09s narrated & captioned, recorded on Solana Seeker):** [Watch on YouTube](https://youtube.com/shorts/cwFoJbY25IY) *(shows CoinGecko Radar, 24h OHLCV charts, Jupiter live quotes, global search, MWA / Seed Vault 0-gas signing, and live Seeker Genesis Token ±5% Pro Sentinel unlock)*

### Real Device Screenshots (Captured on Solana Seeker)
| Long-Tail Radar | Pool Inspector | Sentinel Push & Haptics | MWA / Seed Vault Wallet |
| :---: | :---: | :---: | :---: |
| ![Long-Tail Radar](docs/screenshots/01-radar.jpg) | ![Pool Inspector](docs/screenshots/02-inspector.png) | ![Sentinel Alerts & Push Notification](docs/screenshots/03-sentinel-push.jpg) | ![Wallet & MWA Connect](docs/screenshots/04-wallet-mwa.png) |

---

## Setup & Local Development

### 1. Backend Proxy (`backend/`)
```bash
cd backend
cp .env.example .env
# Add your COINGECKO_API_KEY (Analyst/Pro) to .env — NEVER commit .env!
npm install
npm run dev
```
Run automated unit + live CoinGecko smoke tests:
```bash
cd backend
npm run typecheck && npm run build && npm test
```

### 2. Native Android App (`mobile/`)
```bash
cd mobile
cp .env.example .env
# Point EXPO_PUBLIC_API_BASE_URL to your deployed backend URL (no API keys!)
npm install
npm run typecheck
```
Build a standalone Android APK automatically via **GitHub Actions** (`.github/workflows/build-apk.yml`) or locally with Android SDK:
```bash
cd mobile
npx expo prebuild --platform android --non-interactive
cd android && ./gradlew assembleRelease
```

---

## Project Structure
```text
pulseseeker/
├── backend/                 # Node.js + TypeScript CoinGecko proxy & Solana RPC service
│   ├── src/
│   │   ├── coingecko.ts     # CoinGecko Analyst/Pro API client + TTL cache
│   │   ├── scoring.ts       # Sentinel 0–100 risk & anomaly engine
│   │   ├── solana.ts        # SPL/Token-2022 portfolio, SGT verification & Memo tx builder
│   │   ├── app.ts           # Express REST routes
│   │   └── index.ts         # Server entrypoint
│   ├── tests/api.test.ts    # Unit & live CoinGecko smoke tests
│   ├── Dockerfile           # One-click container deployment
│   └── .env.example
├── mobile/                  # Native Expo / React Native Android app for Solana Seeker
│   ├── src/
│   │   ├── screens/         # RadarScreen, AlertsScreen, WalletScreen
│   │   ├── mwa.ts           # Solana Mobile Wallet Adapter (Seed Vault) integration
│   │   ├── notifications.ts # Android local push notifications & haptics
│   │   ├── api.ts           # Typed backend client (zero API keys in APK)
│   │   └── theme.ts         # Solana dark-mode palette & formatters
│   ├── App.tsx
│   └── .env.example
├── .github/workflows/
│   └── build-apk.yml        # Automated CI backend test + Android Release APK build
├── DEMO_SCRIPT.md           # 2.5-minute Seeker demo recording guide
└── README.md
```
