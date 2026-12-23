import { Contract } from '@algorandfoundation/tealscript';
import { UserInfoShortV1 } from './BiatecIdentityProvider.algo';

// eslint-disable-next-line no-unused-vars
const version = 'BIATEC-CLAMM-01-06-10';
const LP_TOKEN_DECIMALS = 6;
// const TOTAL_SUPPLY = 18_000_000_000_000_000_000n;
const TOTAL_SUPPLY = '18000000000000000000';
// addLiquidity rejects a deposit when flooring the minted LP to whole micro-units would cost the depositor more than
// 1 / MAX_LP_ROUNDING_LOSS_DIVISOR (0.1%) of it. A mint of 1_000 or more LP micro-units always passes.
const MAX_LP_ROUNDING_LOSS_DIVISOR = 1_000;
// Fees are split between the LP holders and biatec as if biatec held this much extra LP (base scale, 0.0001 LP). While
// almost no LP circulates most of a fee goes to biatec, so raising the value of a single LP micro-unit, and with it the
// smallest deposit within the rounding limit, costs real money. LP holders give up VIRTUAL_LP / (D + VIRTUAL_LP) of their
// fees for it: 0.0001% with 100 LP in circulation, but about 1% with 0.01 LP (a very small pool of a high value asset).
const VIRTUAL_LP = 100_000;

// Genesis hashes of the chains this contract recognizes by name (audit 2026-09-07 L-02). The native token name is
// derived purely from `globals.genesisHash` at bootstrap time - it is NOT read from BiatecPoolProvider's
// `nativeTokenName` global state, so a provider misconfiguration can never make a pool mint an incorrect native
// asset name, and the name is fixed forever once a pool is created on a given chain.
// Source: https://raw.githubusercontent.com/scholtz/AlgorandPublicData/refs/heads/main/genesis/genesis-list.json
// (fetched 2026-09-26). Algorand mainnet/testnet are intentionally NOT special-cased: their native token is already
// correctly named 'Algo' by the fallback default below, so listing their hashes would only be dead weight in the
// compiled program. Add a new `GENESIS_*` constant and an `else if` branch in bootstrap() when Biatec deploys to a
// further chain whose native token is not called Algo.
// Voi Mainnet (voimain-v1.0, chainId 416101): r20fSQI8gWe/kFZziNonSPCXLwcQmH/nxROvnnueWOk=
const GENESIS_VOI_MAINNET = hex('0xaf6d1f49023c8167bf90567388da2748f0972f0710987fe7c513af9e7b9e58e9');
// Aramid Mainnet (aramidmain-v1.0, chainId 101003): PgeQVJJgx/LYKJfIEz7dbfNPuXmDyJ+O7FwQ4XL9tE8=
const GENESIS_ARAMID_MAINNET = hex('0x3e0790549260c7f2d82897c8133edd6df34fb97983c89f8eec5c10e172fdb44f');

// Fixed native reserve the contract keeps out of its own accounting, in microAlgo. This is intentionally NOT
// `this.app.address.minBalance`: the account's real minimum balance grows whenever the contract's own footprint
// grows (more global state, more boxes, larger opted-in-asset count, a bigger approval program after an upgrade,
// etc.), which is outside the control of any single transaction and can silently erode the margin a fixed
// constant guarantees. Keeping this as an explicit constant means the reserve above the true minimum balance can
// only shrink when someone deliberately edits this line, not as a side effect of unrelated contract growth. If the
// real minimum balance ever exceeds this constant, ensureAssetBalanceMatchesState still uses the real minimum
// balance's ledger-enforced floor implicitly (the account cannot spend below it), so solvency is never
// overstated - this constant only makes the pool's own bookkeeping conservative by holding back extra headroom.
// Revisit this value (not the mechanism) if the contract's own resource footprint grows enough to need more
// headroom; any future audit should treat this constant, and not a dynamic minBalance read, as the point to check.
const NATIVE_RESERVE_MICROALGO: uint64 = 1_000_000;
const SCALE = 1_000_000_000;
const s = <uint256>1_000_000_000;
// const SCALEUINT256 = <uint256>1_000_000_000;
const SCALE_DECIMALS = 9;
const LP_SCALE_DECIMALS = 10 ** (SCALE_DECIMALS - LP_TOKEN_DECIMALS);
type AmmStatus = {
  scale: uint64;
  assetABalance: uint64;
  assetBBalance: uint64;
  realABalance: uint64;
  realBBalance: uint64;
  priceMinSqrt: uint64;
  priceMaxSqrt: uint64;
  currentLiquidity: uint64;
  releasedLiquidity: uint64;
  liquidityUsersFromFees: uint64;
  liquidityBiatecFromFees: uint64;
  assetA: uint64;
  assetB: uint64;
  poolToken: uint64;
  price: uint64;
  fee: uint64;
  biatecFee: uint64;
  verificationClass: uint64;
};

type AppCallParams = {
  payAmount: uint64;
  payToAddress: bytes32;
  applicationID: AppID;
  fee: uint64;
  note: string;
};

// eslint-disable-next-line no-unused-vars
export class BiatecClammPool extends Contract {
  // bootstrapped
  setupFinished = GlobalStateKey<boolean>({ key: 's' });

  // asset A id
  assetA = GlobalStateKey<uint64>({ key: 'a' });

  // asset A decimals scale difference from base in utint256. For 6 decimals, the scale is 1000. For 8 decimals, the scale is 10
  assetADecimalsScaleFromBase = GlobalStateKey<uint256>({ key: 'ad' });

  // asset B id
  assetB = GlobalStateKey<uint64>({ key: 'b' });

  // asset B decimals scale difference from base in utint256. For 6 decimals, the scale is 1000. For 8 decimals, the scale is 10
  assetBDecimalsScaleFromBase = GlobalStateKey<uint256>({ key: 'bd' });

  // pool LP token id
  assetLp = GlobalStateKey<uint64>({ key: 'lp' });

  // asset A balance - disponible for swapping. The difference between contract balance and asset A balance is the fees collected. Expressed in base scale (9 decimals)
  assetABalanceBaseScale = GlobalStateKey<uint256>({ key: 'ab' });

  // asset B balance - disponible for swapping. The difference between contract balance and asset B balance is the fees collected. Expressed in base scale (9 decimals)
  assetBBalanceBaseScale = GlobalStateKey<uint256>({ key: 'bb' });

  // min price
  priceMin = GlobalStateKey<uint64>({ key: 'pMin' });

  // max price
  priceMax = GlobalStateKey<uint64>({ key: 'pMax' });

  // min price in square root
  priceMinSqrt = GlobalStateKey<uint256>({ key: 'pMinS' });

  // max price in square root
  priceMaxSqrt = GlobalStateKey<uint256>({ key: 'pMaxS' });

  // Current liquidity at the pool
  Liquidity = GlobalStateKey<uint256>({ key: 'L' });

  // Liquidity held by users earned by swap fees
  LiquidityUsersFromFees = GlobalStateKey<uint256>({ key: 'Lu' });

  // Liquidity held by biatec earned by swap fees
  LiquidityBiatecFromFees = GlobalStateKey<uint256>({ key: 'Lb' });

  /**
   * LP Fees in 9 decimals. 1_000_000_000 = 100%
   * LP Fees in 9 decimals. 10_000_000 = 1%
   * LP Fees in 9 decimals. 100_000 = 0,01%
   *
   * The Biatec fee is defined in the Biatec AMM Provider.
   */
  fee = GlobalStateKey<uint64>({ key: 'f' });

  // current price
  currentPrice = GlobalStateKey<uint64>({ key: 'price' });

  // scale in this contranct
  scale = GlobalStateKey<uint64>({ key: 'scale' });

  /**
   * Biatec config provider
   */
  appBiatecConfigProvider = GlobalStateKey<AppID>({ key: 'bc' });

  /**
   * Verification class is level of KYC verification by Biatec Identity
   *
   * 0 = Unverified, 1 = Identity documents uploaded without personal id, 2= Identity documents including government id provided, 3 = Personal verification
   */
  verificationClass = GlobalStateKey<uint64>({ key: 'c' });

  /**
   * Version of the smart contract
   */
  version = GlobalStateKey<bytes>({ key: 'scver' });

  /**
   * Initial setup
   */
  createApplication(): void {
    log(version);
    this.scale.value = SCALE;
    this.fee.value = <uint64>0;
    this.Liquidity.value = <uint256>0;
    this.LiquidityBiatecFromFees.value = <uint256>0;
    this.LiquidityUsersFromFees.value = <uint256>0;
    this.priceMax.value = 0;
    this.version.value = version;
    this.setupFinished.value = false;
  }

  /**
   * addressUdpater from global biatec configuration is allowed to update application
   */
  updateApplication(appBiatecConfigProvider: AppID, newVersion: bytes): void {
    assert(appBiatecConfigProvider === this.appBiatecConfigProvider.value, 'E_CONFIG'); // assert(appBiatecConfigProvider === this.appBiatecConfigProvider.value, 'Configuration app does not match');
    const addressUdpater = appBiatecConfigProvider.globalState('u') as Address;
    assert(this.txn.sender === addressUdpater, 'E_UPDATER'); // 'Only addressUdpater setup in the config can update application');
    log(version);
    log(newVersion);
    this.version.value = newVersion;
  }

  @abi.readonly
  getCurrentPrice(): uint64 {
    return this.currentPrice.value;
  }

  @abi.readonly
  getPriceDivider(): uint64 {
    return this.scale.value;
  }

  @abi.readonly
  getLPTokenId(): uint64 {
    return this.assetLp.value;
  }

