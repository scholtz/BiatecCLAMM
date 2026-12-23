/* eslint-disable no-await-in-loop */
/**
 * addLiquidity accepts the assets in any ratio, and removeLiquidity pays out both assets in the ratio of the pool. A
 * one-sided deposit followed by a withdrawal is therefore a swap. Since BIATEC-CLAMM-01-06-10 the part of a deposit
 * which is not in the ratio of the pool pays the swap fee, so this route is not cheaper than `swap`.
 */
import { describe, expect, test } from '@jest/globals';
import { setupPool, deployer, deployerSigner, assetAId, assetBId, SCALE, fixture, algokit } from './shared-setup';
import createToken from '../../src/createToken';
import { LP_SCALE, PoolAccounting, expectAccountingInvariant, identityInfo, splitFee, transfer, unbalancedDepositFee } from './audit-2026-09-07-helpers';
import { A_TO_BASE, B_TO_BASE, connect } from './pool-connection';

const A = 10n ** 8n; // 1 unit of asset A
const B = 10n ** 6n; // 1 unit of asset B
const S = BigInt(SCALE);
const LP_FEE = S / 100n; // 1%
const BIATEC_FEE = S / 5n; // 20% of the fees
const DEFAULT_MULTIPLIER = 2n; // accounts without an identity record pay twice the fee of the pool
const ROUNDING_ALLOWANCE = A_TO_BASE * B_TO_BASE + A_TO_BASE + B_TO_BASE; // getLiquidityRoundingAllowance() of the contract

const create = async (p1: number, p2: number, lpFee = LP_FEE) => {
  const ctx = await setupPool({ assetA: 1n, biatecFee: BIATEC_FEE, lpFee, p: S, p1: BigInt(Math.round(p1 * SCALE)), p2: BigInt(Math.round(p2 * SCALE)) });
  return { ctx, pool: await connect(ctx, assetAId, assetBId) };
};
type TestPool = Awaited<ReturnType<typeof create>>['pool'];

/** Deposits and checks the fee, its split and the minted LP exactly. */
const checkedAdd = async (pool: TestPool, a: bigint, b: bigint, swapFee = LP_FEE * DEFAULT_MULTIPLIER) => {
  const before = await pool.state();
  const minted = await pool.add(a, b);
  const after = await pool.state();
  const fee = unbalancedDepositFee(before, after, a * A_TO_BASE, b * B_TO_BASE, swapFee);
  const split = splitFee(fee, BIATEC_FEE, before.L - before.Lu - before.Lb);
  const delta = after.L - before.L - fee;
  // the fee is booked first, so the depositor buys LP which already carries it and has no share in it
  const lpBase = before.D > 0n ? (delta * before.D) / (before.D + before.Lu + split.users) : delta;
  expect(minted).toBe(lpBase / LP_SCALE);
  if (before.D > 0n) {
    expect(after.Lu).toBe(before.Lu + split.users + (delta - lpBase));
    expect(after.Lb).toBe(before.Lb + split.biatec + (lpBase % LP_SCALE));
  }
  return { before, after, minted, fee, delta: after.L - before.L };
};

/** Fee-free output of a swap at the given state, in base scale; the formulas of the contract. */
const swapQuote = (s: PoolAccounting, fromA: boolean, amountIn: bigint, priceMin: number, priceMax: number) => {
  if (priceMin === priceMax) return amountIn; // flat price of 1
  const L = Number(s.L);
  const x = Number(s.balA) + L / Math.sqrt(priceMax);
  const y = Number(s.balB) + L * Math.sqrt(priceMin);
  const input = Number(amountIn);
  return BigInt(Math.floor(fromA ? (y * input) / (x + input) : (x * input) / (y + input)));
};

