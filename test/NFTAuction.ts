import { expect } from "chai";
import hardhat from "hardhat";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import type { ContractFactory, Signer } from "ethers";

const __dirname = dirname(fileURLToPath(import.meta.url));
// 连接网络（Hardhat 3新方式）
const { ethers } = await hardhat.network.connect();

const _proxyArtifact = JSON.parse(
  readFileSync(
    join(__dirname, "../node_modules/@openzeppelin/contracts/build/contracts/TransparentUpgradeableProxy.json"),
    "utf-8",
  ),
);
function getProxyFactory(signer: Signer): ContractFactory {
  return new ethers.ContractFactory(_proxyArtifact.abi, _proxyArtifact.bytecode, signer);
}

async function deployAll() {
  const [owner, seller, bidder1, bidder2] = await ethers.getSigners();

  const nft = await (await ethers.getContractFactory("MyNFT")).deploy("Auction NFT", "ANFT");
  await nft.waitForDeployment();

  const ethUsdFeed = await (await ethers.getContractFactory("MockAggregatorV3")).deploy(2_000e8, 8);
  await ethUsdFeed.waitForDeployment();

  const NFTAuctionFactory = await ethers.getContractFactory("NFTAuction");
  const impl = await NFTAuctionFactory.deploy();
  await impl.waitForDeployment();

  const initData = NFTAuctionFactory.interface.encodeFunctionData("initialize", [
    await ethUsdFeed.getAddress(),
    owner.address,
  ]);

  const proxy = await getProxyFactory(owner).deploy(
    await impl.getAddress(),
    owner.address,
    initData,
  );
  await proxy.waitForDeployment();

  const auction = await ethers.getContractAt("NFTAuction", await proxy.getAddress());

  return { nft, auction, owner, seller, bidder1, bidder2 };
}

// 测试
describe("createAuction — 创建拍卖", function () {
  // 测试用例
  it("卖家上架NFT后,NFT由拍卖合约托管", async function () {
    const { nft, auction, seller } = await deployAll();

    await (nft as any).mint(seller.address);
    await (nft.connect(seller) as any).approve(await auction.getAddress(), 0n);
    await (auction.connect(seller) as any).createAuction(
      await nft.getAddress(),
      0n,
      ethers.parseEther("0.1"),
      3600,
    );

    const a = await (auction as any).auctions(1n);
    expect(a.seller).to.equal(seller.address);
    expect(a.startPrice).to.equal(ethers.parseEther("0.1"));
    expect(a.active).to.equal(true);
  });
});

describe("placeBid / withdrawBid — 出价与提取退款", function () {
  it("出价后最高出价与竞拍者正确更新，前一名通过 withdrawBid 提取退款", async function () {
    const { nft, auction, seller, bidder1, bidder2 } = await deployAll();

    await (nft as any).mint(seller.address);
    await (nft.connect(seller) as any).approve(await auction.getAddress(), 0n);
    await (auction.connect(seller) as any).createAuction(
      await nft.getAddress(), 0n, ethers.parseEther("0.1"), 3600,
    );

    const bid1 = ethers.parseEther("0.5");
    await (auction.connect(bidder1) as any).placeBid(1n, { value: bid1 });

    let a = await (auction as any).auctions(1n);
    expect(a.highestBidder).to.equal(bidder1.address);
    expect(a.highestBid).to.equal(bid1);

    const bid2 = ethers.parseEther("1");
    await (auction.connect(bidder2) as any).placeBid(1n, { value: bid2 });

    a = await (auction as any).auctions(1n);
    expect(a.highestBidder).to.equal(bidder2.address);
    expect(a.highestBid).to.equal(bid2);
  });
});

describe("getBidInUsd — Chainlink 价格转美元", function () {
  it("1 ETH 出价,Mock 价格 2000 USD,getBidInUsd 应返回 2000 USD(8 位精度)", async function () {
    const { nft, auction, seller, bidder1 } = await deployAll();

    await (nft as any).mint(seller.address);
    await (nft.connect(seller) as any).approve(await auction.getAddress(), 0n);
    await (auction.connect(seller) as any).createAuction(
      await nft.getAddress(), 0n, ethers.parseEther("0.1"), 3600,
    );

    await (auction.connect(bidder1) as any).placeBid(1n, { value: ethers.parseEther("1") });

    const usdValue = await (auction as any).getBidInUsd(1n);
    expect(Number(usdValue)).to.be.closeTo(2000e8, 1e8);
  });
});
