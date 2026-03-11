/**
 * 部署 NFT 拍卖市场（含透明代理）
 * 本地：npx hardhat run scripts/deploy-nft-auction.ts
 * Sepolia：npx hardhat run scripts/deploy-nft-auction.ts --network sepolia
 */
import hardhat from "hardhat";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  const { ethers } = await hardhat.network.connect();
  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);

  // 部署顺序：NFT → 价格预言机 → 拍卖实现 → 透明代理
  // 1. NFT 合约
  const nft = await (await ethers.getContractFactory("MyNFT")).deploy("Auction NFT", "ANFT");
  await nft.waitForDeployment();
  console.log("MyNFT:", await nft.getAddress());

  // 2. ETH/USD 价格 feed：测试网用真实 Chainlink，本地用 Mock
  const { chainId } = await ethers.provider.getNetwork();
  const SEPOLIA_CHAIN_ID = 11155111;
  let feedAddress: string;
  if (Number(chainId) === SEPOLIA_CHAIN_ID) {
    // Sepolia 官方 ETH/USD 价格源，无需部署 Mock
    feedAddress = "0x694AA1769357215DE4FAC081bf1f309aDC325306";
    console.log("ETH/USD feed (Chainlink on Sepolia):", feedAddress);
  } else {
    const feed = await (await ethers.getContractFactory("MockAggregatorV3")).deploy(
      BigInt(2_000e8), // 2000 USD, 8 位小数
      8,
    );
    await feed.waitForDeployment();
    feedAddress = await feed.getAddress();
    console.log("ETH/USD feed (Mock, local):", feedAddress);
  }

  // 3. 拍卖逻辑实现合约
  const NFTAuctionFactory = await ethers.getContractFactory("NFTAuction");
  const impl = await NFTAuctionFactory.deploy();
  await impl.waitForDeployment();
  console.log("NFTAuction impl:", await impl.getAddress());

  // 4. 组装 initialize 调用数据：initialize(ethUsdPriceFeed, owner)
  const initData = NFTAuctionFactory.interface.encodeFunctionData("initialize", [
    feedAddress,
    deployer.address,
  ]);

  // 5. 透明代理（从 OZ 编译产物读取 ABI + bytecode）
  const proxyArtifact = JSON.parse(
    readFileSync(
      join(__dirname, "../node_modules/@openzeppelin/contracts/build/contracts/TransparentUpgradeableProxy.json"),
      "utf-8",
    ),
  );
  const proxy = await new ethers.ContractFactory(proxyArtifact.abi, proxyArtifact.bytecode, deployer).deploy(
    await impl.getAddress(),
    deployer.address, // ProxyAdmin 的 initialOwner
    initData,
  );
  await proxy.waitForDeployment();
  console.log("NFTAuction proxy:", await proxy.getAddress(), "← 与拍卖合约交互请用此地址");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