  /**
   * Only Biatec Pool Provider can deploy and bootsrap this smart contract
   * @param assetA Asset A. Can be equal to Asset B for staking pools. For standard liquidity pools, asset A and
   * asset B are not required to be ordered by asset id - a pair can be created as ALGO<>USDC or as USDC<>ALGO.
   * By convention asset B should be the stronger / quote asset that the pair is normally priced against
   * (e.g. USDC in ALGO<>USDC, USD in EUR<>USD or in VOTE<>USD), so currentPrice reads as "asset A price in
   * asset B".
   * @param assetB Asset B, conventionally the quote asset the pair is priced against (see assetA)
   * @param appBiatecConfigProvider Biatec amm provider
   * @param appBiatecPoolProvider Pool provider
   * @param txSeed Seed transaction so that smart contract can opt in to the assets
   * @param fee Fee in base level (9 decimals). value 1_000_000_000 = 1 = 100%. 10_000_000 = 1%. 1_000_000 = 0.1%
   * @param priceMin Min price range. At this point all assets are in asset A.
   * @param priceMax Max price range. At this point all assets are in asset B.
   * @param currentPrice Deployer can specify the current price for easier deployemnt.
   * @param verificationClass Minimum verification level from the biatec identity. Level 0 means no kyc.
   * @returns LP token ID
   */
  bootstrap(
    assetA: AssetID,
    assetB: AssetID,
    appBiatecConfigProvider: AppID,
    appBiatecPoolProvider: AppID,
    txSeed: PayTxn,
    fee: uint64,
    priceMin: uint64,
    priceMax: uint64,
    currentPrice: uint64,
    verificationClass: uint64
  ): uint64 {
    assert(globals.callerApplicationID == appBiatecPoolProvider, 'Only the pool provider can init this contract');
    verifyPayTxn(txSeed, { receiver: this.app.address, amount: { greaterThanEqualTo: 400_000 } });
    assert(this.priceMax.value === 0, 'E_PRICE_MAX'); // It is not possible to call bootrap twice
    assert(this.txn.sender === this.app.creator, 'E_SENDER'); // 'Only creator of the app can set it up'
    assert(priceMax > 0, 'E_PRICE'); // 'You must set price'
    // Validate price parameters for same-asset staking pools
    const isSameAssetPool = assetA.id === assetB.id;
    if (isSameAssetPool) {
      // Staking pools (same-asset) must have flat price range
      assert(priceMin === priceMax, 'E_STAKING_PRICE'); // 'Same-asset pools require flat price range'
    } else {
      // Standard liquidity pools require an expanding price interval. Asset A and asset B are NOT
      // required to be ordered by asset id: a pool can be created as ALGO<>USDC or as USDC<>ALGO.
      // By convention the stronger / quote asset (the one the price is denominated in, e.g. USDC in
      // ALGO<>USDC, USD in EUR<>USD or in VOTE<>USD) should be asset B, so that currentPrice reads as
      // "how much of asset B one unit of asset A is worth", matching how the pair is normally quoted.
      assert(priceMin <= priceMax, 'E_PRICE_RANGE');
    }
    assert(fee <= SCALE / 10); // fee must be lower then 10%
    // assert(verificationClass <= 4); // verificationClass  // SHORTENED_APP
    assert(!this.currentPrice.exists);
    if (assetA.id > 0) {
      assert(assetA.decimals <= SCALE_DECIMALS); // asset A can be algo
    }
    if (assetB.id > 0) {
      assert(assetB.decimals <= SCALE_DECIMALS);
    }

    assert(this.fee.value <= 0, 'E_FEE'); // , 'You can bootstrap contract only once'); // check that this contract deployment was not yet initialized

    const poolProviderFromConfig = appBiatecConfigProvider.globalState('p') as AppID;
    assert(
      appBiatecPoolProvider === poolProviderFromConfig,
      'E_CONFIG' // 'appBiatecPoolProvider must match to the config in appBiatecConfigProvider'
    );
    const paused = appBiatecConfigProvider.globalState('s') as uint64;
    assert(paused === 0, 'E_PAUSED'); // services are paused at the moment

    this.appBiatecConfigProvider.value = appBiatecConfigProvider;

    this.priceMin.value = priceMin;
    this.priceMax.value = priceMax;
    this.priceMinSqrt.value = sqrt((priceMin as uint256) * s);
    this.priceMaxSqrt.value = sqrt((priceMax as uint256) * s);
    this.assetABalanceBaseScale.value = <uint256>0;
    this.assetBBalanceBaseScale.value = <uint256>0;
    this.currentPrice.value = currentPrice;

    this.assetA.value = assetA.id;
    this.assetB.value = assetB.id;
    // Native token name (audit 2026-09-07 L-02): derived purely from the chain's genesis hash (see the GENESIS_*
    // constants above), never from BiatecPoolProvider's configurable `nativeTokenName`. This is the raw chain name
    // ('Algo', 'Voi', 'Aramid', ...) that doCreatePoolToken below turns into the LP asset's name/unit, e.g. the
    // 'b' + name convention for a native staking pool (assetA == assetB == 0) yields 'bAlgo' on Algorand, 'bVoi' on
    // Voi and 'bAramid' on Aramid. Algorand mainnet/testnet fall through to the 'Algo' default, as does any chain
    // not listed here (e.g. localnet), so an unrecognized chain never mints a wrong non-Algo name.
    const genesisHash = globals.genesisHash as bytes;
    let nativeTokenNameBytes = 'Algo';
    if (genesisHash === GENESIS_VOI_MAINNET) {
      nativeTokenNameBytes = 'Voi';
    } else if (genesisHash === GENESIS_ARAMID_MAINNET) {
      nativeTokenNameBytes = 'Aramid';
    }

    this.assetLp.value = this.doCreatePoolToken(assetA, assetB, nativeTokenNameBytes).id;
    this.fee.value = fee;
    this.doOptIn(assetA);
    if (assetA.id !== assetB.id) {
      this.doOptIn(assetB);
    }
    this.verificationClass.value = verificationClass;

    let assetADecimals = 6;
    if (assetA.id > 0) assetADecimals = assetA.decimals;
    let assetBDecimals = 6;
    if (assetB.id > 0) assetBDecimals = assetB.decimals;
    // if assetA.decimals == 8 then this.assetADecimalsScaleFromBase.value = 10
    const assetADelicmalScale2Scale = (10 ** (SCALE_DECIMALS - assetADecimals)) as uint256;
    // if assetB.decimals == 6 then this.assetBDecimalsScaleFromBase.value = 1000
    const assetBDelicmalScale2Scale = (10 ** (SCALE_DECIMALS - assetBDecimals)) as uint256;
    this.assetADecimalsScaleFromBase.value = assetADelicmalScale2Scale;
    this.assetBDecimalsScaleFromBase.value = assetBDelicmalScale2Scale;
    return this.assetLp.value;
  }

  /**
   * When we know the app id of this pool, we can register it properly at the pool provider
   */
  bootstrapStep2(): void {
    assert(!this.setupFinished.value);
    const appBiatecConfigProvider = this.appBiatecConfigProvider.value as AppID;
    const appBiatecPoolProvider = appBiatecConfigProvider.globalState('p') as AppID;
    sendMethodCall<[], void>({
      name: 'registerPool',
      methodArgs: [],
      fee: 0,
      applicationID: appBiatecPoolProvider,
    });
    this.setupFinished.value = true;
  }

  /**
   * Executes xfer of pay payment methods to specified receiver from smart contract aggregated account with specified asset and amount in tokens decimals
   * @param receiver Receiver
   * @param asset Asset. Zero for algo
   * @param amount Amount to transfer
   */
  private doAxfer(receiver: Address, asset: AssetID, amount: uint64): void {
    if (asset.id === 0) {
      sendPayment({
        receiver: receiver,
        amount: amount,
        fee: 0,
      });
    } else {
      sendAssetTransfer({
        assetReceiver: receiver,
        xferAsset: asset,
        assetAmount: amount,
        fee: 0,
      });
    }
  }

  /**
   * Performs opt in to the asset. If native token is provided (0) it does not perform any action
   * @param asset Asset to opt in to
   */
  private doOptIn(asset: AssetID): void {
    if (asset.id > 0) {
      // if asset id = 0 we do not have to opt in to native token
      this.doAxfer(this.app.address, asset, 0);
    }
  }

  /**
   * Creates LP token
   * @param assetA Asset A
   * @param assetB Asset B
   * @returns id of the token
   */
  private doCreatePoolToken(assetA: AssetID, assetB: AssetID, nativeTokenName: bytes): AssetID {
    let defaultNativeTokenName = nativeTokenName;
    if (defaultNativeTokenName.length === 0) {
      defaultNativeTokenName = 'Algo';
    }

    const nameAssetABytes = assetA.id > 0 ? assetA.unitName : defaultNativeTokenName;
    const nameAssetBBytes = assetB.id > 0 ? assetB.unitName : defaultNativeTokenName;

    let nameBytes: bytes = '';
    let unitNameBytes: bytes = 'BLP'; // Biatec LP token

    const isNativeStakingPool = assetA.id == 0 && assetB.id == 0;
    const isSameAssetPool = assetA.id == assetB.id;

    if (isNativeStakingPool) {
      nameBytes = 'b' + defaultNativeTokenName;
      unitNameBytes = defaultNativeTokenName;
    } else if (isSameAssetPool) {
      // ASA staking pools add b prefix with a single asset name component, for example bVote
      nameBytes = 'b' + nameAssetABytes;
      unitNameBytes = assetA.id > 0 ? assetA.unitName : defaultNativeTokenName;
    } else {
      // Standard liquidity pool: B-{AssetA}-{AssetB}
      nameBytes = 'B-' + nameAssetABytes + '-' + nameAssetBBytes;
    }

    return sendAssetCreation({
      configAssetName: nameBytes,
      configAssetUnitName: unitNameBytes,
      // eslint-disable-next-line no-loss-of-precision
      configAssetTotal: Uint<64>(TOTAL_SUPPLY),
      configAssetDecimals: LP_TOKEN_DECIMALS,
      configAssetManager: this.app.address,
      configAssetReserve: this.app.address,
    });
  }

  /** Adds the opcode budget of two inner app calls. A subroutine, because the inlined calls take a lot of program space */
  private increaseBudget(): void {
    increaseOpcodeBudget();
    increaseOpcodeBudget();
  }

  private checkAssetsAB(assetA: AssetID, assetB: AssetID) {
    assert(assetA.id === this.assetA.value, 'assetA does not match');
    assert(assetB.id === this.assetB.value, 'assetB does not match');
  }

  private checkAssets(assetA: AssetID, assetB: AssetID, assetLp: AssetID) {
    this.checkAssetsAB(assetA, assetB);
    assert(assetLp.id === this.assetLp.value, 'assetLp does not match');
  }

  private ensureAssetBalanceMatchesState(assetId: uint64, scaleFromBase: uint256, recorded: uint256, errorNative: string, errorAsa: string): void {
    if (assetId === <uint64>0) {
      // spendable native balance: everything above the fixed NATIVE_RESERVE_MICROALGO reserve (see its definition
      // for why this is a constant and not `this.app.address.minBalance`)
      const nativeAvailable = ((this.app.address.balance - NATIVE_RESERVE_MICROALGO) as uint256) * scaleFromBase;
      assert(nativeAvailable >= recorded, errorNative);
    } else {
      const assetRef = AssetID.fromUint64(assetId);
      const assetAvailable = (this.app.address.assetBalance(assetRef) as uint256) * scaleFromBase;
      assert(assetAvailable >= recorded, errorAsa);
    }
  }

  private ensurePoolBalancesWithinHoldings(assetAId: uint64, assetBId: uint64): void {
    if (assetAId === assetBId) {
      // Same-asset (staking) pool: both accounting sides are claims on ONE physical holding, so their sum must be
      // backed (audit 2026-09-07 H-02). Both sides share the same decimal scale in this case.
      this.ensureAssetBalanceMatchesState(assetAId, this.assetADecimalsScaleFromBase.value, this.assetABalanceBaseScale.value + this.assetBBalanceBaseScale.value, 'E_A0_B', 'E_A_B');
    } else {
      this.ensureAssetBalanceMatchesState(assetAId, this.assetADecimalsScaleFromBase.value, this.assetABalanceBaseScale.value, 'E_A0_B', 'E_A_B');
      this.ensureAssetBalanceMatchesState(assetBId, this.assetBDecimalsScaleFromBase.value, this.assetBBalanceBaseScale.value, 'E_B0_B', 'E_B_B');
    }
  }

  /** Checks that the transaction deposits the asset to the pool and returns the deposited amount in base scale */
  private verifyDeposit(txDeposit: Txn, asset: AssetID, scaleFromBase: uint256): uint256 {
    // the verify functions also check the transaction type
    if (asset.id > 0) {
      verifyAssetTransferTxn(txDeposit as AssetTransferTxn, {
        assetReceiver: this.app.address,
        xferAsset: asset,
      });
      return (txDeposit.assetAmount as uint256) * scaleFromBase;
    }
    verifyPayTxn(txDeposit as PayTxn, {
      receiver: this.app.address,
    });
    return (txDeposit.amount as uint256) * scaleFromBase;
  }

