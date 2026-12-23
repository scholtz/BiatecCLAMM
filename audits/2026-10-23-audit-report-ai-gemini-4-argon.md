# Security Audit Report — BiatecCLAMM

**AI Model**: Gemini 4 Argon
**Provider**: Google (via GitHub Copilot)
**Audit Date**: 2026-10-23
**Commit Hash**: `76d847ea398c396684baf8c0be4649acad9148e9`
**Commit Date**: 2026-10-17T09:16:53+02:00

---

## Audit Metadata

- **Audit Date**: 2026-10-23
- **Audit Type**: AI Model
- **Repository**: BiatecCLAMM (`biatec-concentrated-liquidity-amm@0.9.46`)
- **Git Commit Hash**: `76d847ea398c396684baf8c0be4649acad9148e9`
- **Git Commit Date**: 2026-10-17 07:16:53 UTC (`2026-10-17T09:16:53+02:00`)
- **Branch/Tag**: `main`
- **Initial Worktree Status**: Clean (`git status --short` returned empty prior to and after the audit)
- **Auditor Information**:
  - **AI Model**: Gemini 4 Argon (via GitHub Copilot)
  - **Human Auditors**: N/A (Automated AI Security Audit)
- **Audit Duration**: Single comprehensive session (~1 hour)
- **Environment & Tooling Versions**:
  - **OS**: Windows (PowerShell)
  - **Node.js**: `v26.5.0`
  - **npm**: `11.8.0`
  - **TEALScript Compiler**: `@algorandfoundation/tealscript@0.107.2`
  - **AlgoKit Client Generator**: `@algorandfoundation/algokit-client-generator@6.0.1`
  - **AlgoKit Utils**: `@algorandfoundation/algokit-utils@9.2.0`
  - **algosdk**: `3.6.0`
  - **TypeScript**: `5.9.3`
  - **Jest**: `29.7.0` (`ts-jest@29.4.11`)
  - **LocalNet**: Algorand Sandbox Docker (`algokit_sandbox_algod`, `algokit_sandbox_indexer`, `algokit_sandbox_postgres`)
  - **Dependency-Range Notes**: `npm list --depth=0` reports `UNMET DEPENDENCY biatec-router@^1.0.1` in `node_modules` (not imported by any contract or active Jest suite) and two extraneous transitive packages (`@emnapi/runtime@1.11.1`, `@tybys/wasm-util@0.10.3`).
- **Independence & Prior Exposure Disclosure**:
  - No prior audit reports (`audits/202*`), fix summaries (`AUDIT_FIXES_SUMMARY.md`), or historical audit reproduction test files (`__test__/pool/audit-*`, `__test__/audit-*`) were opened or read as discovery material.
  - Inline source comments inside `contracts/*.algo.ts` and public documentation under `docusaurus/docs/` referencing earlier audit IDs (e.g., `2026-09-07`) were encountered as part of reading the current source tree and docs. One failing Jest worker suite (`__test__/pool/audit-2026-09-07-l01-doAppCall-shapes.test.ts`) was executed via `npx jest --runInBand` solely to diagnose the Jest worker teardown failure.
- **Audit Scope**:
  - Smart contracts in `contracts/*.algo.ts` (3,375 total lines across 5 files)
  - TypeScript client SDK and CLI scripts in `src/**/*.ts` (5,593 total lines across 55 files)
  - Test suites in `__test__/**/*.test.ts` (8,450 total lines across 34 test suites)
  - Documentation in `README.md`, `SECURITY.md`, `IMPLEMENTATION_SUMMARY.md`, `docs/`, `docusaurus/docs/`, and `.github/copilot-instructions.md`

### Contract Bytecode Hashes

The following SHA256 hashes verify the exact bytecode of the smart contracts audited. These hashes are computed from the base64-decoded approval and clear program bytecode in the generated ARC-56 JSON files using `npm run compute-bytecode-hashes`. Hashes were verified both before and after a fresh `npm run build` (`npm run compile-contract && npm run generate-client`) with `@algorandfoundation/tealscript@0.107.2` and matched identically.

**BiatecClammPool.algo.ts** (`BIATEC-CLAMM-01-06-08`):

- **Approval Program SHA256**: `89a555f1d2d16122f71752e19a3e6d1d011d6ef8a508c7e9aea6259f732bb07b`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**BiatecConfigProvider.algo.ts** (`BIATEC-CONFIG-01-02-01`):

- **Approval Program SHA256**: `15bdcb6eb3d4369ce55525f4453c7642f4a2e72f041316124dec8b49c88e0872`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**BiatecIdentityProvider.algo.ts** (`BIATEC-IDENT-01-03-02`):

- **Approval Program SHA256**: `349f9a336ce345098b9fc6f768fa2a5ee7d45e1917419bb9880973218d3c5b72`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**BiatecPoolProvider.algo.ts** (`BIATEC-PP-01-05-04`):

- **Approval Program SHA256**: `de7c5805c1cfefd1dea0f11f9f56191a7b7c795d396917085b941c844c126f11`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**FakePool.algo.ts**:

- **Approval Program SHA256**: `b303c1c803a3a56e7c04a6246861110f3ec38c7c28fabe1602d01a9b69feb1a7`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

_Note: These hashes fingerprint the compiled ARC-56 artifacts in `contracts/artifacts/*.arc56.json`; they do not by themselves prove equivalence with any already-deployed on-chain application without comparing against `getOnChainApprovalSha256`._

---

## Executive Summary

BiatecCLAMM is a concentrated liquidity automated market maker (CLAMM) and interest-bearing staking pool protocol built in TEALScript for the Algorand Virtual Machine (AVM), accompanied by a TypeScript SDK (`biatec-concentrated-liquidity-amm`) and operational CLI scripts.

The current revision (`76d847ea398c396684baf8c0be4649acad9148e9`, `BIATEC-CLAMM-01-06-08`) demonstrates a mature security architecture:
- **Liquidity Ownership Accounting**: `processAddLiquidity` mints LP tokens using the pro-rata fee-preserving formula $X = \lfloor \Delta L \cdot D / (D + L_u) \rfloor$ (floored to 6-decimal LP micro-units with `assert(lpTokensToSend > 0, 'LP-ZERO-ERR')`) and books the fee-dilution share $\Delta L - X$ into `LiquidityUsersFromFees` ($L_u$).
- **Orphaned Liquidity Recovery**: `reconcileLiquidity` allows `addressExecutiveFee` to attribute unowned liquidity ($L - D - L_u - L_b > 0$) to `LiquidityUsersFromFees` when LP tokens circulate or `LiquidityBiatecFromFees` when no LP tokens circulate.
- **Physical Solvency & Same-Asset Backing**: `ensurePoolBalancesWithinHoldings` enforces that same-asset (`assetA === assetB`) pools back the combined liability `assetABalanceBaseScale + assetBBalanceBaseScale` against the single physical holding, and reserves a fixed `NATIVE_RESERVE_MICROALGO = 1_000_000` (1 ALGO) for native pools.
- **Chain-Bound Native Naming & Governance Rotation**: Native LP token naming (`bAlgo`, `bVoi`, `bAramid`) is derived purely from `globals.genesisHash`, and `BiatecIdentityProvider.bootstrap` / `BiatecPoolProvider.bootstrap` require the current `addressUdpater` once initialized.

### Summary of Findings

| Severity | Count | Summary |
| --- | --- | --- |
| **Critical** | 0 | No critical vulnerabilities found. |
| **High** | 1 | `[H-01]` Unclamped `lpDeltaWithFees > Liquidity` in `payOutLiquidity` can underflow `uint256` on final 100% LP redemption or `removeLiquidityAdmin(0)` when rounding drift leaves $D + L_u + L_b > L$. |
| **Medium** | 5 | `[M-01]` `sendOnlineKeyRegistration` spends inner `fee` from pool ALGO without calling `ensurePoolBalancesWithinHoldings` or checking pause; `[M-02]` `priceMin < priceMax` with colliding `priceMinSqrt === priceMaxSqrt` divides by zero in `calculateLiquidityWithD`, and `priceMin === 0` is permitted in `bootstrap`; `[M-03]` Flat-price swap/price helpers use `priceMinSqrt^2 / s` instead of `priceMin`; `[M-04]` `swap` fee stats approximation and `uint64` base-scale volume/status casts can overflow/underflow on high-supply assets or overpay swaps; `[M-05]` `addLiquidity` and `removeLiquidity` lack caller-signed minimum output bounds. |
| **Low** | 5 | `[L-01]` `swap` output rounding underflows `uint256` when `0 < toSwap < scaleFromBase`; `[L-02]` Pause matrix gaps and unbounded `feeMultiplier` in `BiatecIdentityProvider.setInfo`; `[L-03]` `clammAddLiquiditySender` always sets `optinSender = true`; `[L-04]` `getPools` ignores filters, `parseStats` tuple schema mismatch, and `clammBootstrapTxs` omits box references; `[L-05]` Staking distribution script miscomputes excess on same-asset pools and `getRealAssetBalance` subtracts `minBalance` instead of `NATIVE_RESERVE_MICROALGO`. |
| **Informational** | 4 | `[I-01]` `deployPool` defers duplicate `PoolConfig` check to `bootstrapStep2`; `[I-02]` `payOutLiquidity` subtracts unfloored `aToSend`/`bToSend` from tracked reserves; `[I-03]` Jest multi-worker `BigInt` IPC serialization error in one test file without `--runInBand`; `[I-04]` Documentation drift against current contract behavior. |

**Overall Risk Rating**: **Low–Medium**

---

## Scope and Methodology

### Audit Scope

**Smart Contracts Reviewed**:

- [x] `contracts/BiatecClammPool.algo.ts` (1,642 lines — fully reviewed)
- [x] `contracts/BiatecConfigProvider.algo.ts` (206 lines — fully reviewed)
- [x] `contracts/BiatecIdentityProvider.algo.ts` (424 lines — fully reviewed)
- [x] `contracts/BiatecPoolProvider.algo.ts` (1,089 lines — fully reviewed)
- [x] `contracts/FakePool.algo.ts` (14 lines — fully reviewed)

**Source Code Reviewed**:

- [x] TypeScript transaction builders (`src/biatecClamm/txs/*.ts`, `src/biatecConfig/txs/*.ts` — 11 files, fully reviewed)
- [x] Sender functions (`src/biatecClamm/sender/*.ts`, `src/biatecConfig/sender/*.ts` — 11 files, fully reviewed)
- [x] Common utilities (`src/common/*.ts` — 11 files, fully reviewed)
- [x] Box management (`src/biatecPools/*.ts`, `src/biatecIdentity/*.ts`, `src/boxes/*.ts` — 9 files, fully reviewed)
- [x] Other modules: Tick grid math (`src/ticks/*.ts`), CLI operational scripts (`src/bin/*.ts`), token/IPFS helpers (`src/*.ts`, `src/ipfs/*.ts`), and hash generator (`scripts/compute-bytecode-hashes.ts`) — fully reviewed

**Documentation Reviewed**:

- [x] `README.md`
- [x] `docusaurus/docs/staking-pools.md`
- [x] `docusaurus/docs/liquidity-fee-protection.md`
- [x] `docusaurus/docs/liquidity-rounding.md`
- [x] `docusaurus/docs/basic-use-cases.md`
- [x] `docusaurus/docs/integration-guide.md`
- [x] `docusaurus/docs/live-pool-reconciliation.md`
- [x] `docusaurus/docs/network-fees.md`
- [x] `docusaurus/docs/onchain-tvl-discovery.md`
- [x] `docusaurus/docs/tick-system.md`
- [x] `docusaurus/docs/error-codes.md`
- [x] `docusaurus/docs/geckoterminal-integration.md`
- [x] `docs/publishing.md`
- [x] `IMPLEMENTATION_SUMMARY.md`
- [x] `SECURITY.md`
- [x] `.github/copilot-instructions.md`

**Test Coverage Reviewed**:

- [x] Non-audit test files in `__test__/` (`__test__/pool/*.test.ts`, `__test__/clamm/*.test.ts`, `__test__/common/*.test.ts`, `__test__/BiatecIdentity.test.ts`, `__test__/Npm.test.ts`, `__test__/Ticks.test.ts`)
- [x] Full fresh test execution against Algorand LocalNet (`npm run test` and `npx jest --runInBand`)

