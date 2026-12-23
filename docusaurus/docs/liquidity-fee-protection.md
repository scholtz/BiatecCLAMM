# Protecting fee accrual when new LPs join

Date: 2025-10-26, revised 2026-09-26
Repository: BiatecCLAMM (projects/BiatecCLAMM)
Primary file: `contracts/BiatecClammPool.algo.ts`

## Background {#-background}

Once a pool collects swap fees, the on-chain state tracks them as additional liquidity (`LiquidityUsersFromFees`, `Lu`) without minting extra LP tokens. The original add-liquidity flow minted new LP tokens from the raw liquidity delta (`newLiquidity - oldLiquidity`). As a result, a newcomer could add liquidity and immediately remove it to harvest a pro-rata share of historic fees that should belong to incumbent LPs.

The regression surfaced in the pool test "new liquidity provider does not scoop pre-existing fees" where account C adds liquidity after a swap-fee scenario and removes it straight away. The expected behaviour is that the account receives exactly what it deposited (net zero profit).

## Accounting invariant {#-accounting-invariant}

Every unit of pool liquidity must be owned by somebody:

```
Liquidity == distributedLp + LiquidityUsersFromFees + LiquidityBiatecFromFees
```

- `distributedLp` (`D`) is the LP supply circulating outside the pool account, scaled to the base precision,
- `Lu` is fee liquidity owned pro rata by all LP token holders (paid out by `removeLiquidity`),
- `Lb` is fee liquidity owned by Biatec (paid out by `removeLiquidityAdmin`).

`swap` keeps the invariant because the whole liquidity increment is split between `Lu` and `Lb`.

## Fix summary {#-fix-summary}

Each circulating LP token is backed by `(D + Lu) / D` units of liquidity. A depositor who adds `delta` liquidity therefore receives

```
X = delta * D / (D + Lu)
```

LP tokens (floored to LP token decimals), and the fee-dilution share `delta - X` is booked into `Lu` (it is exactly 0 while the pool has not collected any fee). With `Lu' = Lu + delta - X`:

- newcomer claim on exit: `X * (D + Lu + delta) / (D + X) == delta` - exactly what was deposited, no historic fees,
- incumbents: `D * (D + Lu + delta) / (D + X) == D + Lu` - they keep all historic fees,
- invariant: `D + X + Lu' == D + Lu + delta` - no liquidity is left without an owner.

When the pool has no accrued fees the formula collapses to the original "mint the liquidity delta" behaviour.

### Why the quadratic variant was replaced {#-why-the-quadratic-variant-was-replaced}

Between 2025-10-26 and 2026-09-26 the contract minted `min(delta, root)` where `root` solved `X^2 + X(D + Lu - Q) - Q * D = 0` and `Q = depositA * newLiquidity / assetABalance` (or the asset B share when no asset A was deposited). Two problems:

1. `Q` is a single-sided estimate. For a deposit that is not in the pool's current ratio (which is allowed and moves the pool price) it is below the real liquidity added, so the depositor was minted fewer LP tokens than the liquidity they contributed.
2. The difference `delta - X` was not booked anywhere. It increased `Liquidity` but was owned neither by LP holders nor by Biatec, so it could never be withdrawn.

Mainnet pool `3720188642` (Gold/GoldDAO, range 128-256, LP fee 0.1%, Biatec share 20%) demonstrates this: three deposits, 238 swaps and a redemption of 100% of the LP tokens left `L = 57.3` (about 1.04 Gold and 61.6 GoldDAO) in the pool while Biatec's fee share was only `Lb = 0.045`. The complete history is replayed in `__test__/pool/mainnet-replay-3720188642.test.ts` from `__test__/test-data/mainnet-pool-3720188642.json`; with the corrected formula the redemption returns the whole position and only `Lb` remains.

### Further changes in 01-06-05 {#-further-changes}