  /**
   * This method adds Asset A and Asset B to the Automated Market Maker Concentrated Liqudidity Pool and send to the liqudidty provider the liquidity token
   *
   * Any combination of the assets can be deposited. The part of the deposit which is not in the ratio of the pool is in
   * effect swapped, so the swap fee of the user is charged on it (see calculateUnbalancedDepositFee). A deposit in the
   * ratio of the pool, the first deposit, and deposits to staking pools are free of charge.
   *
   * @param appBiatecConfigProvider Configuration reference
   * @param appBiatecIdentityProvider Identity service reference
   * @param txAssetADeposit Transfer of asset A to the LP pool
   * @param txAssetBDeposit Transfer of asset B to the LP pool
   * @param assetLp Liquidity pool asset
   * @param assetA Asset A
   * @param assetB Asset B
   * @returns LP Token quantity distributed
   */
  addLiquidity(appBiatecConfigProvider: AppID, appBiatecIdentityProvider: AppID, txAssetADeposit: Txn, txAssetBDeposit: Txn, assetA: AssetID, assetB: AssetID, assetLp: AssetID): uint64 {
    this.increaseBudget();
    /// well formed mint
    this.checkAssets(assetA, assetB, assetLp);

    const user = this.verifyIdentity(appBiatecConfigProvider, appBiatecIdentityProvider);
    let swapFee = <uint256>0;
    if (assetA.id !== assetB.id) {
      // staking pools do not swap, so there is no swap fee to charge
      swapFee = this.calculateUserFee(user);
    }

    const aDepositInBaseScale = this.verifyDeposit(txAssetADeposit, assetA, this.assetADecimalsScaleFromBase.value);
    const bDepositInBaseScale = this.verifyDeposit(txAssetBDeposit, assetB, this.assetBDecimalsScaleFromBase.value);

    // this.setDepositsValueIfNeeded(aDepositInBaseScale, bDepositInBaseScale,assetA,assetB);
    // const realBalanceA: uint64 =
    //   assetA.id === 0
    //     ? globals.currentApplicationAddress.balance - globals.currentApplicationAddress.minBalance
    //     : globals.currentApplicationAddress.assetBalance(assetA);
    // const realBalanceB =
    //   assetB.id === 0
    //     ? globals.currentApplicationAddress.balance - globals.currentApplicationAddress.minBalance
    //     : globals.currentApplicationAddress.assetBalance(assetB);
    // const realBalanceAInBaseScale: uint256 = this.assetADecimalsScaleFromBase.value * (realBalanceA as uint256) - aDepositInBaseScale;
    // const realBalanceBInBaseScale: uint256 = this.assetBDecimalsScaleFromBase.value * (realBalanceB as uint256) - bDepositInBaseScale;

    // if(this.assetABalanceBaseScale.value > realBalanceAInBaseScale || this.assetBBalanceBaseScale.value > realBalanceBInBaseScale){
    //   // if the real balance is lower then the balance in the pool, we set the real balance to fix the pool
    //   this.assetABalanceBaseScale.value = realBalanceAInBaseScale;
    //   this.assetBBalanceBaseScale.value = realBalanceBInBaseScale;
    // }

    // set the liquidity first from the current state of the pool. when swappers performs swaps the liquidity is not calculated even when it is increasing. calculate current liquidty before we calculate the current deposit liqudity change
    this.setCurrentLiquidityNonDecreasing(this.Liquidity.value);

    // if minprice == maxprice

    if (this.priceMinSqrt.value === this.priceMaxSqrt.value) {
      return this.processAddLiquidity(aDepositInBaseScale, bDepositInBaseScale, assetLp, swapFee);
    }

    // else

    // if (this.assetABalanceBaseScale.value === <uint256>0 && this.assetBBalanceBaseScale.value === <uint256>0) {
    // calculate LP position
    // this.assetABalanceBaseScale.value = aDepositInBaseScale;
    // this.assetBBalanceBaseScale.value = bDepositInBaseScale;

    const ret = this.processAddLiquidity(aDepositInBaseScale, bDepositInBaseScale, assetLp, swapFee);

    const newPrice = this.calculateCurrentPrice();

    this.currentPrice.value = newPrice as uint64;
    return ret;
    // }

    // allow user to deposit any combination of asset A and asset B
    // return this.processAddLiquidity(aDepositInBaseScale, bDepositInBaseScale, assetLpDelicmalScale2Scale, assetLp, true);

    // // add asset to LP position

    // // first we need to find if user sent more asset a or asset b
    // // inAmountA: uint256, assetABalance: uint256, assetBBalance: uint256
    // const a = this.calculateAssetADepositOnAssetBDeposit(
    //   aDepositInBaseScale,
    //   bDepositInBaseScale,
    //   this.assetABalanceBaseScale.value,
    //   this.assetBBalanceBaseScale.value
    // );

    // const b = this.calculateAssetBDepositOnAssetADeposit(
    //   aDepositInBaseScale,
    //   bDepositInBaseScale,
    //   this.assetABalanceBaseScale.value,
    //   this.assetBBalanceBaseScale.value
    // );
    // const expectedADepositB64 = (a / this.assetADecimalsScaleFromBase.value) as uint64;
    // const expectedBDepositB64 = (b / this.assetBDecimalsScaleFromBase.value) as uint64;

    // if (expectedADepositB64 > txAssetADeposit.assetAmount) {
    //   // dominant is asset B. User sent more asset B then asset A, so we should return excess asset B to the user back.

    //   // AB=1,BB=1, P = 1, deposit A = 0.5, deposit B = 1
    //   // expected a = (inAmountB * assetABalance) / assetBBalance = 1 * 1 / 1 = 1
    //   // expected b = (inAmountA * assetBBalance) / assetABalance = 0.5 * 1 / 1 = 0.5

    //   if (expectedBDepositB64 > txAssetBDeposit.assetAmount + 1) {
    //     assert(false, 'Dominant is asset B'); // there should not be case to return bot asset a and asset b
    //   }
    //   if (txAssetBDeposit.assetAmount - expectedBDepositB64 > 0) {
    //     // return excess asset B to the user
    //     this.doAxfer(this.txn.sender, assetB, txAssetBDeposit.assetAmount - expectedBDepositB64);
    //   }
    //   const realAssetADeposit = aDepositInBaseScale;
    //   const realAssetBDeposit = (expectedBDepositB64 as uint256) * this.assetBDecimalsScaleFromBase.value;
    //   return this.processAddLiquidity(realAssetADeposit, realAssetBDeposit, assetLpDelicmalScale2Scale, assetLp,true);
    // }

    // if (expectedBDepositB64 > txAssetBDeposit.assetAmount) {
    //   // dominant is asset A. User sent more asset A then asset B, so we should return excess asset A to the user back.

    //   // AB=1,BB=1, P = 1, deposit A = 1, deposit B = 0.5
    //   // expected a = (inAmountB * assetABalance) / assetBBalance = 0.5 * 1 / 1 = 0.5
    //   // expected b = (inAmountA * assetBBalance) / assetABalance = 1 * 1 / 1 = 1

    //   if (expectedADepositB64 > txAssetADeposit.assetAmount) {
    //     assert(false, 'Dominant is asset A'); // there should not be case to return bot asset a and asset b
    //   }
    //   if (txAssetADeposit.assetAmount - expectedADepositB64 > 0) {
    //     // return excess asset A to the user
    //     this.doAxfer(this.txn.sender, assetB, txAssetADeposit.assetAmount - expectedADepositB64);
    //   }
    //   const realAssetADeposit = (expectedADepositB64 as uint256) * this.assetADecimalsScaleFromBase.value;
    //   const realAssetBDeposit = bDepositInBaseScale;
    //   return this.processAddLiquidity(realAssetADeposit, realAssetBDeposit, assetLpDelicmalScale2Scale, assetLp,true);
    // }
    // if (expectedADepositB64 === txAssetADeposit.assetAmount && expectedBDepositB64 === txAssetBDeposit.assetAmount) {
    //   const realAssetADeposit = aDepositInBaseScale;
    //   const realAssetBDeposit = bDepositInBaseScale;
    //   return this.processAddLiquidity(realAssetADeposit, realAssetBDeposit, assetLpDelicmalScale2Scale, assetLp,true);
    // }

    // if (expectedADepositB64 === 0 && expectedBDepositB64 === 0) {
    //   // return all assets to the user.. he deposited asset other asset then is currently being fully used in the pool
    //   if (txAssetADeposit.assetAmount > 0) {
    //     this.doAxfer(this.txn.sender, assetA, txAssetADeposit.assetAmount);
    //   }
    //   if (txAssetBDeposit.assetAmount > 0) {
    //     this.doAxfer(this.txn.sender, assetB, txAssetBDeposit.assetAmount);
    //   }
    //   return 0;
    // }
    // assert(false, 'failed to calculate exact liqudidity'); // we should not get here
    // return expectedBDepositB64; //
  }

  // private setDepositsValueIfNeeded(
  //   aDepositInBaseScale:uint256,
  //   bDepositInBaseScale:uint256,
  //   assetA: AssetID,
  //   assetB: AssetID): void{
  //   const realBalanceA: uint64 =
  //     assetA.id === 0
  //       ? globals.currentApplicationAddress.balance - globals.currentApplicationAddress.minBalance
  //       : globals.currentApplicationAddress.assetBalance(assetA);
  //   const realBalanceB =
  //     assetB.id === 0
  //       ? globals.currentApplicationAddress.balance - globals.currentApplicationAddress.minBalance
  //       : globals.currentApplicationAddress.assetBalance(assetB);
  //   const realBalanceAInBaseScale: uint256 = this.assetADecimalsScaleFromBase.value * (realBalanceA as uint256) - aDepositInBaseScale;
  //   const realBalanceBInBaseScale: uint256 = this.assetBDecimalsScaleFromBase.value * (realBalanceB as uint256) - bDepositInBaseScale;

  //   if(this.assetABalanceBaseScale.value > realBalanceAInBaseScale || this.assetBBalanceBaseScale.value > realBalanceBInBaseScale){
  //     // if the real balance is lower then the balance in the pool, we set the real balance to fix the pool
  //     this.assetABalanceBaseScale.value = realBalanceAInBaseScale;
  //     this.assetBBalanceBaseScale.value = realBalanceBInBaseScale;
  //   }
  // }

  /**
   * This method is used in addLiquidity to process the liquidity addition from calculated values
   * @param realAssetADeposit Real asset a deposit
   * @param realAssetBDeposit Real asset b deposit
   * @param assetLp LP Asset
   * @param swapFee Swap fee of the user in base scale, charged on the unbalanced part of the deposit
   * @returns LP Token quantity distributed
   */
  private processAddLiquidity(realAssetADeposit: uint256, realAssetBDeposit: uint256, assetLp: AssetID, swapFee: uint256): uint64 {
    this.increaseBudget();
    const assetLpDelicmalScale2Scale = <uint256>LP_SCALE_DECIMALS;
    const oldLiquidity = this.Liquidity.value;
    // SET NEW ASSET A AND B VALUES
    this.assetABalanceBaseScale.value = this.assetABalanceBaseScale.value + realAssetADeposit;
    this.assetBBalanceBaseScale.value = this.assetBBalanceBaseScale.value + realAssetBDeposit;

    // CALCULATE NEW LIQUIDITY
    const newLiquidity = this.setCurrentLiquidityNonDecreasing(oldLiquidity);

    // Accounting invariant of the pool: Liquidity == distributedLp + LiquidityUsersFromFees + LiquidityBiatecFromFees
    //
    // Every circulating LP token (D = distributedBefore) is backed by (D + Lu) / D units of liquidity, because the
    // users' fee liquidity Lu is shared pro rata by all LP tokens on removeLiquidity. A depositor who adds
    // liquidityDelta must therefore receive X = liquidityDelta * D / (D + Lu) LP tokens, and the remainder
    // liquidityDelta - X is booked into Lu. Then
    //   newcomer claim:  X * (D + Lu + liquidityDelta) / (D + X) == liquidityDelta   (exactly what was deposited)
    //   incumbents:      D * (D + Lu + liquidityDelta) / (D + X) == D + Lu           (they keep all historic fees)
    // so nobody can harvest historic fees and no liquidity is left without an owner.
    //
    // The previous implementation minted min(liquidityDelta, quadratic root) LP tokens and did not account for the
    // difference anywhere. That difference became liquidity owned by nobody - it could never be withdrawn by LP
    // holders nor by biatec (mainnet pool 3720188642 kept 57.26 L after all LP tokens were redeemed).
    //
    // When the rounded liquidity was a bit too low before (see payOutLiquidity), liquidityDelta includes the correction.
    // It is a few micro-units of LP at most.
    let liquidityDelta = newLiquidity - oldLiquidity;
    const distributedBefore = this.calculateSharingLiquidity(assetLp, <uint256>0, oldLiquidity);

    // The part of the deposit which is not in the ratio of the pool is in effect a swap, so it pays the swap fee. The fee
    // is booked like the fee of a swap, before the LP is minted, so the depositor has no share in it.
    const depositFee = this.calculateUnbalancedDepositFee(realAssetADeposit, realAssetBDeposit, liquidityDelta, swapFee);
    this.bookFeeLiquidity(depositFee, oldLiquidity);
    liquidityDelta = liquidityDelta - depositFee;

    // LP entitlement in base scale, kept as a fraction so that the rounding loss below is measured exactly
    let entitlement = liquidityDelta;
    let entitlementDivisor = <uint256>1;
    if (distributedBefore > <uint256>0) {
      entitlement = liquidityDelta * distributedBefore;
      entitlementDivisor = distributedBefore + this.LiquidityUsersFromFees.value;
    } else {
      // without LP holders the remaining fee liquidity belongs to biatec
      this.LiquidityBiatecFromFees.value = this.LiquidityBiatecFromFees.value + this.LiquidityUsersFromFees.value;
      this.LiquidityUsersFromFees.value = <uint256>0;
    }
    const lpDeltaBase = entitlement / entitlementDivisor;
    // Floor to LP token decimals. A deposit which does not reach one LP micro-unit is rejected instead of being
    // rounded up to one LP token (audit 2026-09-07 H-01: rounding must never favour the depositor).
    const lpTokensToSend = (lpDeltaBase / assetLpDelicmalScale2Scale) as uint64;
    assert(lpTokensToSend > 0, 'LP-ZERO-ERR');
    // One LP micro-unit is worth (D + Lu) / D units of liquidity, so the floored part can be a noticeable share of a
    // small deposit. Reject the deposit when it is more than 0.1%.
    const roundingLoss = entitlement - (lpTokensToSend as uint256) * assetLpDelicmalScale2Scale * entitlementDivisor;
    assert(roundingLoss * <uint256>MAX_LP_ROUNDING_LOSS_DIVISOR <= entitlement, 'LP-LOSS-ERR');
    // The part of the deposit which is not minted because existing LP tokens already carry fee liquidity
    // (liquidityDelta - lpDeltaBase, zero while no fees were collected) stays with the current LP token holders.
    // The sub-micro-LP flooring remainder (< 1e-6 LP) goes to biatec. Liquidity without an owner must not pile up,
    // because bookFeeLiquidity would count it as LP in circulation.
    if (liquidityDelta > lpDeltaBase) {
      this.LiquidityUsersFromFees.value = this.LiquidityUsersFromFees.value + (liquidityDelta - lpDeltaBase);
    }
    this.LiquidityBiatecFromFees.value = this.LiquidityBiatecFromFees.value + (lpDeltaBase % assetLpDelicmalScale2Scale);
    this.doAxfer(this.txn.sender, assetLp, lpTokensToSend);
    return lpTokensToSend as uint64;
  }

