// Keeper cho market that: cap nhat oracle, thanh ly vault yeu, ban QMS thu duoc tren QWAP.
// ONCE=1 chay mot vong. Chi thanh ly khi vi keeper du qUSD de tra no.
const { ethers, network } = require("hardhat");

const ROUTER = "0x59Ca63b6C1e0B42377edB27d93AA9c1a211f1cb1";
const WQMS = "0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34";
const USDC = "0xDd4D61DF875cc613E1372c78827a5F4C2741bf11";
const ROUTER_ABI = [
  "function WQMS() view returns (address)",
  "function swapExactETHForTokens(uint256,address[],address,uint256) payable returns (uint256[])",
];

async function main() {
  const d = require(`../deployments/${network.name}.json`);
  const [me] = await ethers.getSigners();
  const oracle = await ethers.getContractAt("QwapTwapOracle", d.oracle);
  const vault = await ethers.getContractAt("QusdVault", d.vault);
  const router = new ethers.Contract(ROUTER, ROUTER_ABI, me);
  if ((await router.WQMS()) !== WQMS) throw new Error("router does not wrap the expected WQMS");

  const owners = new Set();
  let from = d.block;

  async function tick() {
    const now = (await ethers.provider.getBlock("latest")).timestamp;
    const [last] = await oracle.latest();
    if (now - Number(last) >= Number(await oracle.window())) {
      await (await oracle.update()).wait(2);
      console.log(new Date().toISOString(), "oracle updated");
    }

    const head = await ethers.provider.getBlockNumber();
    // RPC cong khai chi cho doc log 100 block moi lan
    for (; from <= head; from += 100) {
      const to = Math.min(from + 99, head);
      for (const e of await vault.queryFilter(vault.filters.Minted(), from, to)) owners.add(e.args.owner);
    }
    from = head + 1;
    if (owners.size === 0) return;

    const [price, healthy] = await oracle.read();
    for (const owner of owners) {
      const [collateral, debt] = await vault.vaults(owner);
      if (debt === 0n || collateral * price * 100n >= debt * 150n * 10n ** 18n) continue;
      let taken = (debt * 110n * 10n ** 18n) / (100n * price);
      if (taken > collateral) taken = collateral;
      if ((taken * price) / 10n ** 18n <= debt) continue; // no xau: thanh ly se lo
      if ((await vault.balanceOf(me.address)) < debt) {
        console.log("vault", owner, "is liquidatable but keeper lacks qUSD:", ethers.formatEther(debt));
        continue;
      }
      await (await vault.liquidate(owner)).wait(2);
      console.log("liquidated", owner, "debt", ethers.formatEther(debt), "got QMS", ethers.formatEther(taken));
      // oracle khong healthy (gia lech): giu QMS, khong ban vao gia xau
      if (!healthy) continue;
      const minUsdc = (taken * price * 95n) / 100n / 10n ** 30n; // toi da truot 5% so voi gia oracle
      try {
        const tx = await router.swapExactETHForTokens(minUsdc, [WQMS, USDC], me.address, now + 600, { value: taken });
        await tx.wait(2);
        console.log("sold on QWAP", tx.hash);
      } catch (e) {
        console.log("sell skipped:", e.shortMessage || e.message);
      }
    }
  }

  for (;;) {
    try {
      await tick();
    } catch (e) {
      console.log(new Date().toISOString(), "tick failed:", e.shortMessage || e.message);
      if (process.env.ONCE) process.exitCode = 1; // de job tren cloud bao do
    }
    if (process.env.ONCE) return;
    await new Promise((r) => setTimeout(r, 60_000));
  }
}

main().catch((e) => {
  console.error(e.shortMessage || e.message);
  process.exit(1);
});
