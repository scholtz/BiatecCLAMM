// First version whose reconcileLiquidity also recalculates the liquidity stored by older versions; see
// contracts/BiatecClammPool.algo.ts reconcileLiquidity() docstring and scripts/survey-orphaned-liquidity.ts.
const MIN_SUPPORTED_VERSION = 'BIATEC-CLAMM-01-06-09';

/**
 * Pools have to be upgraded before they are reconciled. Versions 01-06-05 to 01-06-08 accept the call, but the pool would
 * need it again after the upgrade. Versions up to 01-06-04 do not implement the method at all; the AVM's method router
 * rejects the call with an unhelpful 'err opcode executed'.
 *
 * @param scver value of the pool's 'scver' global state key (BiatecClammPoolClient state.global.version)
 */
const isReconcileLiquiditySupported = (scver: string | undefined): boolean => {
  if (!scver) return false;
  if (!scver.startsWith('BIATEC-CLAMM-')) return false;
  return scver >= MIN_SUPPORTED_VERSION;
};
export default isReconcileLiquiditySupported;
