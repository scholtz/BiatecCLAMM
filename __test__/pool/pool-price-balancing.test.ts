/* eslint-disable no-await-in-loop */
/**
 * The pool does not know the market price. Arbitrage traders and DEX aggregators keep it balanced, and deposits of any
 * ratio are accepted. These tests cover the cases described in docusaurus/docs/pool-price-balancing.md.
 */
import { describe, expect, test } from '@jest/globals';
import { deployerSigner, assetAId, assetBId, SCALE } from './shared-setup';
import { LP_SCALE, balanceOf, virtualFeeShare } from './audit-2026-09-07-helpers';
import { A_TO_BASE, B_TO_BASE, connect, pricedPool } from './pool-connection';

type Connected = Awaited<ReturnType<typeof connect>>;
type Amounts = { a: bigint; b: bigint };

const toNumber = (base: bigint) => Number(base) / SCALE;
const priceOf = async (pool: Connected) => toNumber((await pool.state()).price);
/** Value of the amounts in asset B at the market price */
const valueAt = (price: number, { a, b }: Amounts) => toNumber(a * A_TO_BASE) * price + toNumber(b * B_TO_BASE);

/** Deposit worth `value` of asset B at `price`, in the ratio in which a pool of this range holds the assets at that price. */
const depositFor = (min: number, max: number, price: number, value: number): Amounts => {
  const x = 1 / Math.sqrt(price) - 1 / Math.sqrt(max);
  const y = Math.sqrt(price) - Math.sqrt(min);
  const k = value / (x * price + y);
  return { a: BigInt(Math.round(x * k * 1e8)), b: BigInt(Math.round(y * k * 1e6)) };
};

/** Asset A which moves the price of the pool down to `price`; the 1% fee of the pool is added on top. */
const amountAToReach = async (pool: Connected, price: number) => {
  const s = await pool.state();
  const net = toNumber(s.L) * (1 / Math.sqrt(price) - 1 / Math.sqrt(toNumber(s.price)));
  return BigInt(Math.round((net / 0.99) * 1e8));
};

/** Leaves a single LP micro-unit in the pool and moves the price with a swap. */
const leaveDustAtWrongPrice = async (pool: Connected, fromAsset: bigint, amount: bigint) => {
  await pool.add(1_000_000n, 10_000n);
  await pool.remove((await pool.holdings()).lp - 1n);
  await pool.swap(fromAsset, amount);
  const s = await pool.state();
  expect(s.D).toBe(LP_SCALE);
  return s;
};

const heldByDeployer = async (algod: Connected['algod']): Promise<Amounts> => ({
  a: await balanceOf(algod, deployerSigner.addr.toString(), assetAId),
  b: await balanceOf(algod, deployerSigner.addr.toString(), assetBId),
});
const minus = (x: Amounts, y: Amounts): Amounts => ({ a: x.a - y.a, b: x.b - y.b });

