import { ORACLE, PAIR } from "@/lib/chain";

const SAMPLE = `interface IPriceOracle {
    /// USD per 1 QMS scaled by 1e18, and whether it should back new risk.
    function read() external view returns (uint256 price, bool healthy);
}

contract UsesQmsPrice {
    IPriceOracle constant ORACLE = IPriceOracle(${ORACLE});

    function usdValue(uint256 qmsAmount) external view returns (uint256) {
        (uint256 price, bool healthy) = ORACLE.read();
        require(healthy, "price not trusted");
        return qmsAmount * price / 1e18;
    }
}`;

export default function Page() {
  return (
    <main className="page narrow">
      <h1>A QMS price any contract can read.</h1>
      <p>
        A time weighted average of the QWAP WQMS/USDC pool (<code>{PAIR}</code>), with USDC treated as one dollar. No owner, no way to type a
        price in. Oracle address on QMS Testnet: <code>{ORACLE}</code>.
      </p>
      <h2>Read it</h2>
      <pre><code>{SAMPLE}</code></pre>
      <p>
        <code>read()</code> reverts until 30 minutes of history exist. Anyone may call <code>update()</code> to save a new checkpoint. It does
        nothing if the last one is younger than 30 minutes.
      </p>
      <h2>When is it not trusted?</h2>
      <ul>
        <li>The average covers more than 2 hours, because nobody called <code>update()</code>.</li>
        <li>The current pool price is more than 2% away from the average.</li>
        <li>The pool holds less than 10,000 USDC.</li>
      </ul>
      <h2>Limits you should know</h2>
      <ul>
        <li>This is a testnet pool traded with free test tokens, in bursts. The oracle reports the pool, not a real market price for QMS.</li>
        <li>Moving the pool price to 2x takes about 41% of its reserves. Test tokens are free, so on testnet that cost protects nothing.</li>
        <li>Block producers set timestamps, and the QMS team runs all miners today.</li>
        <li>Liquidation still works when the price is not trusted, so a crash can be cleared. A pushed down thin pool could therefore liquidate someone unfairly.</li>
        <li>If the price falls faster than vaults are liquidated, debt can end up without enough QMS behind it.</li>
        <li>The contracts have tests and static analysis, but no external audit. qUSD is a test token with no promise of staying at one dollar.</li>
      </ul>
    </main>
  );
}
