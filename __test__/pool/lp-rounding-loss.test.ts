/* eslint-disable no-await-in-loop */
/**
 * addLiquidity floors the minted LP to whole micro-units and rejects the deposit with LP-LOSS-ERR when the floored part
 * is more than 0.1% of it. One micro-unit is worth (D + Lu) / D units of liquidity, so the share matters for small
 * deposits; a mint of 1,000 micro-units or more always passes (https://github.com/scholtz/BiatecCLAMM/issues/17).
 *
 * Fees are split as if biatec held 0.0001 LP more (VIRTUAL_LP), so the value of a micro-unit stays stable
 * while almost no LP circulates.
 */
import { describe, expect, test } from '@jest/globals';
import { setupPool, deployer, deployerSigner, assetAId, assetBId, SCALE, fixture, algokit } from './shared-setup';
import createToken from '../../src/createToken';
import clammAddLiquiditySender from '../../src/biatecClamm/sender/clammAddLiquiditySender';
import clammRemoveLiquiditySender from '../../src/biatecClamm/sender/clammRemoveLiquiditySender';
import clammSwapSender from '../../src/biatecClamm/sender/clammSwapSender';
import clammDistributeExcessAssetsSender from '../../src/biatecClamm/sender/clammDistributeExcessAssetsSender';
import {
  LP_SCALE,
  PoolAccounting,
  balanceOf,
  expectAccountingInvariant,
  expectLogicError,
  expectOnlyRemaindersBooked,
  newFundedAccount,
  readPoolAccounting,
  transfer,
  virtualFeeShare,
} from './audit-2026-09-07-helpers';

const MAX_LOSS_DIVISOR = 1_000n; // 0.1%
const A_TO_BASE = 10n; // asset A (EUR) has 8 decimals, base scale has 9
const B_TO_BASE = 1000n; // asset B (USD) has 6 decimals
const ROUNDING_ALLOWANCE = A_TO_BASE * B_TO_BASE + A_TO_BASE + B_TO_BASE; // getLiquidityRoundingAllowance() of the contract

type Pool = Awaited<ReturnType<typeof setupPool>>;

const connect = async (ctx: Pool, assetA: bigint, assetB: bigint, treasury = deployer) => {
  const { algod } = ctx;
  const pool = ctx.clientBiatecClammPoolProvider.appClient;
  const { assetLp } = await readPoolAccounting(algod, pool);
  const { account: user, signer } = await newFundedAccount(algod, treasury, 50_000_000n, [{ id: assetA, amount: 10n ** 12n }, ...(assetA === assetB ? [] : [{ id: assetB, amount: 10n ** 12n }])]);
  const common = {
    algod,
    appBiatecConfigProvider: BigInt(ctx.clientBiatecConfigProvider.appClient.appId),
    appBiatecIdentityProvider: BigInt(ctx.clientBiatecIdentityProvider.appClient.appId),
    clientBiatecClammPool: pool,
    assetA,
    assetB,
    assetLp,
  };
  const state = () => readPoolAccounting(algod, pool);
  const holdings = async () => ({
    a: await balanceOf(algod, user.addr, assetA),
    b: await balanceOf(algod, user.addr, assetB),
    lp: await balanceOf(algod, user.addr, assetLp),
  });
  const add = async (a: bigint, b: bigint, account = signer) => {
    const before = await balanceOf(algod, account.addr, assetLp);
    await clammAddLiquiditySender({ ...common, clientBiatecPoolProvider: ctx.clientBiatecPoolProvider.appClient, account, assetADeposit: a, assetBDeposit: b });
    return (await balanceOf(algod, account.addr, assetLp)) - before;
  };
  const remove = (lpToSend: bigint, account = signer) => clammRemoveLiquiditySender({ ...common, account, lpToSend });
  /** The deposit is rejected and neither the depositor's holdings nor the pool accounting change. */
  const expectRejected = async (a: bigint, b: bigint, error = /LP-LOSS-ERR/) => {
    const before = { user: await holdings(), pool: await state() };
    await expectLogicError(() => add(a, b), error);
    expect({ user: await holdings(), pool: await state() }).toEqual(before);
  };
  /** Books `amountB` of asset B as fee liquidity of the LP holders (Lu). */
  const distributeB = async (amountB: bigint) => {
    await transfer(algod, deployer, pool.appAddress, assetB, amountB);
    await clammDistributeExcessAssetsSender({
      algod,
      account: deployerSigner,
      amountA: 0n,
      amountB: amountB * B_TO_BASE,
      appBiatecConfigProvider: common.appBiatecConfigProvider,
      assetA,
      assetB,
      clientBiatecClammPool: pool,
    });
  };
  const swap = (fromAsset: bigint, fromAmount: bigint) =>
    clammSwapSender({
      ...common,
      account: signer,
      appBiatecPoolProvider: BigInt(ctx.clientBiatecPoolProvider.appClient.appId),
      fromAsset,
      fromAmount,
      minimumToReceive: 0n,
    });
  /** Sends LP tokens to the pool with a plain transfer instead of removeLiquidity. */
  const sendLpToPool = (amount: bigint) => transfer(algod, user, pool.appAddress, assetLp, amount);
  const reconcile = async () => {
    const args = { appBiatecConfigProvider: common.appBiatecConfigProvider, assetA, assetB, assetLp };
    const result = await pool.send.reconcileLiquidity({ args, extraFee: algokit.microAlgos(2000), sender: deployer.addr, signer: deployerSigner.signer });
    return BigInt(result.return ?? 0n);
  };
  return { state, holdings, add, remove, expectRejected, distributeB, swap, sendLpToPool, reconcile };
};

