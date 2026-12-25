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
/** The builder's own wallets (deployer and two test wallets), left out of the user count. */
export const BUILDER_WALLETS = [DEPLOYER, "0x18F7719E18e3644a2fEF5f14F7B820Af5544aB0e", "0xE35774E7B88F1b6e9840E64FFad95e55fF3aF9E4"].map((a) => a.toLowerCase());
export const DEPLOY_BLOCK = 199936n;
export const ORACLE = "0x43ef6d5eeEE10F1Ee6a19dc149633411d44CA632";

export type Market = { demo: boolean; symbol: string; vault: `0x${string}`; oracle: `0x${string}` };
export const REAL: Market = { demo: false, symbol: "qUSD", oracle: ORACLE, vault: "0x76E3caA727051Aef1C05a7EFDaf10e08118A6D86" };
export const DEMO: Market = {
  demo: true,
  symbol: "dqUSD",
  oracle: "0x0d7d55563bD54B7536Cb71255c2F6a1abdBcEf01",
  vault: "0xE1B761b4bF292Bcd6f8c6EB8288fc714E1BcC7fe",
};
