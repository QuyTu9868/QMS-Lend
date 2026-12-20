// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {QwapTwapOracle, IQwapPair} from "../src/QwapTwapOracle.sol";

contract MockToken {
    uint8 public immutable decimals;

    constructor(uint8 d) {
        decimals = d;
    }
}

// Same price accumulator as a Uniswap V2 pair.
contract MockPair {
    address public token0 = address(new MockToken(18));
    address public token1 = address(new MockToken(6));
    uint112 r0;
    uint112 r1;
    uint32 last;
    uint256 public price0CumulativeLast;

    function getReserves() external view returns (uint112, uint112, uint32) {
        return (r0, r1, last);
    }

    function setCumulative(uint256 c) external {
        price0CumulativeLast = c;
    }

    function set(uint112 a, uint112 b) external {
        unchecked {
            if (r0 != 0) price0CumulativeLast += ((uint256(r1) << 112) / r0) * (uint32(block.timestamp) - last);
        }
        (r0, r1, last) = (a, b, uint32(block.timestamp));
    }
}

contract QwapTwapOracleTest is Test {
    uint32 constant WINDOW = 30 minutes;
    MockPair pair;
    QwapTwapOracle oracle;

    function setUp() public {
        vm.warp(1_000_000);
        pair = new MockPair();
        pair.set(1000e18, 500e6); // 0.5 USD
        oracle = _deploy();
    }

    function _deploy() internal returns (QwapTwapOracle) {
        return new QwapTwapOracle(IQwapPair(address(pair)), WINDOW, 2 hours, 1000, 100e6);
    }

    function _read() internal view returns (uint256 price, bool healthy) {
        return oracle.read();
    }

    function test_needsOneFullWindow() public {
        vm.expectRevert(QwapTwapOracle.NotReady.selector);
        oracle.read();
        skip(WINDOW);
        (uint256 price, bool healthy) = _read();
        assertApproxEqAbs(price, 0.5e18, 1e6);
        assertTrue(healthy);
    }

    function test_spikeBarelyMovesAverageAndMarksUnhealthy() public {
        skip(WINDOW);
        pair.set(500e18, 1000e6); // spot jumps to 2 USD
        (uint256 price, bool healthy) = _read();
        assertApproxEqAbs(price, 0.5e18, 1e6);
        assertFalse(healthy);
        skip(12);
        (price,) = _read();
        assertLt(price, 0.52e18);
    }

    function test_averageFollowsARealMove() public {
        skip(WINDOW);
        oracle.update();
        pair.set(1000e18, 800e6);
        skip(WINDOW);
        oracle.update();
        (uint256 price, bool healthy) = _read();
        assertApproxEqAbs(price, 0.8e18, 1e6);
        assertTrue(healthy);
    }

    function test_weightsByTime() public {
        skip(WINDOW / 2);
        pair.set(1000e18, 700e6);
        skip(WINDOW / 2);
        (uint256 price,) = _read();
        assertApproxEqAbs(price, 0.6e18, 1e6);
    }

    function test_updateIgnoredInsideWindow() public {
        (uint32 before,) = oracle.latest();
        skip(WINDOW - 1);
        oracle.update();
        (uint32 afterTime,) = oracle.latest();
        assertEq(afterTime, before);
    }

    function test_staleWhenNobodyUpdates() public {
        skip(2 hours + 1);
        (uint256 price, bool healthy) = _read();
        assertApproxEqAbs(price, 0.5e18, 1e6);
        assertFalse(healthy);
    }

    function test_thinPoolIsUnhealthy() public {
        pair.set(100e18, 50e6);
        skip(WINDOW);
        (, bool healthy) = _read();
        assertFalse(healthy);
    }

    function test_survivesCumulativeAndTimestampOverflow() public {
        vm.warp(type(uint32).max - 100);
        pair.set(1000e18, 500e6);
        pair.setCumulative(type(uint256).max - 1000);
        oracle = _deploy();
        skip(WINDOW);
        (uint256 price, bool healthy) = _read();
        assertApproxEqAbs(price, 0.5e18, 1e6);
        assertTrue(healthy);
    }
}