### Coverage Matrix

| Component / Path | Lines | Review Status | Verification Evidence |
| --- | --- | --- | --- |
| `contracts/BiatecClammPool.algo.ts` | 1,642 | Fully Reviewed | Static analysis, compiled TEAL verification, LocalNet tests |
| `contracts/BiatecPoolProvider.algo.ts` | 1,089 | Fully Reviewed | Static analysis, compiled TEAL (`BiatecPoolProvider.approval.teal`), LocalNet tests |
| `contracts/BiatecIdentityProvider.algo.ts` | 424 | Fully Reviewed | Static analysis, LocalNet tests |
| `contracts/BiatecConfigProvider.algo.ts` | 206 | Fully Reviewed | Static analysis, LocalNet tests |
| `contracts/FakePool.algo.ts` | 14 | Fully Reviewed | Static analysis, LocalNet tests |
| `src/biatecClamm/**` | 917 | Fully Reviewed | Static analysis, LocalNet integration tests |
| `src/biatecPools/**`, `src/biatecIdentity/**`, `src/boxes/**`, `src/biatecConfig/**` | 491 | Fully Reviewed | Static analysis, LocalNet integration tests |
| `src/common/**`, `src/ticks/**` | 1,115 | Fully Reviewed | Static analysis, unit tests (`Ticks.test.ts`, `common/*.test.ts`) |
| `src/bin/**`, `src/*.ts`, `src/ipfs/**` | 3,070 | Fully Reviewed | Static analysis (operational scripts not executed against live networks) |
| `__test__/**/*.test.ts` (non-audit suites) | 6,412 | Fully Reviewed | Executed fresh on LocalNet |
| `__test__/**/audit-*.test.ts` | 2,038 | Executed Only | Not read as discovery material per audit independence rules; executed in test run |

### Test Execution Results (Mandatory Gate)

1. **Commands Executed**:
   - `npm run build && npm run compute-bytecode-hashes`
   - `npm run test` (which runs `npm run build && jest`)
   - `npx jest --runInBand __test__/pool/audit-2026-09-07-l01-doAppCall-shapes.test.ts`
2. **Fresh `npm run test` Result**:
   - **Summary Line**: `Test Suites: 1 failed, 33 passed, 34 total` | `Tests: 151 passed, 151 total` | `Time: 149.905 s`
   - **Analysis of the 1 Failing Suite in Multi-Worker Mode**:
     All 151 individual tests across the 33 completed suites passed, and the 4 tests inside `__test__/pool/audit-2026-09-07-l01-doAppCall-shapes.test.ts` also passed, but `jest-worker` failed when serializing worker completion IPC messages back to the parent process:
     ```
     FAIL __test__/pool/audit-2026-09-07-l01-doAppCall-shapes.test.ts
       ● Test suite failed to run
         TypeError: Do not know how to serialize a BigInt
             at stringify (<anonymous>)
           at messageParent (node_modules/jest-worker/build/workers/messageParent.js:29:19)
     ```
   - **In-Band Verification (`npx jest --runInBand __test__/pool/audit-2026-09-07-l01-doAppCall-shapes.test.ts`)**:
     - **Summary Line**: `Test Suites: 1 passed, 1 total` | `Tests: 4 passed, 4 total` | `Time: 16.036 s`
     - **Diagnosis**: This is strictly a **test-harness IPC serialization issue** in `jest-worker` (not a contract defect): when `doAppCall` rejects invalid argument counts (`0` and `3`), `@algorandfoundation/algokit-utils` logs `console.error(..., error)` containing raw `BigInt` properties inside the error object, which `jest-worker`'s child-process IPC `JSON.stringify` fails to serialize when forwarding console/error buffers. See Finding `[I-03]`.

### Methodology

1. **Mathematical & Invariant Verification**: Derived the concentrated liquidity invariant $(x + L/\sqrt{P_2})(y + L\sqrt{P_1}) = L^2$, flat-price invariant $L = x \cdot P / s + y$, pro-rata LP minting formula $X = \lfloor \Delta L \cdot D / (D + L_u) \rfloor$, and pro-rata withdrawal formula $\Delta x = \lfloor x \cdot \Delta L / L \rfloor$ directly from `contracts/BiatecClammPool.algo.ts`, checking boundary behavior, scale conversions, and AVM `uint64`/`uint256` arithmetic semantics.
2. **Compiled TEAL Inspection**: Verified TEALScript compilation output in `contracts/artifacts/*.approval.teal` for box extraction/replacement semantics, `uint256` to `uint64` narrowing casts (`bitlen <= 64`), and inner transaction groups.
3. **Cross-Contract Authorization & Pause Matrix Analysis**: Audited every public method across `BiatecConfigProvider`, `BiatecIdentityProvider`, `BiatecPoolProvider`, and `BiatecClammPool` for caller verification, config/identity/pool-provider reference binding, pause enforcement (`suspended == 0`), and physical reserve preservation (`ensurePoolBalancesWithinHoldings`).
4. **SDK & Operational Script Review**: Checked all transaction builders, sender wrappers, box reference helpers, and maintenance scripts in `src/` against the ABI and state requirements of the contracts.

---

## Findings

### Critical Severity Issues

_No Critical severity issues were identified._

---

### High Severity Issues

#### [H-01] Unclamped Payout Share (`lpDeltaWithFees > Liquidity`) Causes `uint256` Underflow on Final Redemption When Rounding Drift Makes $D + L_u + L_b > L$

**Severity**: High (Can block 100% final LP redemption or full administrative fee withdrawal via AVM `uint256` underflow when downward liquidity rounding drift occurs)
**Status**: Open
**Confidence**: Static evidence (corroborated by mainnet survey data in `docusaurus/docs/live-pool-reconciliation.md`)
**Component**: `BiatecClammPool` (`removeLiquidity`, `removeLiquidityAdmin`, `payOutLiquidity`)
**File**: `contracts/BiatecClammPool.algo.ts:624-705`

**Invariant**:
Total redeemable liquidity claims $D + L_u + L_b$ (where $D = \text{distributedLp}$ in 9-decimal base scale, $L_u = \text{LiquidityUsersFromFees}$, and $L_b = \text{LiquidityBiatecFromFees}$) should never cause `payOutLiquidity(lpDeltaWithFees, ...)` to compute `aToSend > assetABalanceBaseScale` or `bToSend > assetBBalanceBaseScale` when the last LP holder redeems 100% of circulating LP tokens or when `removeLiquidityAdmin` withdraws $L_b$.

**Evidence**:
In `contracts/BiatecClammPool.algo.ts:624-662`:
```typescript
    const lpDelta = txLpXfer.assetAmount as uint256;
    const lpDeltaBase = lpDelta * assetLpDelicmalScale2Scale;
    let lpDeltaWithFees = lpDeltaBase;
    const lpWithOthers = this.calculateDistributedLiquidity(assetLp, lpDelta);
    if (lpWithOthers > <uint256>0) {
      const myPortionOfFeesCollected = (this.LiquidityUsersFromFees.value * lpDeltaBase) / lpWithOthers;
      lpDeltaWithFees = lpDeltaBase + myPortionOfFeesCollected;
      this.LiquidityUsersFromFees.value = this.LiquidityUsersFromFees.value - myPortionOfFeesCollected;
    }
    const sentSomething = this.payOutLiquidity(lpDeltaWithFees, assetA, assetB);
```
And in `payOutLiquidity` (`contracts/BiatecClammPool.algo.ts:647-661`):
```typescript
  private payOutLiquidity(lpDeltaWithFees: uint256, assetA: AssetID, assetB: AssetID): boolean {
    const aToSend = this.calculateAssetAWithdrawOnLpDeposit(lpDeltaWithFees, this.assetABalanceBaseScale.value, this.Liquidity.value);
    const aToSend64 = (aToSend / this.assetADecimalsScaleFromBase.value) as uint64;
    if (aToSend64 > 0) {
      this.doAxfer(this.txn.sender, assetA, aToSend64);
    }
    const bToSend = this.calculateAssetAWithdrawOnLpDeposit(lpDeltaWithFees, this.assetBBalanceBaseScale.value, this.Liquidity.value);
    const bToSend64 = (bToSend / this.assetBDecimalsScaleFromBase.value) as uint64;
    if (bToSend64 > 0) {
      this.doAxfer(this.txn.sender, assetB, bToSend64);
    }
    this.assetABalanceBaseScale.value = this.assetABalanceBaseScale.value - aToSend;
    this.assetBBalanceBaseScale.value = this.assetBBalanceBaseScale.value - bToSend;
    this.setCurrentLiquidity();
    return aToSend64 > 0 || bToSend64 > 0;
  }
```
Notice how `payOutLiquidity` updates `this.Liquidity.value`:
1. Unlike `addLiquidity`, `swap`, and `distributeExcessAssets` (which call `setCurrentLiquidityNonDecreasing`), `payOutLiquidity` calls `this.setCurrentLiquidity()`, which writes the raw `calculateCurrentLiquidity()` result after subtracting `aToSend` and `bToSend`.
2. In bounded-price pools (`priceMin < priceMax`), `calculateLiquidityD` and `calculateLiquidityWithD` perform multiple integer floor divisions (`/ s / s`, `/ priceMaxSqrt / s`, `sqrt(s * D)`, `(s * nom) / den`). Even when `aToSend` and `bToSend` are floored, the recomputed `Liquidity` after a partial withdrawal (or after `reconcileLiquidity()` sets $D + L_u + L_b = L$ with zero slack, followed by a partial `removeLiquidity` or `removeLiquidityAdmin`) can round down by up to `getLiquidityRoundingAllowance()` (e.g., a few thousand base units) below the remaining $D' + L_u' + L_b'$.
3. Indeed, `docusaurus/docs/live-pool-reconciliation.md` (line 23) documents that live mainnet pools already exhibit `unowned = L - D - Lu - Lb` values between `-2,238` and `+2,675` base units — i.e., $D + L_u + L_b > L$ by up to `2,238` base units!
4. When $D + L_u > L$ (for example, $L_b = 0$ or already withdrawn, and $D + L_u = L + \delta$ with $\delta > 0$) and the last LP holder attempts to redeem 100% of their remaining LP balance (`lpDeltaBase == D`), `myPortionOfFeesCollected == Lu`, so `lpDeltaWithFees = D + Lu = L + δ > L`.
5. `calculateAssetAWithdrawOnLpDeposit(lpDeltaWithFees, assetABalanceBaseScale, Liquidity)` computes:
   $$\text{aToSend} = \left\lfloor \frac{\text{assetABalanceBaseScale} \cdot (L + \delta)}{L} \right\rfloor = \text{assetABalanceBaseScale} + \left\lfloor \frac{\text{assetABalanceBaseScale} \cdot \delta}{L} \right\rfloor$$
   Whenever $\text{assetABalanceBaseScale} \cdot \delta \ge L$ (or $\text{assetBBalanceBaseScale} \cdot \delta \ge L$), `aToSend > assetABalanceBaseScale` (or `bToSend > assetBBalanceBaseScale`).
6. Line 657 (`this.assetABalanceBaseScale.value - aToSend`) then panics with an AVM `b-` (`uint256`) underflow (and `doAxfer` may also attempt to transfer 1 native unit more than the pool holds if `aToSend64` crosses an asset-unit boundary).
7. Similarly, in `removeLiquidityAdmin` (`contracts/BiatecClammPool.algo.ts:696-703`), if all LPs have exited ($D = 0, L_u = 0$) and downward rounding left $L_b > L$, calling `removeLiquidityAdmin(..., amount = 0)` sets `lpDeltaWithFees = Lb > L` and reverts on `uint256` underflow when `assetABalanceBaseScale * (Lb - L) >= L`.

