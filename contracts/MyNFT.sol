// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 *  MyNFT
 *  ERC721 NFT 合约，支持铸造与转移，用于拍卖市场上架
 */
contract MyNFT is ERC721, Ownable {
    uint256 private _nextTokenId; // 下一个要铸造的 tokenId（该ID从0开始自增）

    constructor(
        string memory name_,
        string memory symbol_
    ) ERC721(name_, symbol_) Ownable(msg.sender) {} //调用父合约的 constructor

    /**
     * 铸造新 NFT，仅 owner 可调用
     * 注：父合约中没有对外暴露的mint，只提供底层铸造能力，所以此处需要封装并暴露用来对外的接口
     */
    function mint(address to) external onlyOwner returns (uint256) {
        uint256 tokenId = _nextTokenId++;
        _safeMint(to, tokenId);
        return tokenId;
    }

    /**
     * 批量铸造
     */
    function mintBatch(address to, uint256 count) external onlyOwner {
        for (uint256 i = 0; i < count; i++) {
            uint256 tokenId = _nextTokenId++;
            _safeMint(to, tokenId);
        }
    }
}
