# QMS Lend

Lock QMS, borrow a test stablecoin (qUSD), and pay it back to get your QMS again. The price comes from an on-chain 30 minute average of the QWAP WQMS/USDC pool, and any other contract can read it.

**App:** https://qmslend.dpdns.org (QMS Testnet, chain id 19480. Get test QMS from the [faucet](https://faucet.testnet.qms.finance).)

**Demo video:** [docs/demo.mp4](docs/demo.mp4) (about 3.5 minutes, captions, no sound). Recorded by a script on the live site with a test wallet of the builder: the transactions are real, the wallet popup is not shown, and playback is sped up 1.3x.

## Contracts

All verified on QMSScan. No owner, no upgrade.

| Contract | Address |
|---|---|
| QwapTwapOracle | [0x43ef6d5eeEE10F1Ee6a19dc149633411d44CA632](https://testnet.qmsscan.io/address/0x43ef6d5eeEE10F1Ee6a19dc149633411d44CA632) |
| QusdVault (qUSD) | [0x76E3caA727051Aef1C05a7EFDaf10e08118A6D86](https://testnet.qmsscan.io/address/0x76E3caA727051Aef1C05a7EFDaf10e08118A6D86) |
| DemoOracle | [0x0d7d55563bD54B7536Cb71255c2F6a1abdBcEf01](https://testnet.qmsscan.io/address/0x0d7d55563bD54B7536Cb71255c2F6a1abdBcEf01) |
| Demo vault (dqUSD) | [0xE1B761b4bF292Bcd6f8c6EB8288fc714E1BcC7fe](https://testnet.qmsscan.io/address/0xE1B761b4bF292Bcd6f8c6EB8288fc714E1BcC7fe) |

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
- Liquidation used to work on a stale price. After hours without `update()` the average lagged the market, and a vault at 200% could be liquidated. Liquidation now needs a healthy price; anyone can call `update()` first.
- A redemption landing just before a full repay made the repay revert. `repay(type(uint256).max)` now pays whatever is owed.

Still open:
- Someone who sells enough QMS into the pool and holds the price down until the 30 minute average catches up can liquidate safe loans. In our test that took about 280,000 QMS. The low debt ceiling limits the gain.
- If the price falls faster than vaults are liquidated, or a vault is too small to be worth it, debt stays without enough QMS behind it.
- The demo market theft described above.
- Liquidation repays the whole debt, and qUSD only comes from minting under the 5,000 ceiling. If one vault holds most of the ceiling, nobody can mint enough to liquidate it. Partial liquidation is in the 90 day plan.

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
