# Fee on unbalanced deposits

`addLiquidity` accepts asset A and asset B in any ratio. Since contract version `BIATEC-CLAMM-01-06-10`, the part of a deposit that is not in the current ratio of the pool pays the **swap fee**. A deposit in the ratio of the pool pays nothing.

## Why the fee exists {#-why-the-fee-exists}

LP tokens are a share of both assets in the pool. Whoever deposits only asset A gets a position made of asset A and asset B, so a part of the deposit is in effect swapped, and the pool price moves as in a swap. The LP holders provide the liquidity for this exchange and earn the same fee as for a swap.

Withdrawals have no fee: `removeLiquidity` always pays out both assets in the ratio of the pool, so nothing is swapped.

## Who pays and how much {#-who-pays-and-how-much}

| Deposit                                     | Fee                                                      |
| ------------------------------------------- | -------------------------------------------------------- |
| In the ratio of the pool                    | None (rounding of the amounts can cost a negligible fee) |
| In a different ratio                        | Swap fee on the part that is in effect swapped           |
| Only one asset                              | Swap fee on the part that is in effect swapped           |
| First deposit into an empty pool            | None                                                     |
| Staking pool (the same asset on both sides) | None                                                     |
| Pool with a swap fee of 0                   | None                                                     |

The rate is the same as in `swap`: the fee of the pool multiplied by the fee multiplier from the user's Biatec Identity (2 without an identity record).

Example: price range 0.5 – 2, pool price 1, 1,000 of each asset in the pool, pool fee 0.3%, multiplier 2 (swap fee 0.6%). Each deposit is worth about 100:

| Asset A | Asset B | Fee in % of the deposit |
| ------- | ------- | ----------------------- |
| 50      | 50      | 0                       |
| 60      | 40      | 0.057                   |
| 75      | 25      | 0.143                   |
| 100     | 0       | 0.288                   |

Depositing only one asset costs about half of the swap fee here, because about half of the deposit is exchanged. The share is higher when the pool holds mostly the other asset.

## Who receives the fee {#-who-receives-the-fee}

The fee is split like any swap fee: the share of Biatec goes to `LiquidityBiatecFromFees` and the rest to `LiquidityUsersFromFees`. It is booked before the LP tokens are minted, so it belongs to the LP holders at that moment and the depositor gets no share of it. If no LP circulates, the whole fee goes to Biatec.

The depositor does not pay an additional amount. The whole deposit is added to the pool, and fewer LP tokens are minted.

## Calculation {#-calculation}

`balanceA`, `balanceB` and the liquidity `L` are the values **after** the deposit, and `delta` is the liquidity added by the deposit. All amounts are in base scale (9 decimals).

```
swappedA = |depositA - balanceA * delta / L|
swappedB = |balanceB * delta / L - depositB|

fee = swapFee * L * swappedA * swappedB / (swappedB * balanceA + swappedA * balanceB)
```

`delta / L` is the share of the pool the deposit stands for. `swappedA` and `swappedB` are the differences between this share of the balances and the deposit. Their ratio is the price of the exchange, so no other price is needed.

The LP tokens are then minted from the rest, where `Lu'` already includes the LP holders' part of the fee:

```
delta' = delta - fee
minted = delta' * D / (D + Lu')
```

The result is rounded down to whole LP micro-units, see [Liquidity Fee Protection](./liquidity-fee-protection).

## Recommendations for applications {#-recommendations-for-applications}

1. **Show the fee before the deposit.** Users who deposit one asset get fewer LP tokens than before `BIATEC-CLAMM-01-06-10`. The same calculation off-chain:

```typescript
const SCALE = 1_000_000_000n;
const abs = (n: bigint) => (n < 0n ? -n : n);

// balances and L after the deposit, delta = L after - L before; everything in base scale
const unbalancedDepositFee = (depositA: bigint, depositB: bigint, balanceA: bigint, balanceB: bigint, L: bigint, delta: bigint, poolFee: bigint, feeMultiplier: bigint, base: bigint) => {
  const swapFee = (poolFee * feeMultiplier) / base;
  const swappedA = abs(depositA * L - balanceA * delta);
  const swappedB = abs(balanceB * delta - depositB * L);
  const divisor = swappedB * balanceA + swappedA * balanceB;
  return divisor === 0n ? 0n : (((swappedA * swappedB) / divisor) * swapFee) / SCALE;
};
```

2. **Offer a deposit in the ratio of the pool.** It is free of charge. When the pool price differs from the market price, read [Pool price and market price](./pool-price-balancing) first.
3. **Do not expect a price limit.** `addLiquidity` has no parameter for the minimum amount of LP tokens. Read the state of the pool immediately before the deposit.
4. The call itself has not changed: the ABI, the references and the network fee are the same.
5. The fee is not reported to the pool provider. Its volume and fee statistics contain only swaps, so use the state of the pool to calculate the income of LP holders.

## Tests {#-tests}

The behaviour is covered by [`unbalanced-deposit-fee.test.ts`](https://github.com/scholtz/BiatecCLAMM/blob/main/__test__/pool/unbalanced-deposit-fee.test.ts).
