// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import { IERC20 } from "@openzeppelin/contracts/interfaces/IERC20.sol";
import { ERC7984 } from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import { ERC7984ERC20Wrapper } from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";

contract ConfidentialUSDT is
    ZamaEthereumConfig,
    ERC7984,
    ERC7984ERC20Wrapper
{
    address public constant USDT_SEPOLIA =
        0xd077A400968890Eacc75cdc901F0356c943e4fDb;

    constructor()
        ERC7984("Confidential Tether USD", "USDTc", "")
        ERC7984ERC20Wrapper(IERC20(USDT_SEPOLIA))
    {}

    function decimals() public view override(ERC7984, ERC7984ERC20Wrapper) returns (uint8) {
        return ERC7984ERC20Wrapper.decimals();
    }
}