- A deposit which does not reach one LP micro-unit (1e-6 LP) is rejected with `LP-ZERO-ERR`. Previously it was rounded up to one LP token, which let a depositor of 1 base unit redeem more than deposited (audit 2026-09-07, H-01).
- A deposit is rejected with `LP-LOSS-ERR` when flooring the minted LP to whole micro-units (1e-6 LP) would cost the depositor more than 0.1% of the deposit (since contract version `BIATEC-CLAMM-01-06-09`). A mint of 1,000 LP micro-units (0.001 LP) or more always passes; a smaller deposit passes when it is close enough to a whole number of micro-units.
- Since the same version each fee is split as if Biatec held an extra 0.0001 LP (`VIRTUAL_LP`): the LP holders get `D / (D + 0.0001)` of the users' part and the rest is added to `LiquidityBiatecFromFees`, where `D` is the LP in circulation when the fee is booked. The mint and redemption formulas do not change, and fees booked earlier are not affected, except that `reconcileLiquidity` applies the split to the share of the fees that belongs to unowned liquidity. LP tokens sent to the pool with a plain transfer instead of `removeLiquidity` still count as `D`: they are lost together with their share of the pool until `reconcileLiquidity` splits both like a fee of the real LP supply. This makes it expensive to raise the value of a single LP micro-unit, and with it the smallest practical deposit, while almost no LP circulates. The effect is negligible in normal pools (0.0001% of the fees with 100 LP) but noticeable in very small ones (about 1% with 0.01 LP). `D` is derived from the rounded pool liquidity, so when only dust is left in a pool with a very narrow price range, the share of Biatec can be higher, up to the whole fee.
- `reconcileLiquidity` (fee executor only) books liquidity that older pools left without an owner; see [Repairing live pools](./live-pool-reconciliation).
- `removeLiquidity` and `removeLiquidityAdmin` share one payout routine (`payOutLiquidity`). Since `BIATEC-CLAMM-01-06-09` both read the LP supply, so calls of `removeLiquidityAdmin` must include the LP token in their asset references.
- **Unbalanced deposits** pay the swap fee on the part which is not in the ratio of the pool (since `BIATEC-CLAMM-01-06-10`). It is booked like a swap fee before the LP is minted, so in the formulas above `delta` is the liquidity after this fee. See [Fee on unbalanced deposits](./unbalanced-deposits).

## Rounding expectations {#-rounding-expectations}

- LP tokens are floored to 6 decimals; the sub-micro-LP remainder (< 1e-6 LP per deposit) is added to `LiquidityBiatecFromFees`. The rounding remainder of a withdrawal is split like a fee. If rounding leaves the pool liquidity slightly below the sum of all claims, withdrawals share the difference pro rata, so every holder can always redeem everything. It is not fee income of the LP holders, so `liquidityUsersFromFees` stays 0 until the first swap. Versions before `BIATEC-CLAMM-01-06-09` left it without an owner until `reconcileLiquidity` was called.
- `removeLiquidity` still floors the asset amounts sent out, so withdrawals may trail deposits by a few base units which remain in the pool.
- The Jest suite asserts that the newcomer's balance never increases and only tolerates a tiny deficit, and the mainnet replay asserts the invariant after every liquidity operation with a tolerance of one LP micro-unit per operation.

## Operational notes {#-operational-notes}

- Any contract change requires recomputing TEAL artifacts (`pnpm run compile-contract`) and regenerating clients (`pnpm run generate-client` or `pnpm run build`) before publishing packages.
- Off-chain helpers or simulations that estimate minted LP tokens must use `delta * D / (D + Lu)` to stay in sync with the chain. Since `BIATEC-CLAMM-01-06-10` the [fee on unbalanced deposits](./unbalanced-deposits) is subtracted from `delta` first.
- Pools deployed with `BIATEC-CLAMM-01-06-04` or earlier should be upgraded; liquidity already orphaned in such pools is not recovered automatically by the upgrade.
- For the complete multi-epoch mathematical proof, concrete numerical walkthroughs, and multi-party test suite coverage (`__test__/pool/multi-party-fee-aggregation.test.ts`), see [Multi-Party Liquidity Aggregation & Fee Fairness Proof](./multi-party-fee-aggregation).