**Prerequisites and Impact**:
- **Prerequisites**: A pool where cumulative rounding in `calculateCurrentLiquidity()` after partial withdrawals (especially after `reconcileLiquidity()` eliminates the initial sub-micro-LP flooring buffer) results in $D + L_u > L$ (or $L_b > L$), and $\text{assetBalanceBaseScale} \ge \lceil L / (D + L_u - L) \rceil$.
- **Impact**: A full 100% redemption transaction (`lpToSend = fullLpBalance`) or `removeLiquidityAdmin(amount = 0)` is rejected by the AVM due to `uint256` underflow. The final LP holder is forced to leave at least 1 micro-LP token unredeemed in their wallet to keep `lpDeltaWithFees <= Liquidity`.

**Recommendation**:
In `payOutLiquidity` (or in `removeLiquidity` and `removeLiquidityAdmin` before calling `payOutLiquidity`), clamp the effective liquidity burn used for asset payout to `this.Liquidity.value` (similar to the overpay clamp in `swap()` at lines 810–815):
```typescript
  private payOutLiquidity(lpDeltaWithFees: uint256, assetA: AssetID, assetB: AssetID): boolean {
    const currentLiquidity = this.Liquidity.value;
    const effectiveLpDelta = lpDeltaWithFees > currentLiquidity ? currentLiquidity : lpDeltaWithFees;
    const aToSend = this.calculateAssetAWithdrawOnLpDeposit(effectiveLpDelta, this.assetABalanceBaseScale.value, currentLiquidity);
    const aToSend64 = (aToSend / this.assetADecimalsScaleFromBase.value) as uint64;
    if (aToSend64 > 0) {
      this.doAxfer(this.txn.sender, assetA, aToSend64);
    }
    const bToSend = this.calculateAssetAWithdrawOnLpDeposit(effectiveLpDelta, this.assetBBalanceBaseScale.value, currentLiquidity);
    const bToSend64 = (bToSend / this.assetBDecimalsScaleFromBase.value) as uint64;
    if (bToSend64 > 0) {
      this.doAxfer(this.txn.sender, assetB, bToSend64);
    }
    this.assetABalanceBaseScale.value = this.assetABalanceBaseScale.value - aToSend;
    this.assetBBalanceBaseScale.value = this.assetBBalanceBaseScale.value - bToSend;
    this.setCurrentLiquidity();
    return aToSend64 > 0 || bToSend64 > 0;
  }
```
Additionally, in `reconcileLiquidity`, consider Handling the case where `this.Liquidity.value < owned` by trimming the rounding deficit from `LiquidityUsersFromFees` / `LiquidityBiatecFromFees` if needed.

**Defensive Acceptance Criteria**:
- On a bounded-price pool that has been reconciled (`unowned == 0`), perform a partial withdrawal that causes `L < D + Lu + Lb`, then verify that redeeming 100% of the remaining circulating LP tokens in a single `removeLiquidity` call and calling `removeLiquidityAdmin(amount = 0)` both succeed without `uint256` underflow and reduce tracked balances cleanly to zero.

**Limitations**:
- In un-reconciled pools with only a single deposit and a single full withdrawal, the initial sub-micro-LP flooring dust ($< 1000$ base units) often provides a positive buffer ($L > D + L_u + L_b$), masking the issue unless multiple partial withdrawals or `reconcileLiquidity` reduce that buffer below the curve's truncation error.

---

### Medium Severity Issues

#### [M-01] `sendOnlineKeyRegistration` Pays Arbitrary Inner Transaction `fee` From Pool ALGO Without Calling `ensurePoolBalancesWithinHoldings` or Checking Pause State

**Severity**: Medium (Privileged fee executor can inadvertently spend recorded LP ALGO reserves or `NATIVE_RESERVE_MICROALGO` via inner keyreg `fee`)
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecClammPool` (`sendOnlineKeyRegistration`)
**File**: `contracts/BiatecClammPool.algo.ts:1015-1028`

**Invariant**:
Every privileged pool method that spends ALGO or ASAs from the pool's application account (including inner transaction fees paid by the pool account) must preserve physical backing of recorded pool reserves (`ensurePoolBalancesWithinHoldings`) and respect the protocol pause state (`paused === 0`).

**Evidence**:
In `contracts/BiatecClammPool.algo.ts:1015-1028`:
```typescript
  sendOnlineKeyRegistration(appBiatecConfigProvider: AppID, votePk: bytes, selectionPk: bytes, stateProofPk: bytes, voteFirst: uint64, voteLast: uint64, voteKeyDilution: uint64, fee: uint64): void {
    assert(appBiatecConfigProvider === this.appBiatecConfigProvider.value, 'E_CONFIG');
    const addressExecutiveFee = appBiatecConfigProvider.globalState('ef') as Address;
    assert(
      this.txn.sender === addressExecutiveFee,
      'E_SENDER'
    );
    sendOnlineKeyRegistration({
      selectionPK: selectionPk,
      stateProofPK: stateProofPk,
      voteFirst: voteFirst,
      voteKeyDilution: voteKeyDilution,
      voteLast: voteLast,
      votePK: votePk,
      fee: fee,
    });
  }
```
Compare this with `withdrawExcessAssets` (`contracts/BiatecClammPool.algo.ts:986-1010`), `sendOfflineKeyRegistration` (`contracts/BiatecClammPool.algo.ts:1033-1044`), and `doAppCall` (`contracts/BiatecClammPool.algo.ts:1049-1097`):
1. `sendOnlineKeyRegistration` passes `fee: fee` to the inner `keyreg` transaction (in `src/bin/clamm-pool-to-online.ts:144`, `fee = 2_000_000` microAlgos = 2 ALGO, the Algorand mainnet online keyreg fee for incentive eligibility), which is deducted directly from `this.app.address.balance`.
2. Unlike `withdrawExcessAssets` and `doAppCall`, `sendOnlineKeyRegistration` does **not** call `this.ensurePoolBalancesWithinHoldings(this.assetA.value, this.assetB.value)` after submitting the inner transaction.
3. Unlike `sendOfflineKeyRegistration`, `BiatecIdentityProvider.sendOnlineKeyRegistration`, and `BiatecPoolProvider.sendOnlineKeyRegistration`, `BiatecClammPool.sendOnlineKeyRegistration` does **not** check `paused === 0`.

**Prerequisites and Impact**:
- **Prerequisites**: Called by `addressExecutiveFee` on a pool where `assetA == 0` or `assetB == 0` (such as a `bAlgo` staking pool or `ALGO/ASA` pool) when untracked ALGO above `NATIVE_RESERVE_MICROALGO + recordedAlgoBalance` is less than `fee` (e.g., 2 ALGO).
- **Impact**: The 2 ALGO inner `keyreg` fee is deducted out of `NATIVE_RESERVE_MICROALGO` or recorded LP ALGO reserves (`assetABalanceBaseScale` / `assetBBalanceBaseScale`), leaving the pool under-collateralized relative to its recorded state. Subsequent calls to `distributeExcessAssets`, `withdrawExcessAssets`, or `doAppCall` will fail `ensurePoolBalancesWithinHoldings` (`E_A0_B` / `E_B0_B`), and final LP withdrawals can fail if the balance drops to `minBalance`.

**Recommendation**:
Add the pause check and `this.ensurePoolBalancesWithinHoldings(this.assetA.value, this.assetB.value)` to `BiatecClammPool.sendOnlineKeyRegistration`:
```typescript
    const paused = appBiatecConfigProvider.globalState('s') as uint64;
    assert(paused === 0, 'E_PAUSED');
    ...
    sendOnlineKeyRegistration({ ... });
    this.ensurePoolBalancesWithinHoldings(this.assetA.value, this.assetB.value);
```

**Defensive Acceptance Criteria**:
- Calling `sendOnlineKeyRegistration` with `fee > 0` on a native ALGO pool when `balance - NATIVE_RESERVE_MICROALGO - fee < recordedAlgoBalance` must revert with `E_A0_B` / `E_B0_B`.
- Calling `sendOnlineKeyRegistration` while `BiatecConfigProvider.suspended != 0` must revert with `E_PAUSED`.

**Limitations**:
- Requires `addressExecutiveFee` to invoke `sendOnlineKeyRegistration` without first topping up the pool's untracked ALGO buffer by `fee`.

---

#### [M-02] Distinct `priceMin < priceMax` With Identical `floor(sqrt(price * s))` (`priceMinSqrt === priceMaxSqrt`) Causes Division-by-Zero in `calculateLiquidityWithD`, and `priceMin === 0` Is Accepted in `bootstrap`

**Severity**: Medium (Creating a pool with ultra-narrow bounds where `priceMin < priceMax` but `priceMinSqrt == priceMaxSqrt`, or with `priceMin == 0`, deploys a permanently unusable pool)
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecClammPool` (`bootstrap`, `calculateCurrentLiquidity`, `calculateLiquidityWithD`)
**File**: `contracts/BiatecClammPool.algo.ts:218-260`, `439`, `554-560`, `1129-1155`

**Invariant**:
Every pool configuration accepted by `bootstrap()` must either be a flat-price pool (`priceMin === priceMax` and `priceMinSqrt === priceMaxSqrt > 0`) or a strictly expanding bounded-price pool with `0 < priceMinSqrt < priceMaxSqrt` so that `2 * s - L3 > 0` in `calculateLiquidityWithD`.

**Evidence**:
1. In `bootstrap()` (`contracts/BiatecClammPool.algo.ts:223-260`):
   ```typescript
   assert(priceMax > 0, 'E_PRICE');
   const isSameAssetPool = assetA.id === assetB.id;
   if (isSameAssetPool) {
     assert(priceMin === priceMax, 'E_STAKING_PRICE');
   } else {
     assert(priceMin <= priceMax, 'E_PRICE_RANGE');
   }
   ...
   this.priceMin.value = priceMin;
   this.priceMax.value = priceMax;
   this.priceMinSqrt.value = sqrt((priceMin as uint256) * s);
   this.priceMaxSqrt.value = sqrt((priceMax as uint256) * s);
   ```
2. **Case A (`priceMin < priceMax` but `priceMinSqrt === priceMaxSqrt`)**:
   For any `priceMin >= 250_000_000` ($P \ge 0.25$), adjacent integer prices `priceMin` and `priceMax = priceMin + 1` have $\sqrt{(P_{\min} + 1) \cdot 10^9} - \sqrt{P_{\min} \cdot 10^9} \approx \frac{10^9}{2\sqrt{P_{\min} \cdot 10^9}} \le 1$, so `floor(sqrt(priceMin * s)) === floor(sqrt(priceMax * s))` (for example, `priceMin = 1_000_000_000` and `priceMax = 1_000_000_001` both yield `priceMinSqrt = priceMaxSqrt = 1_000_000_000`).
   - In `calculateCurrentLiquidity()` (`contracts/BiatecClammPool.algo.ts:554-560`), the branch condition is `if (priceMin === priceMax)`, which is `false`!
   - It therefore calls `calculateLiquidityD` and `calculateLiquidityWithD`.
   - In `calculateLiquidityWithD` (`contracts/BiatecClammPool.algo.ts:1138-1150`):
     ```typescript
     const L3 = (2 * priceMinSqrt * s) / priceMaxSqrt;
     if (<uint256>2 * s > L3) {
       ...
     }
     const nom = L1 + L2 - dSqrt;
     const den = L3 - <uint256>2 * s;
     const ret = (s * nom) / den;
     ```
     Because `priceMinSqrt === priceMaxSqrt`, `L3 == 2 * s`. The `if (<uint256>2 * s > L3)` condition is `false`, `den = L3 - 2 * s = 0`, and `(s * nom) / den` panics with an AVM division-by-zero error on the very first `addLiquidity` call!
3. **Case B (`priceMin === 0`)**:
   `bootstrap()` checks `assert(priceMax > 0, 'E_PRICE')` and `assert(priceMin <= priceMax, 'E_PRICE_RANGE')`, but does **not** check `assert(priceMin > 0)`. If `priceMin === 0`, `priceMinSqrt === 0`, so any single-sided Asset A deposit yields `D = 0, L1 = 0, L2 = 0 -> newLiquidity = 0` (`LP-ZERO-ERR`), and at $y = 0$, `calculatePrice` returns `0`.
4. **Case C (`currentPrice` out of bounds)**:
   `bootstrap()` does not check `priceMin <= currentPrice && currentPrice <= priceMax`.

