# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js 15 (App Router), wagmi, viem, RainbowKit. No database. Data is read from the QMS RPC and contract events in the browser. Deploy target: Vercel.

## Users

Primary: QMS Builder Program reviewers trying the app in a few minutes with one wallet. They need to see the price feed work and run borrow, repay, redeem and liquidation.
Secondary: QMS testnet users, and builders who want to read the price feed from their own contract.

## Product Purpose

Lock QMS, mint a test stablecoin (qUSD), priced by an on-chain time weighted average of the QWAP pool. The same feed is public for other apps. Success: a reviewer understands where the price comes from and completes the whole flow.

## Positioning

The main market's price comes from real pool data, with no owner key that can set it. The feed marks itself unhealthy when stale, far from spot, or the pool is thin.

## Operating Context

- Testnet only, chain ID 19480. Contract addresses in `../contracts/deployments/qmsTestnet.json`.
- Two markets: the real one (TWAP oracle, qUSD) and a demo one (anyone sets the price, dqUSD), clearly labelled demo.
- Surfaces: vault (deposit, mint, repay, withdraw, liquidate, redeem), demo market, public on-chain dashboard, oracle docs.

## Capabilities and Constraints

- Collateral is native QMS; no approve step. One vault per wallet.
- Minimum collateral 150%, liquidator takes 110% of debt value, redemption fee 0.5%, minimum debt 1 qUSD, system ceiling 50,000 qUSD. No interest.
- Mint, redeem, and withdraw-with-debt need a healthy price. Repay never needs it.
- Pool is traded with free test tokens in bursts; show the last swap time.

## Evidence on Hand

Deployed and source-verified contracts on testnet. No users, testimonials or audit; do not invent any.

## Product Principles

1. Show where the price comes from and whether it can be trusted right now.
2. Before every signature, say what will happen to the user's QMS and qUSD.
3. One wallet is enough to try everything.
4. Plain words over DeFi words; no em dashes.
