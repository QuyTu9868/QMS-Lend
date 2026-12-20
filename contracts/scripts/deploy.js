// ACTION=check xem truoc (chi doc). Khong co ACTION thi deploy.
const fs = require("fs");
const { ethers, network } = require("hardhat");

const PAIR = "0x4B27678442acd1C273dbA99E250eFdc6FEEBdB10"; // QWAP WQMS/USDC
const WINDOW = 30 * 60;
const MAX_AGE = 2 * 60 * 60;
const MAX_DEVIATION_BPS = 200; // khong lon hon phi redeem cua vault
const MIN_USDC = ethers.parseUnits("10000", 6);
const MIN_DEBT = ethers.parseEther("1");
const CEILING = ethers.parseEther("5000"); // thap de dap gia pool khong co loi
// demo oracle ai cung dat gia duoc, co tran la bi khoa chet
const DEMO_CEILING = ethers.MaxUint256;

async function main() {
  const [me] = await ethers.getSigners();
  const { chainId } = await ethers.provider.getNetwork();
  console.log("chain", chainId.toString(), "deployer", me.address);
  console.log("balance", ethers.formatEther(await ethers.provider.getBalance(me.address)), "QMS");
  if (process.env.ACTION === "check") return;

  const file = `deployments/${network.name}.json`;
  const out = { chainId: Number(chainId), deployer: me.address, block: await ethers.provider.getBlockNumber() };
  async function deploy(key, name, ...args) {
    const c = await (await ethers.getContractFactory(name)).deploy(...args);
    await c.deploymentTransaction().wait(2);
    out[key] = await c.getAddress();
    fs.mkdirSync("deployments", { recursive: true });
    fs.writeFileSync(file, JSON.stringify(out, null, 2)); // luu ngay, loi giua chung khong mat dia chi
    console.log(key, out[key]);
    return out[key];
  }
  const oracle = await deploy("oracle", "QwapTwapOracle", PAIR, WINDOW, MAX_AGE, MAX_DEVIATION_BPS, MIN_USDC);
  await deploy("vault", "QusdVault", "QMS Lend USD", "qUSD", oracle, MIN_DEBT, CEILING, me.address);
  const demo = await deploy("demoOracle", "DemoOracle");
  await deploy("demoVault", "QusdVault", "DEMO QMS Lend USD", "dqUSD", demo, MIN_DEBT, DEMO_CEILING, me.address);
}

main().catch((e) => {
  console.error(e.shortMessage || e.message);
  process.exit(1);
});
