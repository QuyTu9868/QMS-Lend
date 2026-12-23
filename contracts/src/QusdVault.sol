// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

/// @title Lock native QMS, mint a test stablecoin. One vault per address.
/// @notice The token and the vault are one contract, so nothing else can ever mint. No owner, no upgrade.
/// @dev Total debt always equals totalSupply(). Debt and collateral use 18 decimals.
contract QusdVault is ERC20, ReentrancyGuard {
    struct Vault {
        uint256 collateral;
        uint256 debt;
    }

    uint256 public constant MIN_RATIO_PCT = 150;
    uint256 public constant LIQUIDATOR_PCT = 110; // liquidator receives debt value + 10%
    uint256 public constant REDEMPTION_FEE_BPS = 200; // never below the oracle's allowed gap, so a lagging price cannot be farmed

    IPriceOracle public immutable oracle;
    uint256 public immutable minDebt;
    uint256 public immutable debtCeiling;
    address public immutable treasury; // receives the redemption fee

    mapping(address => Vault) public vaults;

    error OracleUnhealthy();
    error RatioTooLow();
    error NotLiquidatable();
    error DebtTooSmall();
    error DebtCeilingReached();

    event Deposited(address indexed owner, uint256 amount);
    event Withdrawn(address indexed owner, uint256 amount);
    event Minted(address indexed owner, uint256 amount);
    event Repaid(address indexed owner, uint256 amount);
    event Liquidated(address indexed owner, address indexed liquidator, uint256 debt, uint256 collateral);
    event Redeemed(address indexed owner, address indexed redeemer, uint256 amount, uint256 collateral, uint256 fee);

    constructor(
        string memory name_,
        string memory symbol_,
        IPriceOracle oracle_,
        uint256 minDebt_,
        uint256 debtCeiling_,
        address treasury_
    ) ERC20(name_, symbol_) {
        oracle = oracle_;
        minDebt = minDebt_;
        debtCeiling = debtCeiling_;
        require(treasury_ != address(0), "no treasury");
        treasury = treasury_;
    }

    function deposit() public payable {
        vaults[msg.sender].collateral += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function depositAndMint(uint256 amount) external payable {
        deposit();
        mint(amount);
    }

    /// @notice Needs a healthy oracle.
    function mint(uint256 amount) public {
        Vault storage v = vaults[msg.sender];
        v.debt += amount;
        if (v.debt < minDebt) revert DebtTooSmall();
        _mint(msg.sender, amount);
        if (totalSupply() > debtCeiling) revert DebtCeilingReached();
        if (!_isSafe(v, _healthyPrice())) revert RatioTooLow();
        emit Minted(msg.sender, amount);
    }

    /// @notice Never needs the oracle. Repay everything or leave at least minDebt.
    /// type(uint256).max repays the whole debt, so a redemption landing first cannot make it revert.
    function repay(uint256 amount) external {
        Vault storage v = vaults[msg.sender];
        if (amount == type(uint256).max) amount = v.debt;
        _reduceDebt(v, amount);
        emit Repaid(msg.sender, amount);
    }

    /// @notice Free while there is no debt. With debt it needs a healthy oracle,
    /// otherwise a pushed up price could be used to take collateral out from under the debt.
    function withdraw(uint256 amount) external nonReentrant {
        Vault storage v = vaults[msg.sender];
        v.collateral -= amount;
        if (v.debt != 0 && !_isSafe(v, _healthyPrice())) revert RatioTooLow();
        emit Withdrawn(msg.sender, amount);
        _send(msg.sender, amount);
    }

    /// @notice Anyone repays the whole debt of a vault below 150% and takes collateral worth 110% of it.
    /// What is left stays in the vault for its owner. Needs a healthy oracle: a stale average can sit far
    /// from the market and would liquidate safe vaults. Anyone can call the oracle's update() first.
    function liquidate(address owner) external nonReentrant {
        Vault storage v = vaults[owner];
        uint256 price = _healthyPrice();
        if (_isSafe(v, price)) revert NotLiquidatable();
        uint256 debt = v.debt;
        uint256 taken = debt * LIQUIDATOR_PCT * 1e18 / (100 * price);
        if (taken > v.collateral) taken = v.collateral;
        v.collateral -= taken;
        v.debt = 0;
        _burn(msg.sender, debt);
        emit Liquidated(owner, msg.sender, debt, taken);
        _send(msg.sender, taken);
    }

    /// @notice Swap qUSD for QMS at the oracle price, out of the vault you choose, minus a 2% fee.
    function redeem(address owner, uint256 amount) external nonReentrant {
        Vault storage v = vaults[owner];
        uint256 value = amount * 1e18 / _healthyPrice();
        uint256 fee = value * REDEMPTION_FEE_BPS / 10_000;
        v.collateral -= value;
        _reduceDebt(v, amount);
        emit Redeemed(owner, msg.sender, amount, value - fee, fee);
        _send(treasury, fee);
        _send(msg.sender, value - fee);
    }

    /// @dev Burns from the caller, who may not be the vault owner (redemption).
    function _reduceDebt(Vault storage v, uint256 amount) private {
        v.debt -= amount;
        if (v.debt != 0 && v.debt < minDebt) revert DebtTooSmall();
        _burn(msg.sender, amount);
    }

    function _healthyPrice() private view returns (uint256) {
        (uint256 price, bool healthy) = oracle.read();
        if (!healthy) revert OracleUnhealthy();
        return price;
    }

    function _isSafe(Vault storage v, uint256 price) private view returns (bool) {
        return v.collateral * price * 100 >= v.debt * MIN_RATIO_PCT * 1e18;
    }

    function _send(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        require(ok, "QMS transfer failed");
    }
}
