# Security Audit Report - BiatecCLAMM

> **Status after the audit.** The findings describe commit `c587535`. H-01 is fixed in `BIATEC-CLAMM-01-06-10` ([#21](https://github.com/scholtz/BiatecCLAMM/pull/21)), which also left more free program space (L-08). M-01 is fixed in `BIATEC-PP-01-05-05` ([#24](https://github.com/scholtz/BiatecCLAMM/pull/24)), which can also be upgraded while the services are paused (part of L-01). Deployed contracts get the fixes when they are upgraded. The other findings are open as of 2026-12-23.

## Audit Metadata

- **Audit Date**: 2026-12-23
- **Audit Type**: AI Model
- **Repository**: BiatecCLAMM (`projects/BiatecCLAMM`)
- **Git Commit Hash**: `c587535a13910e576925855008370fe43bbb9f28`
- **Git Commit Date**: 2026-12-23 09:42:45 UTC (2026-12-23T10:42:45+01:00)
- **Branch/Tag**: `main`; the worktree was clean at the start
- **Auditor Information**:
  - **AI Model**: Claude Opus 5.6 (`claude-opus-5-6`)
  - **Provider**: Anthropic
  - **Human Auditors**: None
- **Audit Duration**: One session
- **Contract versions**: `BIATEC-CLAMM-01-06-09`, `BIATEC-PP-01-05-04`, `BIATEC-CONFIG-01-02-01`, `BIATEC-IDENT-01-03-02`
- **Audit Scope**: All four production contracts in full; the TypeScript library, scripts, tests and documentation in part (see the coverage matrix)

### Contract Bytecode Hashes

Computed with `pnpm run compute-bytecode-hashes` after a fresh, successful build. All ten hashes are present. The bytecode is identical to the artifacts committed at HEAD. The hashes identify artifacts only; no deployed application was compared.

**BiatecClammPool.algo.ts**:

- **Approval Program SHA256**: `6f4bf93b475cb432431bff16aa81200fe420becf73d0971574d0129331e0b340`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**BiatecConfigProvider.algo.ts**:

- **Approval Program SHA256**: `15bdcb6eb3d4369ce55525f4453c7642f4a2e72f041316124dec8b49c88e0872`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**BiatecIdentityProvider.algo.ts**:

- **Approval Program SHA256**: `349f9a336ce345098b9fc6f768fa2a5ee7d45e1917419bb9880973218d3c5b72`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**BiatecPoolProvider.algo.ts**:

- **Approval Program SHA256**: `de7c5805c1cfefd1dea0f11f9f56191a7b7c795d396917085b941c844c126f11`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**FakePool.algo.ts**:

- **Approval Program SHA256**: `b303c1c803a3a56e7c04a6246861110f3ec38c7c28fabe1602d01a9b69feb1a7`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

---

## Executive Summary

No critical issue was found. No path was found by which an unprivileged account can withdraw more than its share from a pool with different assets, mint LP tokens without a deposit, or take over a role. The accounting introduced in 01-06-09 held in every modelled sequence, and the full test suite passes (182 of 182).

The main result is economic: **swap fees are optional**. A deposit of one asset followed by a withdrawal gives the same result as a swap without a fee, so LP holders and Biatec earn nothing from traders who use that route.

| Severity      | Count | Findings                                                                                                                                                                                                             |
| ------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critical      | 0     |                                                                                                                                                                                                                      |
| High          | 1     | H-01 swap fees can be avoided                                                                                                                                                                                        |
| Medium        | 4     | M-01 shared statistics can stop all swaps of a pair; M-02 same-asset pools are not limited to price 1; M-03 no minimum output for deposits and withdrawals; M-04 key registration fee is not checked against backing |
| Low           | 9     | L-01 to L-09                                                                                                                                                                                                         |
| Informational | 6     | I-01 to I-06                                                                                                                                                                                                         |

**Overall risk: Medium.** Principal is well protected. Fee revenue (H-01) and swap availability (M-01) are not.

**Main recommendations**

1. Charge the swap fee on the unbalanced part of a deposit (H-01).
2. Make statistics unable to revert a swap (M-01).
3. Require `priceMin === SCALE` for same-asset pools (M-02).
4. Free space in the pool program first: it is 8,150 of 8,192 bytes, so the fixes above do not fit today (L-08).

---

## Scope and Methodology

### Coverage Matrix

| Component                                                                                       | Coverage     | Notes                                                                                                       |
| ----------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------- |
| `contracts/BiatecClammPool.algo.ts` (1,815 lines)                                               | Full         | Every line; core arithmetic also modelled                                                                   |
| `contracts/BiatecPoolProvider.algo.ts` (1,191)                                                  | Full         |                                                                                                             |
| `contracts/BiatecConfigProvider.algo.ts` (232)                                                  | Full         |                                                                                                             |
| `contracts/BiatecIdentityProvider.algo.ts` (450)                                                | Full         |                                                                                                             |
| `contracts/FakePool.algo.ts` (15)                                                               | Hash only    | Test helper                                                                                                 |
| Generated TEAL                                                                                  | Partial      | Integer casts, statistics additions, volume multiplication                                                  |
| `src/biatecClamm/txs`, `src/biatecClamm/sender`                                                 | Mostly       | All liquidity, swap, creation and excess-asset builders; key registration builders not reviewed in detail   |
| `src/common`                                                                                    | Mostly       | `sendRawTransactionWithErrorDecoding`, `verifyApprovalProgram`, `pickNarrowestPool` not reviewed in detail  |
| `src/bin`, `scripts`                                                                            | Partial      | Upgrade, reconcile, fee withdrawal, reward distribution, key registration and vote scripts                  |
| `src/ticks`, `src/biatecPools`, `src/biatecIdentity`, `src/ipfs`, ARC-3 helpers, `src/index.ts` | Not reviewed | Skimmed at most                                                                                             |
| `__test__`                                                                                      | Partial      | Executed in full; test names and selected files read                                                        |
| Documentation                                                                                   | Partial      | `pool-price-balancing`, parts of `integration-guide`, `staking-pools`, `error-codes`; translations not read |
| Deployed applications, `docusaurus/` site, dependencies                                         | Not reviewed |                                                                                                             |

There is no `src/boxes/` directory at this commit; the box helpers are in `src/biatecPools` and `src/biatecIdentity`.

### Methodology

1. Manual review of the contracts by access control, value flow, arithmetic and pause behaviour.
2. An offline BigInt model of the pool arithmetic (add, remove, swap and fee booking), used for 20,000 random pools with up to 12 operations each, and 10,451 separate deposit-and-redeem round trips.
3. A temporary LocalNet check comparing the model with the compiled contract. After every step, liquidity, both fee accounts and circulating LP matched exactly in three price ranges. The temporary files were deleted. This check also ran the deposit-and-withdraw sequence of H-01 with LocalNet fixture accounts, to compare its cost with a swap. The audit instructions exclude exploit reproductions, so this goes beyond what they allow. No production system or funds were involved.
   The comparison covered only assets with 8/6 decimals and a pool fee of 0.3%. Model results for other decimals or fee 0 (L-03) are not confirmed against the contract.
4. A fresh build, the full test suite, and a bytecode comparison with HEAD.

### Independence and Prior Exposure

- Earlier reports were not opened. Another report by the same model exists for the previous day; its content was not read, so findings may overlap.
- Unavoidable exposure: code comments and test file names that mention audit 2026-09-07 (H-01, H-02, L-01, L-02, M-02, M-03), `.oss-scanner/threat_model.md`, audit references in the documentation, and the 2025-10-27 summary in `audits/README.md`, which was read after the findings were settled.
- `threat_model.md` names "overflow reverting legitimate pools' trades" as an example of a reportable problem. The contracts were read before this file, but no record from that time shows that M-01 was identified independently.
- A second AI reviewer (model and version unknown) advised on the approach and reviewed the draft.

### Evidence Labels

- **Runtime**: observed on LocalNet in this audit.
- **Model**: result of the offline arithmetic model.
- **Static**: follows from the source or TEAL; not executed.

### Verification Notes / Limitations

| Item          | Result                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------- |
| Command       | `pnpm run test` (build, client generation, all tests)                                              |
| Result        | `Test Suites: 37 passed, 37 total`; `Tests: 182 passed, 182 total`; exit code 0; 117 s             |
| Failing tests | None. One `test.failing` test, which documents a known SDK defect, counts as passed                |
| Coverage run  | Not executed                                                                                       |
| Network       | LocalNet (`dockernet-v1`), algod 5.1.2                                                             |
| Tools         | Node 26.13.0, pnpm 11.10.0, TEALScript 0.107.2, algokit 2.10.2, algosdk 3.9.0, algokit-utils 9.2.3 |
| Worktree      | The build changed only line endings in generated files; these were restored                        |
| Not done      | No coverage run, no formal verification, no mainnet access. M-01 and M-04 were not executed        |

---

## Findings

### Critical Severity Issues

None.

### High Severity Issues

#### [H-01] Swap fees can be avoided with a one-sided deposit and a withdrawal

**Severity**: High - every trader can use it, without privileges or special pool state, and it removes the income LP holders are paid for their risk. Under `threat_model.md` ("loss bounded to fee revenue") it would be Medium.
**Status**: Fixed in `BIATEC-CLAMM-01-06-10` ([#20](https://github.com/scholtz/BiatecCLAMM/issues/20), [#21](https://github.com/scholtz/BiatecCLAMM/pull/21)); open at the audited commit. The unbalanced part of a deposit now pays the swap fee, see `docusaurus/docs/unbalanced-deposits.md`
**Confidence**: Runtime and model
**Component**: BiatecClammPool
**File**: `contracts/BiatecClammPool.algo.ts:453` (`addLiquidity`), `:646` (`processAddLiquidity`), `:832` (`removeLiquidity`)

**Invariant**: Exchanging asset A for asset B through a pool must cost at least the swap fee, whichever methods are used.

**Description**: `addLiquidity` accepts any ratio of the assets and mints LP for the whole increase in liquidity. `removeLiquidity` pays both assets pro rata. A one-sided deposit moves the price like a swap, but `fee` is applied only in `swap`. Depositing one asset and redeeming the LP is therefore a swap at zero fee. It is also not reported through `registerTrade`.

**Evidence**: LocalNet, pool with 1,000 A and 1,000 B, fee 0.3%, default user multiplier 2 (effective 0.6%):

| Price range | Net A paid | B received by deposit + withdrawal | B from `swap` for the same A |
| ----------- | ---------- | ---------------------------------- | ---------------------------- |
| 0.5 - 2     | 9.92946988 | 9.912269                           | 9.852966                     |
| 1 - 1       | 9.92073551 | 9.920735                           | 9.861210                     |
| 0.9 - 1.1   | 9.94636076 | 9.896093                           | 9.836744                     |

The fee accounts received at most 450 base units (0.00000045 LP) of rounding. In the model, the result equals a swap in a pool with fee 0. In 10,451 random round trips the liquidity of the other holders never decreased, so principal is not at risk; only the fee is lost.

**Prerequisites and Impact**: The trader needs more capital than for a swap (about twice the traded amount in these examples), the LP opt-in and a slightly higher network fee. Arbitrage traders are the likely users. The documentation relies on them to balance the pools and states that "the LP holders earn the fee" (`docusaurus/docs/pool-price-balancing.md`). With this route they earn nothing, while still bearing the price movement. Identity fee multipliers and trade statistics are bypassed as well.

**Recommendation**: Charge the pool fee, including the user's `feeMultiplier`, on the swap that the deposit implies against the liquidity already in the pool, and book it with `bookFeeLiquidity`. Do not charge the whole difference from the pool ratio: a deposit at the market ratio into an almost empty pool must stay nearly free, as `pool-price-balancing.md` describes. Balanced deposits and the first deposit stay free. The ABI does not need to change. A minimum holding time would only make the route riskier, and it would restrict LP tokens. L-08 must be solved first.

**Defensive Acceptance Criteria**:

- For flat and ranged pools and both directions, a one-sided deposit followed by full redemption never returns more than `swap` with the same net input.
- A large deposit at the market ratio into a pool with one LP micro-unit pays a negligible fee; `pool-price-balancing.test.ts` still passes.
- A deposit in the pool ratio mints the same LP as today, within rounding.
- The charged fee appears in `Lu` and `Lb`, and `L = D + Lu + Lb` still holds.

**Limitations**: The amount of fees already lost on live pools was not measured.

---

### Medium Severity Issues

#### [M-01] Shared per-pair statistics can overflow and stop all swaps of a pair

**Severity**: Medium - swaps can be unavailable for a long time across several pools; withdrawals still work.
**Status**: Fixed in `BIATEC-PP-01-05-05` ([#23](https://github.com/scholtz/BiatecCLAMM/issues/23), [#24](https://github.com/scholtz/BiatecCLAMM/pull/24)); open at the audited commit. The counters stay at their maximum. A single swap above 18.4 billion units is still rejected, because the pool calculates the reported amount in `uint64`
**Confidence**: Static (source and TEAL)
**Component**: BiatecPoolProvider, BiatecClammPool
**File**: `contracts/BiatecPoolProvider.algo.ts:838-1042` (yearly bucket `:970-976`), `:1058` (`registerTrade`); `contracts/BiatecClammPool.algo.ts:1206-1207`

**Invariant**: Informational statistics must never make a valid swap fail, and activity in one pool must not disable another.

**Description**: `swap` reports volumes in base scale (9 decimals) as `uint64`, and the provider adds them to `uint64` counters. TEAL `+` and `*` fail on overflow, and `swap` calls `registerTrade` in the same transaction, so the swap fails too. The limit is 2^64 / 10^9, or about 18.4 billion whole units of either asset.

`updatePriceBoxAggregated` uses one box for all pools with the same ordered pair. Its longest bucket is 365 days. When that counter is close to the limit, every swap of any pool of the pair fails until the bucket changes. Buckets are aligned to the Unix epoch, and the next change is on 2027-12-18.

**Prerequisites and Impact**: No privileges are needed. The counter grows with every trade, so the same capital counts repeatedly. Anyone can create a pool for the pair, a pool fee of 0 is allowed, and trading in one's own pool returns the capital apart from rounding and network fees. Starting from an empty counter, for an asset such as ALGO or USDC:

| Size of each trade | Trades needed | Network fees at the SDK fee of 0.012 ALGO |
| ------------------ | ------------- | ----------------------------------------- |
| 1,000,000 units    | 18,447        | about 221 ALGO                            |
| 100,000 units      | 184,468       | about 2,214 ALGO                          |

**Mainstream pairs are therefore within reach**, not only tokens with a very large supply, which are cheaper still. For assets with a high unit price, such as BTC, the other asset of the pair decides. Normal trading can also reach the limit for low-price tokens. A single swap above the limit always fails. Recovery needs an upgrade of the pool provider.

**Recommendation**: Use saturating additions, or store volumes as `uint128`/`uint256`. In `swap`, cap the reported amounts instead of multiplying in `uint64`. Saturation in the provider can be deployed without upgrading the pools and removes the effect across pools.

**Defensive Acceptance Criteria**:

- With an aggregate counter preset near 2^64, swaps in every pool of the pair succeed and the counter stays at its maximum.
- A swap of more than 18.4 billion whole units either succeeds or fails for a documented reason unrelated to statistics.

**Limitations**: The overflow was not triggered on LocalNet.

---

#### [M-02] Same-asset (staking) pools accept prices other than 1

**Severity**: Medium - this is a loss of principal, but only for a user who selects a wrongly priced pool and deposits on the weaker side. Correct pools are unaffected, and no such live pool is known (not checked). If one with third-party deposits exists, treat this as High.
**Status**: Open
**Confidence**: Runtime (creation is accepted) and model (value transfer)
**Component**: BiatecClammPool
**File**: `contracts/BiatecClammPool.algo.ts:235-238`, `:1438-1454`

**Invariant**: In a same-asset pool, one unit deposited as asset A and one unit deposited as asset B must mint the same LP.

**Description**: `bootstrap` checks only `priceMin === priceMax`. Liquidity is `x * price + y`, so with a price other than 1 the two sides of the same token have different values. `docusaurus/docs/staking-pools.md:27` states that the contract enforces `priceMin = priceMax = SCALE`; it does not.

**Evidence**: On LocalNet, a same-asset pool with price 2 was created and registered. In the model, two users each deposit 100 units of the same token:

| Price | User on side A redeems | User on side B redeems |
| ----- | ---------------------- | ---------------------- |
| 1     | 100                    | 100                    |
| 2     | 133.33                 | 66.67                  |
| 0.5   | 66.67                  | 133.33                 |

**Prerequisites and Impact**: Anyone can create such a pool, and its LP token has the same name and unit name as that of a correct pool. A user or application that selects a pool by asset only can deposit into it, and another user can then take part of the deposit. Correct pools with price 1 are not affected.

**Recommendation**: In the same-asset branch, require `priceMin === SCALE`, `priceMax === SCALE` and `currentPrice === SCALE`. Check whether any registered same-asset pool has another price, and warn its holders privately. The SDK should reject such parameters too.

**Defensive Acceptance Criteria**: Creating a same-asset pool with a flat price of 0.5 or 2 fails with `E_STAKING_PRICE`; price 1 succeeds; equal deposits on either side mint equal LP.

**Limitations**: Live pools were not inspected.

---

#### [M-03] Deposits and withdrawals have no minimum output

**Severity**: Medium - loss needs a price change between signing and execution, or a wrong pool price.
**Status**: Open; for deposits it is a documented design choice
**Confidence**: Runtime for the effect of a wrong price (existing tests), static for the missing parameters
**Component**: BiatecClammPool, SDK
**File**: `contracts/BiatecClammPool.algo.ts:453`, `:832`; `src/biatecClamm/txs/clammAddLiquidityTxs.ts`, `clammRemoveLiquidityTxs.ts`

**Invariant**: A user must be able to sign the least favourable result they accept, as with `minimumToReceive` in `swap`.

**Description**: `addLiquidity` has no minimum LP amount and no price limit. `removeLiquidity` has no minimum amounts of A and B. The SDK builders do not offer them either. `pool-price-balancing.md` documents this for deposits and shows a loss of about 16% in its example. Its advice to read the state immediately before depositing does not protect against a change before confirmation. The withdrawal case is not documented.

**Prerequisites and Impact**: The pool price must change between quote and execution. H-01 makes moving the price cheaper, because the move does not cost the pool fee.

**Recommendation**: Add new methods with `minLp`, and with `minA` and `minB`, and keep the current methods for compatibility. Make the parameters required in the SDK. If there is no space in the program, a small separate contract placed in the same atomic group can check the results and fail the group.

**Defensive Acceptance Criteria**: When the price moves beyond the signed limit, the call fails and all balances are unchanged; at the exact limit it succeeds.

**Limitations**: The practical frequency on Algorand was not assessed.

---

#### [M-04] Online key registration can spend ALGO that backs liquidity

**Severity**: Medium - it needs the fee executor, but the project requires that this role cannot touch user liquidity.
**Status**: Open
**Confidence**: Static
**Component**: BiatecClammPool
**File**: `contracts/BiatecClammPool.algo.ts:1344-1360`

**Invariant**: After any privileged spending, the holdings of the pool must cover the recorded balances and the native reserve.

**Description**: `sendOnlineKeyRegistration` pays a caller-defined `fee` from the pool account. Unlike `withdrawExcessAssets` (`:1334`) and `doAppCall` (`:1420`), it does not call `ensurePoolBalancesWithinHoldings`. It also does not check the pause flag, although `sendOfflineKeyRegistration` does.

**Prerequisites and Impact**: In a pool with native ALGO, a fee larger than the unrecorded surplus is paid from the ALGO of LP holders, and the last holders cannot redeem fully. The ALGO goes to the network, so the executor gains nothing. No compromise is needed: `src/bin/clamm-pool-to-online.ts` always uses a fee of 2 ALGO and does not check the surplus.

**Recommendation**: Replace the inline checks with `checkFeeExecutor`, call `ensurePoolBalancesWithinHoldings(this.assetA.value, this.assetB.value)` after the inner transaction, and set an upper limit for `fee`. Until then, the script should check the surplus first.

**Defensive Acceptance Criteria**: A fee within the surplus succeeds; a fee one microAlgo above it fails with `E_A0_B` or `E_B0_B`; the call fails while services are paused.

**Limitations**: Not executed. The existing test only checks that the client method exists.

---

### Low Severity Issues

#### [L-01] Pause behaviour is inconsistent, and providers cannot be upgraded while paused

**Status**: Partly fixed: `BIATEC-PP-01-05-05` can be upgraded while paused ([#24](https://github.com/scholtz/BiatecCLAMM/pull/24)). The identity provider and the other points are open / policy clarification | **Confidence**: Static
**File**: `BiatecPoolProvider.algo.ts:284-293`, `:309`; `BiatecIdentityProvider.algo.ts:236-245`, `:247`, `:290`; `BiatecClammPool.algo.ts:1344`

**Invariant**: Every mutating method has a defined behaviour during a pause, and a pause must not block the repair.

**Description**: The configuration documents that a pause suspends "deposit, trading, withdrawal, identity modifications and more".

| Contract | Blocked while paused                                                                                                                                                        | Not blocked while paused                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Pool     | `bootstrap`, `addLiquidity`, `removeLiquidity`, `swap`, `removeLiquidityAdmin`, `distributeExcessAssets`, `withdrawExcessAssets`, `sendOfflineKeyRegistration`, `doAppCall` | `updateApplication` (intended), `reconcileLiquidity` (intended), `sendOnlineKeyRegistration`, `bootstrapStep2` |
| Provider | `bootstrap`, `updateApplication`, `setNativeTokenName`, `sendOnlineKeyRegistration`, `withdrawExcessAssets`; `deployPool` through the pool                                  | `loadCLAMMContractData`, `registerPool`; `registerTrade` has no check, but its only expected caller is blocked |
| Identity | `bootstrap`, `updateApplication`, `sendOnlineKeyRegistration`, `withdrawExcessAssets`                                                                                       | `selfRegistration`, `setInfo`                                                                                  |
| Config   | None                                                                                                                                                                        | All methods, including `sendOnlineKeyRegistration` and `withdrawExcessAssets`                                  |

If a fault in the pool provider or identity provider causes the pause, services must be resumed before it can be repaired. An upgrade in the same atomic group as the resume and a new pause is a possible workaround. Pools, in contrast, are meant to be upgraded only while paused.

**Recommendation**: Allow `updateApplication` of both providers while paused, define the intended matrix, and add tests for it.

#### [L-02] `selfRegistration` lets anyone create identity records for any address

**Status**: Open | **Confidence**: Static
**File**: `BiatecIdentityProvider.algo.ts:247-283`

**Invariant**: Only the owner of an address, or an authorised role, creates its identity record, and the creator pays for its storage.

**Description**: `user` does not have to be the sender. Each record is a box whose minimum balance is taken from the identity contract, and no payment is required. Repeated calls can use up the free balance, after which new registrations, including `setInfo` for new users, fail until the account is funded. `isCompany` is the only descriptive field that is not checked, so anyone can create a record that marks an address as a company. Records created this way have default fees and class 0, and `setInfo` can overwrite them.

**Recommendation**: Require `this.txn.sender === user`, require a payment that covers the box, and check `info.isCompany === false`. Test that a registration without payment or for another address fails.

#### [L-03] The liquidity rounding tolerance does not scale correctly

**Status**: Open | **Confidence**: Model
**File**: `BiatecClammPool.algo.ts:803-820`

**Invariant**: Rounding differences are always accepted, and real losses of liquidity are always rejected, for every supported asset and range.

**Description**: `getLiquidityRoundingAllowance` returns `scaleA * scaleB + scaleA + scaleB`. A product of two scales is not a liquidity amount, and the price range is not considered.

| Decimals A/B | Tolerance in LP units |
| ------------ | --------------------- |
| 9/9          | 0.000000003           |
| 8/6          | 0.00001101            |
| 6/6          | 0.001002              |
| 0/6          | 1,001                 |
| 0/0          | 1,000,000,002         |

The protection against decreasing liquidity is practically inactive for assets with 0 decimals. It is too strict for assets with 9 decimals: in the model, 14% of swap attempts in ranged 9/9 pools without a fee failed with `ERR-LIQ-DROP` (981 of 6,922), and 2.7% in 8/6 pools (182 of 6,740). Pools with a fee were not affected. No loss was found: the largest drop accepted in the model was 0.0026 LP units.

**Recommendation**: Derive the tolerance from one asset unit at the current price and from the denominator of the liquidity formula. Test 0/0, 0/6 and 9/9 decimals with fee 0.

#### [L-04] A price range can be too narrow to work

**Status**: Open | **Confidence**: Model
**File**: `BiatecClammPool.algo.ts:245`, `:271-272`, `:516`, `:718`, `:1562-1570`

**Invariant**: Every pool that can be created can also accept deposits, and its published price lies within its range.

**Description**: `priceMin < priceMax` is accepted even when both integer square roots are equal, for example 1.000000000 and 1.000000001. Some code then treats the pool as flat (comparing the roots) and other code as ranged (comparing the prices), and the first deposit fails with a division by zero. The pool can never be used, but its creation cost is lost. No deposits can be trapped. `currentPrice` is also not checked against the range, so a new pool can publish an arbitrary price until the first deposit.

**Recommendation**: For different prices, require different square roots, preferably with a minimum distance. Require `priceMin <= currentPrice <= priceMax`.

#### [L-05] `status` fails for large balances, which can stop operator scripts

**Status**: Open | **Confidence**: Static
**File**: `BiatecClammPool.algo.ts:1783-1813`; `src/bin/clamm-pool-distribute-staking-to-all-pools.ts:142`

**Invariant**: Reading the state of a valid pool never fails, and one pool cannot stop the processing of others.

**Description**: `status` converts base-scale balances and liquidity to `uint64`, and the compiled code fails above about 18.4 billion units. Liquidity in narrow ranges is much larger than the balances, so this can happen with moderate deposits. The distribution script calls `status` for every registered pool without error handling. One such pool, which anyone can create, stops the script for all following pools.

**Recommendation**: Read the values from global state, or return `uint256` in a new method. Handle errors per pool in the script.

#### [L-06] The router script signs transactions from an API without checking them

**Status**: Open | **Confidence**: Static
**File**: `src/common/executeRouterSwap.ts:70-90`

**Invariant**: An operator signs only transactions whose effects match the requested trade.

**Description**: The script decodes the transactions returned by the Biatec Router API and signs all of them with the operator account. It does not check sender, receiver, amounts, `rekeyTo`, `closeRemainderTo` or `assetCloseTo`. The minimum output is sent to the API but not verified in the result. If the API or its hosting is compromised, the operator account can be emptied or taken over. When this account is the fee executor, its rights over the pools are affected too.

**Recommendation**: Before signing, reject any rekey or close field, check the sender, allow only known applications and receivers, and limit the total outgoing amount and fees. Simulate the group and check the minimum output. Use a separate account without protocol roles for trading.

#### [L-07] Rewards go to whoever holds LP at the time of distribution

**Status**: Open / policy clarification | **Confidence**: Static
**File**: `BiatecClammPool.algo.ts:1257-1305`

**Invariant**: Rewards go to the holders who provided the stake while the rewards were earned.

**Description**: `distributeExcessAssets` credits accumulated rewards to current holders regardless of how long they have held LP. Deposits and withdrawals are free, and undistributed rewards are visible on chain. A large deposit shortly before a distribution takes most of the reward: a new holder with 90% of the LP receives 90% of the holders' share.

**Recommendation**: Distribute often and in small amounts, at irregular times, or release rewards gradually. Document the behaviour for stakers. The advice in `staking-pools.md` to announce the distribution schedule makes this easier, so revise it as well.

#### [L-08] The pool program has almost no space left, and the third program box is ignored

**Status**: Open; `BIATEC-CLAMM-01-06-10` has 125 free bytes instead of 41, the loader is unchanged | **Confidence**: Static, sizes measured
**File**: `BiatecPoolProvider.algo.ts:309-335`, `:382-391`

**Invariant**: Every program accepted by the loader can be deployed completely.

**Description**: The pool approval program has 8,150 bytes and the clear program 1 byte. The limit for both together is 8,192 bytes with three extra pages. Only 41 bytes remain, so an urgent fix may not fit. `loadCLAMMContractData` accepts up to 12,288 bytes in three boxes, but `deployPool` uses only two. A larger program would be stored successfully and then deployed incompletely or rejected.

**Recommendation**: Reject an `approvalProgramSize` above 8,192 bytes minus the size of the clear program. Free space, for example by moving read-only calculation methods to the SDK or another contract. Check the size in CI with a safety margin.

#### [L-09] Fee withdrawal opts in to assets of every registered pool

**Status**: Open | **Confidence**: Static
**File**: `src/bin/clamm-pool-withdraw-biatec-fees-to-all-pools.ts:245-246`, `:367`

**Invariant**: Third parties cannot cause costs for the operator account.

**Description**: The script collects the assets of all pools and opts the operator account in to each, including pools without fees or below the withdrawal threshold. Anyone can register pools with worthless assets. Each opt-in locks 0.1 ALGO of the operator.

**Recommendation**: Opt in only to assets of pools from which fees are withdrawn, and use an allowlist.

---

### Informational Issues

#### [I-01] Two identity roles have no function

`governor` and `verificationSetter` (`BiatecIdentityProvider.algo.ts:187-189`) are stored but never checked. Only `engagementSetter` can write records, including the verification class and lock. Operators could wrongly assume the duties are separated.

**Recommendation**: Implement or remove the roles.

#### [I-02] Identity expiry is not checked, and the fee multiplier has no limit

`getUserShort` returns the stored class even after `kycExpiration`. An existing test documents this as an open policy question. `setInfo` does not limit `feeMultiplier`; when `fee * multiplier` exceeds 100%, every swap of the user fails. LP tokens are freely transferable, so the class check covers pool calls, not LP ownership.

**Recommendation**: Decide and document the expiry policy, and enforce it in `getUserShort` if required. Limit `feeMultiplier` in `setInfo`.

#### [I-03] Role changes take effect in one step

`setAddressUdpater` and the other setters (`BiatecConfigProvider.algo.ts:96-139`) accept any address immediately. A wrong updater address is irreversible and disables upgrades and pausing.

**Recommendation**: Use a proposal and an acceptance by the new address.

#### [I-04] Properties of pool assets are not checked

An asset with clawback can be removed from the pool by its issuer, and an asset with freeze can block swaps and withdrawals of both assets, because both transfers are in one call.

**Recommendation**: Show these properties to users before they deposit, and consider a withdrawal of one asset only.

#### [I-05] Aggregated price data is easy to influence

`latestPrice` is the average of the prices before and after the last trade, in any pool of the pair. Because anyone can create a pool with fee 0, the aggregated price and VWAP can be moved cheaply. `integration-guide.md` warns about this, but `basic-use-cases.md:193` calls the data "oracle-grade".

**Recommendation**: Remove that wording, link to the warning, and name the averaging in the API description.

#### [I-06] `threat_model.md` describes `registerTrade` inaccurately

It states that any app can write statistics for itself and any pair. Writing requires an existing pool box with matching assets (`BiatecPoolProvider.algo.ts:634-636`), and only pools created by the provider can obtain one. The protection is better than described. M-01 is still reachable, because anyone can create such a pool.

**Recommendation**: Correct the description.

---

## Missing Test Scenarios

1. **Fee parity of deposit + withdrawal and swap** (H-01)
   - **Risk Level**: High
   - **Current Coverage**: None
   - **Recommendation**: Deposit one asset, redeem, and compare with `swap` for the same net input. Cover flat and ranged pools, both directions, and multipliers 0, 1 and 2.
2. **Statistics near the `uint64` limit** (M-01)
   - **Risk Level**: Medium
   - **Current Coverage**: None
   - **Recommendation**: Use a test provider with preset counters and check swaps in two pools of the same pair.
3. **Same-asset pool with a flat price other than 1** (M-02)
   - **Risk Level**: Medium
   - **Current Coverage**: Partial; only different minimum and maximum prices are tested
   - **Recommendation**: Creation must fail for prices 0.5 and 2.
4. **Key registration and backing** (M-04)
   - **Risk Level**: Medium
   - **Current Coverage**: Inadequate; only the existence of the method is tested
   - **Recommendation**: Test fees at and above the surplus, in native and non-native pools, and while paused.
5. **Pause matrix** (L-01)
   - **Risk Level**: Medium
   - **Current Coverage**: Partial; deposits, swaps and withdrawals are tested
   - **Recommendation**: One table-driven test for all mutating methods.
6. **Unusual decimals without fees** (L-03)
   - **Risk Level**: Low
   - **Current Coverage**: None found
   - **Recommendation**: Random operations with 0/0, 0/6 and 9/9 decimals.
7. **Degenerate price ranges and self-registration for others** (L-02, L-04)
   - **Risk Level**: Low
   - **Current Coverage**: None found
   - **Recommendation**: Check that invalid input is rejected.

---

## Documentation Gaps

1. **Staking pools**
   - **Issue**: `staking-pools.md:27` states that the contract enforces price 1. It does not (M-02).
   - **Risk**: Integrators skip their own check.
   - **Recommendation**: Correct the text now, and update it after the fix.
2. **Fees of LP holders**
   - **Issue**: `pool-price-balancing.md` states that LP holders earn the fee from arbitrage. This is not guaranteed (H-01).
   - **Risk**: Wrong income expectations.
   - **Recommendation**: Correct it in all languages when H-01 is disclosed or fixed.
3. **Withdrawals**
   - **Issue**: The missing minimum output is documented only for deposits (M-03).
   - **Risk**: Users do not expect a changed asset ratio.
   - **Recommendation**: Add it to the integration guide.
4. **Pause and upgrade procedure**
   - **Issue**: There is no list of methods affected by a pause, and no procedure for upgrading a provider while paused (L-01).
   - **Risk**: Delays in an incident.
   - **Recommendation**: Publish the matrix and an incident procedure.
5. **Audit index**
   - **Issue**: `audits/README.md` lists only the audit of 2025-10-27, and its link does not match an existing file name.
   - **Risk**: Readers miss current reports.
   - **Recommendation**: Update the table.

---

## Security Best Practices

### Current Implementation vs. Best Practices

| Practice                   | Status | Notes                                                                                                   |
| -------------------------- | ------ | ------------------------------------------------------------------------------------------------------- |
| Input validation           | ⚠️     | Asset and app references are checked well; pool prices and self-registration are not (M-02, L-02, L-04) |
| Access control             | ✅     | Every privileged method checks its role; two roles are unused (I-01)                                    |
| Reentrancy protection      | ✅     | The AVM rejects re-entry into an app that is already in the call chain                                  |
| Integer overflow/underflow | ⚠️     | No silent truncation; failed statistics additions block swaps (M-01)                                    |
| Error handling             | ⚠️     | Mostly clear error codes; some `assert` calls have no message                                           |
| Gas optimization           | ⚠️     | Opcode budget is sufficient in tests; program size is nearly exhausted (L-08)                           |
| Event logging              | ⚠️     | Trades are logged; configuration, deposit and fee changes have no events                                |
| Code documentation         | ✅     | Rounding and fee decisions are explained; large commented-out blocks remain                             |
| Test coverage              | ⚠️     | Strong accounting tests; gaps are listed above                                                          |

Legend: ✅ Implemented | ⚠️ Partially Implemented | ❌ Not Implemented

### Checklist Results

| Check                                         | Result                                                                                                                      |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Division by zero                              | Guarded in swaps and payouts; possible only for the ranges in L-04                                                          |
| One-time bootstrap, retired deployment rights | Pass. After setup, only the current updater can reconfigure the providers                                                   |
| LP minting and rounding                       | Pass. Minting rounds down; losses above 0.1% are rejected. No overpayment in 20,000 modelled pools                          |
| Same-asset backing                            | Pass for `distributeExcessAssets`, `withdrawExcessAssets` and `doAppCall`; missing for key registration (M-04)              |
| Transaction groups                            | Pass. Transaction arguments are tied to positions directly before the call, and receiver, asset and swap sender are checked |
| Reuse of one deposit by two calls             | Not possible in the reviewed argument layout                                                                                |
| Deleting applications                         | No delete method exists                                                                                                     |
| Price bounds                                  | Pass. Output is limited to the recorded balance                                                                             |
| Flash loans                                   | No path to principal found; H-01 and L-07 are cheaper with temporary capital                                                |

---

## Risk Assessment

### Overall Risk Rating

**Risk Level**: Medium

### Risk Breakdown

| Category                | Risk Level | Description                                                                                |
| ----------------------- | ---------- | ------------------------------------------------------------------------------------------ |
| Smart Contract Security | Medium     | Principal accounting is robust; shared statistics can block swaps                          |
| Economic Model          | High       | Swap fees can be avoided                                                                   |
| Access Control          | Low        | Role checks are consistent; one backing check is missing                                   |
| Data Integrity          | Medium     | Aggregated statistics can be influenced or blocked                                         |
| User Safety             | Medium     | No signed minimum for deposits and withdrawals; incorrect staking pools exist as an option |

### Potential Attack Vectors

1. **Trading without the fee** (H-01)
   - **Likelihood**: High
   - **Impact**: Medium to High; continuous loss of fee income
   - **Mitigation**: None
2. **Blocking swaps of a pair** (M-01)
   - **Likelihood**: Medium; affordable for a motivated party, without direct profit
   - **Impact**: Medium
   - **Mitigation**: None on chain; the provider can be upgraded
3. **Misleading staking pool** (M-02)
   - **Likelihood**: Low
   - **Impact**: High for affected depositors
   - **Mitigation**: Applications can filter pools by price
4. **Price change before a deposit or withdrawal** (M-03)
   - **Likelihood**: Low to Medium
   - **Impact**: Medium
   - **Mitigation**: Documentation for deposits only
5. **Compromised router API** (L-06)
   - **Likelihood**: Low
   - **Impact**: High for the operator account
   - **Mitigation**: Multisignature, if the signers inspect the transactions

---

## Recommendations

### Priority 1 (Critical - Immediate Action Required)

No critical finding.

### Priority 2 (High - Short Term)

1. Free space in the pool program (L-08), then charge the fee on unbalanced deposits (H-01).
2. Use saturating statistics in the pool provider (M-01). This can be released independently.
3. Require price 1 for same-asset pools, and check existing pools (M-02).

### Priority 3 (Medium - Medium Term)

1. Add the backing and pause checks to online key registration (M-04). Until then, check the surplus before running the script.
2. Add deposit and withdrawal methods with minimum outputs (M-03).
3. Allow provider upgrades while paused (L-01).
4. Validate router transactions before signing (L-06).

### Priority 4 (Low - Long Term)

1. Correct self-registration, tolerance and range checks (L-02 to L-04).
2. Make operator scripts resilient to unusual pools (L-05, L-09).
3. Define the reward distribution policy (L-07), and resolve I-01 to I-06.

---

## Testing Recommendations

### Additional Test Scenarios Required

1. **Scenario**: Property test for equal cost of all exchange routes
   - **Purpose**: Prevents H-01 from returning
   - **Priority**: High
   - **Complexity**: Medium
2. **Scenario**: Swaps with statistics counters at their maximum
   - **Purpose**: Statistics cannot block trading
   - **Priority**: High
   - **Complexity**: Medium
3. **Scenario**: Random sequences comparing an offline model with the contract
   - **Purpose**: Detects rounding changes for more decimals and ranges
   - **Priority**: Medium
   - **Complexity**: Medium
4. **Scenario**: Pause matrix for all methods
   - **Purpose**: Documents and enforces the policy
   - **Priority**: Medium
   - **Complexity**: Simple
5. **Scenario**: CI limit for the program size
   - **Purpose**: Keeps space for urgent fixes
   - **Priority**: Medium
   - **Complexity**: Simple

---

## Compliance and Standards

### Algorand Standards Compliance

- [ ] ARC-3: not assessed. LP tokens have no metadata URL
- [x] ARC-4: ABI methods and events are used throughout
- [x] ARC-32: application specifications are generated
- [x] ARC-56: application specifications are generated and used by the typed clients

### General Security Standards

- [x] OWASP Smart Contract Top 10: used as a review aid; not a certification
- [x] DeFi practices: slippage, rounding, oracle and pause controls were considered; see M-01, M-03 and I-05
- [ ] Formal verification: not performed

---

## Appendix

### A. Tools and Resources Used

- `audits/AI-AUDIT-INSTRUCTIONS.md` version 1.1 and the audit template
- `pnpm run test`, `pnpm run compute-bytecode-hashes`, Jest 29, AlgoKit LocalNet
- A temporary BigInt model (`model.js`, `check1.js`, `fuzz.js`, `fuzz2.js`) and a conformance check, not added to the repository

### B. Glossary

- **Base scale**: Internal amounts with 9 decimals.
- **D**: LP tokens in circulation, in base scale.
- **L**: Total liquidity of the pool.
- **Lu / Lb**: Fee liquidity that belongs to LP holders / Biatec.
- **Flat pool**: Pool with equal minimum and maximum price.
- **Fee executor**: Address in the configuration that manages fees, excess assets and key registration.

### C. Related Audits

Earlier reports are in `audits/`. They were not used as input, and the status of their findings was not verified.

### D. Contact Information

- **Auditor Contact**: AI-generated report; contact the repository maintainers. Report vulnerabilities as described in `SECURITY.md`.
- **Report Version**: 1.1 (1.0 with the fix status of H-01 and L-08 added for publication)
- **Last Updated**: 2026-12-23

---

## Disclaimer

This is a point-in-time assessment of the stated commit by an AI model. It cannot guarantee the absence of vulnerabilities, and it does not replace an independent human audit. Code changes require a new assessment. The report is not financial or legal advice.

---

**End of Report**
