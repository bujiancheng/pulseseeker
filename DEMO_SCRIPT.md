# PulseSeeker — 2.5 分钟真机录屏演示脚本（Solana Seeker）

> 评委只看 3 分钟以内的视频，重点看 4 件事：**真机装好能跑、CoinGecko 实时数据驱动、MWA/Seed Vault 钱包签名顺畅、为什么要做在手机上**。  
> 用 Seeker 自带录屏即可，不需要露脸，可以配英文字幕或简单读下面英文台词。

---

## 录屏前准备（2 分钟）
1. 在 Seeker 手机上安装好 `app-release.apk`。
2. 确认后端已部署（并填好 CoinGecko Analyst API Key），打开 App → **Wallet** 页确认后端连接显示 `Connected (analyst-pro)`。
3. 切到 **Devnet**（领一点免费 Devnet SOL）或 **Mainnet-Beta**（带极少量 SOL 付 Memo 0.000005 SOL 手续费），确保签名能直接成功上链。

---

## 分镜脚本（总计约 2 分 15 秒）

### 0:00 – 0:20 | 开场 & 痛点
- **画面**：打开 Seeker 手机桌面，点开 **PulseSeeker** App，展示首页实时加载出的 Solana 长尾池列表。
- **英文配音 / 字幕**：
  > "Hi judges, this is PulseSeeker — a native Android sentinel built for Solana Seeker, powered by the CoinGecko Onchain API. Long-tail Solana pools move fast, and desktop dashboards miss you when you're away from your desk."

### 0:20 – 0:55 | CoinGecko 长尾雷达 & Sentinel 评分
- **画面**：
  1. 在 **Radar** 页切换 `Trending` → `New Pools` → `Low Risk` 标签。
  2. 点开一个池子卡片，展示 **Sentinel Score (0–100)**、1h 买卖比、流动性/FDV 指标和底部 `Powered by CoinGecko API` 标识。
- **英文配音 / 字幕**：
  > "Our backend proxy queries CoinGecko's Solana trending and new pools endpoints—keeping the API key completely off the APK. PulseSeeker scores every pool from 0 to 100 using liquidity depth, 1-hour buy/sell order flow, pool age, and volatility."

### 0:55 – 1:30 | 手机专属场景：震动预警 + SGT 专属加分项
- **画面**：
  1. 切到 **Sentinel** 标签页。
  2. 展示顶部的 **Seeker Genesis Token (SGT)** 状态条和 `±5% / ±8% / ±15%` 阈值切换。
  3. 点击任意一条异动警报的 **Pulse Alert (Haptic)**，屏幕顶部弹出 Android 通知横幅。
- **英文配音 / 字幕**：
  > "On the Sentinel tab, PulseSeeker detects live breakouts, dumps, and thin-liquidity launches. Tapping Pulse Alert triggers native Android notifications and Seeker hardware haptics. Seeker Genesis Token holders automatically unlock ultra-sensitive 5% anomaly thresholds."

### 1:30 – 2:15 | 原生 MWA / Seed Vault 钱包连接 + 真链上签名闭环
- **画面**：
  1. 切到 **Wallet** 标签页，点 **Connect via Mobile Wallet Adapter**，在 Seeker 上完成授权连接。
  2. 展示读取出的 SOL + SPL 持仓和 CoinGecko 实时美元估值（以及 SGT 认证徽章）。
  3. 点 **Sign Sentinel Memo Tx**，唤起 **Seed Vault** 指纹/确认签名，弹窗显示交易哈希，点 **Open Solana Explorer** 打开链上交易确认页！
- **英文配音 / 字幕**：
  > "Finally, on the Wallet tab, PulseSeeker connects natively via Solana Mobile Wallet Adapter to fetch live SPL balances valued with CoinGecko prices and verify SGT ownership. With one tap, users anchor a Sentinel checkpoint on-chain using Seed Vault—here is the confirmed transaction live on Solana Explorer. Thanks for watching!"