  private absoluteDifference(a: uint256, b: uint256): uint256 {
    return a > b ? a - b : b - a;
  }

  /** Swap fee of the user in base scale: the fee of the pool adjusted by the fee multiplier from the identity provider */
  private calculateUserFee(user: UserInfoShortV1): uint256 {
    return ((this.fee.value as uint256) * (user.feeMultiplier as uint256)) / (user.base as uint256);
  }

  /**
   * Fee for the part of a deposit which is not in the ratio of the pool. The balances and the liquidity must already
   * include the deposit.
   *
   * The new LP stands for the share liquidityDelta / L of both balances. The difference between that share and the
   * deposit is what the depositor in effect swapped:
   *   swappedA = |depositA - balanceA * liquidityDelta / L|
   *   swappedB = |balanceB * liquidityDelta / L - depositB|
   * The swap was executed at the price swappedB / swappedA, which gives the value of the pool, and the fee is the same
   * share of the liquidity as swapFee * swappedA is of the value of the pool:
   *   fee = swapFee * L * swappedA * swappedB / (swappedB * balanceA + swappedA * balanceB)
   * Both swapped amounts are kept multiplied by L, so nothing is rounded before the final divisions. AVM byte math
   * takes operands of 512 bits and the product of two uint256 always fits.
   *
   * @returns Fee in liquidity units. Zero for the first deposit and for a deposit in the ratio of the pool.
   */
  private calculateUnbalancedDepositFee(depositA: uint256, depositB: uint256, liquidityDelta: uint256, swapFee: uint256): uint256 {
    const balanceA = this.assetABalanceBaseScale.value;
    const balanceB = this.assetBBalanceBaseScale.value;
    const liquidity = this.Liquidity.value;
    const swappedA = this.absoluteDifference(depositA * liquidity, balanceA * liquidityDelta);
    const swappedB = this.absoluteDifference(balanceB * liquidityDelta, depositB * liquidity);
    const divisor = swappedB * balanceA + swappedA * balanceB;
    if (divisor === <uint256>0) {
      return <uint256>0;
    }
    return (((swappedA * swappedB) / divisor) * swapFee) / s;
  }

  private calculateCurrentLiquidity(): uint256 {
    // CALCULATE NEW LIQUIDITY
    const x = this.assetABalanceBaseScale.value;
    const y = this.assetBBalanceBaseScale.value;
    const priceMin = this.priceMin.value as uint256;
    const priceMax = this.priceMax.value as uint256;
    const priceMinSqrt = this.priceMinSqrt.value;
    const priceMaxSqrt = this.priceMaxSqrt.value;
    let newLiquidity = <uint256>0;
    if (priceMin === priceMax) {
      newLiquidity = this.calculateLiquidityFlatPrice(x, y, priceMin);
    } else {
      const D_SQRT = this.calculateLiquidityD(x, y, priceMin, priceMax, priceMinSqrt, priceMaxSqrt);
      newLiquidity = this.calculateLiquidityWithD(x, y, priceMinSqrt, priceMaxSqrt, D_SQRT);
    }
    return newLiquidity;
  }

  /** Price resulting from the current balances and liquidity of the pool */
  private calculateCurrentPrice(): uint256 {
    return this.calculatePrice(
      this.assetABalanceBaseScale.value, // assetAQuantity: uint256,
      this.assetBBalanceBaseScale.value, // assetBQuantity: uint256,
      this.priceMinSqrt.value, // priceMinSqrt: uint256,
      this.priceMaxSqrt.value, // priceMaxSqrt: uint256,
      this.Liquidity.value // liquidity: uint256
    );
  }

  /** Books liquidity which belongs to the holders of `distributed` LP and to VIRTUAL_LP; the share of VIRTUAL_LP goes to biatec */
  private bookUsersLiquidity(liquidity: uint256, distributed: uint256): void {
    const usersLiquidity = (liquidity * distributed) / (distributed + <uint256>VIRTUAL_LP);
    this.LiquidityUsersFromFees.value = this.LiquidityUsersFromFees.value + usersLiquidity;
    this.LiquidityBiatecFromFees.value = this.LiquidityBiatecFromFees.value + (liquidity - usersLiquidity);
  }

  /**
   * LP in circulation (base scale) derived from the liquidity of the pool, for methods whose callers do not reference the
   * LP token (swap, distributeExcessAssets). Reading the real supply would break these callers.
   *
   * It differs from the real supply in two cases:
   * - LP tokens sent to the pool without removeLiquidity still count (they are burned together with their share), and so
   *   does unowned liquidity of pools upgraded from older versions until reconcileLiquidity is called. Such pools must be
   *   upgraded and reconciled while the services are paused (src/common/assertServicesPaused.ts).
   *   See calculateSharingLiquidity.
   * - It is too low by the rounding shortfall of the pool liquidity, see payOutLiquidity. In a fee split that favours
   *   biatec. The shortfall is negligible unless the pool holds only dust: the narrower the price range, the more liquidity
   *   the same dust stands for, so the fees booked in that state can go to biatec entirely.
   */
  private deriveDistributedLiquidity(liquidity: uint256): uint256 {
    return this.calculateUnownedLiquidity(liquidity, <uint256>0);
  }

  /**
   * LP (base scale) which shares the users' fee liquidity on mint and redemption: the real supply, or the derived one when
   * it is higher. The fees were split by the derived supply, so it is used here as well.
   */
  private calculateSharingLiquidity(assetLp: AssetID, currentDeposit: uint256, liquidity: uint256): uint256 {
    const real = this.calculateDistributedLiquidity(assetLp, currentDeposit);
    const derived = this.deriveDistributedLiquidity(liquidity);
    return derived > real ? derived : real;
  }

  /**
   * Splits the liquidity earned in fees between the LP holders and biatec.
   *
   * @param oldLiquidity Liquidity before the fee was earned
   */
  private bookFeeLiquidity(feeLiquidity: uint256, oldLiquidity: uint256): void {
    const biatecFee = this.appBiatecConfigProvider.value.globalState('f') as uint256;
    const biatecLiquidity = feeLiquidity - (feeLiquidity * (s - biatecFee)) / s;
    const distributed = this.deriveDistributedLiquidity(oldLiquidity);
    this.LiquidityBiatecFromFees.value = this.LiquidityBiatecFromFees.value + biatecLiquidity;
    this.bookUsersLiquidity(feeLiquidity - biatecLiquidity, distributed);
  }

  /** Liquidity which belongs neither to the holders of `distributed` LP nor to the fee accounts */
  private calculateUnownedLiquidity(liquidity: uint256, distributed: uint256): uint256 {
    const owned = distributed + this.LiquidityUsersFromFees.value + this.LiquidityBiatecFromFees.value;
    if (liquidity <= owned) {
      return <uint256>0;
    }
    return liquidity - owned;
  }

  /** The config must match, services must not be paused and only the fee executor from the config is allowed */
  private checkFeeExecutor(appBiatecConfigProvider: AppID): void {
    assert(appBiatecConfigProvider === this.appBiatecConfigProvider.value, 'E_CONFIG'); // Configuration app does not match
    const addressExecutiveFee = appBiatecConfigProvider.globalState('ef') as Address;
    const paused = appBiatecConfigProvider.globalState('s') as uint64;
    assert(paused === 0, 'E_PAUSED'); // services are paused at the moment
    assert(this.txn.sender === addressExecutiveFee, 'E_SENDER'); // Only fee executor setup in the config
  }

  private setCurrentLiquidityNonDecreasing(oldLiquidity: uint256): uint256 {
    const projectedLiquidity = this.calculateCurrentLiquidity();
    if (projectedLiquidity >= oldLiquidity) {
      this.Liquidity.value = projectedLiquidity;
      return projectedLiquidity;
    }
    const liquidityDrop = (oldLiquidity - projectedLiquidity) as uint256;
    const allowedDrop = this.getLiquidityRoundingAllowance();
    assert(liquidityDrop <= allowedDrop, 'ERR-LIQ-DROP');
    this.Liquidity.value = oldLiquidity;
    return oldLiquidity;
  }

  private getLiquidityRoundingAllowance(): uint256 {
    const scaleA = this.assetADecimalsScaleFromBase.value;
    const scaleB = this.assetBDecimalsScaleFromBase.value;
    return scaleA * scaleB + scaleA + scaleB;
  }

  /**
   * This method retrieves from the liquidity provider LP token and returns Asset A and Asset B from the Automated Market Maker Concentrated Liqudidity Pool
   * @param appBiatecConfigProvider Configuration reference
   * @param appBiatecIdentityProvider Identity service reference
   * @param txLpXfer Transfer of the LP token
   * @param assetLp LP pool asset
   * @param assetA Asset A
   * @param assetB Asset B
   * @returns LP position reduced
   */
  removeLiquidity(appBiatecConfigProvider: AppID, appBiatecIdentityProvider: AppID, txLpXfer: AssetTransferTxn, assetA: AssetID, assetB: AssetID, assetLp: AssetID): uint256 {
    /// well formed mint
    this.checkAssets(assetA, assetB, assetLp);
    verifyAssetTransferTxn(txLpXfer, {
      assetReceiver: this.app.address,
      xferAsset: assetLp,
    });

    this.verifyIdentity(appBiatecConfigProvider, appBiatecIdentityProvider);

    // increase the budget by 1
    this.increaseBudget();

    const assetLpDelicmalScale2Scale = <uint256>LP_SCALE_DECIMALS;

    const lpDelta = txLpXfer.assetAmount as uint256;
    const lpDeltaBase = lpDelta * assetLpDelicmalScale2Scale;
    let lpDeltaWithFees = lpDeltaBase;
    const lpWithOthers = this.calculateSharingLiquidity(assetLp, lpDelta, this.Liquidity.value);
    if (lpWithOthers > <uint256>0) {
      const myPortionOfFeesCollected = (this.LiquidityUsersFromFees.value * lpDeltaBase) / lpWithOthers;
      lpDeltaWithFees = lpDeltaBase + myPortionOfFeesCollected;
      this.LiquidityUsersFromFees.value = this.LiquidityUsersFromFees.value - myPortionOfFeesCollected;
    }
    const sentSomething = this.payOutLiquidity(lpDeltaWithFees, assetA, assetB, lpWithOthers - lpDeltaBase);
    // assert(aToSend64 > 0 || bToSend64 > 0, 'Removal of the liquidity would lead to zero withdrawal');
    assert(sentSomething, 'ERR-REM-ZERO');
    return lpDeltaWithFees / assetLpDelicmalScale2Scale;
  }

  /**
   * Sends the pro rata share of asset A and asset B for the given liquidity to the sender, reduces the tracked
   * balances and recalculates the liquidity. Shared by removeLiquidity and removeLiquidityAdmin.
   *
   * The recalculated liquidity is rounded, so it may differ from what its owners hold in both directions:
   * - when it is lower, the payout is calculated from the sum of all claims. The owners share the difference pro rata and
   *   everybody can always redeem everything.
   * - when it is higher, the difference is split like a fee, because liquidity without an owner must not pile up.
   *
   * @param distributed LP in circulation after the payout, in base scale
   * @returns true if at least one asset was sent
   */
  private payOutLiquidity(lpDeltaWithFees: uint256, assetA: AssetID, assetB: AssetID, distributed: uint256): boolean {
    const oldLiquidity = this.Liquidity.value;
    const otherClaims = distributed + this.LiquidityUsersFromFees.value + this.LiquidityBiatecFromFees.value;
    let payoutBase = otherClaims + lpDeltaWithFees;
    if (oldLiquidity > payoutBase) payoutBase = oldLiquidity;
    const aToSend = this.calculateAssetAWithdrawOnLpDeposit(lpDeltaWithFees, this.assetABalanceBaseScale.value, payoutBase);
    const aToSend64 = (aToSend / this.assetADecimalsScaleFromBase.value) as uint64;
    if (aToSend64 > 0) {
      this.doAxfer(this.txn.sender, assetA, aToSend64);
    }
    const bToSend = this.calculateAssetAWithdrawOnLpDeposit(lpDeltaWithFees, this.assetBBalanceBaseScale.value, payoutBase);
    const bToSend64 = (bToSend / this.assetBDecimalsScaleFromBase.value) as uint64;
    if (bToSend64 > 0) {
      this.doAxfer(this.txn.sender, assetB, bToSend64);
    }
    this.assetABalanceBaseScale.value = this.assetABalanceBaseScale.value - aToSend;
    this.assetBBalanceBaseScale.value = this.assetBBalanceBaseScale.value - bToSend;
    const newLiquidity = this.calculateCurrentLiquidity();
    this.Liquidity.value = newLiquidity;
    // Only the liquidity left by this payout is booked; older unowned liquidity is a matter of reconcileLiquidity
    if (newLiquidity > otherClaims && newLiquidity + lpDeltaWithFees > oldLiquidity) {
      let remainder = newLiquidity + lpDeltaWithFees - oldLiquidity;
      if (remainder > newLiquidity - otherClaims) remainder = newLiquidity - otherClaims;
      this.bookUsersLiquidity(remainder, distributed);
    }
    return aToSend64 > 0 || bToSend64 > 0;
  }