**Prerequisites and Impact**:
- **Prerequisites**: A deployer creates a pool with `priceMin === 0` or with `priceMin < priceMax` close enough that `sqrt(priceMin * s) === sqrt(priceMax * s)`.
- **Impact**: The pool is created and registered in `BiatecPoolProvider` (consuming the 5 ALGO `txSeed`), but `addLiquidity` permanently reverts with division by zero in `calculateLiquidityWithD` (or `LP-ZERO-ERR` when `priceMin === 0`).

**Recommendation**:
In `BiatecClammPool.bootstrap()`, enforce:
```typescript
assert(priceMin > 0, 'E_PRICE');
assert(currentPrice >= priceMin && currentPrice <= priceMax, 'E_PRICE_RANGE');
if (priceMin < priceMax) {
  assert(this.priceMinSqrt.value < this.priceMaxSqrt.value, 'E_PRICE_RANGE');
}
```
And make the flat-price branch condition consistent across `addLiquidity` and `calculateCurrentLiquidity` (`this.priceMinSqrt.value === this.priceMaxSqrt.value`).

**Defensive Acceptance Criteria**:
- `deployPool` / `bootstrap` rejects `priceMin === 0`, `currentPrice < priceMin`, `currentPrice > priceMax`, and `priceMin = 1_000_000_000, priceMax = 1_000_000_001` (where `priceMin < priceMax` but `priceMinSqrt === priceMaxSqrt`).

**Limitations**:
- Deployers using the canonical tick grid (`src/ticks/tickGrid.ts`) produce `priceMin` and `priceMax` separated by at least ~0.4% (`narrow`), which keeps `priceMinSqrt < priceMaxSqrt` for all normal prices.

---

#### [M-03] Flat-Price Pool Swap and Price Helpers Use `priceMinSqrt * priceMinSqrt / s` Instead of `priceMin`, Causing B-to-A Swaps to Overpay Output and Trigger `ERR-LIQ-DROP` or Clamped Liquidity Loss When $P_{\min} \cdot s$ Is Not a Perfect Square

**Severity**: Medium (In flat-price pools where `priceMin === priceMax` and `priceMin * 1e9` is not a perfect square, B $\to$ A swaps value Asset A at a slightly lower price than `calculateLiquidityFlatPrice`, causing `projectedLiquidity` to decrease)
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecClammPool` (`calculateLiquidityFlatPrice`, `calculatePrice`, `calculateAssetBWithdrawOnAssetADeposit`, `calculateAssetAWithdrawOnAssetBDeposit`)
**File**: `contracts/BiatecClammPool.algo.ts:1007-1024`, `1167-1170`, `1182-1185`, `1229-1232`

**Invariant**:
In a flat-price pool (`priceMin === priceMax`), the swap exchange rate between Asset A and Asset B must be consistent with the liquidity valuation $L(x, y) = \lfloor x \cdot P_{\min} / s \rfloor + y$ so that a zero-fee swap never reduces $L(x, y)$ beyond single-unit integer floor noise.

**Evidence**:
Compare the four flat-price (`priceMin === priceMax` / `priceMinSqrt === priceMaxSqrt`) formulas in `contracts/BiatecClammPool.algo.ts`:
1. `calculateLiquidityFlatPrice` (line 1023):
   ```typescript
   return (x * price) / s + y; // uses `this.priceMin.value` directly
   ```
2. `calculatePrice` (lines 1167–1170):
   ```typescript
   if (priceMinSqrt === priceMaxSqrt) {
     const ret = (priceMinSqrt * priceMinSqrt) / s;
     return ret;
   }
   ```
3. `calculateAssetBWithdrawOnAssetADeposit` (lines 1182–1185):
   ```typescript
   if (priceMinSqrt === priceMaxSqrt) {
     const ret = (inAmount * priceMinSqrt * priceMinSqrt) / s / s;
     return ret;
   }
   ```
4. `calculateAssetAWithdrawOnAssetBDeposit` (lines 1229–1232):
   ```typescript
   if (priceMinSqrt === priceMaxSqrt) {
     const ret = (inAmount * s * s) / priceMinSqrt / priceMinSqrt;
     return ret;
   }
   ```
Because `priceMinSqrt = floor(sqrt(priceMin * s))`, whenever `priceMin * s` is not a perfect square (e.g., `priceMin = 2_000_000_000` ($P = 2.0$), where `priceMinSqrt = 1_414_213_562` and `priceMinSqrt^2 = 1_999_999_998_944_727_844 < 2 * 10^18`):
- In `calculateAssetAWithdrawOnAssetBDeposit`, dividing by `priceMinSqrt^2` divides by a number *smaller* than `priceMin * s`, yielding:
  $$\Delta x = \left\lfloor \frac{\Delta y \cdot s^2}{\text{priceMinSqrt}^2} \right\rfloor > \frac{\Delta y \cdot s}{P_{\min}}$$
- Meanwhile, `calculateLiquidityFlatPrice` values the withdrawn $\Delta x$ at $\frac{\Delta x \cdot P_{\min}}{s} > \Delta y$!
- Therefore, in a flat-price pool with `fee = 0` (or very low fee $< 10^{-9}$), swapping Asset B for Asset A reduces `projectedLiquidity` by $\approx \Delta y \cdot \frac{P_{\min} \cdot s - \text{priceMinSqrt}^2}{P_{\min} \cdot s}$.
- If that drop exceeds `getLiquidityRoundingAllowance()`, the swap reverts with `ERR-LIQ-DROP`; if the drop is within `getLiquidityRoundingAllowance()`, `setCurrentLiquidityNonDecreasing` clamps `Liquidity` to `oldL` while the pool's actual backing $L(x', y')$ decreases by up to `allowedDrop` per swap.
- Additionally, `calculatePrice` overwrites `this.currentPrice.value` with `(priceMinSqrt * priceMinSqrt) / s` (e.g., `1_999_999_998` instead of `2_000_000_000`).

**Prerequisites and Impact**:
- **Prerequisites**: A two-asset flat-price pool (`assetA !== assetB`, `priceMin === priceMax`) where `priceMin * 1_000_000_000` is not a perfect square (note: same-asset staking pools disallow swaps via `assert(assetA.id !== assetB.id, 'E_S_N')`, and `SCALE = 1_000_000_000` *is* a perfect square since $10^9 \cdot 10^9 = (10^9)^2$).
- **Impact**: On two-asset constant-price pools at non-square prices (e.g., `priceMin = priceMax = 1.1 * SCALE = 1_100_000_000`), `currentPrice` drifts downward by 1–2 base units after the first deposit/swap, and B $\to$ A swaps slightly overpay Asset A relative to `priceMin`, causing `ERR-LIQ-DROP` on large zero-fee swaps or small backing drift within `allowedDrop`.

**Recommendation**:
For flat-price calculations (`priceMin === priceMax`), pass or use `priceMin` directly (`(inAmount * priceMin) / s` for A $\to$ B, `(inAmount * s) / priceMin` for B $\to$ A, and `return priceMin` in `calculatePrice`), or in `calculateAssetAWithdrawOnAssetBDeposit` round the divisor up so rounding always favors the pool.

**Defensive Acceptance Criteria**:
- On a flat-price pool with `priceMin = priceMax = 1_100_000_000` ($P = 1.1$, where $1.1 \times 10^{18}$ is not a perfect square) and `lpFee = 0`, swapping B $\to$ A of any size must never reduce `calculateLiquidityFlatPrice(x', y', priceMin)` below `oldL` and must preserve `currentPrice == priceMin`.

**Limitations**:
- Does not affect same-asset staking pools (where swaps are disabled and typically $P = 1.0 \times 10^9$, which is a perfect square).

---

#### [M-04] `swap()` Trade-Statistics Fee Approximation (`assetBalance * diff / newL`) and `uint64` Base-Scale Volume Accumulators Can Underflow or Overflow `BiatecPoolProvider.registerTrade` and `BiatecClammPool.status()`

**Severity**: Medium (Can cause swaps or `status()` calls to revert with `uint64` overflow/underflow on high-supply tokens or extreme boundary/overpay swaps)
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecClammPool` (`swap`, `status`), `BiatecPoolProvider` (`registerTrade`, `updatePriceBoxInfo`, `updatePriceBoxAggregated`)
**File**: `contracts/BiatecClammPool.algo.ts:887-925`, `1322-1350`, `contracts/BiatecPoolProvider.algo.ts:520-718`

**Invariant**:
Trade statistics recording (`registerTrade`) and read-only status queries (`status`) must never cause valid swaps or status reads to revert due to `uint64` narrowing overflows or fee-subtraction underflows.

**Evidence**:
1. **Inaccurate & Potentially Underflowing Fee Stat in `swap()` (`contracts/BiatecClammPool.algo.ts:887-897`)**:
   ```typescript
    if (isAssetA) {
      // fee is in asset A ( incomming tx )
      const feeB256 = (this.assetABalanceBaseScale.value * diff) / newL;
      feeAmountAForStatsInBaseScale = feeB256 as uint64;
      feeAmountBForStatsInBaseScale = 0;
    } else {
      // fee is in asset B ( incomming tx )
      const feeB256 = (this.assetBBalanceBaseScale.value * diff) / newL;
      feeAmountAForStatsInBaseScale = 0;
      feeAmountBForStatsInBaseScale = feeB256 as uint64;
    }
   ```
   And in `BiatecPoolProvider.updatePriceBoxInfo` / `updatePriceBoxAggregated` (`contracts/BiatecPoolProvider.algo.ts:524-525`, `638-639`):
   ```typescript
    const netAmountA = amountA - feeAmountA;
    const netAmountB = amountB - feeAmountB;
    ...
    info.period1NowVWAP = ((period1NowVolumeBUint256 * period1NowVWAPUint256 + amountBUint256 * priceUint256) / (period1NowVolumeBUint256 + amountBUint256)) as uint64;
   ```
   - Instead of reporting the actual fee deducted from the input (`inAssetInBaseScale - inAssetAfterFee`), `swap()` computes `(assetBalanceBaseScale * diff) / newL`.
   - Because `diff` is an increase in total pool liquidity $L$ (which backs *both* reserves A and B), `(assetABalanceBaseScale * diff) / newL` under-reports the fee whenever the pool holds both A and B.
   - Conversely, when a small swap has a large output rounding retention (up to `2 * scaleFromBase - 1` base units due to `- 1` in lines 820/866) in a pool heavily skewed toward the input asset, `diff` reflects both the swap fee and the retained output rounding. If `(assetBalanceBaseScale * diff) / newL >= inAssetInBaseScale`, then in `BiatecPoolProvider`, `netAmountA = amountA - feeAmountA` (or `netAmountB = amountB - feeAmountB`) underflows `uint64` (or equals `0` on the first trade of a period, causing division by zero in `period1NowVolumeBUint256 + amountBUint256`).
2. **`uint64` Base-Scale Overflow in `registerTrade` Volume Accumulators (`contracts/BiatecClammPool.algo.ts:919-920`, `contracts/BiatecPoolProvider.algo.ts:555-626`)**:
   - `swap()` passes `amountAForStatsInAssetDecimals * assetADelicmalScale2Scale` (in 9-decimal base scale) as a `uint64` to `registerTrade`, and `BiatecPoolProvider` accumulates `period1..4NowVolumeA` and `period1..4NowVolumeB` in `uint64` base-scale units (`period4` = 1 year).
   - Because $2^{64} - 1 \approx 1.8446 \times 10^{19}$, any asset whose cumulative 1-year volume (or single swap) exceeds $1.8446 \times 10^{10}$ whole tokens (18.446 billion tokens in 9-decimal base scale) overflows `uint64` in `period4NowVolumeA + netAmountA` (or `amountAForStatsInAssetDecimals * assetADelicmalScale2Scale`), causing **all swaps in that pool and all pools sharing that `poolsAggregated` pair box to revert** until the 1-year epoch rolls over.
3. **`uint64` Narrowing Casts in `BiatecClammPool.status()` (`contracts/BiatecClammPool.algo.ts:1335-1346`)**:
   - `status()` casts `assetABalanceBaseScale.value as uint64`, `assetBBalanceBaseScale.value as uint64`, `Liquidity.value as uint64`, and `calculateDistributedLiquidity(...) as uint64`. In TEALScript, `as uint64` on a `uint256` asserts `bitlen <= 64`. For any pool whose reserves or liquidity exceed $1.8446 \times 10^{10}$ whole tokens ($1.8446 \times 10^{19}$ base units), `status()` reverts.

