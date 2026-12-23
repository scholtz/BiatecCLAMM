/* eslint-disable no-await-in-loop */
/**
 * The pool provider keeps volumes and fees in uint64 counters with 9 decimals, so a counter holds about 18.4 billion units.
 * A pool registers its trade within the swap, and all pools of an asset pair share the aggregated counters. Since
 * BIATEC-PP-01-05-05 the counters stay at the maximum. Before, they overflowed and every swap of the pair was rejected.
 */
import { describe, expect, test } from '@jest/globals';
import algosdk from 'algosdk';
import previousVersion from '../test-data/pool-provider-01-05-04.json';
import { APP_SPEC } from '../../contracts/clients/BiatecPoolProviderClient';
import { setupPool, deployer, deployerSigner, assetAId, assetBId, SCALE } from './shared-setup';
import clammCreateSender from '../../src/biatecClamm/sender/clammCreateSender';
import clammAddLiquiditySender from '../../src/biatecClamm/sender/clammAddLiquiditySender';
import clammSwapSender from '../../src/biatecClamm/sender/clammSwapSender';
import clammSwapTxs from '../../src/biatecClamm/txs/clammSwapTxs';
import { BiatecClammPoolClient } from '../../contracts/clients/BiatecClammPoolClient';
import { expectLogicError, identityInfo, readPoolAccounting, transfer } from './audit-2026-09-07-helpers';

const MAX = 2n ** 64n - 1n;
const ONE = BigInt(SCALE);
const BILLION = 1_000_000_000n;

const build = async () => {
  const ctx = await setupPool({ assetA: 1n, biatecFee: 0n, lpFee: ONE / 1000n, p: ONE, p1: ONE, p2: ONE });
  const { algod } = ctx;
  const provider = ctx.clientBiatecPoolProvider.appClient;
  const appBiatecConfigProvider = BigInt(ctx.clientBiatecConfigProvider.appClient.appId);
  const appBiatecIdentityProvider = BigInt(ctx.clientBiatecIdentityProvider.appClient.appId);
  const unit = new Map([
    [assetAId, 10n ** 8n],
    [assetBId, 10n ** 6n],
  ]);

  /** Shortcuts for a pool. All amounts are in whole units. */
  const connect = async (client: BiatecClammPoolClient, assetA: bigint, assetB: bigint) => {
    const { assetLp } = await readPoolAccounting(algod, client);
    const common = { algod, account: deployerSigner, appBiatecConfigProvider, appBiatecIdentityProvider, clientBiatecClammPool: client, assetA, assetB };
    const swapInput = (fromAsset: bigint, units: bigint) => ({
      ...common,
      appBiatecPoolProvider: BigInt(provider.appId),
      fromAsset,
      fromAmount: units * unit.get(fromAsset)!,
      minimumToReceive: 0n,
    });
    return {
      appId: BigInt(client.appId),
      deposit: (units: bigint) =>
        clammAddLiquiditySender({ ...common, assetLp, clientBiatecPoolProvider: provider, assetADeposit: units * unit.get(assetA)!, assetBDeposit: units * unit.get(assetB)! }),
      swap: (fromAsset: bigint, units: bigint) => clammSwapSender(swapInput(fromAsset, units)),
      simulateSwap: async (fromAsset: bigint, units: bigint) => {
        const txs = await clammSwapTxs({ ...swapInput(fromAsset, units), params: await algod.getTransactionParams().do() });
        const signed = txs.map((tx) => algosdk.decodeSignedTransaction(tx.signTxn(deployer.sk)));
        const { txnGroups } = await algod.simulateTransactions(new algosdk.modelsv2.SimulateRequest({ txnGroups: [new algosdk.modelsv2.SimulateRequestTransactionGroup({ txns: signed })] })).do();
        return txnGroups[0];
      },
    };
  };
  const createPool = async (assetA: bigint, assetB: bigint, fee: bigint) =>
    connect(
      await clammCreateSender({
        transactionSigner: deployerSigner,
        clientBiatecPoolProvider: provider,
        appBiatecConfigProvider,
        assetA,
        assetB,
        fee,
        verificationClass: 0,
        priceMin: ONE,
        priceMax: ONE,
        currentPrice: ONE,
      }),
      assetA,
      assetB
    );
  /** Statistics of a pool, or of the asset pair when appPoolId is zero */
  const stats = (assetA: bigint, assetB: bigint, appPoolId = 0n) => provider.getPrice({ args: { assetA, assetB, appPoolId } });
  /** The swap fee is the fee of the pool multiplied by this number */
  const setFeeMultiplier = async (multiplier: bigint) => {
    const identity = ctx.clientBiatecIdentityProvider.appClient;
    // the identity box needs minimum balance in the identity contract
    await transfer(algod, deployer, identity.appAddress, 0n, 1_000_000n);
    await identity.send.setInfo({ args: { user: deployer.addr.toString(), info: identityInfo({ feeMultiplier: multiplier * ONE }) } });
  };
  const upgradeProvider = async (program: { approval: string; clear: string }, version: string) => {
    const atc = new algosdk.AtomicTransactionComposer();
    atc.addMethodCall({
      appID: provider.appId,
      method: algosdk.ABIMethod.fromSignature('updateApplication(uint64,byte[])void'),
      methodArgs: [appBiatecConfigProvider, new Uint8Array(Buffer.from(version))],
      sender: deployer.addr,
      signer: deployerSigner.signer,
      suggestedParams: await algod.getTransactionParams().do(),
      onComplete: algosdk.OnApplicationComplete.UpdateApplicationOC,
      approvalProgram: new Uint8Array(Buffer.from(program.approval, 'base64')),
      clearProgram: new Uint8Array(Buffer.from(program.clear, 'base64')),
      appForeignApps: [appBiatecConfigProvider],
    });
    await atc.execute(algod, 4);
  };
  let pauseCalls = 0;
  const setPaused = (a: bigint) => {
    pauseCalls += 1; // the note keeps repeated calls in the same round apart
    return ctx.clientBiatecConfigProvider.appClient.send.setPaused({ args: { a }, note: `pause call ${pauseCalls}` });
  };
  return { connect, createPool, stats, setFeeMultiplier, upgradeProvider, setPaused, first: await connect(ctx.clientBiatecClammPoolProvider.appClient, assetAId, assetBId) };
};

