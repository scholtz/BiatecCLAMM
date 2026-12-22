import algosdk from 'algosdk';

/**
 * Pools may be upgraded only while the services are paused, and must be reconciled before the services are resumed.
 *
 * BIATEC-CLAMM-01-06-09 calculates the liquidity more precisely than older versions, and counts unowned liquidity as LP in
 * circulation. reconcileLiquidity recalculates the stored liquidity and gives all of it an owner; nobody should trade,
 * deposit or withdraw before that. Throws when the services are running.
 */
const assertServicesPaused = async (algod: algosdk.Algodv2, appBiatecConfigProvider: bigint): Promise<void> => {
  const config = await algod.getApplicationByID(appBiatecConfigProvider).do();
  const paused = config.params?.globalState?.find((item) => Buffer.from(item.key).toString('utf-8') === 's')?.value.uint ?? 0n;
  if (paused === 0n) {
    throw new Error('The services are not paused. Pause them, upgrade the pools and call reconcileLiquidity on every pool before resuming.');
  }
};
export default assertServicesPaused;
