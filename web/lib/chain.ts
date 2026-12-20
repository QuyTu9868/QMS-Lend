import { defineChain } from "viem";

export const qmsTestnet = defineChain({
  id: 19480,
  name: "QMS Testnet",
  nativeCurrency: { name: "QMS", symbol: "QMS", decimals: 18 },
  rpcUrls: { default: { http: [process.env.NEXT_PUBLIC_RPC_URL || "https://rpc.testnet.qms.finance"] } },
  blockExplorers: { default: { name: "QMSScan", url: "https://testnet.qmsscan.io" } },
});

/** Set only for tests against a local fork. */
export const LOCAL_RPC = process.env.NEXT_PUBLIC_RPC_URL;

export const PAIR = "0x4B27678442acd1C273dbA99E250eFdc6FEEBdB10";
export const DEPLOYER = "0x5aCB457616578fD84D114746da8c47FAA182cA43";
export const DEPLOY_BLOCK = 176190n;
export const ORACLE = "0x31F1d2E3D57253C993Bcfa76b12D0372A70BD65E";

export type Market = { demo: boolean; symbol: string; vault: `0x${string}`; oracle: `0x${string}` };
export const REAL: Market = { demo: false, symbol: "qUSD", oracle: ORACLE, vault: "0x681c993939BaEd7CE5C76f05df5C0592bA4905b1" };
export const DEMO: Market = {
  demo: true,
  symbol: "dqUSD",
  oracle: "0xb452e794E841521877F4A242Ce71c65a9A50A6fB",
  vault: "0x3a49E1278b6b6bAfa63960F80F9C589f19d59A50",
};