const pricedPool = async (p1: number, p: number, p2: number) =>
  connect(
    await setupPool({ assetA: 1n, biatecFee: 0n, lpFee: BigInt(SCALE / 100), p: BigInt(Math.round(p * SCALE)), p1: BigInt(Math.round(p1 * SCALE)), p2: BigInt(Math.round(p2 * SCALE)) }),
    assetAId,
    assetBId
  );

/** LP micro-units for `delta` units of added liquidity and whether the rounding loss is within 0.1%; exact arithmetic. */
const quote = (s: PoolAccounting, delta: bigint) => {
  const [entitlement, divisor] = s.D > 0n ? [delta * s.D, s.D + s.Lu] : [delta, 1n];
  const lp = entitlement / divisor / LP_SCALE;
  const loss = entitlement - lp * LP_SCALE * divisor;
  return { lp, accepted: lp > 0n && loss * MAX_LOSS_DIVISOR <= entitlement };
};

/** Smallest asset A deposit into a flat 1:1 pool that is entitled to `lp` LP micro-units. */
const depositAFor = (s: PoolAccounting, lp: bigint) => {
  let a = s.D > 0n ? (lp * LP_SCALE * (s.D + s.Lu)) / s.D / A_TO_BASE : (lp * LP_SCALE) / A_TO_BASE;
  while (quote(s, a * A_TO_BASE).lp < lp) a += 1n;
  return a;
};

/** Largest asset A deposit that still mints `lp` LP micro-units within the accepted loss. */
const largestDepositAFor = (s: PoolAccounting, lp: bigint) => {
  let lo = depositAFor(s, lp);
  let hi = depositAFor(s, lp + 1n);
  while (hi - lo > 1n) {
    const mid = (lo + hi) / 2n;
    if (quote(s, mid * A_TO_BASE).accepted) lo = mid;
    else hi = mid;
  }
  return lo;
};

