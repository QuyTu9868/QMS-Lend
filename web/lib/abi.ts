import { parseAbi } from "viem";

export const vaultAbi = parseAbi([
  "function vaults(address) view returns (uint256 collateral, uint256 debt)",
  "function balanceOf(address) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function deposit() payable",
  "function depositAndMint(uint256 amount) payable",
  "function mint(uint256 amount)",
  "function repay(uint256 amount)",
  "function withdraw(uint256 amount)",
  "function liquidate(address owner)",
  "function redeem(address owner, uint256 amount)",
  "event Minted(address indexed owner, uint256 amount)",
  "event Liquidated(address indexed owner, address indexed liquidator, uint256 debt, uint256 collateral)",
  "event Redeemed(address indexed owner, address indexed redeemer, uint256 amount, uint256 collateral, uint256 fee)",
  "error OracleUnhealthy()",
  "error RatioTooLow()",
  "error NotLiquidatable()",
  "error DebtTooSmall()",
  "error DebtCeilingReached()",
  "error NotReady()",
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
]);

export const oracleAbi = parseAbi([
  "function read() view returns (uint256 price, bool healthy)",
  "function latest() view returns (uint32 time, uint256 cumulative)",
  "function setPrice(uint256 newPrice)",
  "error NotReady()",
]);

export const pairAbi = parseAbi([
  "function getReserves() view returns (uint112, uint112, uint32)",
  "event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)",
]);