  /**
   * This method allows biatec admin to reduce the lp position created by lp fees allocation.
   *
   * Only addressExecutiveFee is allowed to execute this method.
   *
   * @param appBiatecConfigProvider Biatec config app. Only addressExecutiveFee is allowed to execute this method.
   * @param assetA Asset A
   * @param assetB Asset B
   * @param assetLp LP token. Its supply is read, so the call must reference the asset (since BIATEC-CLAMM-01-06-09).
   * @param amount Amount to withdraw. If zero, removes all available lps from fees.
   *
   * @returns LP position reduced
   */
  removeLiquidityAdmin(appBiatecConfigProvider: AppID, assetA: AssetID, assetB: AssetID, assetLp: AssetID, amount: uint256): uint256 {
    /// well formed mint
    this.checkAssets(assetA, assetB, assetLp);

    assert(appBiatecConfigProvider === this.appBiatecConfigProvider.value);
    const addressExecutiveFee = appBiatecConfigProvider.globalState('ef') as Address;

    const paused = appBiatecConfigProvider.globalState('s') as uint64;
    assert(paused === 0, 'E_PAUSED'); // services are paused at the moment

    // assert(
    //   this.txn.sender === addressExecutiveFee,
    //   'Only fee executor setup in the config can take the collected fees'
    // );
    assert(this.txn.sender === addressExecutiveFee, 'ERR-EXEC-ONLY');
    // increase the budget by 1
    this.increaseBudget();

    // if assetLp.decimals == 6 then assetLpDelicmalScale2Scale = 1000
    const assetLpDelicmalScale2Scale = <uint256>LP_SCALE_DECIMALS;

    let lpDeltaWithFees = amount;
    if (lpDeltaWithFees === <uint256>0) lpDeltaWithFees = this.LiquidityBiatecFromFees.value;
    assert(
      lpDeltaWithFees <= this.LiquidityBiatecFromFees.value,
      'ERR-TOO-MUCH' // 'Biatec cannot take more lp then is collected in fees'
    );
    const distributed = this.calculateSharingLiquidity(assetLp, <uint256>0, this.Liquidity.value);
    this.LiquidityBiatecFromFees.value = this.LiquidityBiatecFromFees.value - lpDeltaWithFees;
    this.payOutLiquidity(lpDeltaWithFees, assetA, assetB, distributed);
    return lpDeltaWithFees / assetLpDelicmalScale2Scale;
  }

  /**
   * Books liquidity which is owned neither by LP token holders nor by the fee accounts
   * (Liquidity - distributedLp - LiquidityUsersFromFees - LiquidityBiatecFromFees).
   *
   * Pools deployed with BIATEC-CLAMM-01-06-04 and earlier could accumulate such liquidity in addLiquidity.
   * While LP tokens are in circulation the amount is credited to the LP holders (LiquidityUsersFromFees), except for
   * the share of VIRTUAL_LP. That share, or everything if no LP token is in circulation, is credited to biatec
   * (LiquidityBiatecFromFees) so that it can be withdrawn with removeLiquidityAdmin and returned to the affected
   * liquidity providers. LP tokens sent to the pool with a plain transfer are booked the same way.
   *
   * The liquidity is recalculated first. Call this method on every pool upgraded from an older version.
   *
   * Only addressExecutiveFee is allowed to execute this method.
   *
   * @param appBiatecConfigProvider Biatec config app
   * @param assetA Asset A
   * @param assetB Asset B
   * @param assetLp LP token
   * @returns Liquidity credited (base scale)
   */
  reconcileLiquidity(appBiatecConfigProvider: AppID, assetA: AssetID, assetB: AssetID, assetLp: AssetID): uint256 {
    this.checkAssets(assetA, assetB, assetLp);
    assert(appBiatecConfigProvider === this.appBiatecConfigProvider.value, 'E_CONFIG');
    const addressExecutiveFee = appBiatecConfigProvider.globalState('ef') as Address;
    assert(this.txn.sender === addressExecutiveFee, 'ERR-EXEC-ONLY');
    this.increaseBudget();
    // older versions stored a less precise liquidity
    this.Liquidity.value = this.calculateCurrentLiquidity();
    const distributed = this.calculateDistributedLiquidity(assetLp, <uint256>0);
    const unowned = this.calculateUnownedLiquidity(this.Liquidity.value, distributed);
    if (unowned > <uint256>0) {
      // The unowned liquidity counted as LP in circulation, so it also has a share in the fees. Split it the same way.
      // Fees booked by older versions cannot be told apart, their holders give up at most VIRTUAL_LP / (D + VIRTUAL_LP).
      const usersFees = this.LiquidityUsersFromFees.value;
      const unownedFees = (usersFees * unowned) / (distributed + unowned);
      this.LiquidityUsersFromFees.value = usersFees - unownedFees;
      this.bookUsersLiquidity(unowned + unownedFees, distributed);
    }
    return unowned;
  }

  /**
   * Checks if config matches with the app configuration, identity matches with the config, and user is not banned.
   *
   * Fetches the user info from the identity app and returns the engagement, verification class,...
   *
   * @param appBiatecConfigProvider Biatec config provider
   * @param appBiatecIdentityProvider Biatec identity provider
   * @returns User info object
   */
  private verifyIdentity(appBiatecConfigProvider: AppID, appBiatecIdentityProvider: AppID): UserInfoShortV1 {
    assert(
      appBiatecConfigProvider === this.appBiatecConfigProvider.value,
      'ERR-INVALID-CONFIG' // 'Configuration app does not match'
    );
    const identityFromConfig = appBiatecConfigProvider.globalState('i') as AppID;
    assert(
      appBiatecIdentityProvider === identityFromConfig,
      'ERR-WRONG-IDENT' // appBiatecIdentityProvider must match to the config in appBiatecConfigProvider'
    );

    const user = sendMethodCall<[Address, uint8], UserInfoShortV1>({
      name: 'getUserShort',
      methodArgs: [this.txn.sender, <uint8>1],
      fee: 0,
      applicationID: appBiatecIdentityProvider,
    });
    assert(
      !user.isLocked,
      'ERR-USER-LOCKED' // 'User must not be locked'
    );
    assert(
      user.verificationClass >= this.verificationClass.value, // if(user.verificationClass >= this.verificationClass.value) then ok
      'ERR-LOW-VER' // 'User cannot interact with this smart contract as his verification class is lower then required here'
    );
    assert(
      user.verificationClass <= 4, // Verification class must be within valid range
      'ERR-HIGH-VER' // 'Verification class out of bounds'
    );

    const paused = appBiatecConfigProvider.globalState('s') as uint64;
    assert(paused === 0, 'E_PAUSED'); // services are paused at the moment

    return user;
  }

  /**
   * Swap Asset A to Asset B or Asset B to Asst A
   * @param txSwap Transfer of the token to be deposited to the pool. To the owner the other asset will be sent.
   * @param assetA Asset A
   * @param assetB Asset B
   * @param minimumToReceive If number greater then zero, the check is performed for the output of the other asset
   */
  swap(appBiatecConfigProvider: AppID, appBiatecIdentityProvider: AppID, appBiatecPoolProvider: AppID, txSwap: Txn, assetA: AssetID, assetB: AssetID, minimumToReceive: uint64): uint256 {
    this.increaseBudget();
    this.increaseBudget();
    /// well formed swap
    this.checkAssetsAB(assetA, assetB);
    assert(assetA.id !== assetB.id, 'E_S_N'); // Swaps not allowed in staking pools

    if (txSwap.typeEnum === TransactionType.Payment) {
      assert(assetA.id === 0 || assetB.id === 0, 'E_N_ONLY'); // Payment can be done only when one of the pool assets is native token

      verifyPayTxn(txSwap, {
        amount: { greaterThan: 0 },
        receiver: this.app.address,
        sender: this.txn.sender,
      });
    } else {
      assert(txSwap.typeEnum === TransactionType.AssetTransfer);

      verifyAssetTransferTxn(txSwap, {
        assetAmount: { greaterThan: 0 },
        assetReceiver: this.app.address,
        sender: this.txn.sender,
        xferAsset: { includedIn: [assetA, assetB] },
      });
    }

    const poolProviderFromConfig = appBiatecConfigProvider.globalState('p') as AppID;
    assert(
      appBiatecPoolProvider === poolProviderFromConfig,
      'ERR-INVALID-PP' // appBiatecPoolProvider must match to the config in appBiatecConfigProvider'
    );
    const user = this.verifyIdentity(appBiatecConfigProvider, appBiatecIdentityProvider);

    const feesMultiplier = s - this.calculateUserFee(user);
    let ret: uint64 = 0;
    let amountAForStatsInAssetDecimals = 0;
    let amountBForStatsInAssetDecimals = 0;
    let feeAmountAForStatsInBaseScale = 0;
    let feeAmountBForStatsInBaseScale = 0;

    let isAssetA = false;
    let amountIn: uint64 = 0; // in asset decimals
    if (txSwap.typeEnum === TransactionType.Payment) {
      isAssetA = assetA.id === 0; // if asset A is native token, then it is asset A
      amountIn = txSwap.amount;
    } else {
      isAssetA = txSwap.xferAsset === assetA;
      amountIn = txSwap.assetAmount;
    }
    let realSwapBaseDecimals = <uint256>0;
    let inAssetInBaseScale = <uint256>0;
    if (isAssetA) {
      amountAForStatsInAssetDecimals = amountIn;
      inAssetInBaseScale = ((amountIn as uint256) * this.assetADecimalsScaleFromBase.value) as uint256;
      const inAssetAfterFee = (inAssetInBaseScale * feesMultiplier) / s;

      let toSwap = this.calculateAssetBWithdrawOnAssetADeposit(
        inAssetAfterFee,
        this.assetABalanceBaseScale.value,
        this.assetBBalanceBaseScale.value,
        this.priceMinSqrt.value,
        this.priceMaxSqrt.value,
        this.Liquidity.value
      );
      if (toSwap > this.assetBBalanceBaseScale.value) {
        // in case of small overpay, send only what is available
        // profit from the overpay goes to the LPs
        // users should use the minimumToReceive to protect themselves from such situations when this is not intended
        toSwap = this.assetBBalanceBaseScale.value;
      }
      realSwapBaseDecimals = toSwap;
      let realSwapBDecimals = (toSwap / this.assetBDecimalsScaleFromBase.value) as uint256;

      if (realSwapBDecimals * this.assetBDecimalsScaleFromBase.value !== toSwap) {
        realSwapBDecimals = realSwapBDecimals - <uint256>1; // rounding issue.. do not allow the LP to bleed
        realSwapBaseDecimals = realSwapBDecimals * this.assetBDecimalsScaleFromBase.value;
      }
      const toSwapBDecimals = realSwapBDecimals as uint64;
      ret = toSwapBDecimals;

      amountBForStatsInAssetDecimals = toSwapBDecimals;

      this.doAxfer(this.txn.sender, assetB, toSwapBDecimals);

      this.assetABalanceBaseScale.value = this.assetABalanceBaseScale.value + inAssetInBaseScale;
      this.assetBBalanceBaseScale.value = this.assetBBalanceBaseScale.value - realSwapBaseDecimals;
    }
    // SWAP B to A
    if (!isAssetA) {
      amountBForStatsInAssetDecimals = amountIn;
      inAssetInBaseScale = ((amountIn as uint256) * this.assetBDecimalsScaleFromBase.value) as uint256;
      const inAssetAfterFee = (inAssetInBaseScale * feesMultiplier) / s;
      let toSwap = this.calculateAssetAWithdrawOnAssetBDeposit(
        inAssetAfterFee,
        this.assetABalanceBaseScale.value,
        this.assetBBalanceBaseScale.value,
        this.priceMinSqrt.value,
        this.priceMaxSqrt.value,
        this.Liquidity.value
      );
      if (toSwap > this.assetABalanceBaseScale.value) {
        // in case of small overpay, send only what is available
        // profit from the overpay goes to the LPs
        // users should use the minimumToReceive to protect themselves from such situations when this is not intended
        toSwap = this.assetABalanceBaseScale.value;
      }
      realSwapBaseDecimals = toSwap;
      let realSwapADecimals = toSwap / this.assetADecimalsScaleFromBase.value;

      if (realSwapADecimals * this.assetADecimalsScaleFromBase.value !== toSwap) {
        realSwapADecimals = realSwapADecimals - <uint256>1; // rounding issue.. do not allow the LP to bleed
        realSwapBaseDecimals = realSwapADecimals * this.assetADecimalsScaleFromBase.value;
      }
      const toSwapADecimals = realSwapADecimals as uint64;
      ret = toSwapADecimals;
      amountAForStatsInAssetDecimals = toSwapADecimals;
      this.doAxfer(this.txn.sender, assetA, toSwapADecimals);

      this.assetBBalanceBaseScale.value = this.assetBBalanceBaseScale.value + inAssetInBaseScale;
      this.assetABalanceBaseScale.value = this.assetABalanceBaseScale.value - realSwapBaseDecimals;
    }
    // minimumToReceive == 0 does not restrict the price
    assert(ret >= minimumToReceive, 'Minimum to receive is not met');

    const oldL = this.Liquidity.value;
    const newL = this.setCurrentLiquidityNonDecreasing(oldL);

    // liquidity increase is the result of the fees
    // Ensure liquidity is non-zero before division
    assert(newL > <uint256>0, 'E_ZERO_LIQ');

    const diff = (newL - oldL) as uint256; // difference is the lp increment by fees .. ready to be split between users and biatec

    if (isAssetA) {
      // fee is in asset A ( incomming tx )
      const feeB256 = (this.assetABalanceBaseScale.value * diff) / newL;
      feeAmountAForStatsInBaseScale = feeB256 as uint64;
      feeAmountBForStatsInBaseScale = 0;
    } else {
      // fee is in asset B ( incomming tx )
      const feeB256 = (this.assetBBalanceBaseScale.value * diff) / newL;
      feeAmountAForStatsInBaseScale = 0;
      feeAmountBForStatsInBaseScale = feeB256 as uint64;
    }

    this.bookFeeLiquidity(diff, oldL);

    const newPrice = this.calculateCurrentPrice();
    assert(amountAForStatsInAssetDecimals > 0 && amountBForStatsInAssetDecimals > 0, 'Stats to register must not be empty');

    const assetADelicmalScale2Scale: uint64 = this.assetADecimalsScaleFromBase.value as uint64;
    const assetBDelicmalScale2Scale: uint64 = this.assetBDecimalsScaleFromBase.value as uint64;
    sendMethodCall<[AppID, AssetID, AssetID, uint64, uint64, uint64, uint64, uint64, uint64, uint64], void>({
      name: 'registerTrade',
      methodArgs: [
        globals.currentApplicationID,
        assetA,
        assetB,
        this.currentPrice.value as uint64,
        newPrice as uint64,
        amountAForStatsInAssetDecimals * assetADelicmalScale2Scale,
        amountBForStatsInAssetDecimals * assetBDelicmalScale2Scale,
        feeAmountAForStatsInBaseScale,
        feeAmountBForStatsInBaseScale,
        SCALE,
      ],
      fee: 0,
      applicationID: appBiatecPoolProvider,
    });

    this.currentPrice.value = newPrice as uint64;
    // uncomment after extraPages must be an Integer between and including 0 to 3
    // if (assetA.id === 0) {
    //   assert(
    //     ((this.assetABalanceBaseScale.value / this.assetADecimalsScaleFromBase.value) as uint64) <= this.app.address.balance,
    //     'ERR-BALANCE-CHECK-1' // current algo balance must be above the assetABalance value'
    //   );
    // } else {
    //   assert(
    //     ((this.assetABalanceBaseScale.value / this.assetADecimalsScaleFromBase.value) as uint64) <= this.app.address.assetBalance(assetA),
    //     'ERR-BALANCE-CHECK-2' // 'current a balance must be above the assetABalance value'
    //   );
    // }

    // assert(
    //   ((this.assetBBalanceBaseScale.value / this.assetBDecimalsScaleFromBase.value) as uint64) <= this.app.address.assetBalance(assetB),
    //   'ERR-BALANCE-CHECK-3' // 'current B balance must be above the assetBBalance value'
    // );
    // assert(
    //   ret > 1,
    //   'ERR-ZERO-DEPOSIT' // 'The result would lead to deposit but zero withdrawal'
    // ); // protection of the client
    return ret as uint256;
  }

