"use client";
import { BUILDER_WALLETS, DEMO, Market, REAL, qmsTestnet } from "@/lib/chain";
import { num, ratio, useHistory, useOracle } from "@/lib/data";

const link = (a: string) => `${qmsTestnet.blockExplorers.default.url}/address/${a}`;

function Board({ market: m }: { market: Market }) {
  const { data, isError } = useHistory(m);
  const { price } = useOracle(m);
  const open = data?.vaults.filter((v) => v.debt > 0n) ?? [];
  const outside = data?.vaults.filter((v) => !BUILDER_WALLETS.includes(v.owner.toLowerCase())).length;
  return (
    <section className="card">
      <h2>{m.demo ? "Demo market" : "Main market"}</h2>
      <p>
        <a href={link(m.vault)} target="_blank" rel="noreferrer">Vault contract</a> ·{" "}
        <a href={link(m.oracle)} target="_blank" rel="noreferrer">Oracle contract</a>
      </p>
      {isError && <p className="bad">Could not read the chain. Retrying.</p>}
      <dl className="rows">
        <div><dt>QMS locked</dt><dd>{num(data?.locked)}</dd></div>
        <div><dt>{m.symbol} in circulation</dt><dd>{num(data?.supply)}</dd></div>
        <div><dt>Open vaults</dt><dd>{data ? open.length : "..."}</dd></div>
        <div><dt>Wallets that borrowed, including the builder&apos;s</dt><dd>{data?.vaults.length ?? "..."}</dd></div>
        <div><dt>Wallets that borrowed, not counting the builder</dt><dd>{outside ?? "..."}</dd></div>
        <div><dt>Liquidations</dt><dd>{data?.liquidations ?? "..."}</dd></div>
        <div><dt>Redemptions</dt><dd>{data?.redemptions ?? "..."}</dd></div>
      </dl>
      {data && open.length === 0 && <p>No open vaults yet.</p>}
      {open.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>Vault</th><th>QMS</th><th>Debt</th><th>Ratio</th></tr></thead>
            <tbody>
              {open.map((v) => (
                <tr key={v.owner}>
                  <td><a href={link(v.owner)} target="_blank" rel="noreferrer">{v.owner.slice(0, 6)}…{v.owner.slice(-4)}</a></td>
                  <td>{num(v.collateral)}</td>
                  <td>{num(v.debt)}</td>
                  <td>{price ? `${ratio(v.collateral, v.debt, price)}%` : "..."}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function Page() {
  return (
    <main className="page narrow">
      <h1>Everything here is read from chain events.</h1>
      <p>Testnet numbers, no database, nothing typed in by hand.</p>
      <Board market={REAL} />
      <Board market={DEMO} />
    </main>
  );
}
