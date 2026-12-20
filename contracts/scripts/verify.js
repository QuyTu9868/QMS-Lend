const hre = require("hardhat");
const d = require("../deployments/qmsTestnet.json");
const e = hre.ethers.parseEther;

async function main() {
  const vault = (name, symbol, oracle, ceiling) => [name, symbol, oracle, e("1"), ceiling, d.deployer];
  const list = [
    [d.oracle, ["0x4B27678442acd1C273dbA99E250eFdc6FEEBdB10", 1800, 7200, 200, 10000000000n]],
    [d.vault, vault("QMS Lend USD", "qUSD", d.oracle, e("5000"))],
    [d.demoOracle, []],
    [d.demoVault, vault("DEMO QMS Lend USD", "dqUSD", d.demoOracle, hre.ethers.MaxUint256)],
  ];
  for (const [address, constructorArguments] of list) {
    try {
      await hre.run("verify:verify", { address, constructorArguments });
    } catch (err) {
      console.log(address, err.message);
    }
  }
}
main();