describe('Trade statistics never reject a swap', () => {
  test('full volume counters stay at the maximum, and every pool of the pair keeps swapping', async () => {
    const { first, createPool, stats } = await build();
    const second = await createPool(assetAId, assetBId, ONE / 500n);
    await first.deposit(4n * BILLION);
    await second.deposit(1000n);

    // 6 swaps of 3.5 billion units are 21 billion units
    for (let i = 0; i < 6; i += 1) {
      await first.swap(i % 2 === 0 ? assetAId : assetBId, (35n * BILLION) / 10n);
    }
    const full = await stats(assetAId, assetBId);
    expect(full.period4NowVolumeA).toBe(MAX);
    expect(full.period4NowVolumeB).toBe(MAX);
    const own = await stats(assetAId, assetBId, first.appId);
    expect(own.period4NowVolumeA).toBe(MAX);
    expect(own.period4NowVolumeB).toBe(MAX);

    // the other pool shares only the aggregated counters
    await second.swap(assetAId, 1n);
    await second.swap(assetBId, 1n);
    await first.swap(assetAId, 1n);
    const after = await stats(assetAId, assetBId);
    expect(after.period4NowVolumeA).toBe(MAX);
    expect(after.period4NowVolumeB).toBe(MAX);
    // the average price is still calculated, it is 1 in these pools
    expect(after.period4NowVwap).toBeGreaterThan((ONE * 99n) / 100n);
    expect(after.period4NowVwap).toBeLessThan((ONE * 101n) / 100n);
    const other = await stats(assetAId, assetBId, second.appId);
    expect(other.period4NowVolumeA).toBeGreaterThan(ONE);
    expect(other.period4NowVolumeA).toBeLessThan(3n * ONE);

    // the budget covers the longest path, with a reserve
    const simulated = await first.simulateSwap(assetBId, 1n);
    expect(simulated.failureMessage).toBeUndefined();
    const added = Number(simulated.appBudgetAdded);
    const consumed = Number(simulated.appBudgetConsumed);
    console.log(`swap budget: ${consumed} of ${added}`);
    expect(added - consumed).toBeGreaterThan(500);
  }, 120_000);

  test('full fee counters stay at the maximum for both assets', async () => {
    const { createPool, stats, setFeeMultiplier } = await build();
    // The highest fee of a pool is 10%, the multiplier makes it 90%. Asset B has enough supply, so it is used on both sides.
    await setFeeMultiplier(9n);
    const pools = [
      { assets: [assetAId, assetBId] as const, counter: 'period4NowFeeB' as const },
      { assets: [assetBId, assetAId] as const, counter: 'period4NowFeeA' as const },
    ];
    for (const { assets, counter } of pools) {
      const pool = await createPool(assets[0], assets[1], ONE / 10n);
      await pool.deposit(4n * BILLION);
      for (let i = 0; i < 8; i += 1) {
        await pool.swap(assetBId, 4n * BILLION);
      }
      expect((await stats(...assets))[counter]).toBe(MAX);
      await pool.swap(assetBId, 1000n);
      expect((await stats(...assets))[counter]).toBe(MAX);
    }
  }, 120_000);

  test('swaps of a pair blocked by BIATEC-PP-01-05-04 work again after the upgrade', async () => {
    const { first, createPool, stats, upgradeProvider, setPaused } = await build();
    const second = await createPool(assetAId, assetBId, ONE / 500n);
    await first.deposit(4n * BILLION);
    await second.deposit(1000n);
    await upgradeProvider(previousVersion, previousVersion.version);

    // 5 swaps of 3.5 billion units are 17.5 billion units, the next one does not fit
    for (let i = 0; i < 5; i += 1) {
      await first.swap(i % 2 === 0 ? assetAId : assetBId, (35n * BILLION) / 10n);
    }
    await expectLogicError(() => first.swap(assetBId, (35n * BILLION) / 10n), /overflow/);
    await first.swap(assetBId, (8n * BILLION) / 10n);
    // one billion units do not fit into the shared counter, so the other pool is affected as well
    const before = await stats(assetAId, assetBId);
    expect(MAX - before.period4NowVolumeB).toBeLessThan(BILLION * ONE);
    await second.deposit(2n * BILLION);
    await expectLogicError(() => second.swap(assetAId, BILLION), /overflow/);

    const current = APP_SPEC.byteCode as { approval: string; clear: string };
    // the previous version cannot be upgraded during a pause, the current one can
    await setPaused(1n);
    await expectLogicError(() => upgradeProvider(current, 'current'), /assert failed/);
    await setPaused(0n);
    await upgradeProvider(current, 'current');
    await setPaused(1n);
    await upgradeProvider(current, 'during pause');
    await setPaused(0n);
    // the upgrade keeps the statistics
    expect(await stats(assetAId, assetBId)).toEqual(before);
    await second.swap(assetAId, BILLION);
    expect((await stats(assetAId, assetBId)).period4NowVolumeB).toBe(MAX);
  }, 120_000);

  test('small amounts are added exactly, and a counter starts again in the next period', async () => {
    const { first, stats } = await build();
    await first.deposit(1000n);
    const swapA = 10n;
    await first.swap(assetAId, swapA);
    const one = await stats(assetAId, assetBId);
    expect(one.period4NowVolumeA + one.period4NowFeeA).toBe(swapA * ONE);
    await first.swap(assetAId, swapA);
    const two = await stats(assetAId, assetBId);
    expect(two.period4NowVolumeA + two.period4NowFeeA).toBe(2n * swapA * ONE);

    // the first period takes one minute
    const start = two.period1NowTime / 60n;
    let last = two;
    let swaps = 2n;
    while (last.period1NowTime / 60n === start && swaps < 20n) {
      await new Promise((resolve) => {
        setTimeout(resolve, 5000);
      });
      await first.swap(assetAId, swapA);
      swaps += 1n;
      last = await stats(assetAId, assetBId);
    }
    expect(last.period1NowTime / 60n).toBeGreaterThan(start);
    expect(last.period1NowVolumeA + last.period1NowFeeA).toBe(swapA * ONE);
    expect(last.period4NowVolumeA + last.period4NowFeeA).toBe(swaps * swapA * ONE);
  }, 180_000);
});
