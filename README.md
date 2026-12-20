# QMS Lend

Lock QMS, borrow a test stablecoin (qUSD), and pay it back to get your QMS again. The price comes from an on-chain 30 minute average of the QWAP WQMS/USDC pool, and any other contract can read it.

**App:** https://qms-lend.vercel.app (QMS Testnet, chain id 19480. Get test QMS from the [faucet](https://faucet.testnet.qms.finance).)

## Contracts

All verified on QMSScan. No owner, no upgrade.

| Contract | Address |
|---|---|
| QwapTwapOracle | [0x31F1d2E3D57253C993Bcfa76b12D0372A70BD65E](https://testnet.qmsscan.io/address/0x31F1d2E3D57253C993Bcfa76b12D0372A70BD65E) |
| QusdVault (qUSD) | [0x681c993939BaEd7CE5C76f05df5C0592bA4905b1](https://testnet.qmsscan.io/address/0x681c993939BaEd7CE5C76f05df5C0592bA4905b1) |
| DemoOracle | [0xb452e794E841521877F4A242Ce71c65a9A50A6fB](https://testnet.qmsscan.io/address/0xb452e794E841521877F4A242Ce71c65a9A50A6fB) |
| Demo vault (dqUSD) | [0x3a49E1278b6b6bAfa63960F80F9C589f19d59A50](https://testnet.qmsscan.io/address/0x3a49E1278b6b6bAfa63960F80F9C589f19d59A50) |

## How it works

- A loan must stay backed by QMS worth at least 150% of it. The app locks 200% by default. No interest.
- Below 150%, anyone can repay the whole debt and take QMS worth 110% of it.
- Anyone holding qUSD can redeem it for QMS from a vault of their choice, at the oracle price minus a 2% fee.
- The main market's debt ceiling is 5,000 qUSD.

The **Demo market** lets anyone set the price, so you can try a liquidation with one wallet. It still holds real test QMS, so anyone can take a demo borrower's deposit. Use small amounts.

## Read the price from your contract

```solidity
interface IPriceOracle {
    /// USD per 1 QMS scaled by 1e18, and whether it should back new risk.
    function read() external view returns (uint256 price, bool healthy);
}
```

`healthy` is false when the average covers more than 2 hours, the current pool price is more than 2% away from it, or the pool holds less than 10,000 USDC. Anyone can call `update()` once every 30 minutes. New loans pause when nobody does; repaying always works.

## Attacks we ran on ourselves

[contracts/test/Hack.t.sol](contracts/test/Hack.t.sol) holds the proofs.

Fixed:
- The demo market could be locked for good by filling its debt ceiling. The demo vault now has no ceiling.
- Redeeming at the lagging average could take about 9% from a healthy borrower. The allowed price gap is now 2%, not above the 2% fee.

Still open:
- Someone who sells enough QMS into the pool and holds the price down for 30 minutes can liquidate safe loans. In our test that took about 280,000 QMS. The low debt ceiling limits the gain.
- If the price falls faster than vaults are liquidated, or a vault is too small to be worth it, debt stays without enough QMS behind it.
- The demo market theft described above.

Also: USDC is treated as one dollar, block timestamps come from miners run by the QMS team, and there is no external audit. qUSD is a test token with no promise of holding one dollar.

## Run it

Contracts (Foundry for tests, Hardhat for deploy):

```bash
cd contracts
npm install
forge test --no-match-contract "Fork|HackTest"
forge test --match-contract "Fork|HackTest" --fork-url https://rpc.testnet.qms.finance
```

Deploy and keep the price fresh (needs `PRIVATE_KEY` in `.env` at the repo root):

```bash
npx hardhat run scripts/deploy.js --network qmsTestnet
npx hardhat run scripts/keeper.js --network qmsTestnet
```

On the live deployment a [GitHub Actions job](.github/workflows/keeper.yml) refreshes the price. GitHub can delay scheduled jobs, and then new loans pause until the next run.

Web app:

```bash
cd web
npm install
npm run dev
```

Browser tests run against a local fork and need Chrome and anvil: `npm run e2e`.
