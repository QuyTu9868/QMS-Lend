"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { qmsTestnet } from "./chain";
import { explain } from "./data";

/** Simulate first so a doomed call never asks for a signature, then wait for 2 blocks. */
export function useTx() {
  const config = useConfig();
  const client = useQueryClient();
  const { address } = useAccount();
  const [state, setState] = useState<{ busy: boolean; text: string; error?: boolean }>({ busy: false, text: "" });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function send(label: string, call: any) {
    try {
      setState({ busy: true, text: `${label}: checking...` });
      const { request } = await simulateContract(config, { ...call, account: address, chainId: qmsTestnet.id });
      setState({ busy: true, text: `${label}: confirm in your wallet` });
      const hash = await writeContract(config, request);
      setState({ busy: true, text: `${label}: waiting for the chain (about 20 s)` });
      let replaced = ""; // "repriced" is a speed up of the same call, the other two are not our call
      const receipt = await waitForTransactionReceipt(config, { hash, confirmations: 2, onReplaced: (r) => (replaced = r.reason) });
      if (replaced === "cancelled" || replaced === "replaced") {
        setState({ busy: false, text: `${label}: not done, the transaction was ${replaced} in your wallet`, error: true });
        await client.invalidateQueries();
        return false;
      }
      if (receipt.status !== "success") throw new Error("reverted");
      await client.invalidateQueries();
      setState({ busy: false, text: `${label}: done` });
      return true;
    } catch (e) {
      setState({ busy: false, text: `${label}: ${explain(e)}`, error: true });
      await client.invalidateQueries(); // a refused call usually means the screen is out of date
      return false;
    }
  }
  return { ...state, send, say: (text: string) => setState({ busy: false, text }) };
}
