/**
 * Sepolia 测试网集成测试
 * 直接连接已部署的合约，不重新部署，每次交易消耗真实 Sepolia ETH。
 */

import { expect } from "chai";
import hardhat from "hardhat";

// ─────────────────── 已部署的合约地址 ───────────────────
const MYNFT_ADDRESS    = "0x1109b1Cd105554a176Ec61fFf07812b0de745C25";
const AUCTION_PROXY    = "0x67feB113167BDD4ddcECf3C5Bf2eD4E220629317";
// ────────────────────────────────────────────────────────

const { ethers } = await hardhat.network.connect();

// 仅在 Sepolia 网络运行；本地 hardhat 网络会跳过本文件的用例
const SEPOLIA_CHAIN_ID = 11155111n;
const isSepolia = (await ethers.provider.getNetwork()).chainId === SEPOLIA_CHAIN_ID;

/** 连接已部署的合约 */
async function getContracts() {
  const [owner] = await ethers.getSigners();
  const nft     = await ethers.getContractAt("MyNFT",     MYNFT_ADDRESS, owner);
  const auction = await ethers.getContractAt("NFTAuction", AUCTION_PROXY, owner);
  return { nft, auction, owner };
}

// ═══════════════════════════════════════════════════════
// 查询测试
// ═══════════════════════════════════════════════════════
describe("[Sepolia] 只读查询 — 合约基本状态", function () {
  this.timeout(60_000);

  before(function () {
    if (!isSepolia) this.skip();
  });

  it("owner 地址不为零", async function () {
    const { auction } = await getContracts();
    const owner = await (auction as any).owner();
    expect(owner).to.not.equal(ethers.ZeroAddress);
    console.log("  合约 owner:", owner);
  });

  it("ethUsdPriceFeed 已指向 Chainlink Sepolia", async function () {
    const { auction } = await getContracts();
    const feed = await (auction as any).ethUsdPriceFeed();
    expect(feed).to.equal("0x694AA1769357215DE4FAC081bf1f309aDC325306");
    console.log("  ethUsdPriceFeed:", feed);
  });
});

// ═══════════════════════════════════════════════════════
// 写测试
// ═══════════════════════════════════════════════════════
describe("[Sepolia] 写操作 — 创建拍卖 & 出价", function () {
  this.timeout(120_000); // 等链上确认，给足时间

  before(function () {
    if (!isSepolia) this.skip();
  });

  it("批量铸造 NFT（mintBatch）", async function () {
    const { nft, owner } = await getContracts();

    const count = 5n; // 一次铸造 5 个 NFT
    console.log(`  准备批量铸造 ${count} 个 NFT 给:`, owner.address);

    const tx = await (nft as any).mintBatch(owner.address, count);
    const receipt = await tx.wait();
    console.log("  mintBatch tx:", receipt.hash);

    // 检查：事件里至少出现了一次 Transfer
    const transferEvents = receipt.logs
      .map((log: any) => { try { return nft.interface.parseLog(log); } catch { return null; } })
      .filter((e: any) => e && e.name === "Transfer");

    expect(transferEvents.length).to.be.gte(1);
    console.log("  实际 Transfer 事件数量:", transferEvents.length);
  });

  // it("铸造 NFT → 授权 → 创建拍卖 → 验证拍卖状态", async function () {
  //   const { nft, auction, owner } = await getContracts();

  //   // 1. 铸造一个 NFT 给 owner
  //   const mintTx = await (nft as any).mint(owner.address);
  //   const mintReceipt = await mintTx.wait();
  //   console.log("  mint tx:", mintReceipt.hash);

  //   // 2. 读取刚铸造的 tokenId
  //   const transferEvent = mintReceipt.logs
  //     .map((log: any) => { try { return nft.interface.parseLog(log); } catch { return null; } })
  //     .find((e: any) => e?.name === "Transfer");
  //   const tokenId: bigint = transferEvent?.args?.tokenId ?? 0n;
  //   console.log("  tokenId:", tokenId);

  //   // 3. approve 拍卖合约
  //   const approveTx = await (nft as any).approve(AUCTION_PROXY, tokenId);
  //   await approveTx.wait();
  //   console.log("  approve tx:", approveTx.hash);

  //   // 4. 创建拍卖（持续 1 小时）
  //   const createTx = await (auction as any).createAuction(
  //     MYNFT_ADDRESS,
  //     tokenId,
  //     ethers.parseEther("0.01"), // 起拍价
  //     3600,                       // 1 小时
  //   );
  //   const createReceipt = await createTx.wait();
  //   console.log("  createAuction tx:", createReceipt.hash);

  // });

  // it("getBidInUsd 调用 Chainlink 返回大于 0 的 USD 值", async function () {
  //   const { auction, owner } = await getContracts();

  //   const counter: bigint = await (auction as any).auctionCounter();
  //   expect(counter).to.be.gt(0n);

  //   // 先对该拍卖出价（卖家不能出价，所以用随机新钱包）
  //   const a = await (auction as any).auctions(counter);
  //   expect(a.active).to.equal(true);

  //   const minBid = a.highestBid === 0n
  //     ? a.startPrice
  //     : a.highestBid + (a.highestBid * 5n / 100n);

  //   const bidder = ethers.Wallet.createRandom().connect(ethers.provider);
  //   const fundTx = await owner.sendTransaction({
  //     to: bidder.address,
  //     value: minBid + ethers.parseEther("0.01"), // 预留 gas
  //   });
  //   await fundTx.wait();

  //   const bidTx = await (auction.connect(bidder) as any).placeBid(counter, { value: minBid });
  //   await bidTx.wait();

  //   const usdValue: bigint = await (auction as any).getBidInUsd(counter);
  //   expect(usdValue).to.be.gt(0n);
  //   console.log("  USD 换算值（8位精度）:", usdValue.toString());
  //   console.log("  约等于:", Number(usdValue) / 1e8, "USD");
  // });
});
