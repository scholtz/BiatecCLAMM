/* eslint-disable no-console */
/**
 * reconcileLiquidity books liquidity which is owned by nobody:
 *   unowned = Liquidity - distributedLp - LiquidityUsersFromFees - LiquidityBiatecFromFees
 * to the LP holders (Lu) while LP tokens circulate, or to biatec (Lb) when no LP token circulates.
 *
 * The current contract books every remainder at once, so unowned liquidity exists only in pools upgraded from older
 * versions. The test therefore runs the deposits on the program of BIATEC-CLAMM-01-06-08, whose flooring remainders
 * (< 1000 base units per deposit) had no owner, and upgrades the pool before it is reconciled.
 */
import { describe, expect, test } from '@jest/globals';
import previousVersion from '../test-data/clamm-pool-01-06-08.json';
import { APP_SPEC, BiatecClammPoolClient } from '../../contracts/clients/BiatecClammPoolClient';
import { setupPool, deployer, deployerSigner, assetAId, assetBId, fixture, algokit, algosdk } from './shared-setup';
import clammAddLiquiditySender from '../../src/biatecClamm/sender/clammAddLiquiditySender';
import clammRemoveLiquiditySender from '../../src/biatecClamm/sender/clammRemoveLiquiditySender';
import assertServicesPaused from '../../src/common/assertServicesPaused';
import { balanceOf, readPoolAccounting, virtualFeeShare } from './audit-2026-09-07-helpers';
import clammSwapSender from '../../src/biatecClamm/sender/clammSwapSender';
import clammRemoveLiquidityAdminSender from '../../src/biatecClamm/sender/clammRemoveLiquidityAdminSender';

const TOTAL_LP_SUPPLY = 18_000_000_000_000_000_000n;
const LP_SCALE = 1000n;

