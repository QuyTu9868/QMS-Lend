// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice QMS/USD price feed. Any contract can read it.
interface IPriceOracle {
    /// @return price USD per 1 QMS, scaled by 1e18.
    /// @return healthy false when the price should not back new debt
    /// (stale, far from spot, or the pool is too thin).
    /// Reverts while there is not enough history for one full window.
    function read() external view returns (uint256 price, bool healthy);
}