  /**
   * If someone deposits excess assets to the LP pool, addressExecutiveFee can either distribute them to the lp tokens or withdraw it, depending on the use case.
   * If someone sent there assets in fault, the withrawing can be use to return them back. If the pool received assets for example for having its algo stake online and recieved rewards it is prefered to distribute them to the current LP holders.
   *
   * This method is used to distribute amount a and amount b of asset a and asset b to holders as the fee income.
   *
   * Amount for A or B which is equal exactly to 1 is special usecase and means full distribution which is possible for the specific asset.
   *
   * Only addressExecutiveFee is allowed to execute this method.
   *
   * @param appBiatecConfigProvider Biatec config app. Only addressExecutiveFee is allowed to execute this method.
   * @param assetA Asset A
   * @param assetB Asset B
   * @param amountA Amount of asset A to be deposited to the liquidity. In base decimals (9)
   * @param amountB Amount of asset B to be deposited to the liquidity. In base decimals (9)
   */
  distributeExcessAssets(appBiatecConfigProvider: AppID, assetA: AssetID, assetB: AssetID, amountA: uint256, amountB: uint256): uint256 {
    this.increaseBudget();
    this.checkAssetsAB(assetA, assetB);

    this.checkFeeExecutor(appBiatecConfigProvider);
    let distributedAmountA = this.assetABalanceBaseScale.value + amountA;
    let distributedAmountB = this.assetBBalanceBaseScale.value + amountB;
    const isSameAssetPool = assetA.id === assetB.id;
    if (amountA === <uint256>1) {
      // special case for asset A to distribute all available balance
      if (assetA.id === <uint64>0) {
        // fixed reserve, not the real minBalance - see NATIVE_RESERVE_MICROALGO for why
        distributedAmountA = ((this.app.address.balance - NATIVE_RESERVE_MICROALGO) as uint256) * this.assetADecimalsScaleFromBase.value;
      } else {
        distributedAmountA = (this.app.address.assetBalance(assetA) as uint256) * this.assetADecimalsScaleFromBase.value;
      }
      if (isSameAssetPool) {
        // the same holding also backs side B (audit 2026-09-07 H-02); underflow rejects an over-booked pool
        distributedAmountA = distributedAmountA - this.assetBBalanceBaseScale.value;
      }
    }
    if (amountB === <uint256>1) {
      // special case for asset B to distribute all available balance
      if (assetB.id === <uint64>0) {
        // fixed reserve, not the real minBalance - see NATIVE_RESERVE_MICROALGO for why
        distributedAmountB = ((this.app.address.balance - NATIVE_RESERVE_MICROALGO) as uint256) * this.assetBDecimalsScaleFromBase.value;
      } else {
        distributedAmountB = (this.app.address.assetBalance(assetB) as uint256) * this.assetBDecimalsScaleFromBase.value;
      }
      if (isSameAssetPool) {
        distributedAmountB = distributedAmountB - distributedAmountA;
      }
    }

    this.assetABalanceBaseScale.value = distributedAmountA;
    this.assetBBalanceBaseScale.value = distributedAmountB;
    this.ensurePoolBalancesWithinHoldings(assetA.id, assetB.id);
    const oldL = this.Liquidity.value; // old liquidity before the deposit
    const newL = this.setCurrentLiquidityNonDecreasing(oldL); // set the new liquidity after the deposit
    // liquidity increase is the result of the asset a and asset b deposit
    const diff = (newL - oldL) as uint256; // difference is the lp increment by fees .. ready to be split between users and biatec

    this.bookFeeLiquidity(diff, oldL);

    const newPrice = this.calculateCurrentPrice();
    this.currentPrice.value = newPrice as uint64;
    return diff;
  }

  /**
   * If someone deposits excess assets to the LP pool, addressExecutiveFee can either distribute them to the lp tokens or withdraw it, depending on the use case.
   * If someone sent there assets in fault, the withrawing can be use to return them back. If the pool received assets for example for having its algo stake online and recieved rewards it is prefered to distribute them to the current LP holders.
   *
   * This method is used to distribute amount a and amount b of asset a and asset b to addressExecutiveFee account.
   *
   * Only addressExecutiveFee is allowed to execute this method.
   *
   * @param appBiatecConfigProvider Biatec config app. Only addressExecutiveFee is allowed to execute this method.
   * @param assetA Asset A
   * @param assetB Asset B
   * @param amountA Amount of asset A to be deposited to the liquidity. In asset a decimals
   * @param amountB Amount of asset B to be deposited to the liquidity. In asset b decimals
   */
  withdrawExcessAssets(appBiatecConfigProvider: AppID, assetA: AssetID, assetB: AssetID, amountA: uint64, amountB: uint64): uint64 {
    this.checkAssetsAB(assetA, assetB);

    this.checkFeeExecutor(appBiatecConfigProvider);

    if (amountA > 0) {
      this.doAxfer(this.txn.sender, assetA, amountA);
    }
    if (amountB > 0) {
      this.doAxfer(this.txn.sender, assetB, amountB);
    }

    // it is OK to check this after the tx as on AVM the whole transaction call must be executed and must succeed in order to write it to the blockchain
    this.ensurePoolBalancesWithinHoldings(assetA.id, assetB.id);

    return amountA + amountB;
  }

  /**
   * addressExecutiveFee can perfom key registration for this LP pool
   *
   * Only addressExecutiveFee is allowed to execute this method.
   */
  sendOnlineKeyRegistration(appBiatecConfigProvider: AppID, votePk: bytes, selectionPk: bytes, stateProofPk: bytes, voteFirst: uint64, voteLast: uint64, voteKeyDilution: uint64, fee: uint64): void {
    assert(appBiatecConfigProvider === this.appBiatecConfigProvider.value, 'E_CONFIG'); // assert(appBiatecConfigProvider === this.appBiatecConfigProvider.value, 'Configuration app does not match');
    const addressExecutiveFee = appBiatecConfigProvider.globalState('ef') as Address;
    assert(
      this.txn.sender === addressExecutiveFee,
      'E_SENDER' // 'Only fee executor setup in the config can take the collected fees'
    );
    sendOnlineKeyRegistration({
      selectionPK: selectionPk,
      stateProofPK: stateProofPk,
      voteFirst: voteFirst,
      voteKeyDilution: voteKeyDilution,
      voteLast: voteLast,
      votePK: votePk,
      fee: fee,
    });
  }

  /**
   * addressExecutiveFee can perform key unregistration for this LP pool
   *
   * Only addressExecutiveFee is allowed to execute this method.
   */
  sendOfflineKeyRegistration(appBiatecConfigProvider: AppID): void {
    this.checkFeeExecutor(appBiatecConfigProvider);
    sendOfflineKeyRegistration({ fee: 0 });
  }