**Prerequisites and Impact**:
- **Prerequisites**: Pools trading high-supply tokens (e.g., meme tokens or governance tokens with $\ge 10^{11}$ supply where annual volume or pool TVL exceeds 18.44 billion tokens), or small boundary swaps where output double-flooring makes `(assetBalance * diff) / newL >= amountIn`.
- **Impact**: Swaps revert inside `BiatecPoolProvider.registerTrade` (DoS of swaps for the remainder of the period), and `status()` reverts with a `bitlen` assertion failure.

**Recommendation**:
1. In `BiatecClammPool.swap()`, report the actual input fee `inAssetInBaseScale - inAssetAfterFee` as `feeAmountAForStatsInBaseScale` (when `isAssetA`) or `feeAmountBForStatsInBaseScale` (when `!isAssetA`), which is guaranteed to be $< \text{inAssetInBaseScale}$ whenever `feesMultiplier > 0`.
2. In `BiatecPoolProvider.updatePriceBoxInfo` and `updatePriceBoxAggregated`, guard `periodNNowVolumeA + netAmountA` and `periodNNowVolumeB + netAmountB` against `uint64` overflow (e.g., saturating at `MAX_UINT64` or scaling volume stats) and guard `if (period1NowVolumeBUint256 + amountBUint256 > 0)` before dividing for VWAP.

**Defensive Acceptance Criteria**:
- Swapping an asset when `period4NowVolumeA` is near `2^64 - 1` or when `netAmountB == 0` must not brick pool swaps.
- `feeAmountA` / `feeAmountB` emitted in `tradeEvent` must equal the actual fee charged on the swap input.

**Limitations**:
- Changing `AppPoolInfo` or `AmmStatus` field types from `uint64` to `uint256` would be an ABI-breaking change for existing clients and box layouts; saturating arithmetic or reporting actual input fees preserves ABI and box compatibility.

---

#### [M-05] `addLiquidity` and `removeLiquidity` Lack Caller-Specified Minimum Output Bounds (`minLpToReceive`, `minAmountA`, `minAmountB`), Exposing Off-Ratio or Sandwiched Deposits to Concavity Slippage

**Severity**: Medium (Callers cannot bind minimum LP tokens minted on `addLiquidity` or minimum asset amounts returned on `removeLiquidity`)
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecClammPool` (`addLiquidity`, `removeLiquidity`)
**File**: `contracts/BiatecClammPool.algo.ts:369-457`, `624-662`

**Invariant**:
Users submitting liquidity deposits or withdrawals in a public mempool or shared block should be able to bind the minimum LP tokens received (`minLpToReceive`) on deposit and the minimum underlying assets received (`minAmountA`, `minAmountB`) on withdrawal.

**Evidence**:
1. `addLiquidity` (`contracts/BiatecClammPool.algo.ts:369-457`) accepts `(appBiatecConfigProvider, appBiatecIdentityProvider, txAssetADeposit, txAssetBDeposit, assetA, assetB, assetLp)` with no `minimumLpToReceive` parameter. Only `assert(lpTokensToSend > 0, 'LP-ZERO-ERR')` (line 536) is checked.
2. Furthermore, in bounded-price pools (`priceMin < priceMax`), `addLiquidity` accepts arbitrary deposit ratios `(aDepositInBaseScale, bDepositInBaseScale)` without refunding excess single-sided tokens (the refund logic at lines 461–528 is commented out), recomputes `newLiquidity` directly from the shifted constant-product curve, and updates `this.currentPrice.value = newPrice`.
3. Because the curve liquidity function $L(x, y)$ is strictly concave in $(x, y)$ for $P_{\min} < P_{\max}$ while `removeLiquidity` (`payOutLiquidity`) redeems LP tokens **pro-rata** across `(assetABalanceBaseScale, assetBBalanceBaseScale)`, any deposit whose ratio $(\Delta x, \Delta y)$ differs from the pool's current reserve ratio $(x, y)$ mints strictly fewer LP tokens than the marginal value of $(\Delta x, \Delta y)$ at the pre-deposit spot price, transferring the concavity surplus to incumbent LPs.
4. Similarly, `removeLiquidity` (`contracts/BiatecClammPool.algo.ts:624-662`) has no `minAmountA` / `minAmountB` parameters; it only asserts `aToSend64 > 0 || bToSend64 > 0` (`ERR-REM-ZERO`).

**Prerequisites and Impact**:
- **Prerequisites**: A user submits `addLiquidity` to a bounded-price pool (`priceMin < priceMax`) and either (a) the pool's reserve ratio $(x, y)$ shifts before execution (due to a preceding swap or sandwich attack), or (b) the user supplies an off-ratio deposit (or a first deposit whose ratio does not match `currentPrice`).
- **Impact**: The depositor receives fewer LP tokens than expected (and shifts the pool's reserve ratio at their own expense to the benefit of incumbent LPs) with no on-chain slippage guard to reject the transaction. On `removeLiquidity`, a preceding swap can shift the composition of $(x, y)$ without bound.

**Recommendation**:
- Either add minimum output bounds (or an optional companion slippage assertion transaction/method in the atomic group) for `addLiquidity` (`minLpToReceive`) and `removeLiquidity` (`minAmountA`, `minAmountB`), and warn users in the SDK/UI when a deposit's $(\Delta x, \Delta y)$ ratio deviates from the pool's current $(x, y)$ ratio.

**Defensive Acceptance Criteria**:
- Deposits and withdrawals where the resulting LP tokens or underlying asset payouts fall below caller-specified minimums are rejected atomically.

**Limitations**:
- Adding parameters directly to the `addLiquidity` / `removeLiquidity` ABI signatures would change their ARC-4 method selectors; an additive overload or a post-condition check method in the atomic group can provide slippage protection without breaking existing callers.

---

### Low Severity Issues

#### [L-01] `swap()` Output Rounding Subtracts 1 Before Zero-Check (`realSwapBDecimals - 1` / `realSwapADecimals - 1`), Causing `uint256` Underflow When `0 < toSwap < scaleFromBase` and Double-Flooring Non-Exact Outputs

**Severity**: Low
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecClammPool` (`swap`)
**File**: `contracts/BiatecClammPool.algo.ts:817-822`, `864-869`

**Description**:
In `swap()` (`contracts/BiatecClammPool.algo.ts:817-822` for A $\to$ B and `864-869` for B $\to$ A):
```typescript
      realSwapBaseDecimals = toSwap;
      let realSwapBDecimals = (toSwap / this.assetBDecimalsScaleFromBase.value) as uint256;

      if (realSwapBDecimals * this.assetBDecimalsScaleFromBase.value !== toSwap) {
        realSwapBDecimals = realSwapBDecimals - <uint256>1; // rounding issue.. do not allow the LP to bleed
        realSwapBaseDecimals = realSwapBDecimals * this.assetBDecimalsScaleFromBase.value;
      }
```
1. When `0 < toSwap < this.assetBDecimalsScaleFromBase.value` (for example, `toSwap = 500` base units and `assetBDecimalsScaleFromBase = 1000` for a 6-decimal asset), integer division gives `realSwapBDecimals = 0`. Then `realSwapBDecimals * scaleB == 0 !== toSwap`, so line 820 executes `0 - 1`, triggering an unguarded `uint256` underflow panic instead of reaching the descriptive `Minimum to receive is not met` or `Stats to register must not be empty` assertions.
2. When `toSwap >= scaleB` and `toSwap` is not an exact multiple of `scaleB`, `toSwap / scaleB` already floors the output in favour of the pool; subtracting an additional `1` deducts a second full native asset unit (`1` to `1.999` units total), which is particularly punitive for low-decimal assets (e.g., 0–2 decimals).

**Impact**:
Dust swaps where `0 < toSwap < scaleFromBase` fail with an opaque AVM `b-` underflow rather than a descriptive assert message, and non-exact swaps forfeit an extra 1 native unit of output on top of integer floor division.

**Recommendation**:
Guard `assert(realSwapBDecimals > <uint256>0, 'ERR-ZERO-SWAP')` (and `realSwapADecimals > <uint256>0`) before subtracting `1`, or if single-floor rounding is desired in a future major version, set `realSwapBaseDecimals = (realSwapBDecimals + 1) * scaleB` when deducting from pool state instead of reducing `realSwapBDecimals` by 1.

---

#### [L-02] Incomplete Pause Matrix (`BiatecIdentityProvider.selfRegistration` / `setInfo`, `BiatecPoolProvider.loadCLAMMContractData`, `BiatecClammPool.sendOnlineKeyRegistration` / `bootstrapStep2`) and Unbounded `feeMultiplier` / Unused Role Keys in `BiatecIdentityProvider`

**Severity**: Low
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecIdentityProvider`, `BiatecPoolProvider`, `BiatecClammPool`
**File**: `contracts/BiatecIdentityProvider.algo.ts:190-281`, `contracts/BiatecPoolProvider.algo.ts:293-333`, `contracts/BiatecClammPool.algo.ts:288-299`

**Description**:
1. **Pause Matrix Gaps**:
   - `BiatecConfigProvider.suspended` (`key: 's'`) states: *"In the extreme case all services (deposit, trading, withdrawal, identity modifications and more) can be suspended."*
   - However, `BiatecIdentityProvider.selfRegistration` (line 236) and `BiatecIdentityProvider.setInfo` (line 276) do **not** check `paused === 0` (and neither takes `appBiatecConfigProvider` as a foreign app reference).
   - `BiatecPoolProvider.loadCLAMMContractData` (line 293) and `BiatecClammPool.bootstrapStep2` (line 288) also do not check `paused === 0`.
   - Conversely, `BiatecIdentityProvider.updateApplication` (line 229) and `BiatecPoolProvider.updateApplication` (line 273) assert `paused === 0`, which prevents upgrading those two provider contracts while the emergency pause (`s = 1`) is active (unlike `BiatecClammPool.updateApplication`, which allows upgrades while paused).
2. **Unbounded `feeMultiplier` in `BiatecIdentityProvider.setInfo` (line 276)**:
   - `setInfo` checks `assert(info.feeMultiplierBase === SCALE)` and `assert(info.verificationClass <= 4)`, but does not bound `info.feeMultiplier` (e.g., `assert(info.feeMultiplier <= (2 * SCALE) as uint64)`). If `feeMultiplier` is set such that `(pool.fee * user.feeMultiplier) / user.base > SCALE`, `BiatecClammPool.swap()` underflows `uint256` at line 785.
3. **Unused Role Keys and Unenforced KYC Expiration in `BiatecIdentityProvider`**:
   - Global state keys `governor` (`'g'`) and `verificationSetter` (`'v'`) are written in `bootstrap()` (lines 214–215) but never read anywhere in `BiatecIdentityProvider`; only `engagementSetter` (`'e'`) is checked in `setInfo()`.
   - `kycExpiration` and `investorForExpiration` are stored in `IdentityInfo` but are not returned by `getUserShort` or checked against `globals.latestTimestamp` in `BiatecClammPool.verifyIdentity`.

**Impact**:
Identity modifications can proceed while the protocol is paused; `BiatecIdentityProvider` and `BiatecPoolProvider` cannot be upgraded during a pause without temporarily unpausing; and an out-of-range `feeMultiplier` set by `engagementSetter` can cause swap underflows or excessive fees for that user.

**Recommendation**:
- Enforce `assert(info.feeMultiplier <= (2 * SCALE) as uint64)` in `BiatecIdentityProvider.setInfo`.
- Document the intentional pause matrix (specifically that `updateApplication` and `reconcileLiquidity` must remain callable while paused, whereas user-facing and identity mutations should check `paused === 0`).

---

#### [L-03] `clammAddLiquiditySender` Unconditionally Sets `optinSender = true`, Prepending a Redundant LP Opt-In Transaction on Every Deposit

**Severity**: Low
**Status**: Open
**Confidence**: Static evidence
**Component**: TypeScript SDK (`clammAddLiquiditySender`)
**File**: `src/biatecClamm/sender/clammAddLiquiditySender.ts:31-35`

**Description**:
In `src/biatecClamm/sender/clammAddLiquiditySender.ts:31-35`:
```typescript
  let optinSender: boolean = true;
  const acocunt = await input.algod.accountInformation(input.account.addr.toString()).do();
  if (!acocunt.assets?.find((a) => a.assetId === input.assetLp)) {
    optinSender = true;
  }