describe('BiatecClammPool - LP rounding loss', () => {
  test('without fee liquidity: small deposits are accepted up to a rounding loss of exactly 0.1%', async () => {
    const pool = await pricedPool(1, 1, 1);
    await pool.expectRejected(1n, 0n, /LP-ZERO-ERR/); // 0.01 micro-LP
    await pool.expectRejected(199n, 0n); // 1.99 micro-LP
    expect(await pool.add(100n, 0n)).toBe(1n); // exactly 1 micro-LP, nothing is lost
    expect(await pool.add(0n, 999n)).toBe(999n);
    expectAccountingInvariant(await pool.state(), 0n, 'after exact deposits');

    // 100.10 micro-LP lose 0.0999%, 100.11 micro-LP lose 0.1099%
    await pool.expectRejected(10_011n, 0n);
    expect(await pool.add(10_010n, 0n)).toBe(100n);

    // 1,000 micro-LP pass with the largest possible remainder
    expect(await pool.add(100_099n, 0n)).toBe(1_000n);

    // withdrawals have no such limit
    for (const lp of [1n, 999n, 1_100n]) await pool.remove(lp);
    expect((await pool.holdings()).lp).toBe(0n);
    expect((await pool.state()).D).toBe(0n);
  });

  test('with fee liquidity: the loss is measured after the fee adjustment', async () => {
    const pool = await pricedPool(1, 1, 1);
    await pool.add(100n * 10n ** 8n, 100n * 10n ** 6n, deployerSigner);
    await pool.distributeB(10n * 10n ** 6n);
    expect((await pool.state()).Lu).toBeGreaterThan(0n);

    // a deposit of exactly 100 micro-LP without fee liquidity is worth 95.2 micro-LP here
    await pool.expectRejected(10_000n, 0n);
    for (const lp of [20n, 400n]) {
      const largest = largestDepositAFor(await pool.state(), lp);
      await pool.expectRejected(largest + 1n, 0n);
      expect(await pool.add(largest, 0n)).toBe(lp);
    }
    // from 1,000 micro-LP every deposit is accepted
    const s = await pool.state();
    const deposit = depositAFor(s, 1_001n) - 1n;
    expect(quote(s, deposit * A_TO_BASE)).toEqual({ lp: 1_000n, accepted: true });
    expect(await pool.add(deposit, 0n)).toBe(1_000n);
    expectAccountingInvariant(await pool.state(), 5n * ROUNDING_ALLOWANCE, 'after deposits with fee liquidity');
  });

  test('a round trip returns at least 99.9% when one LP micro-unit is worth many units of liquidity', async () => {
    const pool = await pricedPool(1, 1, 1);
    // few LP tokens carry a lot of fee liquidity: one LP micro-unit is worth about 0.009 of asset B
    await pool.add(0n, 1_000n, deployerSigner);
    await pool.distributeB(10n * 10n ** 6n);
    const start = await pool.state();
    expect(start.Lu / start.D).toBeGreaterThanOrEqual(9_000n);

    await pool.expectRejected(depositAFor(start, 1n) - 1n, 0n, /LP-ZERO-ERR/);
    await pool.expectRejected((depositAFor(start, 1n) * 19n) / 10n, 0n);

    for (const lp of [1n, 50n, 1_000n]) {
      const s = await pool.state();
      const deposit = largestDepositAFor(s, lp);
      const before = await pool.holdings();
      expect(await pool.add(deposit, 0n)).toBe(lp);
      await pool.remove(lp);
      const after = await pool.holdings();
      const loss = (before.a - after.a) * A_TO_BASE + (before.b - after.b) * B_TO_BASE;
      expect(loss).toBeGreaterThanOrEqual(0n);
      // payouts are additionally floored to whole units of each asset
      expect(loss).toBeLessThanOrEqual((deposit * A_TO_BASE) / MAX_LOSS_DIVISOR + A_TO_BASE + B_TO_BASE);
    }
  });

  test('fees booked while almost no LP circulates go mostly to biatec', async () => {
    const pool = await pricedPool(1, 1, 1);
    await pool.add(0n, 1_000n);
    await pool.remove(999n);
    const dust = await pool.state();
    expect(dust.D).toBe(LP_SCALE);
    await pool.swap(assetAId, 10n * 10n ** 8n);
    const s = await pool.state();
    const fee = s.L - dust.L;
    expect(fee).toBeGreaterThan(9n * 10n ** 9n); // about 10 units of asset A were booked as fees
    // biatec fee is 0, still the only LP micro-unit earns just 1 of 101 shares
    expect(s.Lb).toBe(virtualFeeShare(fee, dust.D));
    expect(s.Lu).toBe(fee - s.Lb);
    expect(s.Lu).toBeLessThanOrEqual(fee / 101n);

    // the last holder takes all users' fees, nothing is left without an owner
    await pool.remove(1n);
    const empty = await pool.state();
    expect(empty.D).toBe(0n);
    expect(empty.Lu).toBe(0n);
    expectOnlyRemaindersBooked(s.Lb, empty.Lb, 1n);
    expect(empty.L).toBe(empty.Lb);

    // fees earned without any LP in circulation belong to biatec
    await pool.swap(assetBId, 5n * 10n ** 6n);
    const later = await pool.state();
    expect(later.Lb).toBeGreaterThan(empty.Lb);
    expect(later.Lu).toBe(0n);
    expect(later.L).toBe(later.Lb);
  });

  test('fees in a pool with a normal LP supply go to the LP holders', async () => {
    const pool = await pricedPool(1, 1, 1);
    await pool.add(100n * 10n ** 8n, 100n * 10n ** 6n);
    const before = await pool.state();
    await pool.swap(assetAId, 10n * 10n ** 8n);
    const after = await pool.state();
    const fee = after.L - before.L;
    expect(fee).toBeGreaterThan(0n);
    expect(after.Lu + after.Lb).toBe(fee);
    expect(after.Lb).toBe(virtualFeeShare(fee, before.D));
    expect(after.Lb * 1_000_000n).toBeLessThan(fee); // less than 0.0001% of the fee
  });

  test('rounding remainders do not pile up and do not change the fee split', async () => {
    const pool = await pricedPool(1, 1, 1);
    await pool.add(100n, 0n); // 1 micro-LP stays in circulation
    for (let i = 1n; i <= 5n; i += 1n) {
      expect(await pool.add(100_099n, 0n)).toBe(1_000n); // 990 base units below the next micro-LP
      await pool.remove(1_000n);
      const s = await pool.state();
      expect(s.D).toBe(LP_SCALE);
      expect(s.Lu).toBe(0n);
      expect(s.Lb).toBe(990n * i);
      expect(s.L).toBe(s.D + s.Lb);
    }
    const before = await pool.state();
    await pool.distributeB(10n * 10n ** 6n);
    const after = await pool.state();
    const fee = after.L - before.L;
    expect(after.Lb - before.Lb).toBe(virtualFeeShare(fee, before.D));
  });

  test('the last LP holder can redeem everything when the pool liquidity is rounded below the LP supply', async () => {
    const pool = await pricedPool(0.9, 1, 1.1);
    await pool.add(75_300_000n, 667_000n);
    await pool.add(103_700_000n, 1_934_000n);
    await pool.remove((await pool.holdings()).lp / 2n);
    const before = await pool.state();
    expect(before.L).toBeLessThan(before.D); // the recalculated liquidity is a few base units short
    expect(before.D - before.L).toBeLessThan(LP_SCALE);

    await pool.remove((await pool.holdings()).lp);
    const s = await pool.state();
    expect(s).toMatchObject({ D: 0n, L: 0n, Lu: 0n, balA: 0n, balB: 0n });
  });

  test('a large LP holder can leave while the pool liquidity is rounded below the LP supply and another holder stays', async () => {
    const pool = await pricedPool(0.9999, 1, 1.0001);
    await pool.add(8_467_000n, 82_100n);
    await pool.add(9_373_000n, 74_700n);
    await pool.remove((await pool.holdings()).lp / 2n);
    const before = await pool.state();
    const { lp } = await pool.holdings();
    expect(before.D + before.Lu + before.Lb - before.L).toBeGreaterThan(LP_SCALE); // short by more than one LP micro-unit
    const held = await pool.holdings();

    await pool.remove(lp - 1n); // stands for another holder with a single LP micro-unit
    const s = await pool.state();
    expect(s.D).toBe(LP_SCALE);
    // the shortage is shared pro rata: less than 0.01% here, and the payout never exceeds the balances of the pool
    const after = await pool.holdings();
    expect((after.a - held.a) * A_TO_BASE).toBeGreaterThan((before.balA * 9_999n) / 10_000n - 2n * A_TO_BASE);
    expect((after.b - held.b) * B_TO_BASE).toBeGreaterThan((before.balB * 9_999n) / 10_000n - 2n * B_TO_BASE);
    expect(s.balA).toBeGreaterThan(0n);
  });

  test('LP tokens sent to the pool without a redemption keep their share of the fees', async () => {
    const pool = await pricedPool(1, 1, 1);
    await pool.add(0n, 10_000n); // 10,000 micro-LP
    await pool.sendLpToPool(9_999n);
    const before = await pool.state();
    expect(before.D).toBe(LP_SCALE);
    expect(before.L).toBe(10_000n * LP_SCALE);

    await pool.distributeB(10n * 10n ** 6n); // a fee of 10 units
    const s = await pool.state();
    const fee = s.L - before.L;
    expect(s.Lb).toBe(virtualFeeShare(fee, before.L));

    // the remaining micro-unit redeems 1/10,000 of the pool, not all users' fees
    const held = await pool.holdings();
    await pool.remove(1n);
    const received = ((await pool.holdings()).b - held.b) * B_TO_BASE;
    expect(received).toBeLessThanOrEqual((before.L + s.Lu) / 10_000n);
    expect(received).toBeGreaterThan((before.L + s.Lu) / 10_000n - 2n * B_TO_BASE);

    // the rest stays booked for biatec
    const start = await pool.holdings();
    const minted = await pool.add(0n, 50n * 10n ** 6n);
    await pool.remove(minted);
    const end = await pool.holdings();
    expect(end.b).toBeLessThanOrEqual(start.b);
    expect(start.b - end.b).toBeLessThan(50n * 10n ** 3n); // 0.1%
  });

  test('reconcileLiquidity splits LP tokens sent to the pool together with their fees', async () => {
    const pool = await pricedPool(1, 1, 1);
    await pool.add(0n, 10_000n);
    await pool.sendLpToPool(9_999n);
    await pool.distributeB(10n * 10n ** 6n);
    const before = await pool.state();
    const unowned = 9_999n * LP_SCALE;
    expect(before.L - before.D - before.Lu - before.Lb).toBe(unowned);
    const unownedFees = (before.Lu * 9_999n) / 10_000n;

    expect(await pool.reconcile()).toBe(unowned);
    const s = await pool.state();
    const toBiatec = virtualFeeShare(unowned + unownedFees, LP_SCALE); // only 1 micro-LP circulates
    expect(s.Lb).toBe(before.Lb + toBiatec);
    expect(s.Lu).toBe(before.Lu + unowned - toBiatec);
    expect(s.Lu * 100n).toBeLessThan(before.L);
    expect(s.L).toBe(before.L);
    expect(s.D + s.Lu + s.Lb).toBe(s.L);
  });

  test('the loss is limited in a pool with a price range', async () => {
    const pool = await pricedPool(0.9, 1, 1.1);
    await pool.add(100n * 10n ** 8n, 100n * 10n ** 6n, deployerSigner);
    const s = await pool.state();
    expect(s.Lu).toBe(0n);

    // deposits in the ratio of the pool, sized to mint about `lp` LP micro-units
    const inRatio = (lp: bigint): [bigint, bigint] => {
      const share = (balance: bigint, scale: bigint) => (balance * lp * LP_SCALE) / s.L / scale;
      return [share(s.balA, A_TO_BASE), share(s.balB, B_TO_BASE)];
    };
    await pool.expectRejected(1n, 0n, /LP-ZERO-ERR/);
    let accepted = 0;
    let rejected = 0;
    for (const deposit of [[150n, 0n], [430n, 0n], [777n, 0n], inRatio(1_100n), inRatio(5_555n)] as Array<[bigint, bigint]>) {
      const before = await pool.state();
      try {
        const minted = await pool.add(...deposit);
        const delta = (await pool.state()).L - before.L;
        expect({ deposit, minted, ...quote(before, delta) }).toEqual({ deposit, minted, lp: minted, accepted: true });
        accepted += 1;
      } catch (e: any) {
        if (!/LP-LOSS-ERR/.test(String(e?.message))) throw e;
        expect(await pool.state()).toEqual(before);
        rejected += 1;
      }
    }
    expect(accepted).toBeGreaterThanOrEqual(2);
    expect(rejected).toBeGreaterThanOrEqual(1);
  });

  test('a staking pool with the same asset on both sides accepts small exact deposits', async () => {
    await fixture.newScope();
    const treasury = await fixture.context.generateAccount({ initialFunds: algokit.microAlgos(10_000_000) });
    const asset = BigInt(await createToken({ account: treasury, algod: fixture.context.algod, name: 'STK', decimals: 6 }));
    const ctx = await setupPool({
      assetA: asset,
      assetB: asset,
      biatecFee: 0n,
      lpFee: 0n,
      p: BigInt(SCALE),
      p1: BigInt(SCALE),
      p2: BigInt(SCALE),
      useProvidedAssets: true,
    });
    const pool = await connect(ctx, asset, asset, treasury);

    // 6-decimal assets always add whole LP micro-units while there is no fee liquidity
    expect(await pool.add(1n, 0n)).toBe(1n);
    expect(await pool.add(499n, 500n)).toBe(999n);
    await pool.remove(1_000n);
    expect((await pool.state()).D).toBe(0n);
  });
});
