// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {QwapTwapOracle, IQwapPair} from "../src/QwapTwapOracle.sol";

interface IPair {
    function token0() external view returns (address);
    function getReserves() external view returns (uint112, uint112, uint32);
    function price0CumulativeLast() external view returns (uint256);
    function sync() external;
}

// Checks the assumptions the oracle relies on, against the real QWAP pair.
// Run: forge test --fork-url https://rpc.testnet.qms.finance
contract QwapPairForkTest is Test {
    IPair constant PAIR = IPair(0x4B27678442acd1C273dbA99E250eFdc6FEEBdB10);
    address constant WQMS = 0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34;

    function test_pairAccumulatesPriceLikeUniswapV2() public {
        if (block.chainid != 19480) {
            vm.skip(true);
        }
        assertEq(PAIR.token0(), WQMS);
        (uint112 r0, uint112 r1,) = PAIR.getReserves();
        assertGt(r0, 0);
        assertGt(r1, 0);

        PAIR.sync();
        uint256 before = PAIR.price0CumulativeLast();
        vm.warp(block.timestamp + 1 hours);
        PAIR.sync();
        uint256 average = (PAIR.price0CumulativeLast() - before) / 1 hours;
        assertEq(average, (uint256(r1) << 112) / r0);

        // USDC (6 decimals) per 1 QMS
        emit log_named_uint("price", (average * 1e18) >> 112);
    }

    function test_oracleReadsRealPair() public {
        if (block.chainid != 19480) {
            vm.skip(true);
        }
        QwapTwapOracle oracle = new QwapTwapOracle(IQwapPair(address(PAIR)), 30 minutes, 2 hours, 1000, 10_000e6);
        vm.warp(block.timestamp + 30 minutes);
        (uint256 price, bool healthy) = oracle.read();
        assertTrue(healthy);
        emit log_named_decimal_uint("oracle USD per QMS", price, 18);
    }
}
