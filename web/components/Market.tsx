"use client";
import { useState } from "react";
import { parseEther } from "viem";
import { useAccount, useBalance, useReadContracts, useSwitchChain } from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { oracleAbi, vaultAbi } from "@/lib/abi";
import { Market as M, qmsTestnet } from "@/lib/chain";
import { E18, ago, liquidationPrice, num, ratio, useHistory, useLastSwap, useNow, useOracle } from "@/lib/data";
import { useTx } from "@/lib/tx";

const amount = (s: string) => {
  try {
    // "1,5" means 1.5; "1,000" stays invalid rather than being read as 1
    const v = parseEther(s.trim().replace(/^(\d+),(\d{1,2})$/, "$1.$2") || "0");
    return v > 0n ? v : 0n;
  } catch {
    return 0n;
  }
};

export function Market({ market: m }: { market: M }) {
  const { address, chainId, isConnected } = useAccount();
  const { switchChain } = useSwitchChain();
  const oracle = useOracle(m);
  const swap = useLastSwap();
  const history = useHistory(m);
  const now = useNow();
  const tx = useTx();
  const { data: qms } = useBalance({ address, chainId: qmsTestnet.id, query: { refetchInterval: 10_000 } });
  const { data, refetch } = useReadContracts({
    contracts: [
      { address: m.vault, abi: vaultAbi, functionName: "vaults", args: [address!], chainId: qmsTestnet.id },
      { address: m.vault, abi: vaultAbi, functionName: "balanceOf", args: [address!], chainId: qmsTestnet.id },
    ],
    query: { enabled: !!address, refetchInterval: 10_000 },
  });
  const [collateral, debt] = data?.[0]?.result ?? [0n, 0n];
  const balance = data?.[1]?.result ?? 0n;

  const [want, setWant] = useState("");
  const [target, setTarget] = useState("");
  const [redeemText, setRedeemText] = useState("");

  const price = oracle.price;
  const borrow = amount(want);
  const newDebt = debt + borrow;
  // lock enough to start at 200%, well clear of the 150% liquidation line
  const needed = price && borrow ? (newDebt * 2n * E18 + price - 1n) / price : 0n;
  const lock = needed > collateral ? needed - collateral : 0n;
  const blocked = oracle.healthy !== true;
  const short = !!qms && lock + E18 / 100n > qms.value; // keep 0.01 QMS for gas

  const myRatio = price && debt > 0n ? ratio(collateral, debt, price) : undefined;
  const underwater = myRatio !== undefined && myRatio < 150;
  const health = myRatio === undefined ? ["No loan", ""] : underwater ? ["Can be liquidated", "bad"] : myRatio < 180 ? ["Careful", "warn"] : ["Safe", "good"];

  // the screen can lag behind the chain, so ask again before paying
  async function payBack() {
    const fresh = (await refetch()).data?.[0]?.result?.[1];
    if (fresh === 0n) return tx.say("Pay back: already paid. You can take your QMS back.");
    await tx.send("Pay back", call("repay", [fresh ?? debt]));
  }

  const call = (functionName: string, args: unknown[] = [], value?: bigint) => ({ address: m.vault, abi: vaultAbi, functionName, args, value });
  const setPrice = (value: string) => tx.send("Set demo price", { address: m.oracle, abi: oracleAbi, functionName: "setPrice", args: [parseEther(value)] });

  const open = history.data?.vaults.filter((v) => v.debt > 0n) ?? [];
  const chosen = open.find((v) => v.owner === target);
  const redeem = amount(redeemText);
  // the vault must owe 0 or at least 1 after a redemption
  const redeemBad = !chosen || redeem === 0n || redeem > chosen.debt || (redeem < chosen.debt && chosen.debt - redeem < E18);
  const canLiquidate = !!chosen && !!price && !blocked && balance >= chosen.debt && chosen.collateral * price * 100n < chosen.debt * 150n * E18;

  const ready = isConnected && chainId === qmsTestnet.id;

  return (
    <main className="page narrow">
      <h1>{m.demo ? "Practice market" : "Borrow test dollars with your QMS"}</h1>
      <p className="lead">
        It works like a pawn shop. You leave QMS as a deposit and get {m.symbol} (a test dollar). Pay the {m.symbol} back and your QMS returns.
      </p>

      {!m.demo && oracle.healthy !== true && (
        <p className="notice warn">
          {oracle.warming || oracle.healthy === false
            ? "The price is being refreshed, so new loans are paused for up to 30 minutes. Paying back still works. You can try the Demo market meanwhile."
            : "Checking the price..."}
        </p>
      )}

      {m.demo && (
        <p className="notice warn">
          Anyone can change the price here, so anyone can take your deposit. It is real test QMS: borrow small amounts only.
        </p>
      )}

      {!ready && (
        <div className="card connect">
          <p>{isConnected ? "Your wallet is on another network." : "Connect your wallet to start."}</p>
          {isConnected ? (
            <button type="button" className="btn" onClick={() => switchChain({ chainId: qmsTestnet.id })}>
              Switch to QMS Testnet
            </button>
          ) : (
            <ConnectButton />
          )}
        </div>
      )}

      <dl className="stats">
        <div><dt>QMS price</dt><dd>{num(price, 4)} <small>USD</small></dd></div>
        <div><dt>Your deposit</dt><dd>{num(collateral)} <small>QMS</small></dd></div>
        <div><dt>You owe</dt><dd>{num(debt)} <small>{m.symbol}</small></dd></div>
        <div>
          <dt>Health</dt>
          <dd className={health[1]}>{myRatio === undefined ? health[0] : `${myRatio}%`}</dd>
          {myRatio !== undefined && <p className={health[1]}>{health[0]}</p>}
        </div>
      </dl>

      <section className="card" aria-labelledby="borrow">
        <h2 id="borrow">Borrow</h2>
        <div className="field">
          <label>
            <span>How many {m.symbol} do you want? (at least 1)</span>
            <input inputMode="decimal" value={want} onChange={(e) => setWant(e.target.value)} placeholder="0" />
          </label>
        </div>
        {want.trim() && borrow === 0n && <p className="bad">Type a number like 10 or 1.5.</p>}
        {borrow > 0n && price ? (
          <p>
            You deposit <b>{num(lock, 4)} QMS</b>. You could lose it only if QMS falls below <b>{num(liquidationPrice(collateral + lock, newDebt), 4)} USD</b>.
            {short && <span className="bad"> Your wallet has only {num(qms?.value)} QMS. Borrow less or get more from the faucet.</span>}
          </p>
        ) : (
          <p className="muted">
            The page works out the deposit for you: QMS worth twice the loan. No interest.{" "}
            <a href="https://faucet.testnet.qms.finance" target="_blank" rel="noreferrer">Get test QMS</a>
          </p>
        )}
        <button
          type="button"
          className="btn wide"
          disabled={!ready || tx.busy || borrow === 0n || newDebt < E18 || blocked || short}
          onClick={async () => {
            const done = await tx.send("Borrow", lock > 0n ? call("depositAndMint", [borrow], lock) : call("mint", [borrow]));
            if (done) setWant("");
          }}
        >
          Borrow
        </button>
        <p className="muted">
          Anyone holding {m.symbol} can also pay off part of your loan and take QMS of the same value plus a 2% fee from your deposit (redeem).
        </p>
      </section>

      {(debt > 0n || collateral > 0n) && (
        <section className="card" aria-labelledby="back">
          <h2 id="back">{debt > 0n ? "Pay back" : "Take your QMS"}</h2>
          {debt > 0n ? (
            <>
              <p>Step 1: pay back the loan. Step 2: take your QMS. You have {num(balance)} {m.symbol}.</p>
              {balance < debt && <p className="bad">You need {num(debt)} {m.symbol} to pay this back.</p>}
              <button type="button" className="btn wide" disabled={!ready || tx.busy || balance < debt} onClick={payBack}>
                Pay back {num(debt)} {m.symbol}
              </button>
            </>
          ) : (
            <button type="button" className="btn wide" disabled={!ready || tx.busy} onClick={() => tx.send("Withdraw", call("withdraw", [collateral]))}>
              Take back {num(collateral, 4)} QMS
            </button>
          )}
        </section>
      )}

      <p className={`result ${tx.error ? "bad" : ""}`} role="status">
        {tx.text}
      </p>

      {m.demo && (
        <section className="card" aria-labelledby="drop">
          <h2 id="drop">See what happens when the price drops</h2>
          <p>Borrow first, then crash the price. Your health turns red and your deposit can be sold to cover the loan.</p>
          <div className="buttons">
            <button type="button" className="btn" disabled={!ready || tx.busy} onClick={() => setPrice("0.2")}>Crash price to 0.2</button>
            <button type="button" className="btn" disabled={!ready || tx.busy} onClick={() => setPrice("0.5")}>Restore price to 0.5</button>
            {underwater && (
              <button type="button" className="btn danger" disabled={!ready || tx.busy || balance < debt} onClick={() => tx.send("Liquidate", call("liquidate", [address]))}>
                Liquidate my loan
              </button>
            )}
          </div>
        </section>
      )}

      {!m.demo && (
        <p className="muted source">
          Price: 30 minute average of the QWAP WQMS/USDC pool, which holds {num(oracle.poolUsdc, 0, 6)} USDC.
          {oracle.updatedAt && now ? ` Updated ${ago(oracle.updatedAt, now)}.` : ""}
          {swap.data && now ? ` Last swap ${ago(swap.data, now)}.` : ""}
        </p>
      )}

      <details className="card">
        <summary>Advanced: for bots and other people</summary>
        <p className="muted">Redeem swaps {m.symbol} for QMS out of someone&apos;s deposit (2% fee). Liquidate pays off a loan under 150% and takes QMS worth 110% of it.</p>
        <div className="field">
          <label>
            <span>Vault</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">{open.length ? "Choose a vault" : "No open loans"}</option>
              {open.map((v) => (
                <option key={v.owner} value={v.owner}>
                  {v.owner.slice(0, 6)}…{v.owner.slice(-4)} owes {num(v.debt)}
                  {v.owner === address ? " (yours)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="field">
          <label>
            <span>{m.symbol} to redeem</span>
            <input inputMode="decimal" value={redeemText} onChange={(e) => setRedeemText(e.target.value)} placeholder="0" />
          </label>
          {chosen && <span className="muted">Up to {num(chosen.debt)}. The vault must owe nothing or at least 1 after.</span>}
        </div>
        <div className="buttons">
          <button type="button" className="btn" disabled={!ready || tx.busy || blocked || redeemBad || redeem > balance} onClick={() => tx.send("Redeem", call("redeem", [target, redeem]))}>
            Redeem
          </button>
          <button
            type="button"
            className="btn"
            disabled={!ready || tx.busy || !canLiquidate}
            onClick={() => tx.send("Liquidate", call("liquidate", [target]))}
          >
            Liquidate
          </button>
        </div>
      </details>
    </main>
  );
}
