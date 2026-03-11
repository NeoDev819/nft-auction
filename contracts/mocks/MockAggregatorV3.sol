// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * Chainlink AggregatorV3 的 Mock，用于本地测试与无真实预言机网络
 */
contract MockAggregatorV3 {
    int256 public latestAnswer;
    uint8 public decimals_;
    uint80 public roundId;

    constructor(int256 _initialAnswer, uint8 _decimals) {
        latestAnswer = _initialAnswer;
        decimals_ = _decimals;
        roundId = 1;
    }

    function latestRoundData()
        external
        view
        returns (uint80, int256 answer, uint256, uint256, uint80)
    {
        return (roundId, latestAnswer, block.timestamp, block.timestamp, roundId);
    }

    function decimals() external view returns (uint8) {
        return decimals_;
    }

    function setLatestAnswer(int256 _answer) external {
        latestAnswer = _answer;
        roundId++;
    }
}
