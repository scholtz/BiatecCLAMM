# Pool price and market price

A pool knows only its own balances. It does not know the market price, and it does not try to correct its price on-chain. **The protocol expects arbitrage traders and DEX aggregators to keep the pools balanced.** This page explains what that means when the pool price differs from the market, for example in a new or almost empty pool.

## Why the contract does not balance the price {#-why-the-contract-does-not-balance-the-price}

Comparing pools, reading external prices and rebalancing inside the contract would be too expensive: every transaction has a limited opcode budget, a limited number of references and a limited program size. The contract therefore only guarantees the accounting of the pool, and the market sets the price:

- When the pool price differs from the market by more than the pool fee, a swap towards the market price is profitable.
- Arbitrage traders and aggregators make this swap, which moves the pool price back. The LP holders earn the fee.

A difference smaller than the fee and the network costs can remain, because nobody profits from removing it.

## Can a small position at a wrong price block a pool? {#-can-a-small-position-at-a-wrong-price-block-a-pool}

No. A pool with the same assets, price range, fee and verification class can be registered only once, so this matters. Someone can create the pool, leave a single LP micro-unit (0.000001 LP) in it and move its price, but:

- `addLiquidity` accepts asset A and asset B in **any ratio**. It does not require the current ratio of the pool. The part which is not in the ratio of the pool pays the swap fee, see [Fee on unbalanced deposits](./unbalanced-deposits).
- The price is recalculated from the balances after the deposit, so a deposit which is much larger than the liquidity in the pool sets the price.

The tests leave one LP micro-unit in the pool at a wrong price and then deposit in the ratio of the market price. The first deposit is withdrawn before the second one. Values are in units of asset B:

| Price range | Market price | Wrong pool price | Pool price after a deposit worth 1 | Pool price after a separate deposit worth 100 |
| ----------- | ------------ | ---------------- | ---------------------------------- | --------------------------------------------- |
| 1 – 1.5625  | 1.25         | 1.5625           | 1.2503                             | 1.2500                                        |
| 0.01 – 100  | 1            | 100              | 1.0018                             | 1.0000                                        |
| 0.01 – 100  | 1            | 0.01             | 0.9982                             | 1.0000                                        |

## Deposit in the ratio of the market price {#-deposit-in-the-ratio-of-the-market-price}

The contract cannot recognise that a deposit follows a wrong price, and `addLiquidity` has no price limit or minimum LP amount. If the deposit amounts are calculated from a wrong pool price, the deposit confirms that price and arbitrage traders take the difference.

Example from the tests: the range is 0.5 – 2, the market price is 1, and the almost empty pool shows a price of 2.

| Deposit worth 100       | Loss after the pool is balanced |
| ----------------------- | ------------------------------- |
| In the ratio of price 2 | about 16                        |
| In the ratio of price 1 | none                            |

For a market price `P` inside the range, the ratio is:

```
x = 1 / sqrt(P) - 1 / sqrt(priceMax)
y = sqrt(P) - sqrt(priceMin)

assetA : assetB = x : y
```

### Recommendations for applications {#-recommendations-for-applications}

1. Compare the pool price with an independent market price, and warn the user when they differ by more than the pool fee.
2. **Almost empty pool:** ignore its price and calculate the deposit from the market price.
3. **Pool with significant liquidity at a wrong price:** a small deposit does not correct it. Balance the pool with a swap first, or wait until arbitrage does it, and deposit afterwards.
4. Read the pool state immediately before the deposit. The price can still change until the transaction is confirmed.
5. Always set `minimumToReceive` in swaps. A swap in an almost empty pool gets a bad price or is rejected.

## Small deposits and the value of an LP unit {#-small-deposits-and-the-value-of-an-lp-unit}

Fees increase the value of LP tokens. When fees are booked while almost no LP circulates, one LP micro-unit can become worth more than usual, and a small deposit between two whole micro-units is rejected with `LP-LOSS-ERR` (since `BIATEC-CLAMM-01-06-09`). This does not block the pool:

- A deposit which mints at least 1,000 LP micro-units (0.001 LP) always passes this check.
- A smaller deposit passes when it is close to a whole number of LP micro-units, so adjusting the amount slightly is enough.
- The LP holders get only a small part of the fees while almost no LP circulates; the rest goes to Biatec. See [Liquidity Fee Protection](./liquidity-fee-protection).

## Tests {#-tests}

The cases above are covered by [`pool-price-balancing.test.ts`](https://github.com/scholtz/BiatecCLAMM/blob/main/__test__/pool/pool-price-balancing.test.ts).