  /**
   * doAppCall can call any other smart contract. mainly created for the xgov calls.
   *
   * Only addressExecutiveFee is allowed to execute this method.
   */
  doAppCall(appBiatecConfigProvider: AppID, appCallParams: AppCallParams, apps: AppID[], assets: AssetID[], accounts: Address[], appArgs: bytes[]): void {
    this.checkFeeExecutor(appBiatecConfigProvider);
    // Audit 2026-09-07 L-01: the requested shape is executed exactly or rejected, never silently reshaped.
    // TEALScript cannot forward a dynamic bytes[] as individual application arguments (it would pass the raw array
    // as a single argument), so the supported argument counts are spelled out and any other count is rejected with
    // E_ARGS instead of being truncated. One and two arguments cover every known caller (the xgov sign-up/vote
    // scripts in src/bin use two); extend this if a genuine three-argument caller is ever added, mindful of the
    // approval program's byte budget.
    // Resources (accounts, apps, assets) are available to the inner call through group resource sharing.
    // A request without a payment leads with a zero self-payment so both shapes share one inner group layout.
    let payTo = this.app.address;
    if (appCallParams.payAmount > 0) {
      payTo = Address.fromBytes(appCallParams.payToAddress);
    }
    const targetApp = appCallParams.applicationID;
    const note = appCallParams.note;
    const fee = appCallParams.fee;
    this.pendingGroup.addPayment({
      receiver: payTo,
      amount: appCallParams.payAmount,
      fee: 0,
      isFirstTxn: true,
    });
    if (appArgs.length === 1) {
      this.pendingGroup.addAppCall({
        applicationID: targetApp,
        applicationArgs: [appArgs[0]],
        note: note,
        fee: fee,
        onCompletion: OnCompletion.NoOp,
      });
    } else {
      assert(appArgs.length === 2, 'E_ARGS');
      this.pendingGroup.addAppCall({
        applicationID: targetApp,
        applicationArgs: [appArgs[0], appArgs[1]],
        note: note,
        fee: fee,
        onCompletion: OnCompletion.NoOp,
      });
    }
    this.pendingGroup.submit();
    // it is OK to check this after the tx as on AVM the whole transaction call must be executed and must succeed in order to write it to the blockchain
    this.ensurePoolBalancesWithinHoldings(this.assetA.value, this.assetB.value);
  }

  /**
   * Calculates the number of LP tokens issued to users
   */
  @abi.readonly
  calculateDistributedLiquidity(assetLp: AssetID, currentDeposit: uint256): uint256 {
    const current = (this.app.address.assetBalance(assetLp) as uint256) - currentDeposit;
    const minted = Uint<256>(TOTAL_SUPPLY) as uint256;
    const distributedLPTokens = minted - current;
    // if assetLp.decimals == 6 then assetLpDelicmalScale2Scale = 1000
    const assetLpDelicmalScale2Scale = <uint256>LP_SCALE_DECIMALS;
    const ret = distributedLPTokens * assetLpDelicmalScale2Scale;
    return ret;
  }

  @abi.readonly
  calculateLiquidityFlatPrice(x: uint256, y: uint256, price: uint256): uint256 {
    // if priceMinSqrt == priceMaxSqrt
    // EURUSD = 1.1  .. 1000 EUR 1100 USD

    // (x + L/sqrt(P2))*(y+L*sqrt(P1))=L*L
    // (x + L/sqrt(P))*(y+L*sqrt(P))=L*L
    // (x + L/S)*(y+L*S) = L*L
    // x*y + l/s*l*s + x*l*s+y*l/s=l*l
    // x*y  + x*l*s+y*l/s=0
    //  l(x*s+y/s)=-xy
    // l = -xy/(x*s+y/s)

    // 1000*1100/(1000*(1,1)^(1/2)+1100/(1,1)^(1/2))=524,40442408507577349572675683997

    // (1000 - 524,4/(1,1)^(1/2))*(1100-524,4*(1,1)^(1/2))=524,4*524,4 = 275004,64003914505751536355485248
    return (x * price) / s + y;
  }

  /**
   * Calculates the liquidity  from the x - Asset A position and y - Asset B position
   * This method calculates discriminant - first part of the calculation.
   * It is divided so that the readonly method does not need to charge fees
   *
   * @param x Asset A position balanced on the curve
   * @param y Asset B position balanced on the curve
   * @param priceMin Minimum price variable in base scale decimals (pa)
   * @param priceMax Maximum price variable in base scale decimals (pb)
   * @param priceMinSqrt sqrt(priceMin) in base scale decimals Variable pas
   * @param priceMaxSqrt sqrt(priceMax) in base scale decimals Variable pbs
   * @returns Liquidity is constant in swapping each direction. On deposit the diff between the liquidity is number of LP tokens received by user.
   */
  @abi.readonly
  calculateLiquidityD(x: uint256, y: uint256, priceMin: uint256, priceMax: uint256, priceMinSqrt: uint256, priceMaxSqrt: uint256): uint256 {
    // (x + L/sqrt(P2))*(y+L*sqrt(P1))=L*L
    // y + L*sqrt(P1) = L*L / (x + L/sqrt(P2))
    // x*y + L*sqrt(P1)*L/sqrt(P2) + x * L*sqrt(P1) + y * L/sqrt(P2) =L*L
    // x*y = L*L - L*sqrt(P1)*L/sqrt(P2) -  x * L*sqrt(P1) -y * L/sqrt(P2)
    // x*y = L^2 ( 1 - sqrt(P1) / sqrt(P2) ) - L * (x * sqrt(P1) + y /sqrt(P2)  )
    // 0 = L^2 ( 1 - sqrt(P1) / sqrt(P2) ) + L * (- 1 * x * sqrt(P1) - y /sqrt(P2)) + (-1 * x*y)

    // D = (- 1 * x * sqrt(P1) - y /sqrt(P2)) * (- 1 * x * sqrt(P1) - y /sqrt(P2)) - 4 * ( 1 - sqrt(P1) / sqrt(P2) ) * (-1 * x*y)
    // D = (- 1 * x * sqrt(P1) - y /sqrt(P2)) * (- 1 * x * sqrt(P1) - y /sqrt(P2)) + 4 * ( 1 - sqrt(P1) / sqrt(P2) ) * ( x*y)
    // D = ( ( x * sqrt(P1)) ( x * sqrt(P1)) + (y /sqrt(P2))*(y /sqrt(P2)) + 2 * x * sqrt(P1) * y /sqrt(P2)) +  4 * x*y - 4*x*y * sqrt(P1) / sqrt(P2)
    // D = x^2 * P1 + y^2/P2 + 2*x*y*sqrt(P1)/sqrt(P2) + 4*x*y-4*x*y*sqrt(P1)/sqrt(P2)
    //
    // x = 20000, y = 0, P1 = 1, P2 = 125/80
    // D = 20000^2 * P1^2 + 0^2/P2 + 2*20000*0*P1/sqrt(P2) + 4*20000*0-4*20000*0*P1/sqrt(P2)
    // D = 20000^2 * 1^2
    // D = 400000000

    // L = (-b +-sqrt(D))/2a
    // L = -1 * (- 1 * x * P1 - y /sqrt(P2)) +- sqrt(D)) / (2 * (1 - P1 / sqrt(P2)) )
    // L = ( x * P1 + y /sqrt(P2) +- sqrt(D)) / (2  - 2 * P1 / sqrt(P2)))
    // L = ( 20000 * 1 + 0/sqrt(P2) +- sqrt(400000000) ) / (2 - 2 * 1 / sqrt(125/80) )
    // L = (20000 + 20000)  / ( 2 - 2 * 1 / sqrt(125/80))
    // L = 40000 / ( 2 - 2 / 1,25) = 40000 / 0.4 = 100000

    // D = x^2 * P1 + y^2/P2 + 2*x*y*sqrt(P1)/sqrt(P2) + 4*x*y - 4*x*y*sqrt(P1)/sqrt(P2)
    // D = D1       + D2     + D3                      + D4    - D5

    // The result is sqrt(s * D). Every term is multiplied by s before it is divided: with small balances the terms of D
    // itself have only a few digits, and their rounding changed the liquidity by a noticeable part.
    const xy2 = <uint256>2 * x * y;
    // s * D1 = x^2 * P1
    const D1 = (x * x * priceMin) / s;
    // s * D2 = y^2/P2
    const D2 = (s * y * y) / priceMax;
    // s * (D4 + D3 - D5) = 4*x*y - 2*x*y*sqrt(P1)/sqrt(P2)
    return sqrt(D1 + D2 + <uint256>2 * xy2 - (xy2 * priceMinSqrt) / priceMaxSqrt);
  }

  /**
   * Calculates the liquidity  from the x - Asset A position and y - Asset B position
   *
   * @param x Asset A position balanced on the curve
   * @param y Asset B position balanced on the curve
   * @param priceMinSqrt sqrt(priceMin) in base scale decimals Variable pas
   * @param priceMaxSqrt sqrt(priceMax) in base scale decimals Variable pbs
   * @returns Liquidity is constant in swapping each direction. On deposit the diff between the liquidity is number of LP tokens received by user.
   */
  @abi.readonly
  calculateLiquidityWithD(x: uint256, y: uint256, priceMinSqrt: uint256, priceMaxSqrt: uint256, dSqrt: uint256): uint256 {
    // (x + L/sqrt(P2))*(y+L*sqrt(P1))=L*L
    // y + L*sqrt(P1) = L*L / (x + L/sqrt(P2))
    // x*y + L*sqrt(P1)*L/sqrt(P2) + x * L*sqrt(P1) + y * L/sqrt(P2) =L*L
    // x*y = L*L - L*sqrt(P1)*L/sqrt(P2) -  x * L*sqrt(P1) -y * L/sqrt(P2)
    // x*y = L^2 ( 1 - sqrt(P1) / sqrt(P2) ) - L * (x * sqrt(P1) + y /sqrt(P2)  )
    // 0 = L^2 ( 1 - sqrt(P1) / sqrt(P2) ) + L * (- 1 * x * sqrt(P1) - y /sqrt(P2)) + (-1 * x*y)

    // D = (- 1 * x * sqrt(P1) - y /sqrt(P2)) * (- 1 * x * sqrt(P1) - y /sqrt(P2)) - 4 * ( 1 - sqrt(P1) / sqrt(P2) ) * (-1 * x*y)
    // D = (- 1 * x * sqrt(P1) - y /sqrt(P2)) * (- 1 * x * sqrt(P1) - y /sqrt(P2)) + 4 * ( 1 - sqrt(P1) / sqrt(P2) ) * ( x*y)
    // D = ( ( x * sqrt(P1)) ( x * sqrt(P1)) + (y /sqrt(P2))*(y /sqrt(P2)) + 2 * x * sqrt(P1) * y /sqrt(P2)) +  4 * x*y - 4*x*y * sqrt(P1) / sqrt(P2)
    // D = x^2 * P1 + y^2/P2 + 2*x*y*sqrt(P1)/sqrt(P2) + 4*x*y-4*x*y*sqrt(P1)/sqrt(P2)
    //
    // x = 20000, y = 0, P1 = 1, P2 = 125/80
    // D = 20000^2 * P1^2 + 0^2/P2 + 2*20000*0*P1/sqrt(P2) + 4*20000*0-4*20000*0*P1/sqrt(P2)
    // D = 20000^2 * 1^2
    // D = 400000000

    // L = (-b +-sqrt(D))/2a
    // L = -1 * (- 1 * x * P1 - y /sqrt(P2)) +- sqrt(D)) / (2 * (1 - P1 / sqrt(P2)) )
    // L = ( x * P1 + y /sqrt(P2) +- sqrt(D)) / (2  - 2 * P1 / sqrt(P2)))
    // L = ( 20000 * 1 + 0/sqrt(P2) +- sqrt(400000000) ) / (2 - 2 * 1 / sqrt(125/80) )
    // L = (20000 + 20000)  / ( 2 - 2 * 1 / sqrt(125/80))
    // L = 40000 / ( 2 - 2 / 1,25) = 40000 / 0.4 = 100000

    // D = x^2 * P1 + y^2/P2 + 2*x*y*sqrt(P1)/sqrt(P2) + 4*x*y - 4*x*y*sqrt(P1)/sqrt(P2)
    // D = D1       + D2     + D3                      + D4    - D5

    // L = ( x * sqrt(P1) + y /sqrt(P2) +- sqrt(D)) / (2  - 2 * P1 / sqrt(P2)))
    // L = ( L1           + L2          +- sqrt(D) ) / (2 - L3)
    // L1 = x * sqrt(P1)
    const L1 = (x * priceMinSqrt) / s;
    // L2 = 0 * 1000000000n / 1250000000n
    // L2 = y /sqrt(P2)
    const L2 = (y * s) / priceMaxSqrt;
    // L = ( x * P1 + y /sqrt(P2) +- sqrt(D)) / (2  - 2 * P1 / sqrt(P2)))
    // const D_SQRT = (SCALE * sqrt(D)) / sqrt(SCALE);

    // L3 = 2 * sqrt(P1) / sqrt(P2)
    const L3_0 = <uint256>2;
    const L3_1 = L3_0 * priceMinSqrt;
    const L3_2 = L3_1 * s;
    const L3 = L3_2 / priceMaxSqrt;
    if (<uint256>2 * s > L3) {
      const nom = L1 + L2 + dSqrt;
      const den = <uint256>2 * s - L3;
      const ret = (s * nom) / den;
      return ret;
    }
    const nom = L1 + L2 - dSqrt;
    const den = L3 - <uint256>2 * s;
    const ret = (s * nom) / den;
    return ret;

    // const ret: uint64 = nom / den;
    // return (L1 + L2 + sqrt(D) / sqrt(SCALE)) / (2 * SCALE - L3) / SCALE;
  }

