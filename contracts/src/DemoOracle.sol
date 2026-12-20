// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

/// @notice DEMO ONLY. Anyone can set any price, so a reviewer can trigger a liquidation with one wallet.
/// Never point a real market at it.
contract DemoOracle is IPriceOracle {
    uint256 public price = 0.5e18;

    event PriceSet(address indexed by, uint256 price);

    function setPrice(uint256 newPrice) external {
        require(newPrice > 0 && newPrice <= 1000e18, "out of range");
        price = newPrice;
        emit PriceSet(msg.sender, newPrice);
    }

    function read() external view returns (uint256, bool) {
        return (price, true);
    }
}
