// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

// Chainlink 价格预言机接口
interface IAggregatorV3 {
    //获取最新一轮的价格数据,answer-价格，roundId 表示“当前是第几轮”，answeredInRound 表示“拿到的答案真正来自第几轮”,因为有时最新一轮还没完全更新好，就会返回上一轮的价格。
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
    //获取价格的小数位数（如果要可读，需要除以 10^decimals）
    function decimals() external view returns (uint8);
}

// 可升级的 NFT 拍卖合约（透明代理）
// 升级时不能改顺序，不能删变量，只能末尾追加。
contract NFTAuction is Initializable, ReentrancyGuard {

    struct Auction {
        address seller;        // 卖家地址
        address nftContract;  // NFT 合约地址
        uint256 tokenId;      // Token ID
        uint256 startPrice;   // 起拍价
        uint256 highestBid;   // 当前最高出价
        address highestBidder;// 当前最高出价者
        uint256 endTime;      // 拍卖结束时间
        bool active;          // 是否激活
    }

    address public owner;
    address public ethUsdPriceFeed;// ETH/USD 的价格数据源地址，该地址指向 ETH/USD 价格预言机合约
    mapping(uint256 => Auction) public auctions;
    uint256 public auctionCounter;
    mapping(uint256 => mapping(address => uint256)) public pendingReturns; // 待退款（存储在各个拍卖中，出价者的待退款金额）

    // ────────────────────────── 事件 ───────────────────────────────

    event AuctionCreated(
        uint256 indexed auctionId,
        address indexed seller,
        address indexed nftContract,
        uint256 tokenId,
        uint256 startPrice,
        uint256 endTime
    );
    event BidPlaced(uint256 indexed auctionId, address indexed bidder, uint256 amount);
    event AuctionEnded(uint256 indexed auctionId, address indexed winner, uint256 amount);

    // ────────────────────────────────────────────────────────────────

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    // 代理模式：constructor 不初始化业务
    constructor() {
        _disableInitializers();
    }


    function initialize(address _ethUsdPriceFeed, address _owner) external initializer {
        require(_owner != address(0), "Invalid address");
        owner = _owner;
        ethUsdPriceFeed = _ethUsdPriceFeed;
    }


    //Chainlink 可能更换合约地址,或者其他原因涉及到预言机地址切换
    function setEthUsdPriceFeed(address feed) external onlyOwner {
        ethUsdPriceFeed = feed;
    }

    // ─────────────────────────────核心业务功能 ────────────────────────────────────

    // 创建拍卖：将 NFT 转入合约托管。调用前需先 approve 拍卖合约
    function createAuction(
        address nftContract,
        uint256 tokenId,
        uint256 startPrice,
        uint256 duration
    ) external nonReentrant {
        require(nftContract != address(0), "Invalid address");
        require(startPrice > 0, "Start price must be greater than 0");
        require(duration > 0, "Invalid duration");

        IERC721 nft = IERC721(nftContract); //将地址转换成一个符合 ERC721 接口的合约
        nft.transferFrom(msg.sender, address(this), tokenId);

        auctionCounter++;
        uint256 id = auctionCounter;
        uint256 endTime = block.timestamp + duration;

        auctions[id] = Auction({
            seller: msg.sender,
            nftContract: nftContract,
            tokenId: tokenId,
            startPrice: startPrice,
            highestBid: 0,
            highestBidder: address(0),
            endTime: endTime,
            active: true
        });

        emit AuctionCreated(id, msg.sender, nftContract, tokenId, startPrice, endTime);
    }

    // 出价（ETH）：首拍不低于起拍价，之后每次加价至少 5%；被超越的金额记入 pendingReturns，需主动 withdraw（谁发起操作，谁付 gas）
    function placeBid(uint256 auctionId) external payable nonReentrant {
        Auction storage auction = auctions[auctionId];
        require(auction.active, "Auction not active");
        require(block.timestamp < auction.endTime, "Auction ended");
        require(msg.sender != auction.seller, "Seller cannot bid");

        uint256 minBid;
        if (auction.highestBid == 0) {
            minBid = auction.startPrice;
        } else {
            minBid = auction.highestBid + (auction.highestBid * 5 / 100); // 5% 加价
        }
        require(msg.value >= minBid, "Bid too low");

        //如果有之前的出价者，记录他们的待退款金额(之前的最高出价者)
        if (auction.highestBidder != address(0)) {
            pendingReturns[auctionId][auction.highestBidder] += auction.highestBid;
        }

        auction.highestBid = msg.value;
        auction.highestBidder = msg.sender;

        emit BidPlaced(auctionId, msg.sender, msg.value);
    }

    // 被超越的出价者提取待退款
    function withdrawBid(uint256 auctionId) external nonReentrant {
        uint256 amount = pendingReturns[auctionId][msg.sender];
        require(amount > 0, "No pending return");

        pendingReturns[auctionId][msg.sender] = 0; //先更新状态
        (bool success,) = msg.sender.call{value: amount}("");//msg.sender:要收钱的地址
        require(success, "Transfer failed");
    }

    // 结束拍卖：结束时间到后，可由任何人调用并结束拍卖，同时处理NFT的归属。
    function endAuction(uint256 auctionId) external nonReentrant {
        Auction storage auction = auctions[auctionId];
        require(auction.active, "Auction not active");
        require(block.timestamp >= auction.endTime, "Auction not ended");

        auction.active = false;

        if (auction.highestBidder != address(0)) {//有人出价则 NFT 给最高出价者,同时款转卖家；
            IERC721(auction.nftContract).transferFrom(address(this), auction.highestBidder, auction.tokenId);
            (bool ok,) = auction.seller.call{value: auction.highestBid}("");
            require(ok, "Transfer failed");
            emit AuctionEnded(auctionId, auction.highestBidder, auction.highestBid);
        } else {//如果无人出价，则 NFT 归还卖家
            IERC721(auction.nftContract).transferFrom(address(this), auction.seller, auction.tokenId);
            emit AuctionEnded(auctionId, address(0), 0);
        }
    }


    // 将当前最高出价（ETH）转为 USD（使用 Chainlink）
    function getBidInUsd(uint256 auctionId) external view returns (int256) {
        Auction storage a = auctions[auctionId];
        require(ethUsdPriceFeed != address(0), "Price feed not set");
        (, int256 price,,,) = IAggregatorV3(ethUsdPriceFeed).latestRoundData();
        return int256(a.highestBid) * price / 1e18;
    }


    receive() external payable {}
}