describe('BiatecClammPool - fee on the unbalanced part of a deposit', () => {
  test.each([
    { p1: 1, p2: 1 },
    { p1: 0.9, p2: 1.1 },
    { p1: 0.5, p2: 2 },
  ])('a one-sided deposit and withdrawal costs the swap fee, range $p1 - $p2', async ({ p1, p2 }) => {
    const { pool } = await create(p1, p2);
    await pool.add(1_000n * A, 1_000n * B, deployerSigner);
    for (const fromA of [true, false]) {
      const start = await pool.holdings();
      const { before, minted, fee } = await checkedAdd(pool, fromA ? 100n * A : 0n, fromA ? 0n : 100n * B);
      expect(fee).toBeGreaterThan(0n);
      const lpValueOfOthers = (before.L - before.Lb) * S;
      await pool.remove(minted);
      const end = await pool.holdings();
      const paid = fromA ? (start.a - end.a) * A_TO_BASE : (start.b - end.b) * B_TO_BASE;
      const received = fromA ? (end.b - start.b) * B_TO_BASE : (end.a - start.a) * A_TO_BASE;
      expect(paid).toBeGreaterThan(0n);
      expect(received).toBeGreaterThan(0n);
      // effective fee compared with the 2% of a swap
      const quote = swapQuote(before, fromA, paid, p1, p2);
      const effective = Number(quote - received) / Number(quote);
      expect(effective).toBeGreaterThan(0.0185);
      expect(effective).toBeLessThan(0.0205);
      // the other LP holders earned the fee
      const after = await pool.state();
      expect(((after.L - after.Lb) * S) / after.D).toBeGreaterThan(lpValueOfOthers / before.D);
      expectAccountingInvariant(after, 5n * ROUNDING_ALLOWANCE, 'after the round trip');
    }
  });

  test('an LP holder cannot avoid the fee by withdrawing first and depositing one asset afterwards', async () => {
    const { pool } = await create(0.5, 2);
    await pool.add(1_000n * A, 1_000n * B, deployerSigner);
    const first = await pool.add(100n * A, 100n * B);
    const start = await pool.holdings();
    await pool.remove(first);
    const middle = await pool.holdings();
    const { fee, delta } = await checkedAdd(pool, middle.a - start.a, 0n);
    // about half of the position was swapped by the withdrawal and the deposit of asset A only
    expect(fee * 1_000n).toBeGreaterThan(delta * 9n);
    expect(fee * 1_000n).toBeLessThan(delta * 11n);
  });

  test('the first deposit and deposits in the ratio of the pool are free of charge', async () => {
    const { pool } = await create(0.5, 2);
    expect((await checkedAdd(pool, 1_000n * A, 300n * B)).fee).toBe(0n);
    await pool.swap(assetBId, 200n * B);
    for (const share of [3n, 10n, 1_000n]) {
      const s = await pool.state();
      const { fee, delta } = await checkedAdd(pool, s.balA / share / A_TO_BASE, s.balB / share / B_TO_BASE);
      // amounts are rounded to whole units of the assets, so the ratio is not exact
      expect(fee * 1_000_000n).toBeLessThan(delta);
    }
  });

  test('only the unbalanced part is charged', async () => {
    const { pool } = await create(1, 1);
    await pool.add(1_000n * A, 1_000n * B, deployerSigner);
    const oneSided = await checkedAdd(pool, 10n * A, 0n);
    const { balA, balB } = await pool.state();
    const inRatioB = (10n * A * A_TO_BASE * balB) / balA / B_TO_BASE;
    const mixed = await checkedAdd(pool, 20n * A, inRatioB); // half of asset A is matched by asset B
    const difference = Number(mixed.fee - oneSided.fee) / Number(oneSided.fee);
    expect(Math.abs(difference)).toBeLessThan(0.02);
  });

  test('the fee multiplier of the identity applies as in swaps', async () => {
    const { ctx, pool } = await create(0.5, 2);
    await pool.add(1_000n * A, 1_000n * B, deployerSigner);
    const standard = await checkedAdd(pool, 10n * A, 0n);
    const identity = ctx.clientBiatecIdentityProvider.appClient;
    await transfer(pool.algod, deployer, identity.appAddress, 0n, 1_000_000n); // storage of the identity record
    await identity.send.setInfo({ args: { user: pool.address, info: identityInfo({ feeMultiplier: S / 2n }) } });
    const reduced = await checkedAdd(pool, 10n * A, 0n, LP_FEE / 2n);
    const ratio = Number(standard.fee) / Number(reduced.fee);
    expect(ratio).toBeGreaterThan(3.9);
    expect(ratio).toBeLessThan(4.1);
  });

  test('a deposit into a pool which holds only the fees of biatec pays the whole fee to biatec', async () => {
    const { pool } = await create(0.5, 2);
    await pool.add(1_000n * A, 1_000n * B);
    await pool.swap(assetAId, 100n * A);
    await pool.remove((await pool.holdings()).lp);
    const empty = await pool.state();
    expect(empty.D).toBe(0n);
    expect(empty.Lb).toBeGreaterThan(0n);

    const { fee, after } = await checkedAdd(pool, 0n, 1n * B);
    expect(fee).toBeGreaterThan(0n);
    expect(after.Lu).toBe(0n);
    expect(after.Lb - empty.Lb).toBeGreaterThanOrEqual(fee);
    expect(after.Lb - empty.Lb).toBeLessThan(fee + LP_SCALE + empty.Lu);
  });

  test('pools without a swap fee do not charge deposits', async () => {
    const { pool } = await create(0.5, 2, 0n);
    await pool.add(1_000n * A, 1_000n * B, deployerSigner);
    const { fee, before, after } = await checkedAdd(pool, 100n * A, 0n, 0n);
    expect(fee).toBe(0n);
    expect(after.Lu).toBe(before.Lu);
  });

  test('staking pools do not charge one-sided deposits, also with a swap fee', async () => {
    await fixture.newScope();
    const treasury = await fixture.context.generateAccount({ initialFunds: algokit.microAlgos(10_000_000) });
    const asset = BigInt(await createToken({ account: treasury, algod: fixture.context.algod, name: 'STK', decimals: 6 }));
    const ctx = await setupPool({ assetA: asset, assetB: asset, biatecFee: BIATEC_FEE, lpFee: LP_FEE, p: S, p1: S, p2: S, useProvidedAssets: true });
    const pool = await connect(ctx, asset, asset, treasury);
    expect(await pool.add(0n, 100n * B)).toBe(100n * B);
    expect(await pool.add(50n * B, 0n)).toBe(50n * B);
    const s = await pool.state();
    expect(s.Lu + s.Lb).toBe(0n);
  });

  test.each([
    { p1: 1, p2: 1 },
    { p1: 0.9999, p2: 1.0001 },
  ])('the opcode budget and the network fee have a reserve, range $p1 - $p2', async ({ p1, p2 }) => {
    const { pool } = await create(p1, p2);
    await pool.add(100n * A, 100n * B); // opts the user in to the LP token
    await pool.swap(assetAId, 10n * A);
    for (const [a, b] of [
      [10n * A, 0n],
      [0n, 10n * B],
      [10n * A, 3n * B],
    ]) {
      const result = await pool.simulateAdd(a, b);
      expect(result.failure).toBeUndefined();
      // integrators may omit the noop call of the SDK, which adds 700 to the budget
      expect(result.budgetConsumed).toBeLessThanOrEqual(result.budgetAdded - 700);
      expect(result.fee).toBeGreaterThanOrEqual(BigInt((result.transactions + result.innerTransactions) * 1_000));
    }
  });
});