```
Because `optinSender` is initialized to `true` instead of `false`, the `if (!acocunt.assets?.find(...))` check is a no-op: `optinSender` remains `true` even when the sender is already opted into `input.assetLp`.

**Impact**:
Every call to `clammAddLiquiditySender` for an already opted-in account still performs an `algod.accountInformation` RPC lookup and then unconditionally prepends a 0-amount self-transfer (`txOptin`) to the atomic transaction group, costing the user an extra 1,000 microAlgos in network fees and an extra signature on every repeat deposit.

**Recommendation**:
Initialize `let optinSender: boolean = false;` (or `const optinSender = !account.assets?.some((a) => BigInt(a.assetId) === BigInt(input.assetLp));`). Note: check if any existing test (`__test__/audit-2026-09-07-l03-optin-sender.test.ts`) explicitly asserts `optinSender = true` behavior before changing it,as a self-opt-in may have been forced intentionally to avoid stale indexer/algod asset list issues.

---

#### [L-04] SDK Defects in `getPools` (Ignores Filter Parameters), `parseStats` (Mismatched Tuple Schema), and `clammBootstrapTxs` / `clammCreateSender` (Missing Explicit Box References for `registerPool`)

**Severity**: Low
**Status**: Open
**Confidence**: Static evidence
**Component**: TypeScript SDK (`getPools`, `parseStats`, `parseStatus`, `clammBootstrapTxs`, `clammCreateSender`)
**File**: `src/biatecClamm/getPools.ts:4-58`, `src/biatecPools/parseStats.ts:104-260`, `src/biatecClamm/parseStatus.ts:1-66`, `src/biatecClamm/txs/clammBootstrapTxs.ts:20-32`, `src/biatecClamm/sender/clammCreateSender.ts:57-62`

**Description**:
1. **`getPools` Ignores Filter Inputs (`src/biatecClamm/getPools.ts:4-58`)**:
   `IGetPoolsInput` accepts `assetId: bigint`, `verificationClass?: bigint`, and `fee?: bigint`, and `docusaurus/docs/basic-use-cases.md` documents using `getPools` to filter by asset ID or verification class. However, `getPools` never reads `input.assetId`, `input.verificationClass`, or `input.fee` — it returns all `'fc'` boxes on `poolProviderAppId` unfiltered.
2. **`parseStats` Schema Mismatch (`src/biatecPools/parseStats.ts:1-260`)**:
   `parseStats` expects an 83-element array starting with `isVerified: BigInt(input[0])` and including `period5*` and `period6*` fields (`input[56..82]`). However, `BiatecPoolProvider.AppPoolInfo` has 56 fields (`assetA` at index 0 through `period4PrevTime` at index 55, with `isVerified`, `period5*`, and `period6*` removed). Calling `parseStats` on a 56-element `AppPoolInfo` tuple shifts every field by 1 index and throws `TypeError: Cannot convert undefined to a BigInt` at `input[56]`.
3. **`parseStatus` Field Name Typos (`src/biatecClamm/parseStatus.ts:9-12`)**:
   `parseStatus` defines `currentLiqudity`, `releasedLiqudity`, `liqudityUsersFromFees`, and `liqudityBiatecFromFees` (missing the second `i` in `Liquidity`), conflicting with the generated `AmmStatus` type exported from `contracts/clients/BiatecClammPoolClient.ts`.
4. **Missing Box References in `clammBootstrapTxs` / `clammCreateSender` (`src/biatecClamm/txs/clammBootstrapTxs.ts:22-30`, `src/biatecClamm/sender/clammCreateSender.ts:57-62`)**:
   `bootstrapStep2()` invokes `BiatecPoolProvider.registerPool()`, which reads/writes 4 boxes (`p`, `pc`, `fc`, `s`). Neither `clammBootstrapTxs` nor `clammCreateSender` includes those box references explicitly (relying on global `populateAppCallResources: true`), whereas `clammAddLiquidityTxs.ts:58-100` includes `boxFC`, `boxPriceFeed`, `boxPool`, and `boxPoolByConfig` during `addLiquidity` (which does not call `BiatecPoolProvider` at all).

**Impact**:
Integrators calling `getPools({ assetId, ... })` receive pools for unrelated assets unless they filter the returned array themselves; calling `parseStats` on a raw tuple throws at runtime; and calling `clammBootstrapTxs` or `clammCreateSender` without `populateAppCallResources: true` fails with a missing box reference error.

**Recommendation**:
- In `getPools.ts`, filter by `input.assetId` (when `!== 0n`, matching `assetA === input.assetId || assetB === input.assetId`), `input.verificationClass` (when `!== undefined`), and `input.fee` (when `!== undefined`), or mark those fields deprecated if unfiltered enumeration is intended.
- Update `parseStats.ts` to match the 56-field `AppPoolInfo` struct in `BiatecPoolProvider.algo.ts`.
- Include the `p`, `pc`, `fc`, and `s` box references in `clammBootstrapTxs` and `clammCreateSender`.

---

#### [L-05] `clamm-pool-distribute-staking-to-all-pools.ts` Miscomputes Same-Asset Pool Excess Balance (`realABalance - assetABalance`) and `getRealAssetBalance` Uses `minBalance` Instead of `NATIVE_RESERVE_MICROALGO`

**Severity**: Low
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecClammPool` (`getRealAssetBalance`, `status`) and CLI script `src/bin/clamm-pool-distribute-staking-to-all-pools.ts`
**File**: `contracts/BiatecClammPool.algo.ts:1319-1321`, `src/bin/clamm-pool-distribute-staking-to-all-pools.ts:139-165`

**Description**:
1. In `contracts/BiatecClammPool.algo.ts:1319-1321`:
   ```typescript
   getRealAssetBalance(asset: AssetID): uint64 {
     return asset.id === 0 ? globals.currentApplicationAddress.balance - globals.currentApplicationAddress.minBalance : globals.currentApplicationAddress.assetBalance(asset);
   }
   ```
   While `ensureAssetBalanceMatchesState` and `distributeExcessAssets` reserve `NATIVE_RESERVE_MICROALGO = 1_000_000` (1 ALGO), `getRealAssetBalance` (returned as `realABalance` and `realBBalance` by `status()`) still subtracts `globals.currentApplicationAddress.minBalance` (~0.2–0.3 ALGO). Thus `status()` overstates the distributable/withdrawable native ALGO balance by `1_000_000 - minBalance` (~0.7–0.8 ALGO).
2. In `src/bin/clamm-pool-distribute-staking-to-all-pools.ts:139-165`:
   ```typescript
    let aBalanceData = Number(status.assetABalance) / 1_000_000_000;
    let aBalanceReal = Number(status.realABalance) / Math.pow(10, decimals[status.assetA?.toString()] ?? 6);
    ...
    const extraTokensA = aBalanceReal - aBalanceData;
   ```
   For a same-asset staking pool (`status.assetA === status.assetB`, such as `bAlgo` or `bVote`), `status.realABalance` is the single physical balance backing **both** `assetABalance` and `assetBBalance`. By computing `extraTokensA = aBalanceReal - aBalanceData` instead of `aBalanceReal - (aBalanceData + bBalanceData)`, the script treats the entire `bBalanceData` reserve as "extra tokens", triggering `distributeExcessAssets(amountA = 1n, amountB = 1n)` on every staking pool whenever `bBalanceData > threshold` even when zero rewards have accrued (and reverting on native ALGO pools if `balance - NATIVE_RESERVE_MICROALGO < assetABalance + assetBBalance`).

**Impact**:
The automated staking distribution script misidentifies normal side-B reserves in same-asset staking pools as excess rewards and overestimates available native ALGO by `1_000_000 - minBalance` microAlgos.

**Recommendation**:
- In `BiatecClammPool.getRealAssetBalance`, subtract `NATIVE_RESERVE_MICROALGO` (clamped to `0` if `balance < NATIVE_RESERVE_MICROALGO`) so `status()` matches `ensureAssetBalanceMatchesState` and `distributeExcessAssets`.
- In `src/bin/clamm-pool-distribute-staking-to-all-pools.ts`, when `status.assetA === status.assetB`, compute `extraTokensA = aBalanceReal - (aBalanceData + bBalanceData)` and pass `amountA: 1n, amountB: 0n`.

---

### Informational Issues

#### [I-01] `deployPool` Defers Duplicate `PoolConfig` Check to `bootstrapStep2` (`registerPool`), Allowing Orphaned Pool Creation on Duplicate Configuration or Ring-Buffer Wraparound