  /**
   * Get the current price when asset a has x
   * @param assetAQuantity x
   * @param assetBQuantity y
   * @param priceMinSqrt sqrt(priceMin)
   * @param priceMaxSqrt sqrt(priceMax)
   * @param liquidity Current pool liquidity - L variable
   * @returns the price with specified quantity with the price range set in the contract
   */
  @abi.readonly
  calculatePrice(assetAQuantity: uint256, assetBQuantity: uint256, priceMinSqrt: uint256, priceMaxSqrt: uint256, liquidity: uint256): uint256 {
    // for flat price use case
    if (priceMinSqrt === priceMaxSqrt) {
      const ret = (priceMinSqrt * priceMinSqrt) / s;
      return ret;
    }
    // P=(y+L*A)/(x+L/B)
    const a = priceMinSqrt;
    const b = priceMaxSqrt;
    const P1 = (liquidity * a) / s;
    const P2 = (liquidity * s) / b;
    const Nom = assetBQuantity + P1;
    const Denom = assetAQuantity + P2;
    const ret = (Nom * s) / Denom;
    return ret;
  }

  /**
   * Calculates how much asset B will be taken from the smart contract on asset A deposit
   * @param inAmount Asset A amount in Base decimal representation.. If asset has 6 decimals, 1 is represented as 1000000000
   * @param assetABalance Asset A balance. Variable ab, in base scale
   * @param assetBBalance Asset B balance. Variable bb, in base scale
   * @param priceMinSqrt sqrt(Min price). Variable pMinS, in base scale
   * @param priceMaxSqrt sqrt(Max price). Variable pMaxS, in base scale
   * @param liquidity sqrt(Max price). Variable L, in base scale
   * @returns Amount of asset B to be given to the caller before fees. The result is in Base decimals (9)
   */
  @abi.readonly
  calculateAssetBWithdrawOnAssetADeposit(inAmount: uint256, assetABalance: uint256, assetBBalance: uint256, priceMinSqrt: uint256, priceMaxSqrt: uint256, liquidity: uint256): uint256 {
    // if we are at the same min and max price
    if (priceMinSqrt === priceMaxSqrt) {
      const ret = (inAmount * priceMinSqrt * priceMinSqrt) / s / s;
      return ret;
    }
    // (x + L / sqrt(P2))*(y+L*sqrt(P1))= L*L
    // (x1 + L / sqrt(P2))*(y1 + L * sqrt(P1))= L*L
    // (x2 + L / sqrt(P2))*(y2 + L * sqrt(P1))= L*L
    // (x1 + deposit) = x2
    // (y1 - withdraw ) = y2
    // (x1 + L / sqrt(P2))*(y1 + L * sqrt(P1)) = (x2 + L / sqrt(P2))*(y2 + L * sqrt(P1))
    // (x1 + L / sqrt(P2))*(y1 + L * sqrt(P1)) = (x1 + deposit + L / sqrt(P2))*(y1 - withdraw + L * sqrt(P1))
    // (x1 + L / sqrt(P2))*(y1 + L * sqrt(P1)) = (x1 + deposit + L / sqrt(P2))*(y1 - withdraw + L * sqrt(P1))
    // SP2 = B
    // SP1 = A
    // (X + L / B)*(Y + L * A) = (X + D + L / B)*(Y - W + L * A)
    // https://www.mathpapa.com/equation-solver/
    // w = (a*b*d*l + b*d*y)/(b*d+b*x+l)
    // const assetADelicmalScale: uint64 = 10 ** assetADecimals;
    // const assetBDelicmalScale: uint64 = 10 ** assetBDecimals;

    // const x = assetABalance;
    // const y = assetBBalance;
    // const a = priceMinSqrt;
    // const b = priceMaxSqrt;
    // const L = liquidity;
    // a*b*d*l
    const P1 = (((((priceMinSqrt /* 10D */ * priceMaxSqrt) /* 10D */ / s) * inAmount) /* AD */ / s) * liquidity) /* 10D */ / s;
    // b*d*y
    const P2 = (((priceMaxSqrt /* 10D */ * inAmount) /* AD */ / s) * assetBBalance) /* BD */ / s; // << TODO CHECK B Decimals not applied?
    // b*d
    const P3 = (priceMaxSqrt /* 10D */ * inAmount) /* AD */ / s;
    // b*x
    const P4 = (priceMaxSqrt /* 10D */ * assetABalance) /* 10D */ / s;
    // (a*b*d*l + b*d*y)
    const P12 = P1 + P2;
    // (b*d+b*x+l)
    const P345 = P3 + P4 + liquidity;
    // Ensure denominator is non-zero before division
    assert(P345 > <uint256>0, 'E_ZERO_DENOM');
    // (a*b*d*l + b*d*y)/(b*d+b*x+l)
    const ret = (P12 * s) / P345;
    return ret;
  }

  /**
   * Calculates how much asset A will be taken from the smart contract on asset B deposit
   * @param inAmount Asset B amount in Base decimal representation.. If asset has 6 decimals, 1 is represented as 1000000000
   * @param assetABalance Asset A balance. Variable ab, in base scale
   * @param assetBBalance Asset B balance. Variable bb, in base scale
   * @param priceMinSqrt sqrt(Min price). Variable pMinS, in base scale
   * @param priceMaxSqrt sqrt(Max price). Variable pMaxS, in base scale
   * @param liquidity sqrt(Max price). Variable L, in base scale
   *
   * @returns Amount of asset A to be given to the caller before fees. The result is in Base decimals (9)
   */
  @abi.readonly
  calculateAssetAWithdrawOnAssetBDeposit(inAmount: uint256, assetABalance: uint256, assetBBalance: uint256, priceMinSqrt: uint256, priceMaxSqrt: uint256, liquidity: uint256): uint256 {
    if (priceMinSqrt === priceMaxSqrt) {
      const ret = (inAmount * s * s) / priceMinSqrt / priceMinSqrt;
      return ret;
    }
    // return (inAmount * priceMinSqrt * priceMinSqrt) / s / s;
    // (x + L / sqrt(P2))*(y+L*sqrt(P1))= L*L
    // (x1 + L / sqrt(P2))*(y1 + L * sqrt(P1))= L*L
    // (x2 + L / sqrt(P2))*(y2 + L * sqrt(P1))= L*L
    // (x1 - withdraw) = x2
    // (y1 + deposit ) = y2
    // (x1 + L / sqrt(P2))*(y1 + L * sqrt(P1))= (x1 - withdraw + L / sqrt(P2))*(y1 + deposit + L * sqrt(P1))
    // SP2 = B
    // SP1 = A
    // (X + L / B)*(Y + L * A) = (X - W + L / B)*(Y + D + L * A)

    // https://www.mathpapa.com/equation-solver/
    // w = (d*l + b*d*x)/(a*b*l+b*d+b*y)
    const x = assetABalance;
    const y = assetBBalance;
    const a = priceMinSqrt;
    const b = priceMaxSqrt;
    const L = liquidity;

    // d*l
    const P1 = (inAmount * L) / s;
    // b*d*x
    const P2 = (((b * inAmount) / s) * x) / s;
    // (d*l + b*d*x)
    const nom = P1 + P2;
    // a*b*l
    const P3 = (((a * b) / s) * L) / s;
    // b*d
    const P4 = (b * inAmount) / s;
    // b*y
    const P5 = (b * y) / s;
    // (a*b*l+b*d+b*y) (P3 + P4 + P5)
    const denom = P3 + P4 + P5;
    // Ensure denominator is non-zero before division
    assert(denom > <uint256>0, 'E_ZERO_DENOM');
    // w = (d*l + b*d*x)/(a*b*l+b*d+b*y)
    const ret = (nom * s) / denom;
    return ret;
  }

  /**
   * Calculates how much asset A will be taken from the smart contract on LP asset deposit
   * @param inAmount LP Asset amount in Base decimal representation..
   * @param assetABalance Asset A balance. Variable ab, in base scale
   * @param liquidity Current liquidity. Variable L, in base scale
   *
   * @returns Amount of asset A to be given to the caller before fees. The result is in Base decimals (9)
   */
  @abi.readonly
  calculateAssetAWithdrawOnLpDeposit(inAmount: uint256, assetABalance: uint256, liquidity: uint256): uint256 {
    // const s = SCALE as uint256;
    // const percentageOfL = (inAmount * s) / liquidity;
    // const ret = (assetABalance * percentageOfL) / s;
    assert(liquidity > <uint256>0, 'E_ZERO_LIQ');
    const ret = (assetABalance * inAmount) / liquidity;
    return ret;
  }

  /**
   * Calculates how much asset B should be deposited when user deposit asset a and b.
   *
   * On deposit min(calculateAssetBDepositOnAssetADeposit, calculateAssetADepositOnAssetBDeposit) should be considered for the real deposit and rest should be swapped or returned back to user
   *
   * @param inAmountA Asset A amount in Base decimal representation
   * @param inAmountB Asset B amount in Base decimal representation
   * @param assetABalance Asset A balance. Variable ab, in base scale
   * @param assetBBalance Asset B balance. Variable bb, in base scale
   *
   * @returns Amount of asset B to be given to the caller before fees. The result is in Base decimals (9)
   */
  @abi.readonly
  calculateAssetBDepositOnAssetADeposit(inAmountA: uint256, inAmountB: uint256, assetABalance: uint256, assetBBalance: uint256): uint256 {
    if (assetABalance > <uint256>0) {
      return (inAmountA * assetBBalance) / assetABalance;
    }
    // if there is no asset a in the pool, the expected asset a is zero and asset b the max
    return inAmountB;
  }

  /**
   * Calculates how much asset A should be deposited when user deposit asset a and b
   *
   * On deposit min(calculateAssetBDepositOnAssetADeposit, calculateAssetADepositOnAssetBDeposit) should be considered for the real deposit and rest should be swapped or returned back to user
   *
   * @param inAmountA Asset A amount in Base decimal representation
   * @param inAmountB Asset B amount in Base decimal representation
   * @param assetABalance Asset A balance. Variable ab, in base scale
   * @param assetBBalance Asset B balance. Variable bb, in base scale
   *
   * @returns Amount of asset A to be deposited. The result is in Base decimals (9)
   */
  @abi.readonly
  calculateAssetADepositOnAssetBDeposit(inAmountA: uint256, inAmountB: uint256, assetABalance: uint256, assetBBalance: uint256): uint256 {
    if (assetBBalance > <uint256>0) {
      return (inAmountB * assetABalance) / assetBBalance;
    }
    // if there is no asset b in the pool, the expected asset b is zero and asset a the max
    return inAmountA;
  }

  getRealAssetBalance(asset: AssetID): uint64 {
    return asset.id === 0 ? globals.currentApplicationAddress.balance - globals.currentApplicationAddress.minBalance : globals.currentApplicationAddress.assetBalance(asset);
  }

  @abi.readonly
  status(appBiatecConfigProvider: AppID, assetA: AssetID, assetB: AssetID, assetLp: AssetID): AmmStatus {
    assert(
      appBiatecConfigProvider === this.appBiatecConfigProvider.value,
      'E_CONFIG' // 'appBiatecConfigProvider must match to the global variable app id'
    );
    assert(assetA.id === this.assetA.value);
    assert(assetB.id === this.assetB.value);
    assert(this.assetLp.value === assetLp.id, 'E_LP'); // 'LP asset does not match');
    const biatecFee = this.appBiatecConfigProvider.value.globalState('f') as uint256;
    const realBalanceA = this.getRealAssetBalance(assetA);
    const realBalanceB = this.getRealAssetBalance(assetB);
    return {
      assetA: this.assetA.value,
      assetB: this.assetB.value,
      poolToken: this.assetLp.value,
      assetABalance: this.assetABalanceBaseScale.value as uint64,
      assetBBalance: this.assetBBalanceBaseScale.value as uint64,
      realABalance: realBalanceA,
      realBBalance: realBalanceB,
      fee: this.fee.value,
      biatecFee: biatecFee as uint64,
      currentLiquidity: this.Liquidity.value as uint64,
      liquidityBiatecFromFees: this.LiquidityBiatecFromFees.value as uint64,
      liquidityUsersFromFees: this.LiquidityUsersFromFees.value as uint64,
      price: this.currentPrice.value as uint64,
      priceMaxSqrt: this.priceMaxSqrt.value as uint64,
      priceMinSqrt: this.priceMinSqrt.value as uint64,
      releasedLiquidity: this.calculateDistributedLiquidity(assetLp, <uint256>0) as uint64,
      scale: SCALE,
      verificationClass: this.verificationClass.value,
    };
  }
}