describe('BiatecClammPool - pool price and market price', () => {
  test.each([
    { min: 1, market: 1.25, max: 1.5625, from: 'B', amount: 1_000n, wrong: 1.5625 },
    { min: 0.01, market: 1, max: 100, from: 'B', amount: 1_000n, wrong: 100 },
    { min: 0.01, market: 1, max: 100, from: 'A', amount: 100_000n, wrong: 0.01 },
  ])('a minimal position at price $wrong does not block deposits at the market price $market', async ({ min, market, max, from, amount, wrong }) => {
    const pool = await pricedPool(min, market, max);
    await leaveDustAtWrongPrice(pool, from === 'A' ? assetAId : assetBId, amount);
    expect(Math.abs((await priceOf(pool)) / wrong - 1)).toBeLessThan(0.001);

    // the deposit outweighs the minimal position, so it sets the price
    for (const { value, tolerance } of [
      { value: 1, tolerance: 0.005 },
      { value: 100, tolerance: 0.00005 },
    ]) {
      const deposit = depositFor(min, max, market, value);
      const before = await heldByDeployer(pool.algod);
      const lp = await pool.add(deposit.a, deposit.b, deployerSigner);
      expect(Math.abs((await priceOf(pool)) / market - 1)).toBeLessThan(tolerance);
      await pool.remove(lp, deployerSigner);
      const loss = valueAt(market, minus(before, await heldByDeployer(pool.algod)));
      expect(loss).toBeLessThan(0.00001);
    }
  });

  test('a deposit in the ratio of a wrong pool price loses value to arbitrage, a deposit in the market ratio does not', async () => {
    const [min, market, max] = [0.5, 1, 2];
    const results: Record<string, { loss: number; arbitrage: number }> = {};
    for (const followed of ['pool', 'market']) {
      const pool = await pricedPool(min, market, max);
      const dust = await leaveDustAtWrongPrice(pool, assetBId, 1_000n);
      const followedPrice = followed === 'pool' ? toNumber(dust.price) : market;
      const deposit = depositFor(min, max, followedPrice, 100);
      const lp = await pool.add(deposit.a, deposit.b, deployerSigner);
      expect(Math.abs((await priceOf(pool)) / followedPrice - 1)).toBeLessThan(0.001);

      // an arbitrage trader moves the pool to the market price
      const trader = await pool.holdings();
      if (followed === 'pool') await pool.swap(assetAId, await amountAToReach(pool, market));
      expect(Math.abs((await priceOf(pool)) / market - 1)).toBeLessThan(0.02);
      const arbitrage = valueAt(market, minus(await pool.holdings(), trader));

      const before = await heldByDeployer(pool.algod);
      await pool.remove(lp, deployerSigner);
      const received = valueAt(market, minus(await heldByDeployer(pool.algod), before));
      results[followed] = { loss: valueAt(market, deposit) - received, arbitrage };
    }
    // eslint-disable-next-line no-console
    console.log('deposit worth 100 in the ratio of the pool price / market price', results);
    expect(results.pool.loss).toBeGreaterThan(15);
    expect(results.pool.loss).toBeLessThan(18);
    expect(results.pool.arbitrage).toBeGreaterThan(15); // the trader has an incentive to balance the pool
    expect(Math.abs(results.market.loss)).toBeLessThan(0.001);
  });

  test('arbitrage balances a pool which a trade moved away from the market price', async () => {
    const [min, market, max] = [0.5, 1, 2];
    const pool = await pricedPool(min, market, max);
    const liquidity = depositFor(min, max, market, 200);
    await pool.add(liquidity.a, liquidity.b, deployerSigner);
    await pool.swap(assetBId, 50n * 10n ** 6n, deployerSigner);
    const moved = await priceOf(pool);
    expect(moved).toBeGreaterThan(1.2);

    // a small deposit is accepted, but does not balance the pool
    const small = depositFor(min, max, market, 0.1);
    await pool.add(small.a, small.b, deployerSigner);
    expect(Math.abs((await priceOf(pool)) / moved - 1)).toBeLessThan(0.002);

    const before = await pool.state();
    const trader = await pool.holdings();
    await pool.swap(assetAId, await amountAToReach(pool, market));
    const after = await pool.state();
    expect(Math.abs(toNumber(after.price) / market - 1)).toBeLessThan(0.01);
    expect(valueAt(market, minus(await pool.holdings(), trader))).toBeGreaterThan(0); // profitable after the fee
    expect(after.Lu).toBeGreaterThan(before.Lu); // and the LP holders earn the fee
  });

  test('deposits stay possible when one LP micro-unit became more valuable by fees', async () => {
    const pool = await pricedPool(1, 1, 1);
    await pool.add(0n, 1_000n);
    await pool.remove(999n);
    const dust = await pool.state();
    await pool.swap(assetAId, 10n * 10n ** 8n);
    const s = await pool.state();
    expect(s.Lu).toBe(s.L - dust.L - virtualFeeShare(s.L - dust.L, dust.D)); // about 1% of the fee
    const unit = (s.D + s.Lu) / A_TO_BASE + 1n; // asset A for one LP micro-unit, rounded up

    await pool.expectRejected((unit * 3n) / 2n, 0n); // 1.5 LP micro-units
    expect(await pool.add(unit, 0n, deployerSigner)).toBe(1n); // a whole number of LP micro-units
    expect(await pool.add(unit * 1_000n + unit / 2n, 0n, deployerSigner)).toBe(1_000n); // any amount from 0.001 LP
  });
});
