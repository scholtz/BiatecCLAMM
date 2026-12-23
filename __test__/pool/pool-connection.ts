/** Pool with a funded user account and shortcuts for the calls the pool tests make. */
import { expect } from '@jest/globals';
import algosdk from 'algosdk';
import { setupPool, deployer, deployerSigner, assetAId, assetBId, SCALE, algokit } from './shared-setup';
import clammAddLiquiditySender from '../../src/biatecClamm/sender/clammAddLiquiditySender';
import clammAddLiquidityTxs from '../../src/biatecClamm/txs/clammAddLiquidityTxs';
import clammRemoveLiquiditySender from '../../src/biatecClamm/sender/clammRemoveLiquiditySender';
import clammSwapSender from '../../src/biatecClamm/sender/clammSwapSender';
import clammDistributeExcessAssetsSender from '../../src/biatecClamm/sender/clammDistributeExcessAssetsSender';
import { balanceOf, expectLogicError, newFundedAccount, readPoolAccounting, transfer } from './audit-2026-09-07-helpers';

export const A_TO_BASE = 10n; // asset A (EUR) has 8 decimals, base scale has 9
export const B_TO_BASE = 1000n; // asset B (USD) has 6 decimals

type Pool = Awaited<ReturnType<typeof setupPool>>;

export const connect = async (ctx: Pool, assetA: bigint, assetB: bigint, treasury = deployer) => {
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
  /** Simulates a deposit with the transactions of the SDK. Returns the opcode budget, the inner transactions and the fee of the group. */
  const simulateAdd = async (a: bigint, b: bigint) => {
    const txs = await clammAddLiquidityTxs({
      ...common,
      params: await algod.getTransactionParams().do(),
      clientBiatecPoolProvider: ctx.clientBiatecPoolProvider.appClient,
      account: signer,
      assetADeposit: a,
      assetBDeposit: b,
      fee: 1n,
      verificationClass: 0n,
      min: 1n,
      max: 1n,
      optinSender: false,
    });
    const signed = txs.map((tx) => algosdk.decodeSignedTransaction(tx.signTxn(user.sk)));
    const { txnGroups } = await algod.simulateTransactions(new algosdk.modelsv2.SimulateRequest({ txnGroups: [new algosdk.modelsv2.SimulateRequestTransactionGroup({ txns: signed })] })).do();
    const group = txnGroups[0];
    const countInner = (inner: algosdk.modelsv2.PendingTransactionResponse[] = []): number => inner.reduce((n, tx) => n + 1 + countInner(tx.innerTxns), 0);
    return {
      failure: group.failureMessage,
      budgetAdded: Number(group.appBudgetAdded ?? 0),
      budgetConsumed: Number(group.appBudgetConsumed ?? 0),
      innerTransactions: group.txnResults.reduce((n, r) => n + countInner(r.txnResult.innerTxns), 0),
      transactions: txs.length,
      fee: txs.reduce((sum, tx) => sum + tx.fee, 0n),
    };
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
  const swap = (fromAsset: bigint, fromAmount: bigint, account = signer) =>
    clammSwapSender({
      ...common,
      account,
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
  return { algod, address: user.addr.toString(), state, holdings, add, simulateAdd, remove, expectRejected, distributeB, swap, sendLpToPool, reconcile };
};

/** The default LP fee is 1%. Pools without a fee also accept unbalanced deposits free of charge. */
export const pricedPool = async (p1: number, p: number, p2: number, lpFee = BigInt(SCALE / 100), biatecFee = 0n) =>
  connect(await setupPool({ assetA: 1n, biatecFee, lpFee, p: BigInt(Math.round(p * SCALE)), p1: BigInt(Math.round(p1 * SCALE)), p2: BigInt(Math.round(p2 * SCALE)) }), assetAId, assetBId);
