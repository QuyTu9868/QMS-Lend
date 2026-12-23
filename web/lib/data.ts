"use client";
import { useEffect, useState } from "react";
import { BaseError, decodeEventLog, formatUnits, parseAbi, toEventSelector } from "viem";
import { usePublicClient, useReadContracts } from "wagmi";
import { useQuery } from "@tanstack/react-query";
import { oracleAbi, pairAbi, vaultAbi } from "./abi";
import { DEPLOY_BLOCK, LOCAL_RPC, Market, PAIR, qmsTestnet } from "./chain";

const erc20Events = parseAbi([
  "event Deposited(address indexed owner, uint256 amount)",
  "event Withdrawn(address indexed owner, uint256 amount)",
  "event Repaid(address indexed owner, uint256 amount)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
  "event Approval(address indexed owner, address indexed spender, uint256 value)",
]);

export const E18 = 10n ** 18n;
export const num = (v: bigint | undefined, digits = 2, decimals = 18) =>
  v === undefined ? "..." : Number(formatUnits(v, decimals)).toLocaleString("en-US", { maximumFractionDigits: digits });

/** Collateral ratio in percent, undefined without debt. */
export const ratio = (collateral: bigint, debt: bigint, price: bigint) =>
  debt === 0n ? undefined : Number((collateral * price * 100n) / (debt * E18));
/** Price at which a vault drops under 150%. */
export const liquidationPrice = (collateral: bigint, debt: bigint) =>
  collateral <= 0n || debt <= 0n ? undefined : (debt * 150n * E18) / (collateral * 100n);

export function useOracle(m: Market) {
  const { data } = useReadContracts({
    contracts: [
      { address: m.oracle, abi: oracleAbi, functionName: "read", chainId: qmsTestnet.id },
      { address: m.oracle, abi: oracleAbi, functionName: "latest", chainId: qmsTestnet.id },
      { address: PAIR, abi: pairAbi, functionName: "getReserves", chainId: qmsTestnet.id },
    ],
    query: { refetchInterval: 10_000 },
  });
  const read = data?.[0];
  const reserves = data?.[2]?.result;
  return {
    price: read?.result?.[0],
    healthy: read?.result?.[1],
    // read() reverts until one full window of history exists
    warming: !m.demo && read?.status === "failure",
    updatedAt: m.demo ? undefined : (data?.[1]?.result as readonly [number, bigint] | undefined)?.[0],
    poolUsdc: reserves?.[1],
    spot: reserves ? (reserves[1] * 10n ** 30n) / reserves[0] : undefined,
  };
}

// The public RPC only serves 100 blocks of logs per call, so logs come from the explorer.
const EXPLORER = qmsTestnet.blockExplorers.default.url;
const SWAP = toEventSelector("Swap(address,uint256,uint256,uint256,uint256,address)");

/** Timestamp of the newest swap among the pool's latest 50 events, 0 when there is none. */
export function useLastSwap() {
  const client = usePublicClient({ chainId: qmsTestnet.id });
  return useQuery({
    queryKey: ["lastSwap"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const res = await fetch(`${EXPLORER}/api/v2/addresses/${PAIR}/logs`);
      if (!res.ok) throw new Error("explorer");
      const { items } = (await res.json()) as { items: { topics: string[]; block_number: number }[] };
      const last = items.find((l) => l.topics[0] === SWAP);
      return last ? Number((await client!.getBlock({ blockNumber: BigInt(last.block_number) })).timestamp) : 0;
    },
  });
}

/** All events of a contract. The explorer returns at most 1000 per call, oldest first. */
async function allLogs(address: string) {
  type Raw = { data: `0x${string}`; topics: (`0x${string}` | null)[]; blockNumber: string; logIndex: string; transactionHash: string };
  const seen = new Map<string, Raw>();
  let from = Number(DEPLOY_BLOCK);
  for (;;) {
    const res = await fetch(`${EXPLORER}/api?module=logs&action=getLogs&address=${address}&fromBlock=${from}&toBlock=latest`);
    if (!res.ok) throw new Error("explorer");
    const page = ((await res.json()).result ?? []) as Raw[];
    for (const l of page) seen.set(l.transactionHash + l.logIndex, l);
    const next = page.length ? Number(page[page.length - 1].blockNumber) : from;
    if (page.length < 1000 || next === from) break;
    from = next;
  }
  return [...seen.values()].map((l) =>
    decodeEventLog({ abi: [...vaultAbi, ...erc20Events], data: l.data, topics: l.topics.filter(Boolean) as [`0x${string}`] }),
  );
}

export function useHistory(m: Market) {
  const client = usePublicClient({ chainId: qmsTestnet.id });
  return useQuery({
    queryKey: ["history", m.vault],
    refetchInterval: 30_000,
    queryFn: async () => {
      const logs = LOCAL_RPC
        ? await client!.getContractEvents({ address: m.vault, abi: vaultAbi, fromBlock: (await client!.getBlockNumber()) - 20n })
        : await allLogs(m.vault);
      const owners = [...new Set(logs.flatMap((l) => (l.eventName === "Minted" ? [(l.args as { owner: `0x${string}` }).owner] : [])))];
      const vaults = await Promise.all(
        owners.map(async (owner) => {
          const [collateral, debt] = await client!.readContract({ address: m.vault, abi: vaultAbi, functionName: "vaults", args: [owner] });
          return { owner, collateral, debt };
        }),
      );
      return {
        vaults,
        liquidations: logs.filter((l) => l.eventName === "Liquidated").length,
        redemptions: logs.filter((l) => l.eventName === "Redeemed").length,
        supply: await client!.readContract({ address: m.vault, abi: vaultAbi, functionName: "totalSupply" }),
        locked: await client!.getBalance({ address: m.vault }),
      };
    },
  });
}

export function useNow() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const id = setInterval(tick, 10_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export const ago = (from: number, now: number) => {
  const s = Math.max(0, now - from);
  return s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

const PLAIN: Record<string, string> = {
  OracleUnhealthy: "The price cannot be trusted right now, so this action is paused. Repaying still works.",
  RatioTooLow: "Not enough QMS locked: the vault must stay at 150% or more.",
  NotLiquidatable: "That vault is above 150%, so it cannot be liquidated.",
  DebtTooSmall: "A vault must owe at least 1, or nothing at all.",
  DebtCeilingReached: "The system debt limit is reached.",
  NotReady: "The price feed is still filling its first 30 minute window.",
  ERC20InsufficientBalance: "You do not hold enough stablecoin for this.",
};

export function explain(e: unknown) {
  if (!(e instanceof BaseError)) return "Something went wrong.";
  const named = e.walk((x) => !!(x as { data?: { errorName?: string } }).data?.errorName) as { data?: { errorName: string } } | null;
  const plain = named?.data && PLAIN[named.data.errorName];
  if (plain) return plain; // Panic and Error fall through to the checks below
  if (/underflow or overflow/i.test(e.message)) return "That is more than the vault holds now. Check the updated numbers and try again.";
  if (/insufficient funds|exceeds the balance/i.test(e.message)) return "Not enough QMS in your wallet. Get some from the faucet.";
  if (/rejected|denied/i.test(e.message)) return "You rejected the request in your wallet.";
  return e.shortMessage;
}