/** Switches a pool between the current program and the one of the previous version, as an upgrade by addressUdpater does. */
const programSwitch = (algod: algosdk.Algodv2, poolClient: BiatecClammPoolClient, appBiatecConfigProvider: bigint) => {
  const upgrade = async (program: { approval: string; clear: string }, version: string) => {
    const atc = new algosdk.AtomicTransactionComposer();
    atc.addMethodCall({
      appID: poolClient.appId,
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
  return {
    downgradeToPrevious: () => upgrade(previousVersion, previousVersion.version),
    upgradeToCurrent: () => upgrade(APP_SPEC.byteCode as { approval: string; clear: string }, 'current'),
  };
};

describe('BiatecClammPool - reconcileLiquidity', () => {
  test('books unowned liquidity to LP holders while LP circulates and to biatec when the pool has no LP holders', async () => {
    const { algod, clientBiatecClammPoolProvider, clientBiatecConfigProvider, clientBiatecIdentityProvider, clientBiatecPoolProvider } = await setupPool({
      assetA: 1n,
      biatecFee: 0n,
      lpFee: 0n,
      p: 1_000_000_000n,
      p1: 1_000_000_000n,
      p2: 1_000_000_000n,
    });
    const poolClient = clientBiatecClammPoolProvider.appClient;
    const poolAddress = poolClient.appAddress.toString();
    const assetLp = BigInt((await poolClient.state.global.getAll()).assetLp ?? 0n);
    expect(assetLp).toBeGreaterThan(0n);

    const holding = async (address: string, asset: bigint): Promise<bigint> => {
      try {
        const info = await algod.accountAssetInformation(address, asset).do();
        return BigInt(info.assetHolding?.amount ?? 0n);
      } catch {
        return 0n;
      }
    };
    const readState = async () => {
      const s = await poolClient.state.global.getAll();
      const lpInPool = await holding(poolAddress, assetLp);
      const L = BigInt(s.liquidity ?? 0n);
      const Lu = BigInt(s.liquidityUsersFromFees ?? 0n);
      const Lb = BigInt(s.liquidityBiatecFromFees ?? 0n);
      const D = (TOTAL_LP_SUPPLY - lpInPool) * LP_SCALE;
      return { L, Lu, Lb, D, unowned: L - D - Lu - Lb, ab: BigInt(s.assetABalanceBaseScale ?? 0n), bb: BigInt(s.assetBBalanceBaseScale ?? 0n) };
    };
    const common = {
      algod,
      account: deployerSigner,
      appBiatecConfigProvider: clientBiatecConfigProvider.appClient.appId,
      appBiatecIdentityProvider: clientBiatecIdentityProvider.appClient.appId,
      clientBiatecClammPool: poolClient,
      assetA: assetAId,
      assetB: assetBId,
      assetLp,
    };
    const reconcileArgs = { appBiatecConfigProvider: clientBiatecConfigProvider.appClient.appId, assetA: assetAId, assetB: assetBId, assetLp };
    const { downgradeToPrevious, upgradeToCurrent } = programSwitch(algod, poolClient, BigInt(clientBiatecConfigProvider.appClient.appId));
    let callNo = 0;
    const reconcile = async () => {
      callNo += 1;
      // unique note: consecutive identical calls would otherwise share a transaction id
      const result = await poolClient.send.reconcileLiquidity({
        args: reconcileArgs,
        extraFee: algokit.microAlgos(2000),
        sender: deployer.addr,
        signer: deployerSigner.signer,
        note: new Uint8Array(Buffer.from(`reconcile-${callNo}`)),
      });
      return BigInt(result.return ?? 0n);
    };

    // 1. in-ratio deposit: 1 A (8 decimals) + 1 B (6 decimals) -> 2 LP exactly, nothing unowned
    await clammAddLiquiditySender({ ...common, clientBiatecPoolProvider: clientBiatecPoolProvider.appClient, assetADeposit: 100_000_000n, assetBDeposit: 1_000_000n });
    const s1 = await readState();
    console.log('after deposit 1', s1);
    expect(s1.D).toBeGreaterThan(0n);
    expect(s1.Lu).toBe(0n);
    expect(s1.unowned).toBe(0n);
    expect(await reconcile()).toBe(0n); // consistent pool -> nothing to book, state untouched
    expect(await readState()).toEqual(s1);

    // 2. deposits which do not divide into whole LP micro-units leave flooring dust that nobody owns
    //    (100_020 units of the 8-decimal asset = 1_000_200 base-scale liquidity -> 1000 micro-LP + 200 dust, etc.)
    await downgradeToPrevious();
    const dustDeposits = [100_020n, 100_030n, 100_040n];
    const dustDepositsTotal = dustDeposits.reduce((sum, amount) => sum + amount, 0n);
    for (const amount of dustDeposits) {
      // eslint-disable-next-line no-await-in-loop
      await clammAddLiquiditySender({ ...common, clientBiatecPoolProvider: clientBiatecPoolProvider.appClient, assetADeposit: amount, assetBDeposit: 0n });
    }
    await upgradeToCurrent();
    const s2 = await readState();
    console.log('after dust deposits', s2);
    expect(s2.Lu).toBe(0n); // no swap happened -> still no fee income
    expect(s2.unowned).toBeGreaterThan(0n);
    expect(s2.unowned).toBeLessThan(3n * LP_SCALE);

    // 3. only the fee executor may reconcile
    const stranger = await fixture.context.generateAccount({ initialFunds: algokit.microAlgos(5_000_000) });
    await expect(
      poolClient.send.reconcileLiquidity({
        args: reconcileArgs,
        sender: stranger.addr,
        signer: async (txns: any[]) => txns.map((tx) => tx.signTxn(stranger.sk)),
      })
    ).rejects.toThrow(/ERR-EXEC-ONLY/);
    expect(await readState()).toEqual(s2);

    // 4. LP tokens circulate -> the unowned liquidity is credited to the LP holders (Lu), except for the VIRTUAL_LP share
    const credited = await reconcile();
    expect(credited).toBe(s2.unowned);
    const s3 = await readState();
    expect(s3.L).toBe(s2.L);
    expect(s3.D).toBe(s2.D);
    expect(s3.Lb).toBe(virtualFeeShare(credited, s2.D));
    expect(s3.Lu).toBe(credited - s3.Lb);
    expect(s3.Lb).toBeLessThanOrEqual(1n);
    expect(s3.unowned).toBe(0n);
    // idempotent
    expect(await reconcile()).toBe(0n);
    expect(await readState()).toEqual(s3);

    // 5. the LP holder redeems everything, including the reconciled liquidity
    const aBefore = await holding(deployer.addr.toString(), assetAId);
    const bBefore = await holding(deployer.addr.toString(), assetBId);
    const lpHeld = await holding(deployer.addr.toString(), assetLp);
    expect(lpHeld * LP_SCALE).toBe(s3.D);
    await clammRemoveLiquiditySender({ ...common, lpToSend: lpHeld });
    const aReceived = (await holding(deployer.addr.toString(), assetAId)) - aBefore;
    const bReceived = (await holding(deployer.addr.toString(), assetBId)) - bBefore;
    const s4 = await readState();
    console.log('after full redemption', s4, { aReceived, bReceived });
    expect(s4.D).toBe(0n);
    expect(s4.Lu).toBe(0n);
    // deposited 1 A + the dust deposits of A and 1 B; only rounding below one asset unit per floor may stay behind
    expect(aReceived).toBeGreaterThanOrEqual(100_000_000n + dustDepositsTotal - 3n);
    expect(aReceived).toBeLessThanOrEqual(100_000_000n + dustDepositsTotal);
    expect(bReceived).toBeGreaterThanOrEqual(1_000_000n - 1n);
    expect(bReceived).toBeLessThanOrEqual(1_000_000n);
    expect(s4.unowned).toBe(0n);
    expect(s4.L).toBeLessThan(LP_SCALE * 3n);

    // 6. no LP tokens circulate -> unowned liquidity goes to biatec and can be withdrawn by the fee executor
    await downgradeToPrevious();
    await clammAddLiquiditySender({ ...common, clientBiatecPoolProvider: clientBiatecPoolProvider.appClient, assetADeposit: 199n, assetBDeposit: 0n });
    await clammRemoveLiquiditySender({ ...common, lpToSend: await holding(deployer.addr.toString(), assetLp) });
    await upgradeToCurrent();
    const s4b = await readState();
    expect(s4b.D).toBe(0n);
    expect(s4b.unowned).toBeGreaterThan(900n);
    const credited2 = await reconcile();
    expect(credited2).toBe(s4b.unowned);
    const s5 = await readState();
    expect(s5.Lb).toBe(s4b.Lb + credited2);
    expect(s5.Lu).toBe(0n);
    expect(s5.unowned).toBe(0n);
    if (s5.Lb > 0n) {
      await clammRemoveLiquidityAdminSender({
        algod,
        account: deployerSigner,
        appBiatecConfigProvider: clientBiatecConfigProvider.appClient.appId,
        clientBiatecClammPool: poolClient,
        assetA: assetAId,
        assetB: assetBId,
        assetLp,
        amount: 0n,
      });
      const s6 = await readState();
      expect(s6).toMatchObject({ L: 0n, Lb: 0n, unowned: 0n });
    }
  });

  test('recalculates the liquidity stored by an older version', async () => {
    const { algod, clientBiatecClammPoolProvider, clientBiatecConfigProvider, clientBiatecIdentityProvider, clientBiatecPoolProvider } = await setupPool({
      assetA: 1n,
      biatecFee: 0n,
      lpFee: 0n,
      p: 1_000_000_000n,
      p1: 999_900_000n,
      p2: 1_000_100_000n,
    });
    const poolClient = clientBiatecClammPoolProvider.appClient;
    const config = clientBiatecConfigProvider.appClient;
    const { downgradeToPrevious, upgradeToCurrent } = programSwitch(algod, poolClient, BigInt(config.appId));
    const assetLp = BigInt((await poolClient.state.global.assetLp()) ?? 0n);
    const add = (assetADeposit: bigint, assetBDeposit: bigint) =>
      clammAddLiquiditySender({
        algod,
        account: deployerSigner,
        appBiatecConfigProvider: config.appId,
        appBiatecIdentityProvider: clientBiatecIdentityProvider.appClient.appId,
        clientBiatecClammPool: poolClient,
        clientBiatecPoolProvider: clientBiatecPoolProvider.appClient,
        assetA: assetAId,
        assetB: assetBId,
        assetLp,
        assetADeposit,
        assetBDeposit,
      });
    await downgradeToPrevious();
    await add(10_000_000n, 100_000n); // 0.1 A + 0.1 B
    expect(await poolClient.state.global.liquidity()).toBe(2_000_039_996_799n);

    // the upgrade scripts require paused services
    await expect(assertServicesPaused(algod, BigInt(config.appId))).rejects.toThrow(/not paused/);
    await config.send.setPaused({ args: { a: 1n } });
    await assertServicesPaused(algod, BigInt(config.appId));
    await upgradeToCurrent();
    await poolClient.send.reconcileLiquidity({
      args: { appBiatecConfigProvider: config.appId, assetA: assetAId, assetB: assetBId, assetLp },
      extraFee: algokit.microAlgos(2000),
      sender: deployer.addr,
      signer: deployerSigner.signer,
    });
    await config.send.setPaused({ args: { a: 0n } });
    expect(await poolClient.state.global.liquidity()).toBe(2_000_039_991_799n);

    await add(10_000_000n, 100_000n);
    expect(await poolClient.state.global.liquidity()).toBeGreaterThan(4_000_000_000_000n);
  });

  test('reconciles an upgraded pool with a price range, LP holders and fees using the exact fee of the script', async () => {
    const { algod, clientBiatecClammPoolProvider, clientBiatecConfigProvider, clientBiatecIdentityProvider, clientBiatecPoolProvider } = await setupPool({
      assetA: 1n,
      biatecFee: 0n,
      lpFee: 10_000_000n, // 1%
      p: 1_250_000_000n,
      p1: 1_000_000_000n,
      p2: 1_562_500_000n,
    });
    const poolClient = clientBiatecClammPoolProvider.appClient;
    const appBiatecConfigProvider = BigInt(clientBiatecConfigProvider.appClient.appId);
    const { downgradeToPrevious, upgradeToCurrent } = programSwitch(algod, poolClient, appBiatecConfigProvider);
    const { assetLp } = await readPoolAccounting(algod, poolClient);
    const state = async () => {
      const s = await readPoolAccounting(algod, poolClient);
      return { ...s, unowned: s.L - s.D - s.Lu - s.Lb };
    };
    const common = {
      algod,
      account: deployerSigner,
      appBiatecConfigProvider,
      appBiatecIdentityProvider: BigInt(clientBiatecIdentityProvider.appClient.appId),
      clientBiatecClammPool: poolClient,
      assetA: assetAId,
      assetB: assetBId,
      assetLp,
    };
    const add = (assetADeposit: bigint, assetBDeposit: bigint) => clammAddLiquiditySender({ ...common, clientBiatecPoolProvider: clientBiatecPoolProvider.appClient, assetADeposit, assetBDeposit });
    // the same call as in src/bin/clamm-pool-reconcile-liquidity-to-all-pools.ts
    const reconcile = async (note: string) => {
      const result = await poolClient.send.reconcileLiquidity({
        args: { appBiatecConfigProvider, assetA: assetAId, assetB: assetBId, assetLp },
        staticFee: algokit.microAlgos(3000),
        populateAppCallResources: false,
        appReferences: [appBiatecConfigProvider],
        assetReferences: [assetAId, assetBId, assetLp],
        sender: deployer.addr,
        signer: deployerSigner.signer,
        note,
      });
      return BigInt(result.return ?? 0n);
    };

    await downgradeToPrevious();
    await add(1_000_000_000n, 12_500_000n); // 10 A + 12.5 B
    await clammSwapSender({
      ...common,
      appBiatecPoolProvider: BigInt(clientBiatecPoolProvider.appClient.appId),
      fromAsset: assetBId,
      fromAmount: 1_000_000n,
      minimumToReceive: 0n,
    });
    for (const amount of [100_019n, 200_037n, 300_071n, 400_033n, 500_029n]) {
      // eslint-disable-next-line no-await-in-loop
      await add(amount, amount / 50n);
    }
    await upgradeToCurrent();
    const before = await state();
    expect(before.D).toBeGreaterThan(0n);
    expect(before.Lu).toBeGreaterThan(0n);
    expect(before.unowned).toBeGreaterThan(0n);

    const credited = await reconcile('first');
    const after = await state();
    console.log('ranged pool', { before, after, credited });
    expect(credited).toBeGreaterThan(0n); // the branch which books liquidity was executed
    expect(after.D).toBe(before.D);
    expect(after.unowned).toBe(0n);
    expect(after.Lu + after.Lb - before.Lu - before.Lb).toBe(after.L - before.L + before.unowned);
    expect(after.Lu).toBeGreaterThanOrEqual(before.Lu);
    expect(await reconcile('second')).toBe(0n);
    expect(await state()).toEqual(after);

    // every LP holder can still redeem everything
    await clammRemoveLiquiditySender({ ...common, lpToSend: await balanceOf(algod, deployer.addr, assetLp) });
    expect((await state()).D).toBe(0n);
  });
});
