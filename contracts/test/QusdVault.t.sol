// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {QusdVault} from "../src/QusdVault.sol";
import {DemoOracle} from "../src/DemoOracle.sol";
import {IPriceOracle} from "../src/interfaces/IPriceOracle.sol";

contract MockOracle is IPriceOracle {
    uint256 public price = 0.5e18;
    bool public healthy = true;

    function set(uint256 p, bool h) external {
        (price, healthy) = (p, h);
    }

    function read() external view returns (uint256, bool) {
        return (price, healthy);
    }
}

contract QusdVaultTest is Test {
    MockOracle oracle;
    QusdVault vault;
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address treasury = makeAddr("treasury");

    function setUp() public {
        oracle = new MockOracle();
        vault = new QusdVault("Test qUSD", "qUSD", oracle, 10e18, 1000e18, treasury);
        vm.deal(alice, 10_000e18);
        vm.deal(bob, 10_000e18);
    }

    function _open(address who, uint256 collateral, uint256 debt) internal {
        vm.prank(who);
        vault.depositAndMint{value: collateral}(debt);
    }

    function _vault(address who) internal view returns (uint256, uint256) {
        return vault.vaults(who);
    }

    function test_mintUpTo150Percent() public {
        _open(alice, 300e18, 100e18); // 150 USD backs 100
        assertEq(vault.balanceOf(alice), 100e18);
        vm.prank(alice);
        vm.expectRevert(QusdVault.RatioTooLow.selector);
        vault.mint(1);
    }

    function test_minDebtAndCeiling() public {
        vm.startPrank(alice);
        vm.expectRevert(QusdVault.DebtTooSmall.selector);
        vault.depositAndMint{value: 100e18}(9e18);
        vm.expectRevert(QusdVault.DebtCeilingReached.selector);
        vault.depositAndMint{value: 5000e18}(1001e18);
        vault.depositAndMint{value: 100e18}(20e18);
        vm.expectRevert(QusdVault.DebtTooSmall.selector);
        vault.repay(11e18);
        vault.repay(20e18);
        vault.withdraw(100e18);
        vm.stopPrank();
        assertEq(alice.balance, 10_000e18);
    }

    function test_unhealthyOracleBlocksRiskButNotExit() public {
        _open(alice, 600e18, 100e18);
        oracle.set(0.5e18, false);
        vm.startPrank(alice);
        vm.expectRevert(QusdVault.OracleUnhealthy.selector);
        vault.mint(10e18);
        vm.expectRevert(QusdVault.OracleUnhealthy.selector);
        vault.withdraw(1e18);
        vm.expectRevert(QusdVault.OracleUnhealthy.selector);
        vault.redeem(alice, 10e18);
        vault.deposit{value: 1e18}();
        vault.repay(100e18);
        vault.withdraw(601e18);
        vm.stopPrank();
    }

    function test_liquidation() public {
        _open(alice, 300e18, 100e18);
        _open(bob, 2000e18, 100e18);
        vm.startPrank(bob);
        vm.expectRevert(QusdVault.NotLiquidatable.selector);
        vault.liquidate(alice);
        oracle.set(0.4e18, false); // a stale or off-market price cannot liquidate
        vm.expectRevert(QusdVault.OracleUnhealthy.selector);
        vault.liquidate(alice);
        oracle.set(0.4e18, true);
        uint256 before = bob.balance;
        vault.liquidate(alice);
        vm.stopPrank();
        assertEq(bob.balance - before, 275e18); // 110 USD at 0.4
        (uint256 c, uint256 d) = _vault(alice);
        assertEq(c, 25e18);
        assertEq(d, 0);
        assertEq(vault.balanceOf(bob), 0);
    }

    function test_liquidationWhenCollateralIsShort() public {
        _open(alice, 300e18, 100e18);
        _open(bob, 2000e18, 100e18);
        oracle.set(0.1e18, true);
        uint256 before = bob.balance;
        vm.prank(bob);
        vault.liquidate(alice);
        assertEq(bob.balance - before, 300e18);
    }

    function test_repayMaxClearsDebtAfterARedemption() public {
        _open(alice, 600e18, 100e18);
        vm.prank(alice);
        vault.transfer(bob, 10e18);
        vm.prank(bob);
        vault.redeem(alice, 1); // lands before the owner's full repay
        vm.prank(bob);
        vault.transfer(alice, 10e18 - 1);
        vm.prank(alice);
        vault.repay(type(uint256).max);
        (, uint256 d) = _vault(alice);
        assertEq(d, 0);
    }

    function test_redeemPaysAtOraclePriceMinusFee() public {
        _open(alice, 600e18, 100e18);
        vm.prank(alice);
        vault.transfer(bob, 40e18);
        uint256 before = bob.balance;
        vm.prank(bob);
        vault.redeem(alice, 40e18);
        assertEq(bob.balance - before, 78.4e18); // 80 QMS minus 2%
        assertEq(treasury.balance, 1.6e18);
        (uint256 c, uint256 d) = _vault(alice);
        assertEq(c, 520e18);
        assertEq(d, 60e18);
    }

    function test_demoMarketLiquidationWithOneWallet() public {
        DemoOracle demo = new DemoOracle();
        QusdVault market = new QusdVault("DEMO qUSD", "dqUSD", demo, 10e18, 1000e18, treasury);
        vm.startPrank(alice);
        market.depositAndMint{value: 300e18}(100e18);
        demo.setPrice(0.3e18);
        market.liquidate(alice);
        vm.stopPrank();
        assertEq(market.totalSupply(), 0);
        vm.expectRevert("out of range");
        demo.setPrice(0);
    }

    function testFuzz_neverMintsUnder150(uint96 collateral, uint96 debt, uint64 price) public {
        oracle.set(bound(price, 1e15, 10e18), true);
        vm.deal(alice, collateral);
        vm.prank(alice);
        try vault.depositAndMint{value: collateral}(debt) {
            assertGe(uint256(collateral) * oracle.price() * 100, uint256(debt) * 150 * 1e18);
        } catch {}
    }
}

