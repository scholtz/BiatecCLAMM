# Security Audit Report: BiatecCLAMM

## Audit Metadata

- **Audit Date**: 2026-12-22
- **Audit Type**: AI Model
- **Repository**: BiatecCLAMM (`projects/BiatecCLAMM`)
- **Git Commit Hash**: `6ab304089032e67a635074e0e277861977d335a8`
- **Git Commit Date**: 2026-12-22 13:02:45 UTC
- **Branch/Tag**: `main`
- **Initial Worktree**: clean
- **Auditor Information**:
  - **AI Model**: Claude Opus 5.6 (`claude-opus-5-6`)
  - **Provider**: Anthropic
  - **Human Auditors**: none
- **Audit Duration**: one session; elapsed time not recorded
- **Audit Scope**: all five contracts in full; SDK, scripts, tests and documentation in part (see [Coverage Matrix](#coverage-matrix))
- **Contract Versions**: `BIATEC-CLAMM-01-06-08`, `BIATEC-PP-01-05-04`, `BIATEC-CONFIG-01-02-01`, `BIATEC-IDENT-01-03-02`

### Contract Bytecode Hashes

Computed with `pnpm run compute-bytecode-hashes` after a fresh, successful build with TEALScript 0.107.2 and algod 5.1.2. All ten hashes were produced. The rebuilt approval and clear programs are byte-identical to the artifacts committed at the audited revision. **No comparison with deployed applications was made.**

**BiatecClammPool.algo.ts** (approval program 8,071 bytes):

- **Approval Program SHA256**: `89a555f1d2d16122f71752e19a3e6d1d011d6ef8a508c7e9aea6259f732bb07b`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**BiatecConfigProvider.algo.ts** (793 bytes):

- **Approval Program SHA256**: `15bdcb6eb3d4369ce55525f4453c7642f4a2e72f041316124dec8b49c88e0872`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**BiatecIdentityProvider.algo.ts** (1,762 bytes):

- **Approval Program SHA256**: `349f9a336ce345098b9fc6f768fa2a5ee7d45e1917419bb9880973218d3c5b72`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**BiatecPoolProvider.algo.ts** (5,837 bytes):

- **Approval Program SHA256**: `de7c5805c1cfefd1dea0f11f9f56191a7b7c795d396917085b941c844c126f11`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

**FakePool.algo.ts** (136 bytes, test helper):

- **Approval Program SHA256**: `b303c1c803a3a56e7c04a6246861110f3ec38c7c28fabe1602d01a9b69feb1a7`
- **Clear Program SHA256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`

---

## Executive Summary

The full test suite passes (160 of 160). No path was found by which an unprivileged account can directly withdraw another user's funds from a correctly priced, already well-funded pool. Access control, configuration checks, inner-transaction fees and narrowing casts were sound where reviewed.

The main problem is **H-01**: LP tokens are always issued in steps of 0.000001 LP, however much each step is worth. In a pool with almost no circulating LP, the value of one step can be raised by accrued fees. The next depositor is then rounded down by up to about 25% of the deposit, and the existing holder gains it. The existing `LP-ZERO-ERR` check does not prevent this, and the depositor cannot set a minimum LP amount.

| Severity      | Count |
| ------------- | ----- |
| Critical      | 0     |
| High          | 1     |
| Medium        | 6     |
| Low           | 8     |
| Informational | 4     |

| ID   | Title                                                                      | Severity | Evidence                     | Reported before?                     |
| ---- | -------------------------------------------------------------------------- | -------- | ---------------------------- | ------------------------------------ |
| H-01 | Deposit rounding can transfer up to ~25% of a deposit to a tiny LP holder  | High     | Offline model                | **New**                              |
| M-01 | Same-asset pools accept a price other than 1                               | Medium   | LocalNet + offline model     | 2026-11-12 L-07 (raised to Medium)   |
| M-02 | Unbalanced deposit plus withdrawal avoids the swap fee                     | Medium   | LocalNet + offline model     | 2026-11-02 M-01, 2026-11-12 M-01     |
| M-03 | Trade statistics overflow blocks swaps for a whole asset pair              | Medium   | Static                       | 2026-11-12 M-02                      |
| M-04 | Deposits and withdrawals have no minimum-output argument                   | Medium   | Static                       | 2026-09-07 M-01, 2026-11-12 M-04     |
| M-05 | Online key registration can spend LP-backed native funds                   | Medium   | Static                       | 2026-11-12 M-03                      |
| M-06 | Fee-executor script signs router-supplied transactions unchecked           | Medium   | Static                       | 2026-11-12 M-05                      |
| L-01 | Zero-fee and extreme-price pools reject valid swaps and final exits        | Low      | Offline model                | Final exits: 2026-11-02 M-02         |
| L-02 | Pool creation accepts unusable price settings                              | Low      | LocalNet + offline model     | **New**                              |
| L-03 | Lump-sum reward distribution can be captured by short-term deposits        | Low      | Static                       | Not found in the reports searched    |
| L-04 | Pool registration can be displaced; unregistered pools accept deposits     | Low      | Static                       | 2026-09-26 H-01, 2026-11-12 L-02     |
| L-05 | Pause coverage is inconsistent                                             | Low      | Static                       | 2026-09-26 M-03, 2026-11-12 L-04     |
| L-06 | Identity provider: expiry, roles, fee multiplier and storage funding       | Low      | Static                       | 2026-09-26, 2026-11-12 L-06          |
| L-07 | Aggregate price data can be set by any pool creator                        | Low      | Static                       | 2026-09-26 M-07, 2026-11-12 L-03     |
| L-08 | `getPools` ignores its filters                                             | Low      | Static                       | Not found in the reports searched    |

**The contract source has not changed since 2026-09-28**, so findings from the November 2026 reports still apply. All six Medium findings were already open then, M-01 as a Low. They are repeated because they remain unfixed.

**Overall risk: High until H-01 is fixed, Medium afterwards.**

**Main recommendation**: require every deposit to mint at least 1,000 LP micro-units. This is one constant in an existing assertion and limits the rounding loss to 0.1%. It matters that the fix is small, because the pool program has only 121 bytes left (I-01).

---

## Scope and Methodology

### Coverage Matrix

| Component                                        | Coverage          | Notes                                                                                             |
| ------------------------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------- |
| `contracts/BiatecClammPool.algo.ts`              | Full              | Every method read. TEAL inspected for inner fees and narrowing casts only                         |
| `contracts/BiatecPoolProvider.algo.ts`           | Full              |                                                                                                   |
| `contracts/BiatecConfigProvider.algo.ts`         | Full              |                                                                                                   |
| `contracts/BiatecIdentityProvider.algo.ts`       | Full              |                                                                                                   |
| `contracts/FakePool.algo.ts`                     | Full              | Not deployed                                                                                      |
| `src/biatecClamm/txs`                            | Partial           | Bootstrap and offline key registration builders not reviewed                                      |
| `src/biatecClamm/sender`                         | Partial           | Add-liquidity, swap and create senders reviewed                                                   |
| `src/common`                                     | Partial           | 8 of 12 files reviewed                                                                            |
| `src/bin`                                        | Partial           | 3 scripts reviewed, 1 in part (`clamm-pool-withdraw-biatec-fees-to-all-pools.ts`), 10 not reviewed |
| `src/biatecPools`, `src/getConfig.ts`            | Partial           | Two box-reference helpers and `getConfig` reviewed                                                |
| `src/boxes`, `src/ticks`, `src/ipfs`, token tools | **Not reviewed** | Tick tests passed                                                                                 |
| `__test__`                                       | Partial           | All tests run; names reviewed for gaps, bodies mostly not reviewed                                |
| Documentation                                    | Partial           | README, SECURITY, threat model, staking, fee, rounding, integration; others skimmed or not read   |
| Dependencies                                     | **Not reviewed**  | No vulnerability scan was run                                                                     |
| Deployed applications                            | **Not reviewed**  | No mainnet, Voi or testnet state was read                                                         |

### Methodology

1. Manual review of the contracts without opening earlier reports. Some exposure was unavoidable: source comments, test names, the documentation and the threat model mention earlier findings. The earlier reports were searched only after the findings were settled, to fill in the last column of the table above.
2. Fresh build and full test run.
3. An offline integer port of the pool arithmetic, used to compare entitlements before and after operations. A randomized run covered 60 combinations of decimals, price range and fee, with up to 25 operations in each of 150 pools per combination.
4. A temporary LocalNet test using new accounts to check bootstrap validation, LP issuance and fee state. It was deleted afterwards. No exploit was executed on any network.

Severity follows the framework in `AI-AUDIT-INSTRUCTIONS.md`. The project's own threat model (`.oss-scanner/threat_model.md`) was used to separate intended design from defects.

### Verification Notes

| Item             | Result                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| Command          | `pnpm run test` (contract build, client generation and Jest)                                            |
| Test suites      | `Test Suites: 35 passed, 35 total`                                                                      |
| Tests            | `Tests: 160 passed, 160 total`, exit code 0                                                             |
| Known failure    | One test uses `test.failing`: `clammAddLiquiditySender` always adds an LP opt-in                        |
| Environment      | Windows 11, Node 26.13.0, pnpm 11.10.0, Jest 29.7.0, TypeScript 5.9.3, algosdk 3.9.0, AlgoKit CLI 2.10.2 |
| Network          | Existing shared AlgoKit LocalNet, not reset                                                             |
| Worktree effects | The build changed only line endings in five ARC-56 files; these were restored                           |

**Limitations**: the offline model is a re-implementation, not the AVM. It does not model opcode budgets or the provider call. H-01 and L-01 rest on it and should be confirmed with contract tests. Coverage metrics were not collected.

---

## Findings

### Critical Severity Issues

None identified.

### High Severity Issues

#### [H-01] Deposit rounding can transfer up to ~25% of a deposit to a tiny LP holder

**Severity**: High. A depositor can lose a substantial part of a deposit, but only in a pool with almost no circulating LP.
**Status**: Open
**Confidence**: Offline model and static analysis; not executed on chain
**Component**: BiatecClammPool
**File**: `contracts/BiatecClammPool.algo.ts:692-713` (`processAddLiquidity`), with `:1031` and `:1078` (`swap`)

**Invariant**: depositing and immediately withdrawing should return the deposit less negligible rounding. The documentation states a loss below 0.0001%.

**Evidence**: a deposit that adds `delta` liquidity is issued `delta * D / (D + Lu)` LP, rounded down to a whole micro-LP. `D` is circulating LP and `Lu` is fee liquidity owned by LP holders. The code comment calls the remainder "< 1e-6 LP" and "plain rounding". That is true of the number of LP tokens, but not of their value: each micro-LP is worth `(D + Lu) / D`, which has no upper limit.

`Lu` can become very large relative to `D`. When a swap input exceeds what the pool can pay out, the output is capped and the whole excess is booked as fee liquidity. A holder of one micro-LP can therefore hold a claim worth many whole tokens.

Model results for a flat 1:1 pool with 6-decimal assets, where one micro-LP is in circulation:

| Protocol fee | Value of existing micro-LP | New deposit | Returned to depositor | Depositor loss | Net result for existing holder |
| ------------ | -------------------------- | ----------- | --------------------- | -------------- | ------------------------------ |
| 0%           | 1,000                      | 1,990       | 1,495                 | 24.9%          | +495                           |
| 20%          | 800                        | 1,592       | 1,196                 | 24.9%          | +196                           |
| 20%          | 800                        | 1,200       | 1,000                 | 16.7%          | 0                              |
| 50%          | 500                        | 995         | 747.5                 | 24.9%          | −252.5                         |

Deposits worth less than one micro-LP are rejected with `LP-ZERO-ERR`, so they are safe but cannot enter the pool.

**Prerequisites and Impact**:

- The pool has almost no circulating LP, as in a new pool or one that nearly everyone has left. Pools with normal LP supply are not affected.
- The existing holder must commit capital first. At the 20% protocol fee used by the repository's scripts, that costs 20% of the capital, so it only pays when the later deposit is large enough.
- The depositor has no on-chain protection, because `addLiquidity` has no minimum LP argument (M-04).
- As a side effect, the pool becomes unusable for smaller deposits. Only one pool can be registered per configuration, so that configuration is blocked too.

**Recommendation**: at `:704`, change `assert(lpTokensToSend > 0, ...)` to require at least 1,000 micro-LP. The rounding loss is then below 0.1% of any accepted deposit. The minimum deposit becomes 0.001 LP. No ABI change is needed. Permanently locking a small amount of LP on the first deposit would also address the blocked-pool side effect, but needs more program space.

**Defensive Acceptance Criteria**: for any reachable `D` and `Lu`, an accepted deposit followed by immediate withdrawal returns at least 99.9% of its liquidity value. Deposits that cannot meet this are rejected with no state change.

**Limitations**: whether any live pool is currently in this state was not checked.

---

### Medium Severity Issues

#### [M-01] Same-asset pools accept a price other than 1

**Severity**: Medium. Depositors can lose funds, but only in a pool created with a wrong price, which is visible on chain.
**Status**: Open
**Confidence**: Bootstrap and LP issuance observed on LocalNet; withdrawal result from the offline model
**Component**: BiatecClammPool
**File**: `contracts/BiatecClammPool.algo.ts:227-231`

**Invariant**: in a staking pool both sides hold the same asset, so equal amounts must earn equal LP.

**Evidence**: `docusaurus/docs/staking-pools.md` says the contract enforces `priceMin = priceMax = currentPrice = SCALE`. It only checks `priceMin === priceMax`. On LocalNet, a native staking pool with price 2 was accepted. Depositing 10 ALGO minted 10 LP on side B and 20 LP on side A.

In the model, with an existing deposit of 100 on side B, a new deposit of 100 on side A can be withdrawn as 133.33. The existing holder is left with 66.67. If the existing holder deposited 100 on each side, the new deposit returns 120.

**Prerequisites and Impact**: anyone can create such a pool. It is registered, listed by `getPools`, and its LP token has the same name as a correct one (for example `bAlgo`). Users must deposit into it to be harmed.

**Recommendation**: require `priceMin === SCALE` for same-asset pools. In the SDK, reject or hide same-asset pools with another price. Check the registry for existing ones.

**Defensive Acceptance Criteria**: same-asset bootstrap succeeds only at price 1, and equal deposits on either side mint equal LP.

#### [M-02] Unbalanced deposit plus withdrawal avoids the swap fee

**Severity**: Medium. LP and protocol fee income can be avoided; principal is not at risk.
**Status**: Open (repeat)
**Confidence**: Unchanged fee state observed on LocalNet; amounts from the offline model
**Component**: BiatecClammPool
**File**: `contracts/BiatecClammPool.algo.ts:445`, `:667`, `:769`

**Invariant**: exchanging one asset for the other should cost the pool fee, whichever method is used.

**Evidence**: `addLiquidity` accepts any ratio and charges no fee. Withdrawal returns both assets in the pool's new ratio, so the combination is a swap. On LocalNet, a one-sided deposit and withdrawal in a 1% fee pool moved the price from 0.99999 to 0.97248 while both fee balances stayed at 0.

Model comparison for the same net input, with a 1% pool fee and the default 2x multiplier for unregistered users:

| Pool                    | Net input | Output through deposit and withdrawal | Output through `swap` |
| ----------------------- | --------- | ------------------------------------- | --------------------- |
| Range 0.5–2, 1M + 1M    | 9,915.49  | 9,886.78                              | 9,689.60              |
| Flat price 1, 1M + 1M   | 9,900.99  | 9,900.99                              | 9,702.97              |

**Impact**: informed traders can use LP liquidity without paying for it. These trades are also missing from the trade statistics.

**Recommendation**: charge the swap fee on the unbalanced part of a deposit, or accept only proportional deposits once a pool is funded. Program space makes this a larger change (I-01). If it is accepted as design, document it for LPs.

**Defensive Acceptance Criteria**: for the same net input, deposit plus withdrawal must not return more than `swap`.

#### [M-03] Trade statistics overflow blocks swaps for a whole asset pair

**Severity**: Medium. Swaps stop, but withdrawals continue to work.
**Status**: Open (repeat)
**Confidence**: Static evidence
**Component**: BiatecPoolProvider
**File**: `contracts/BiatecPoolProvider.algo.ts:769-770`, `:975-976`; caller `contracts/BiatecClammPool.algo.ts` (`swap`)

**Invariant**: informational statistics must not prevent trading.

**Evidence**: volumes are `uint64` values with 9 decimals, so the limit is about 18.4 billion whole tokens. AVM addition fails on overflow, and `swap` calls `registerTrade` in the same transaction. The aggregate box is shared by all pools of the same ordered pair, and its longest period is 365 days. A single trade above the limit also fails.

**Prerequisites and Impact**: pairs with very low-priced tokens can reach the limit through ordinary trading. Anyone can also build up volume by trading against their own zero-fee pool for the same pair, since that pool feeds the shared box. Swaps in every pool for that pair would then fail until the next period starts or the provider is upgraded.

**Recommendation**: cap the counters at the maximum value instead of letting them overflow, for both the pool and aggregate boxes. This change belongs in the provider, which has room for it.

**Defensive Acceptance Criteria**: a swap succeeds when a counter is already at its maximum.

#### [M-04] Deposits and withdrawals have no minimum-output argument

**Severity**: Medium
**Status**: Open (repeat)
**Confidence**: Static evidence
**Component**: BiatecClammPool, SDK
**File**: `contracts/BiatecClammPool.algo.ts:445`, `:769`

**Invariant**: a signed transaction should set the worst acceptable result.

**Evidence**: `swap` accepts `minimumToReceive`. `addLiquidity` and `removeLiquidity` have no equivalent, and neither do their SDK builders.

**Impact**: if the pool changes between signing and execution, the user can receive less LP or a different asset mix. This leaves users unprotected against H-01. For unbalanced deposits, it also allows an unfavourable implicit conversion.

**Recommendation**: add a minimum LP amount for deposits and minimum amounts of both assets for withdrawals. To keep existing clients working, add new methods if space permits. Until then, integrators can add a final check to the transaction group through a separate application.

**Defensive Acceptance Criteria**: the group is rejected without state changes if any minimum is missed.

#### [M-05] Online key registration can spend LP-backed native funds

**Severity**: Medium. Requires the fee-executor role, which is not meant to have access to user liquidity.
**Status**: Open (repeat)
**Confidence**: Static evidence, confirmed in the generated TEAL
**Component**: BiatecClammPool
**File**: `contracts/BiatecClammPool.algo.ts:1321-1337`

**Invariant**: privileged spending must leave recorded balances fully backed.

**Evidence**: the pool pays the `fee` chosen by the caller. Unlike `withdrawExcessAssets` and `doAppCall`, this method does not call `ensurePoolBalancesWithinHoldings` afterwards. It is the only inner transaction in the pool with a caller-chosen fee and no such check. The operator script uses a fee of 2 ALGO.

**Impact**: if a native pool has less untracked ALGO than the fee, the difference comes from LP funds, and the last withdrawals can fail. A mistaken fee value could destroy much more.

**Recommendation**: call `ensurePoolBalancesWithinHoldings` after the registration.

**Defensive Acceptance Criteria**: registration succeeds when the fee is covered by excess funds and is rejected otherwise.

#### [M-06] Fee-executor script signs router-supplied transactions unchecked

**Severity**: Medium. Requires a compromised router service or connection, but exposes a privileged account.
**Status**: Open (repeat)
**Confidence**: Static evidence
**Component**: Operator tooling
**File**: `src/common/executeRouterSwap.ts`, used at `src/bin/clamm-pool-withdraw-biatec-fees-to-all-pools.ts:383` and `:395`

**Invariant**: a signer should approve only the intended swap.

**Evidence**: transactions returned by the router API are decoded, regrouped and signed. Sender, receiver, amount, fee, rekey and close-out fields are not checked. `receiveMinimum` is sent to the API, but the returned transactions are not checked for it. The quote comes from the same API.

**Impact**: a malicious response could empty the account or transfer its control through a rekey. The same signer withdraws protocol fees, so this can expose the fee-executor role.

**Recommendation**: before signing, reject rekey and close-out fields, unexpected senders, high fees and unknown applications. Check that total outgoing amounts match the request. Simulate the group and check the received amount. Use a separate low-value account for these swaps.

**Defensive Acceptance Criteria**: unit tests with altered responses are rejected before the signer is called.

---

### Low Severity Issues

#### [L-01] Zero-fee and extreme-price pools reject valid swaps and final exits

**Status**: Open
**Confidence**: Offline model
**File**: `contracts/BiatecClammPool.algo.ts:740-757`, `:807-820`

**Evidence**: a small calculated drop in liquidity is tolerated up to `scaleA * scaleB + scaleA + scaleB`. This depends only on asset decimals. The actual rounding error also depends on the price range and the size of the balances. For two 9-decimal assets the allowance is just 3 units.

| Simulated pools                            | Swaps rejected with `ERR-LIQ-DROP` |
| ------------------------------------------ | ---------------------------------- |
| 9/9 decimals, zero fee, prices near 1      | 31–38%                             |
| 6/6 decimals, zero fee, range 1.0000–1.0001 | about 8%                          |
| Range 0.000001–0.000002, fee 0.01%         | 0–15% depending on decimals        |
| Fee 0.01% or more, prices near 1           | none                               |

Separately, rounding can leave total liquidity slightly below what LP holders are owed. In up to about 6% of simulated zero-fee or extreme-price exits, a full withdrawal failed on underflow, typically for the last holder. Withdrawing slightly less should succeed, leaving only dust, but this was not modelled.

**Recommendation**: base the allowance on the price range and balance size, or require a small minimum fee. Limit each payout to the recorded balance.

#### [L-02] Pool creation accepts unusable price settings

**Status**: Open
**Confidence**: `currentPrice` acceptance observed on LocalNet; the rest from the offline model and static analysis
**File**: `contracts/BiatecClammPool.algo.ts:237`, `:267`, `:727`, `:1567-1573`; `contracts/BiatecPoolProvider.algo.ts:642`

**Evidence**:

- `currentPrice` is not checked against the price range. A value of 2^64 − 1 was accepted for a pool with range 0.5–2. It is also published as the pair's first `latestPrice`.
- In a flat-price pool, deposits do not update `currentPrice`. With such a value, the first swap overflows in `priceFrom + priceTo`, and swaps fail until the fee executor distributes excess assets.
- When `priceMin` and `priceMax` differ but have the same rounded square root, for example 1.000000000 and 1.000000001, every deposit fails with a division by zero. The pool can never be used, but its configuration stays registered.

**Recommendation**: require `priceMin <= currentPrice <= priceMax`, and require different square roots whenever the prices differ.

#### [L-03] Lump-sum reward distribution can be captured by short-term deposits

**Status**: Open / policy clarification
**Confidence**: Static evidence
**File**: `contracts/BiatecClammPool.algo.ts:1201`

**Evidence**: `distributeExcessAssets` credits accumulated rewards to whoever holds LP at that moment. Deposits and withdrawals have no fee or holding period, and a staking pool has no price risk.

**Impact**: someone who deposits shortly before a predictable distribution and leaves afterwards takes a share earned by long-term holders.

**Recommendation**: distribute often and in small amounts, avoid a predictable schedule, or release rewards gradually. Describe the behaviour in the staking documentation.

#### [L-04] Pool registration can be displaced; unregistered pools accept deposits

**Status**: Open (repeat)
**Confidence**: Static evidence
**File**: `contracts/BiatecPoolProvider.algo.ts:460-508`; `contracts/BiatecClammPool.algo.ts:309-320`, `:445`

**Evidence**: a new pool can be registered only while it is among the ten most recent deployments. The SDK sends deployment and registration separately. Ten other deployments in between, at about 5 ALGO each, make registration permanently impossible. `addLiquidity` does not check `setupFinished`, so such a pool still accepts deposits although its swaps always fail. Withdrawals work.

**Recommendation**: require `setupFinished` in `addLiquidity`. Consider a box per pending pool instead of the ten-entry list.

#### [L-05] Pause coverage is inconsistent

**Status**: Open (repeat) / policy clarification
**Confidence**: Static evidence

The configuration contract says pausing suspends all services, including identity changes. These methods do not check it:

| Contract | Methods without a pause check                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------- |
| Pool     | `sendOnlineKeyRegistration` (the offline version does check), `reconcileLiquidity`, `updateApplication`, `bootstrapStep2` |
| Provider | `registerPool`, `registerTrade`, `loadCLAMMContractData`                                             |
| Identity | `selfRegistration`, `setInfo`                                                                        |
| Config   | `sendOnlineKeyRegistration`, `withdrawExcessAssets`                                                  |

The provider and identity `updateApplication` methods are blocked while paused, but the pool's is not. An emergency fix to those two contracts therefore requires unpausing first.

**Recommendation**: document the intended behaviour of every method, then align the code and add tests for it. Allow upgrades while paused.

#### [L-06] Identity provider: expiry, roles, fee multiplier and storage funding

**Status**: Open (repeat) / policy clarification
**Confidence**: Static evidence; an existing test documents the expiry behaviour
**File**: `contracts/BiatecIdentityProvider.algo.ts:189`, `:247`, `:290`

- `kycExpiration` and `investorForExpiration` are stored but never enforced. An expired user keeps access until the record is changed.
- `governor` and `verificationSetter` have no powers. `engagementSetter` alone controls verification, locks and fees.
- `setInfo` does not limit `feeMultiplier`. If the resulting fee exceeds 100%, every swap by that user fails.
- Anyone can call `selfRegistration` for any address. The contract's own ALGO funds the storage, so its spare balance can be used up, blocking new records until it is topped up.

**Recommendation**: decide and document the expiry policy, separate or remove the unused roles, limit the multiplier, and require the sender to be the registered user and to fund the storage.

#### [L-07] Aggregate price data can be set by any pool creator

**Status**: Open (repeat)
**Confidence**: Static evidence
**File**: `contracts/BiatecPoolProvider.algo.ts:514-518`, `:848`

**Evidence**: all registered pools for a pair feed the shared price and volume data, and anyone can create a pool and trade in it. The first pool also sets the initial price without validation (L-02). The integration guide warns about manipulation, but a published blog post calls the feed "manipulation-resistant" and another guide calls it "oracle-grade".

**Recommendation**: correct those statements. Tell integrators to query selected pools instead of the aggregate.

#### [L-08] `getPools` ignores its filters

**Status**: Open
**Confidence**: Static evidence
**File**: `src/biatecClamm/getPools.ts:4-10`, `:19-62`

**Evidence**: the function accepts `assetId`, `verificationClass` and `fee`, and the documentation presents it as a way to find pools by asset or class. It uses none of them and returns every pool.

**Impact**: an integrator who trusts the filter may select a pool for the wrong asset, fee or verification class.

**Recommendation**: apply the filters or remove them. The operator scripts pass `assetId: 0n` to mean all pools, so treat that case deliberately.

---

### Informational Issues

#### [I-01] The pool program has 121 bytes left

The approval program is 8,071 of 8,192 bytes. `deployPool` also loads only two 4,096-byte template boxes, although three can be uploaded. Fixes to the pool contract should be made in priority order and measured after each step. Shortening the remaining long assertion messages does not help, because they are not part of the program; removing duplicated logic does.

#### [I-02] Reward examples convert decimals incorrectly

`README.md:159` divides by `assetDecimals`, and `docusaurus/docs/staking-pools.md:89` uses `SCALE / assetDecimals`. Read as a decimal count of 6, this gives a result about 166,667 times too large. The contract's backing check normally rejects it. Use `10 ** (9 - decimals)`.

#### [I-03] New native pools start below the 1 ALGO reserve

`deployPool` funds a pool with 0.45 ALGO, while backing checks reserve 1 ALGO (`:35`). In native pools, `withdrawExcessAssets`, `distributeExcessAssets` and `doAppCall` therefore fail until at least 0.55 ALGO of extra funds arrive. The design is deliberate and documented in the code. Operators should be told about the top-up.

#### [I-04] No tests run in CI

The only workflow publishes the package and does not run any tests. Add the build, the offline tests and a check that generated artifacts match the source.

---

## Missing Test Scenarios

1. **Deposit into a pool with minimal LP supply and large accrued fees (H-01)**
   - **Risk Level**: High
   - **Current Coverage**: Partial. Existing tests cover zero LP and odd-sized deposits, not a high value per micro-LP
   - **Recommendation**: check the round-trip loss limit over many values of `D` and `Lu`
2. **Same-asset pool with a flat price other than 1 (M-01)**
   - **Risk Level**: Medium
   - **Current Coverage**: Only unequal minimum and maximum prices are tested
   - **Recommendation**: expect bootstrap to fail
3. **Unbalanced deposit and withdrawal compared with a swap (M-02)**
   - **Risk Level**: Medium
   - **Current Coverage**: None
   - **Recommendation**: compare outputs for bounded and flat pools
4. **Statistics counters at their maximum (M-03)**
   - **Risk Level**: Medium
   - **Current Coverage**: None
   - **Recommendation**: confirm that swaps continue
5. **Key registration fee above the available excess (M-05)**
   - **Risk Level**: Medium
   - **Current Coverage**: None
   - **Recommendation**: expect rejection, on an isolated network
6. **Altered router responses (M-06)**
   - **Risk Level**: Medium
   - **Current Coverage**: None
   - **Recommendation**: unit tests for each forbidden field
7. **Zero-fee pools with 9-decimal assets, and full exit of all holders (L-01)**
   - **Risk Level**: Low
   - **Current Coverage**: One zero-fee scenario
   - **Recommendation**: randomized tests over decimals and ranges
8. **Invalid price settings at bootstrap (L-02)**
   - **Risk Level**: Low
   - **Current Coverage**: None
   - **Recommendation**: test out-of-range prices and nearly equal bounds

---

## Documentation Gaps

1. **Area**: Rounding and fee fairness
   - **Issue**: the stated maximum loss does not hold in the H-01 case
   - **Risk**: users and integrators rely on it
   - **Recommendation**: state the conditions, and update after the fix
2. **Area**: Staking pools
   - **Issue**: claims that the 1:1 price is enforced; still says `nativeTokenName` sets LP names, though the contract now uses the genesis hash; incorrect decimal conversion (I-02)
   - **Risk**: users may trust a mispriced pool
   - **Recommendation**: correct all three
3. **Area**: Price data
   - **Issue**: contradictory statements about manipulation (L-07)
   - **Risk**: unsafe use as an oracle
   - **Recommendation**: use the integration guide's warning everywhere
4. **Area**: Liquidity provider risks
   - **Issue**: no mention of fee-free conversion (M-02), missing minimums (M-04) or reward timing (L-03)
   - **Risk**: LPs overestimate their income and protection
   - **Recommendation**: add a risk section
5. **Area**: README links
   - **Issue**: links point to `docs/`, which contains only `publishing.md`; the guides are in `docusaurus/docs/`
   - **Risk**: security guidance is hard to find
   - **Recommendation**: fix the links

---

## Security Best Practices

| Practice                   | Status | Notes                                                                                              |
| -------------------------- | ------ | -------------------------------------------------------------------------------------------------- |
| Input validation           | ⚠️     | Applications, assets and transfers are checked; price settings are not (M-01, L-02)                |
| Access control             | ✅     | Privileged methods check roles from the stored configuration                                       |
| Reentrancy protection      | ✅     | The AVM does not allow an application to be re-entered                                             |
| Integer overflow/underflow | ⚠️     | Pool arithmetic uses `uint256` and casts are checked; statistics can overflow (M-03)               |
| Error handling             | ⚠️     | Failures are atomic; some valid operations are rejected (L-01)                                     |
| Gas optimization           | ⚠️     | Program space is nearly exhausted (I-01)                                                           |
| Event logging              | ⚠️     | Swaps are logged; liquidity and administrative actions have no events                              |
| Code documentation         | ⚠️     | Detailed, but contains large commented-out blocks and some incorrect claims                        |
| Test coverage              | ⚠️     | Broad functional tests; the gaps are listed above                                                  |

Legend: ✅ Implemented | ⚠️ Partially Implemented | ❌ Not Implemented

**Controls checked and found sound**

- Bootstrap can run only once, through the provider's own deployment, with the registered configuration.
- Swap, deposit and withdrawal verify the configuration, identity provider, assets and receiver. Swap also verifies the payer.
- All pool inner transactions set their fee to zero except key registration and `doAppCall`. The latter checks backing afterwards.
- Only registered pools can write trade statistics, and only under their own ID, because the pool's box must already exist. This is stricter than the threat model describes.
- Same-asset pools check both sides together against the single holding.
- In the randomized model run, an immediate deposit and withdrawal never left the pool with less of both assets. This does not test for one-sided conversion (M-02) or the H-01 starting state.

---

## Risk Assessment

### Overall Risk Rating

**Risk Level**: High until H-01 is fixed; Medium afterwards

### Risk Breakdown

| Category                | Risk Level | Description                                                              |
| ----------------------- | ---------- | ------------------------------------------------------------------------ |
| Smart Contract Security | High       | H-01 affects deposits into nearly empty pools                            |
| Economic Model          | Medium     | Fees can be avoided (M-02); rewards can be captured (L-03)               |
| Access Control          | Low        | Checks are consistent; authority is concentrated in a few roles by design |
| Data Integrity          | Medium     | Statistics can block swaps and be influenced by anyone                   |
| User Safety             | Medium     | Deposits and withdrawals have no minimums; mispriced staking pools exist as an option |

### Potential Attack Vectors

1. **Attack Vector**: rounding loss on a deposit into a nearly empty pool (H-01)
   - **Likelihood**: Low to Medium
   - **Impact**: High
   - **Mitigation**: only the zero-LP check today
2. **Attack Vector**: mispriced staking pool (M-01)
   - **Likelihood**: Low
   - **Impact**: High for its depositors
   - **Mitigation**: price is visible on chain
3. **Attack Vector**: fee avoidance (M-02)
   - **Likelihood**: High
   - **Impact**: Medium
   - **Mitigation**: none
4. **Attack Vector**: blocking swaps for a pair (M-03)
   - **Likelihood**: Low, higher for low-priced tokens
   - **Impact**: Medium
   - **Mitigation**: counter resets and provider upgrade
5. **Attack Vector**: compromised router service (M-06)
   - **Likelihood**: Low
   - **Impact**: High for the operator account
   - **Mitigation**: none in the script

---

## Recommendations

### Priority 1 (Critical - Immediate Action Required)

No critical findings.

### Priority 2 (High - Short Term)

1. Require a minimum mint of 1,000 micro-LP and add the H-01 tests.
2. Until pools are upgraded, have the frontend warn about or block deposits into pools with very little circulating LP.
3. Check live pools for the H-01 condition and for same-asset pools with a price other than 1.

### Priority 3 (Medium - Medium Term)

1. Require price 1 for same-asset pools (M-01).
2. Add the backing check after key registration (M-05).
3. Cap statistics counters in the provider (M-03).
4. Validate router transactions before signing (M-06).
5. Free program space, then add minimum outputs (M-04).
6. Decide whether to charge for unbalanced deposits (M-02).

### Priority 4 (Low - Long Term)

1. Validate price settings and `setupFinished` (L-02, L-04).
2. Rework the rounding allowance (L-01).
3. Define the pause and identity policies (L-05, L-06).
4. Fix `getPools`, the documentation and CI (L-07, L-08, I-02, I-04).

---

## Testing Recommendations

1. **Scenario**: randomized deposit, swap and withdrawal sequences with several users
   - **Purpose**: verify that no user gains at another's expense
   - **Priority**: High
   - **Complexity**: Medium
2. **Scenario**: comparison of an offline model with the compiled contract
   - **Purpose**: allow large randomized runs without a network
   - **Priority**: Medium
   - **Complexity**: Medium
3. **Scenario**: every mutating method while paused
   - **Purpose**: lock down the pause policy
   - **Priority**: Medium
   - **Complexity**: Simple
4. **Scenario**: opcode budget at extreme balances and prices
   - **Purpose**: not covered by this audit
   - **Priority**: Medium
   - **Complexity**: Medium

---

## Compliance and Standards

### Algorand Standards Compliance

- [ ] ARC-3: not assessed
- [x] ARC-4: ABI methods and artifacts generated
- [x] ARC-32: specification generated
- [x] ARC-56: specification generated and used for the hashes
- [ ] ARC-14: header construction read; interoperability not assessed

### General Security Standards

- [ ] OWASP Smart Contract Top 10: used informally, no formal assessment
- [ ] DeFi Security Best Practices: partly met; M-03 and M-04 are gaps

---

## Appendix

### A. Tools and Resources Used

- TEALScript 0.107.2, AlgoKit LocalNet, Jest 29.7.0
- Offline BigInt model of the pool arithmetic, written for this audit and not committed
- Audit instructions v1.1, the project threat model and the project documentation

### B. Glossary

- **Base scale**: internal amounts with 9 decimals
- **D**: LP tokens in circulation
- **L**: total pool liquidity
- **Lu / Lb**: fee liquidity owned by LP holders / by Biatec
- **Micro-LP**: the smallest LP token unit, 0.000001 LP
- **Flat-price pool**: a pool whose minimum and maximum prices are equal

### C. Related Audits

Searched after the findings were settled: the 2026-04-30 to 2026-11-12 reports in this directory. The closest is `2026-11-12-audit-report-ai-claude-fable-5-2.md`, which covers the same contract source. "New" means the search found no equivalent finding. The earlier reports were not re-verified in full.

### D. Contact Information

- **Auditor Contact**: through the repository maintainers
- **Report Version**: 1.0
- **Last Updated**: 2026-12-22

---

## Disclaimer

This report describes the source code at one commit. It was produced by an AI model without human review. It does not guarantee that the system is free of vulnerabilities, and it is not financial or legal advice. Any code change requires a new assessment. An independent human audit is recommended before significant funds are placed at risk.

---

**End of Report**
