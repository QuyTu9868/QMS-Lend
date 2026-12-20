// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

interface IQwapPair {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function getReserves() external view returns (uint112, uint112, uint32);
    function price0CumulativeLast() external view returns (uint256);
}

interface IDecimals {
    function decimals() external view returns (uint8);
}

/// @title Time weighted average price of token0, read from a QWAP (Uniswap V2 style) pair.
/// @notice No owner and no way to set a price. token1 is treated as one US dollar.
contract QwapTwapOracle is IPriceOracle {
    struct Observation {
        uint32 time;
        uint256 cumulative;
    }

    error NotReady();

    event Updated(uint32 time, uint256 cumulative);

    IQwapPair public immutable pair;
    uint32 public immutable window; // shortest averaging period
    uint32 public immutable maxAge; // longer averaging period than this means nobody called update()
    uint16 public immutable maxDeviationBps; // allowed gap between spot and average
    uint112 public immutable minQuoteReserve; // token1 the pool must hold, in token1 units
    uint256 private immutable scale;

    Observation public previous;
    Observation public latest;

    constructor(IQwapPair pair_, uint32 window_, uint32 maxAge_, uint16 maxDeviationBps_, uint112 minQuoteReserve_) {
        require(window_ > 0 && maxAge_ > window_, "bad window");
        pair = pair_;
        window = window_;
        maxAge = maxAge_;
        maxDeviationBps = maxDeviationBps_;
        minQuoteReserve = minQuoteReserve_;
        scale = 10 ** (18 + IDecimals(pair_.token0()).decimals() - IDecimals(pair_.token1()).decimals());
        (uint32 nowTime, uint256 cumulative,,) = _current();
        previous = latest = Observation(nowTime, cumulative);
    }

    /// @notice Anyone can call. Does nothing until one window has passed since the last observation.
    function update() external {
        (uint32 nowTime, uint256 cumulative,,) = _current();
        unchecked {
            if (nowTime - latest.time < window) return;
        }
        previous = latest;
        latest = Observation(nowTime, cumulative);
        emit Updated(nowTime, cumulative);
    }

    function read() external view returns (uint256 price, bool healthy) {
        (uint32 nowTime, uint256 cumulative, uint112 reserve0, uint112 reserve1) = _current();
        // Timestamps and cumulative prices are meant to wrap, as in Uniswap V2.
        unchecked {
            Observation memory base = nowTime - latest.time >= window ? latest : previous;
            uint32 elapsed = nowTime - base.time;
            if (elapsed < window) revert NotReady();
            price = (((cumulative - base.cumulative) / elapsed) * scale) >> 112;
            healthy = elapsed <= maxAge && reserve1 >= minQuoteReserve;
        }
        if (healthy) {
            uint256 spot = (uint256(reserve1) * scale) / reserve0;
            uint256 gap = spot > price ? spot - price : price - spot;
            healthy = gap * 10_000 <= price * maxDeviationBps;
        }
    }

    /// @dev The pair's cumulative price, extended to the current block without touching the pair.
    function _current() private view returns (uint32 nowTime, uint256 cumulative, uint112 reserve0, uint112 reserve1) {
        uint32 pairTime;
        (reserve0, reserve1, pairTime) = pair.getReserves();
        require(reserve0 > 0 && reserve1 > 0, "empty pool");
        nowTime = uint32(block.timestamp);
        cumulative = pair.price0CumulativeLast();
        unchecked {
            cumulative += ((uint256(reserve1) << 112) / reserve0) * (nowTime - pairTime);
        }
    }
}