// Random actions by three users; the accounting must always add up.
contract Handler is Test {
    QusdVault public vault;
    MockOracle public oracle;
    address[3] public users = [address(0xA1), address(0xA2), address(0xA3)];

    constructor(QusdVault v, MockOracle o) {
        (vault, oracle) = (v, o);
    }

    function open(uint256 who, uint256 collateral, uint256 debt) external {
        address u = users[who % 3];
        collateral = bound(collateral, 0, 2000e18);
        vm.deal(u, collateral);
        vm.prank(u);
        try vault.depositAndMint{value: collateral}(bound(debt, 0, 400e18)) {} catch {}
    }

    function repay(uint256 who, uint256 amount) external {
        vm.prank(users[who % 3]);
        try vault.repay(bound(amount, 0, 400e18)) {} catch {}
    }

    function withdraw(uint256 who, uint256 amount) external {
        vm.prank(users[who % 3]);
        try vault.withdraw(bound(amount, 0, 2000e18)) {} catch {}
    }

    function liquidate(uint256 who, uint256 target) external {
        vm.prank(users[who % 3]);
        try vault.liquidate(users[target % 3]) {} catch {}
    }

    function redeem(uint256 who, uint256 target, uint256 amount) external {
        vm.prank(users[who % 3]);
        try vault.redeem(users[target % 3], bound(amount, 0, 400e18)) {} catch {}
    }

    function move(uint256 price, bool healthy) external {
        oracle.set(bound(price, 0.05e18, 2e18), healthy);
    }
}

contract QusdVaultInvariantTest is Test {
    Handler handler;
    QusdVault vault;

    function setUp() public {
        MockOracle oracle = new MockOracle();
        vault = new QusdVault("Test qUSD", "qUSD", oracle, 10e18, 1000e18, address(0xFEE));
        handler = new Handler(vault, oracle);
        targetContract(address(handler));
    }

    function invariant_booksAddUp() public view {
        uint256 collateral;
        uint256 debt;
        for (uint256 i; i < 3; i++) {
            (uint256 c, uint256 d) = vault.vaults(handler.users(i));
            collateral += c;
            debt += d;
            assertTrue(d == 0 || d >= vault.minDebt());
        }
        assertEq(address(vault).balance, collateral);
        assertEq(vault.totalSupply(), debt);
        assertLe(debt, vault.debtCeiling());
    }
}