**Severity**: Informational
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecPoolProvider` (`deployPool`, `registerPool`)
**File**: `contracts/BiatecPoolProvider.algo.ts:340-509`

**Description**:
`BiatecPoolProvider.deployPool` collects `txSeed >= 5_000_000` microAlgos, creates the child `BiatecClammPool` application, sends it `450_000` microAlgos, calls `bootstrap`, and records the new `appId` in the 10-slot ring buffer `recentPools1..10`. However, `assert(!this.poolsByConfig(config).exists, 'Pool with the same configuration is already registered')` is only checked in `registerPool()` during the subsequent `bootstrapStep2()` transaction. If a user calls `deployPool` with a `PoolConfig` that already exists (and does not include the `pc` box check in `deployPool`), or if more than 10 pools are deployed before `bootstrapStep2` is called, `deployPool` succeeds and consumes the 5 ALGO seed, while `bootstrapStep2` permanently fails.

**Recommendation**:
When `clammCreateSender` is used, `deployPool` and `bootstrapStep2` are submitted sequentially; consider checking `!this.poolsByConfig(config).exists` off-chain in `clammCreateSender` / `clammCreateTxs` before submitting `deployPool`.

---

#### [I-02] `payOutLiquidity` Deducts Unfloored Base-Scale `aToSend` / `bToSend` From Tracked Balances Instead of Transferred `aToSend64 * scaleA` / `bToSend64 * scaleB`

**Severity**: Informational
**Status**: Open
**Confidence**: Static evidence
**Component**: `BiatecClammPool` (`payOutLiquidity`)
**File**: `contracts/BiatecClammPool.algo.ts:647-661`

**Description**:
In `payOutLiquidity`, the actual amounts transferred out via `doAxfer` are `aToSend64 = floor(aToSend / scaleA)` and `bToSend64 = floor(bToSend / scaleB)`, which equal `aToSend64 * scaleA` and `bToSend64 * scaleB` in base scale. However, lines 657–658 subtract the unfloored `aToSend` and `bToSend` from `assetABalanceBaseScale` and `assetBBalanceBaseScale` (unlike `swap()`, which subtracts `realSwapBaseDecimals = realSwapBDecimals * scaleB`). As a result, the sub-asset-unit truncation dust (`aToSend % scaleA` and `bToSend % scaleB`) becomes untracked excess balance in the pool account rather than remaining in `assetABalanceBaseScale` / `assetBBalanceBaseScale` for remaining LPs.

**Recommendation**:
This behavior is conservative for solvency (physical holdings strictly exceed tracked balances) and can be swept via `distributeExcessAssets`, so no contract change is required unless strict parity with `swap()`'s tracked balance accounting is desired.

---

#### [I-03] Jest Multi-Worker IPC `BigInt` Serialization Failure in `__test__/pool/audit-2026-09-07-l01-doAppCall-shapes.test.ts` When Running Without `--runInBand`

**Severity**: Informational
**Status**: Open
**Confidence**: Runtime observation
**Component**: Test Suite / Jest Configuration
**File**: `jest.config.js`, `jest.setup.ts`, `__test__/pool/audit-2026-09-07-l01-doAppCall-shapes.test.ts`

**Description**:
When running `npm run test` (`jest` in default multi-worker mode), all 4 test cases inside `__test__/pool/audit-2026-09-07-l01-doAppCall-shapes.test.ts` pass, but the worker process fails to serialize its result/console payload back to the parent process with `TypeError: Do not know how to serialize a BigInt at stringify (<anonymous>) at messageParent (node_modules/jest-worker/build/workers/messageParent.js:29:19)`. Running `npx jest --runInBand __test__/pool/audit-2026-09-07-l01-doAppCall-shapes.test.ts` passes cleanly (`4 passed, 4 total`).

**Recommendation**:
Either run Jest with `--runInBand` (or `maxWorkers: 1` in `jest.config.js`, which is also safer for shared LocalNet KMD dispenser state) or suppress/sanitize the `algokit` `console.error` object containing `BigInt` properties during expected-rejection tests.

---

#### [I-04] Documentation Drift Across LP Minting Formula, Native Staking Token Naming (`bAlgo` vs `B-ALGO`), `poolsAggregated` Asset Ordering, and Error Code Reference

**Severity**: Informational
**Status**: Open
**Confidence**: Static evidence
**Component**: Documentation
**File**: `docusaurus/docs/network-fees.md:206-214`, `docusaurus/docs/staking-pools.md:28-60`, `docusaurus/docs/onchain-tvl-discovery.md:166-199`, `docusaurus/docs/error-codes.md:45-100`, `.github/copilot-instructions.md:11-36`, `README.md:125-131`

**Description**:
Several documentation files have not been updated to reflect recent contract changes:
1. **LP Minting Formula**: `docusaurus/docs/network-fees.md` (lines 206–214) and `.github/copilot-instructions.md` (line 11) still describe the deprecated quadratic equation `X^2 + X(sumDistributedAndFees - Q) - Q * distributedBefore = 0` instead of the linear pro-rata formula `X = liquidityDelta * D / (D + Lu)` documented in `docusaurus/docs/liquidity-fee-protection.md`.
2. **Staking Pool LP Naming & `setNativeTokenName`**: `docusaurus/docs/staking-pools.md`, `README.md`, `docusaurus/docs/basic-use-cases.md`, `IMPLEMENTATION_SUMMARY.md`, and `.github/copilot-instructions.md` state that staking pool LP tokens are named `B-{AssetName}` (e.g., `B-ALGO`, `B-USDC`) and instruct users to call `poolProviderClient.send.setNativeTokenName` before creating a pool. In `BiatecClammPool.algo.ts` (`01-06-08`), staking pool LP tokens are named `'b' + nameAssetABytes` (e.g., `bAlgo`, `bVoi`, `bAramid`, `bVote`), and `bootstrap` derives the native token name solely from `globals.genesisHash`, ignoring `BiatecPoolProvider.nativeTokenName`.
3. **TVL Discovery Docs (`docusaurus/docs/onchain-tvl-discovery.md`)**: Line 166 states that `assetABalanceBaseScale` / `assetBBalanceBaseScale` use a `1e18` base scale (the contract uses `SCALE = 1e9`), and lines 196–199 state that `assetA < assetB` is required in `poolsAggregated` and `getPrice()`, whereas the contract no longer orders assets by ID and keys `poolsAggregated` by the pool's `(assetA, assetB)` order.
4. **Error Codes Reference (`docusaurus/docs/error-codes.md`)**: Lists legacy error strings (`Swaps not allowed in staking pools`, `E_ASSET_A`, `E_ASSET_B`, `ERR-BALANCE-CHECK-1`, `ERR-BALANCE-CHECK-2`) instead of current contract error codes (`E_S_N`, `assetA does not match`, `assetB does not match`, `E_A_B`, `E_B_B`, `E_A0_B`, `E_B0_B`, `LP-ZERO-ERR`, `ERR-REM-ZERO`, `ERR-EXEC-ONLY`, `ERR-INVALID-PP`, `E_ARGS`).

**Recommendation**:
Synchronize `docusaurus/docs/network-fees.md`, `docusaurus/docs/staking-pools.md`, `docusaurus/docs/onchain-tvl-discovery.md`, `docusaurus/docs/error-codes.md`, `README.md`, and `.github/copilot-instructions.md` with `BiatecClammPool.algo.ts` (`BIATEC-CLAMM-01-06-08`).

---

## Missing Test Scenarios

### Identified Gaps in Test Coverage

1. **Test Scenario**: Final 100% LP Redemption and `removeLiquidityAdmin(0)` When $D + L_u + L_b > L$ (`[H-01]`)
   - **Risk Level**: High
   - **Current Coverage**: Partial (`reconcile-liquidity.test.ts` tests `L > D + Lu + Lb`, but no test covers `L < D + Lu + Lb` after partial withdrawals on a reconciled bounded-price pool)
   - **Recommendation**: Add a test where `reconcileLiquidity` brings `unowned` to `0` on a bounded-price pool, perform a partial withdrawal that rounds `L` down below `D + Lu + Lb`, and assert that redeeming 100% of remaining LP tokens and calling `removeLiquidityAdmin(0)` both succeed.

2. **Test Scenario**: `sendOnlineKeyRegistration` Reserve Guard & Pause Enforcement (`[M-01]`)
   - **Risk Level**: Medium
   - **Current Coverage**: Inadequate (`__test__/pool/misc.test.ts` only checks `expect(client.send.sendOnlineKeyRegistration).not.toBeNull()` without submitting a transaction)
   - **Recommendation**: Add LocalNet tests verifying that `sendOnlineKeyRegistration` reverts when `paused != 0` and reverts with `E_A0_B` / `E_B0_B` when `fee` would reduce the pool's ALGO balance below `NATIVE_RESERVE_MICROALGO + recordedAlgoBalance`.

3. **Test Scenario**: Ultra-Narrow Price Range Where `priceMin < priceMax` but `priceMinSqrt === priceMaxSqrt`, and `priceMin === 0` (`[M-02]`)
   - **Risk Level**: Medium
   - **Current Coverage**: None
   - **Recommendation**: Add negative deployment tests asserting `bootstrap` rejects `priceMin === 0`, `currentPrice` outside `[priceMin, priceMax]`, and `priceMin < priceMax` with `priceMinSqrt === priceMaxSqrt` (e.g., `priceMin = 1_000_000_000`, `priceMax = 1_000_000_001`).

4. **Test Scenario**: Flat-Price Pool Swaps When `priceMin * SCALE` Is Not a Perfect Square (`[M-03]`)
   - **Risk Level**: Medium
   - **Current Coverage**: Partial (existing flat-price swap tests use `P = 1.0 * SCALE`, which is a perfect square)
   - **Recommendation**: Add a test for a two-asset flat-price pool with `priceMin = priceMax = 1_100_000_000` ($P = 1.1$) and `lpFee = 0`, verifying A $\to$ B and B $\to$ A swaps preserve `Liquidity` and `currentPrice`.

5. **Test Scenario**: Dust Swap Where `0 < toSwap < scaleFromBase` (`[L-01]`)
   - **Risk Level**: Low
   - **Current Coverage**: None
   - **Recommendation**: Add a test swapping 1 base unit of an 8-decimal Asset A for a 6-decimal Asset B and verify it fails with a clean assertion rather than a raw `uint256` underflow.

---

## Documentation Gaps

### Missing or Incomplete Documentation

1. **Area**: LP Minting Formula in `docusaurus/docs/network-fees.md` and `.github/copilot-instructions.md`
   - **Issue**: Still documents the legacy quadratic root formula instead of `X = liquidityDelta * D / (D + Lu)` with `Lu += liquidityDelta - X`.
   - **Risk**: Off-chain integrators implementing LP minting previews from `network-fees.md` will compute inaccurate LP token amounts when `Lu > 0`.
   - **Recommendation**: Update `docusaurus/docs/network-fees.md` and `.github/copilot-instructions.md` to reference `docusaurus/docs/liquidity-fee-protection.md`.

2. **Area**: Staking Pool LP Naming and `setNativeTokenName` in `docusaurus/docs/staking-pools.md`, `README.md`, and `docusaurus/docs/basic-use-cases.md`
   - **Issue**: Documents LP token names as `B-ALGO` / `B-USDC` and instructs callers to invoke `setNativeTokenName` before creating a pool, whereas the contract mints `bAlgo` / `b{UnitName}` and derives the native token name from `globals.genesisHash`.
   - **Risk**: Integrators and UIs filtering LP tokens by the `B-` prefix or expecting `setNativeTokenName` to affect new pools will fail to match staking pool LP tokens.
   - **Recommendation**: Update staking pool documentation to reflect the `'b' + unitName` naming convention and genesis-hash derivation.

3. **Area**: `docusaurus/docs/onchain-tvl-discovery.md` Base Scale and `poolsAggregated` Key Ordering
   - **Issue**: States that `assetABalanceBaseScale` / `assetBBalanceBaseScale` are scaled to `1e18` (actually `1e9`) and that `poolsAggregated` keys require `assetA < assetB` (actually keyed by the pool's `(assetA, assetB)` order).
   - **Risk**: External TVL indexers following the guide will mis-scale balances by $10^9$ or fail to locate `s` boxes for pools where `assetA > assetB`.
   - **Recommendation**: Correct `1e18` to `1e9` (`SCALE = 1_000_000_000`) and clarify that `poolsAggregated` uses the pool's registered `(assetA, assetB)` order.

4. **Area**: `docusaurus/docs/error-codes.md`
   - **Issue**: Several error codes in the table do not match the shortened codes in `BiatecClammPool.algo.ts` (`E_S_N`, `E_A_B`, `E_B_B`, `E_A0_B`, `E_B0_B`, `LP-ZERO-ERR`, `ERR-REM-ZERO`, `ERR-EXEC-ONLY`, `ERR-INVALID-PP`, `E_ARGS`).
   - **Risk**: Developers troubleshooting failed transactions cannot find the emitted short codes in the error reference.
   - **Recommendation**: Update `docusaurus/docs/error-codes.md` with all current short error codes and their causes.

---

## Security Best Practices

### Current Implementation vs. Best Practices

| Practice | Status | Notes |
| --- | --- | --- |
| Input validation | ⚠️ | Asset IDs, config/identity/pool provider references, and staking flat-price bounds are validated; missing `priceMin > 0` and `priceMinSqrt < priceMaxSqrt` checks in `bootstrap` (`[M-02]`) and `feeMultiplier` upper bound in `setInfo` (`[L-02]`). |
| Access control | ✅ | Role checks (`addressUdpater`, `addressExecutive`, `addressExecutiveFee`, `engagementSetter`) and one-shot creator bootstrap handoff are properly enforced across all contracts. |
| Reentrancy protection | ✅ | AVM atomic groups and synchronous inner transactions prevent classical reentrancy; cross-app targets are authenticated against `BiatecConfigProvider`. |
| Integer overflow/underflow | ⚠️ | Core AMM math uses `uint256`; however, unclamped `lpDeltaWithFees > Liquidity` in `payOutLiquidity` (`[H-01]`), `realSwapBDecimals - 1` when `0` (`[L-01]`), and `uint64` casts/accumulators in `status()` / `registerTrade` (`[M-04]`) can underflow/overflow. |
| Error handling | ✅ | Descriptive short assert codes are used and decoded via ARC-56 source maps in `sendRawTransactionWithErrorDecoding`. |
| Gas (Opcode Budget) optimization | ✅ | Complex methods (`addLiquidity`, `removeLiquidity`, `swap`, `distributeExcessAssets`, `registerTrade`) appropriately invoke `increaseOpcodeBudget()`. |
| Event logging | ✅ | `BiatecPoolProvider.registerTrade` emits structured ARC-28 `tradeEvent` logs and maintains 4-period rolling VWAP/volume boxes. |
| Code documentation | ⚠️ | Inline comments explaining security invariants (e.g., `NATIVE_RESERVE_MICROALGO`, `processAddLiquidity`, `doAppCall`) are thorough; some external Markdown docs have drifted (`[I-04]`). |
| Test coverage | ✅ | 34 test suites (151 tests) covering math, swaps, liquidity, fees, staking, balance guards, mainnet replay (`3720188642`), reconciliation, and tick grid; all 34 suites pass with `--runInBand`. |

Legend: ✅ Implemented | ⚠️ Partially Implemented | ❌ Not Implemented

---

## Risk Assessment

### Overall Risk Rating

**Risk Level**: **Low–Medium**

### Risk Breakdown

| Category | Risk Level | Description |
| --- | --- | --- |
| Smart Contract Security | Medium | Core solvency and fee-protection invariants hold; edge-case `uint256` underflow on final redemption (`[H-01]`), `priceMinSqrt === priceMaxSqrt` division by zero (`[M-02]`), and `sendOnlineKeyRegistration` reserve check (`[M-01]`) should be hardened. |
| Economic Model | Low–Medium | Pro-rata LP minting and `reconcileLiquidity` prevent fee harvesting and orphaned liquidity; flat-price non-square sqrt discrepancy (`[M-03]`) and missing deposit/withdrawal slippage bounds (`[M-05]`) pose moderate economic edge cases. |
| Access Control | Low | Privileged roles are well-segregated in `BiatecConfigProvider` and creator bootstrap authority is properly retired after initial setup; minor pause matrix gaps remain (`[L-02]`). |
| Data Integrity | Low–Medium | `uint64` base-scale volume accumulators in `BiatecPoolProvider` and `status()` casts (`[M-04]`) can overflow for high-supply tokens ($> 18.44\text{B}$ units). |
| User Safety | Low–Medium | Identity verification and swap `minimumToReceive` are enforced; SDK helpers have minor defects (`[L-03]`, `[L-04]`, `[L-05]`) and deposit/withdrawal calls lack minimum output bounds (`[M-05]`). |

### Potential Attack Vectors

1. **Attack Vector**: Sandwiching an off-ratio or unguarded `addLiquidity` transaction in a bounded-price pool (`[M-05]`)
   - **Likelihood**: Medium
   - **Impact**: Medium
   - **Mitigation**: Add `minLpToReceive` slippage protection to `addLiquidity` and warn users in the UI when deposit ratios deviate from the current pool reserve ratio.

2. **Attack Vector**: Final LP redemption blocked by `lpDeltaWithFees > Liquidity` underflow after partial withdrawals (`[H-01]`)
   - **Likelihood**: Medium
   - **Impact**: High (temporary lock of final LP withdrawal unless user burns slightly less than 100% of LP tokens)
   - **Mitigation**: Clamp `effectiveLpDelta = min(lpDeltaWithFees, Liquidity)` in `payOutLiquidity`.

3. **Attack Vector**: Swap DoS on high-supply token pools via `uint64` base-scale volume overflow in `BiatecPoolProvider` (`[M-04]`)
   - **Likelihood**: Low–Medium (depends on token supply/decimals and annual volume)
   - **Impact**: Medium (reverts swaps until the period rolls over)
   - **Mitigation**: Use saturating addition or `uint256` volume fields in `BiatecPoolProvider` and report actual input fee in `swap()`.

---

## Recommendations

### Priority 1 (High — Immediate Action Recommended)

1. **Clamp `lpDeltaWithFees` to `this.Liquidity.value` in `payOutLiquidity` (`[H-01]`)**:
   - In `contracts/BiatecClammPool.algo.ts:647`, clamp the liquidity amount passed to `calculateAssetAWithdrawOnLpDeposit` so `effectiveLpDelta <= this.Liquidity.value` (and ensure `aToSend <= this.assetABalanceBaseScale.value` and `bToSend <= this.assetBBalanceBaseScale.value`), preventing `uint256` underflow on final 100% LP redemption or `removeLiquidityAdmin(0)`.

### Priority 2 (Medium — Short Term)

1. **Enforce Reserve & Pause Checks in `BiatecClammPool.sendOnlineKeyRegistration` (`[M-01]`)**:
   - Check `paused === 0` and call `this.ensurePoolBalancesWithinHoldings(this.assetA.value, this.assetB.value)` after `sendOnlineKeyRegistration` in `contracts/BiatecClammPool.algo.ts:1015-1028`.
2. **Validate `priceMin > 0`, `currentPrice` Bounds, and `priceMinSqrt < priceMaxSqrt` in `bootstrap` (`[M-02]`)**:
   - In `contracts/BiatecClammPool.algo.ts:218-260`, require `priceMin > 0`, `priceMin <= currentPrice <= priceMax`, and when `priceMin < priceMax`, require `this.priceMinSqrt.value < this.priceMaxSqrt.value`.
3. **Use `priceMin` Directly in Flat-Price Helpers (`[M-03]`)**:
   - In `calculatePrice`, `calculateAssetBWithdrawOnAssetADeposit`, and `calculateAssetAWithdrawOnAssetBDeposit`, avoid reconstructing `priceMin` from `priceMinSqrt * priceMinSqrt / s` so flat-price pools at non-square prices remain exact.
4. **Harden Trade Statistics & `status()` Against `uint64` Overflow/Underflow (`[M-04]`)**:
   - Pass the actual input fee `inAssetInBaseScale - inAssetAfterFee` from `swap()` to `registerTrade`, and guard `period1..4NowVolumeA/B` in `BiatecPoolProvider` against `uint64` overflow and zero-volume VWAP division.
5. **Add Slippage Bounds for Liquidity Deposits and Withdrawals (`[M-05]`)**:
   - Provide a mechanism for callers to enforce `minLpToReceive` on `addLiquidity` and `minAmountA` / `minAmountB` on `removeLiquidity`.

### Priority 3 (Low — Medium Term)

1. **Guard Zero Output Before `- 1` Rounding in `swap()` (`[L-01]`)**:
   - Assert `realSwapBDecimals > 0` / `realSwapADecimals > 0` before subtracting `1` in `contracts/BiatecClammPool.algo.ts:820, 866`.
2. **Complete Pause Matrix & Bound `feeMultiplier` in `BiatecIdentityProvider.setInfo` (`[L-02]`)**:
   - Enforce `info.feeMultiplier <= 2 * SCALE` in `setInfo` and align pause checks across `BiatecIdentityProvider` and `BiatecPoolProvider`.
3. **Fix SDK Helpers & Staking Distribution Script (`[L-03]`, `[L-04]`, `[L-05]`)**:
   - Fix `optinSender` initialization in `clammAddLiquiditySender.ts`, implement filter parameters in `getPools.ts`, align `parseStats.ts` with `AppPoolInfo`, include explicit box references in `clammBootstrapTxs.ts` / `clammCreateSender.ts`, and update `getRealAssetBalance` and `clamm-pool-distribute-staking-to-all-pools.ts` for `NATIVE_RESERVE_MICROALGO` and same-asset pools.

### Priority 4 (Informational — Long Term)

1. **Configure Jest to Avoid Multi-Worker `BigInt` IPC Serialization Errors (`[I-03]`)**:
   - Add `maxWorkers: 1` (or `--runInBand`) in `jest.config.js` / `package.json` or sanitize `BigInt` properties in `console.error` output during negative tests.
2. **Synchronize Documentation (`[I-04]`)**:
   - Update `docusaurus/docs/network-fees.md`, `docusaurus/docs/staking-pools.md`, `docusaurus/docs/onchain-tvl-discovery.md`, `docusaurus/docs/error-codes.md`, `README.md`, and `.github/copilot-instructions.md`.

---

## Testing Recommendations

### Additional Test Scenarios Required

1. **Scenario**: Post-reconciliation partial withdrawal followed by 100% final LP redemption on a bounded-price pool (`[H-01]`)
   - **Purpose**: Verify that downward rounding of `Liquidity` after a partial withdrawal never causes `payOutLiquidity` to underflow `uint256` when the last LP redeems 100% of remaining LP tokens.
   - **Priority**: High
   - **Complexity**: Simple

2. **Scenario**: `sendOnlineKeyRegistration` with nonzero `fee` on an ALGO pool at exact reserve boundary and while paused (`[M-01]`)
   - **Purpose**: Verify that inner keyreg fees cannot eat into `NATIVE_RESERVE_MICROALGO` or recorded ALGO reserves, and cannot be executed when `suspended != 0`.
   - **Priority**: Medium
   - **Complexity**: Simple

3. **Scenario**: `bootstrap` boundary validation for `priceMin = 0` and colliding `priceMinSqrt == priceMaxSqrt` with `priceMin < priceMax` (`[M-02]`)
   - **Purpose**: Ensure un-calculable price ranges are rejected at pool creation time.
   - **Priority**: Medium
   - **Complexity**: Simple

4. **Scenario**: Non-square flat-price pool (`priceMin = priceMax = 1_100_000_000`) bidirectional swaps (`[M-03]`)
   - **Purpose**: Verify that B $\to$ A swaps on flat-price pools with non-square prices do not lose liquidity or trigger `ERR-LIQ-DROP`.
   - **Priority**: Medium
   - **Complexity**: Simple

---

## Compliance and Standards

### Algorand Standards Compliance

- [x] **ARC-3** (Algorand Asset Parameters Conventions — supported via `src/createArc3Files*.ts`)
- [x] **ARC-4** (Algorand Application Binary Interface — all contract methods use standard ARC-4 ABI routing)
- [x] **ARC-14** (Algorand Authentication — implemented in `src/common/buildArc14AuthHeader.ts`)
- [x] **ARC-28** (Algorand Event Log Specification — `tradeEvent` in `BiatecPoolProvider.algo.ts`)
- [x] **ARC-32 & ARC-56** (Application Specifications — generated in `contracts/artifacts/*.arc32.json` and `*.arc56.json`)

### General Security Standards

- [x] OWASP Smart Contract Top 10
- [x] Algorand Smart Contract Security Guidelines (inner transaction fee bounding, box naming, foreign reference validation, MBR management)
- [x] DeFi AMM Security Invariants (non-decreasing liquidity on swaps, fee-dilution protection on deposits, physical reserve reconciliation)

---

## Appendix

### A. Tools and Resources Used

- **TEALScript Compiler**: `@algorandfoundation/tealscript@0.107.2`
- **AlgoKit Client Generator**: `@algorandfoundation/algokit-client-generator@6.0.1`
- **Test Runner**: `jest@29.7.0` with `ts-jest@29.4.11` and `@algorandfoundation/algokit-utils@9.2.0` against Algorand LocalNet Docker
- **Bytecode Verification**: `scripts/compute-bytecode-hashes.ts` (`npm run compute-bytecode-hashes`)

### B. Glossary

- **Base Scale (`SCALE`)**: Fixed 9-decimal internal precision ($10^9 = 1\_000\_000\_000$) used across all price, liquidity, and scaled balance calculations.
- **$D$ (`distributedLp`)**: Circulating LP tokens held outside the pool application account, scaled to 9 decimals ($\text{LP}_{\text{circ}} \times 1000$).
- **$L_u$ (`LiquidityUsersFromFees`)**: Pool liquidity owned pro-rata by circulating LP token holders, accrued from swap fees, `distributeExcessAssets`, and fee-dilution adjustments during `addLiquidity`.
- **$L_b$ (`LiquidityBiatecFromFees`)**: Pool liquidity owned by the protocol (`addressExecutiveFee`), accrued from the Biatec protocol share of swap fees and `distributeExcessAssets`.
- **`NATIVE_RESERVE_MICROALGO`**: Fixed `1_000_000` microAlgo (1 ALGO) reserve held out of pool accounting to cover the pool account's minimum balance requirement with safety headroom.

### C. Related Audits

- Prior audit reports are archived in `audits/` (not consulted during this independent review).

### D. Contact Information

- **Auditor**: Gemini 4 Argon (via GitHub Copilot)
- **Repository Security Contact**: `security@biatec.io` (per `SECURITY.md`)
- **Report Version**: 1.0
- **Last Updated**: 2026-10-23

---

## Disclaimer

This security audit report is a point-in-time assessment of the BiatecCLAMM repository at commit `76d847ea398c396684baf8c0be4649acad9148e9` conducted by an automated AI model (Gemini 4 Argon). While every effort was made to perform a thorough static, mathematical, and runtime test analysis against Algorand LocalNet, no audit can guarantee the complete absence of vulnerabilities. Any subsequent changes to smart contracts, compiler versions, deployment scripts, or on-chain configurations require independent re-assessment. This report does not constitute financial, legal, or investment advice.

---

**End of Report**
