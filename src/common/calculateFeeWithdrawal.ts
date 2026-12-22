/**
 * Mirrors BiatecClammPool.algo.ts payOutLiquidity() / calculateAssetAWithdrawOnLpDeposit() exactly - same
 * base-scale uint256 arithmetic and floor division - so a script can preview what
 * removeLiquidityAdmin(amount=0) would pay out for the biatec fee share, without spending a transaction to
 * find out.
 *
 * The rounded pool liquidity can be a bit lower than the fee liquidity when almost nothing is left in the pool; the contract
 * then divides by the sum of the claims.
 */
export interface FeeWithdrawalInput {
  liquidityBiatecFromFees: bigint; // Lb, base scale
  liquidityUsersFromFees: bigint; // Lu, base scale
  liquidity: bigint; // L, base scale
  assetABalanceBaseScale: bigint;
  assetBBalanceBaseScale: bigint;
  assetADecimalsScaleFromBase: bigint;
  assetBDecimalsScaleFromBase: bigint;
}

export interface FeeWithdrawalResult {
  assetAAmount: bigint; // in asset A's own decimals
  assetBAmount: bigint; // in asset B's own decimals
}

const calculateFeeWithdrawal = (input: FeeWithdrawalInput): FeeWithdrawalResult => {
  if (input.liquidity === 0n || input.liquidityBiatecFromFees === 0n) {
    return { assetAAmount: 0n, assetBAmount: 0n };
  }
  const claims = input.liquidityUsersFromFees + input.liquidityBiatecFromFees;
  const payoutBase = input.liquidity > claims ? input.liquidity : claims;
  const assetABase = (input.assetABalanceBaseScale * input.liquidityBiatecFromFees) / payoutBase;
  const assetBBase = (input.assetBBalanceBaseScale * input.liquidityBiatecFromFees) / payoutBase;
  return {
    assetAAmount: assetABase / input.assetADecimalsScaleFromBase,
    assetBAmount: assetBBase / input.assetBDecimalsScaleFromBase,
  };
};
export default calculateFeeWithdrawal;
