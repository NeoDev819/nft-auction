# NFT 拍卖市场（透明代理模式）

项目实现了一个支持升级的 NFT 拍卖市场,功能如下：
```bash
  1.使用 ERC721 标准实现 MyNFT 合约;
  2.卖家将ERC721 NFT上架拍卖，买家使用 ETH 出价；
  3.拍卖到期后结算，NFT 归最高出价者、资金转给卖家；
  4.集成 Chainlink ETH/USD 价格源，将最高出价换算为美元展示。
```

## 本地编译与测试（测试框架会自动部署）

```bash
npm run compile
npm run test
```


## 测试网-部署与测试
### 测试网部署
首先，部署到 Sepolia：
需要先配置.env文件（.env文件因涉及私钥，未上传，需自己新建并配置），配置示例：
SEPOLIA_RPC_URL=https://eth-sepolia.g.alchemy.com/v2/p4Tx5DC8AQ7xQ6Dyxxxxx
SEPOLIA_PRIVATE_KEY=406af17ee9e7ad5e17ea013cb580a652cd9a798ada083cfa9f27df01xxxxx

```bash
npm run deploy:sepolia 或者 npx hardhat run scripts/deploy-nft-auction.ts --network sepolia
```

实际部署相关地址：
```bash
Deployer: 0xd2Fa0F39A2Be9e70A96Ca61e46c535a6CE920537  （部署钱包地址）
MyNFT: 0x1109b1Cd105554a176Ec61fFf07812b0de745C25 （NFT 合约地址）
ETH/USD feed (Chainlink on Sepolia): 0x694AA1769357215DE4FAC081bf1f309aDC325306  （Chainlink 价格源地址）
NFTAuction impl: 0xE6991956a42AC26569240aDe3CF5Fb08803E47dE （拍卖实现的逻辑合约地址）
NFTAuction proxy: 0x67feB113167BDD4ddcECf3C5Bf2eD4E220629317 （代理合约地址，与拍卖合约交互，实际用该合约地址）
```

### 测试网测试
```bash
npx hardhat test test/NFTAuction.sepolia.ts --network sepolia
```

### 测试网的区块链浏览器：
https://sepolia.etherscan.io/address/0xd2Fa0F39A2Be9e70A96Ca61e46c535a6CE920537