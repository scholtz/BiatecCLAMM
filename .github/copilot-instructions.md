# Copilot Instructions for BiatecCLAMM

- **Architecture**: Core smart contracts live in `contracts/*.algo.ts`, written in TEALScript and compiled to TEAL artifacts consumed by generated clients under `contracts/clients`. Front-end oriented wrappers and transaction builders reside in `src/` and re-exported via `src/index.ts` for the published package.
- **Key Contracts**: `BiatecClammPool.algo.ts` governs concentrated liquidity maths (SCALE = 1_000_000_000, LP decimals = 6) and enforces config/identity apps. Config (`BiatecConfigProvider.algo.ts`), identity (`BiatecIdentityProvider.algo.ts`), and pool registry (`BiatecPoolProvider.algo.ts`) set permissions, fees, and box layouts.
- **Generated Clients**: Files in `contracts/clients` are produced by `pnpm run generate-client`; never hand-edit them. Whenever you change TEALScript sources, run `pnpm run compile-contract` followed by `pnpm run generate-client` (or simply `pnpm run build`).
- **Transaction Builders**: Use helpers in `src/biatecClamm/txs` (e.g., `clammAddLiquidityTxs`, `clammCreateTxs`) to assemble properly grouped transactions with required box/app references. These functions add companion pool-provider NOOPs and optional LP opt-ins—mirroring the flow expected by on-chain logic.
- **Sender Shortcuts**: `src/biatecClamm/sender/*` functions wrap the tx builders, fetch global state (fee, price bounds, verification class), and submit signed groups via Algod. Prefer them over hand-rolled submissions when scripting user flows.
- **Box Naming**: Pool-provider boxes follow byte prefixes: `'p'+poolId` for per-pool stats, `'s'+assetA+assetB` for aggregated pairs, `'a'+assetId` for asset metadata, and `'capb*'` segments when streaming approval programs. Reuse helpers in `src/biatecPools` and `src/boxes` to avoid mismatched encodings.
- **Decimals & Scaling**: The contracts convert asset balances into a 1e9 base scale (`assetADecimalsScaleFromBase`, etc.) before computing liquidity or swaps. Maintain this pattern in off-chain math and clamp BigInt rounding the same way tests expect to prevent LP bleed.
- **Identity Enforcement**: Every liquidity and swap method calls `verifyIdentity`, checking the config app for linked identity and minimum verification class. Off-chain helpers must always include `appBiatecConfigProvider` and `appBiatecIdentityProvider` references plus the correct identity box (`getBoxReferenceIdentity`).
- **Fees**: Liquidity fees (`fee`) and Biatec fee share come from config global state and influence liquidity accounting (`LiquidityUsersFromFees`, `LiquidityBiatecFromFees`). Tests assert liquidity strictly increases on swaps; preserve that invariant when adjusting maths.
- **LP Minting vs Fees**: `processAddLiquidity` solves the quadratic that discounts historic `LiquidityUsersFromFees` and floors the positive root before minting LP tokens. Mirror that calculation off-chain (including the floor) so you do not assume `newLiquidity - oldLiquidity` maps 1:1 to minted supply when fees are present.
- **Rounding Expectation**: Flooring the LP mint means immediate withdrawals can trail deposits by a few base units, always in favour of the pool. Tests now assert `delta <= 0` with a tiny negative tolerance; treat any larger deficit as a regression.
- **Testing Workflow**: Jest suites under `__test__/` rely on `algorandFixture()` from `@algorandfoundation/algokit-utils/testing`. They expect Algorand sandbox credentials and call `algokit.Config.configure({ populateAppCallResources: true })`. Run `pnpm run test` for a full compile + test cycle, `pnpm run test:nobuild` after artifacts are fresh, or targeted cases via `pnpm run test:1:nobuild`. Treat green tests as a release gate—never merge without running the affected suites.
- **Test Suites**: Legacy pool specs now live in focused files under `__test__/pool/*.test.ts`, with deterministic inputs stored in `__test__/pool/test-data/*.json` and loaded via `convertToBigInt`. The aggregator `__test__/BiatecClammPool.test.ts` simply imports each module so older commands keep working. When adding coverage, place helpers in `__test__/pool/shared-setup.ts`, keep new data beside the suite, and update the JSON fixtures when scenarios change.
- **Deployment & Scripts**: `pnpm run deploy` (ts-node) and shell scripts in the repo assume sandbox settings from `sandbox_/`; keep them updated when contract interfaces change.
- **Logging**: Use `src/common/getLogger.ts` for Winston-based logging with rotating files if you need persistent logs in CLI scripts.
- **Packaging**: Library consumers import from the built `dist` bundle created by `pnpm run build-package` (tsup). Exported surface is curated in `src/index.ts`; add new utilities there when you want them published.
- **Documentation**: All project documentation should be written in the `docusaurus/docs/` folder using Markdown format. The documentation website is built from this location and published via Docusaurus. Use proper frontmatter, clear headings, and follow the existing documentation structure and style. For translating docs, see the `Documentation Localization` section below.
- **Style & Lint**: Follow AirBnB + Prettier config via `pnpm run lint` / `pnpm run fix`. Most source files use BigInt literals (`1n`) and avoid floating math—stick with that convention.
- **Typical Flow**: Deploy config/identity/pool apps, load CLAMM approval chunks through the pool provider, call `clammCreateTxs` to instantiate pools, run `bootstrapStep2`, then manage liquidity via `clammAddLiquiditySender`/`clammRemoveLiquiditySender` and swaps via `clammSwapSender`.
- **Fixture Pattern**: `__test__/BiatecClammPool.test.ts` drives end-to-end flows through `setupPool`, which funds accounts, compiles approval programs in 1KB chunks, and calls `bootstrapStep2`. Mirror that sequence in new integration tests.
- **Sandbox Funding**: Pool creation expects a 400_000 µAlgo seed payment plus additional 7_000_000 µAlgo to the pool provider; ensure your accounts are prefunded before calling `clammCreateTxs`.
- **Buffer Utilities**: All box names use ASCII prefixes with `algosdk.bigIntToBytes` padding to 8 bytes. Reuse helpers (`getBoxReference*`) instead of building names inline to avoid encoding mistakes.
- **State Access**: When sender helpers read `appClient.state.global.getAll()`, keys surface in camelCase (e.g., `priceMin`); maintain those labels when referencing state to prevent undefined access.
- **Common Pitfalls**: Forgetting to opt into LP tokens, missing box references in grouped transactions, or skipping config app references will cause on-chain assertions (`E_CONFIG`, `ERR-LOW-VER`) seen throughout the TEALScript. Use provided helpers to avoid these errors.

## Staking Pools (Interest-Bearing Tokens)

- **Same Asset Pools**: The contract now allows `assetA.id === assetB.id` to create staking pools where users deposit tokens and earn rewards. These pools generate LP tokens named `B-{AssetName}` (e.g., B-ALGO, B-USDC) with the asset's unit name as the LP token symbol.
- **Native Token Staking**: Set both `assetA` and `assetB` to 0 to create a B-ALGO (or B-VOI, B-ARAMID) staking pool. Configure the pool provider once via `setNativeTokenName` so LP tokens use the correct chain-specific symbol.
- **Asset Staking**: Set both `assetA` and `assetB` to the same ASA ID to create a staking pool for that asset (e.g., B-USDC for staked USDC).
- **Reward Distribution**: Use `clammDistributeExcessAssetsSender` to distribute rewards (staking rewards, interest, fees) that have accrued to the pool. Only the executive fee address can call this method. The rewards increase the pool's liquidity proportionally, so LPs receive more tokens when they withdraw.
- **Testing Staking Pools**: See `__test__/pool/staking.test.ts` for examples of creating and testing staking pools, including reward distribution scenarios.
- **Documentation**: Full staking pool documentation is available in `docusaurus/docs/staking-pools.md`, including use cases, examples, and security considerations.

## Error handling

- On error `couldn't find the default account in KMD` run command `algokit localnet reset` and run tests again

## Documentation Localization

English is the canonical source. Localized files must never introduce content that doesn't first exist in English.

### Workflow (Chunked Translation)

1. Identify a single logical chunk (heading section, paragraph group, list, or table) in the English file under `docusaurus/docs/`.
2. Translate only that chunk for the target locale path: `docusaurus/i18n/<locale>/docusaurus-plugin-content-docs/current/<same-relative-path>.md`.
3. Immediately remove any temporary bilingual duplication; the localized file must contain only the translated prose (keep code, identifiers, product names in English where appropriate).
4. Repeat chunk-by-chunk until the file is complete. Avoid large unreviewed machine translations.

### Frontmatter & Structure

- Preserve frontmatter keys (`id`, `sidebar_position`, etc.). Translate only human-facing `title` / descriptions; never change `id`.
- Keep heading hierarchy identical to English unless a section is intentionally omitted (document the omission in commit message).

### Code Blocks & Inline Elements

- Do NOT translate code, variable names, CLI commands, or JSON keys. Translate only explanatory comments or surrounding prose.
- Maintain language specifiers (`ts, `sh). Do not alter indentation.

### Links, Images, and Assets

- Translate link text; keep URLs unless a locale-specific page exists.
- Translate image alt text; reuse the same image file unless a localized graphic is necessary.

### Glossary & Consistency

- Maintain a per-locale glossary at `docusaurus/i18n/<locale>/glossary.md` (create if absent).
- Update glossary first when introducing new product terms, then propagate.

### Cleaning Up Translations

- Delete any leftover English sentences after translating a chunk—no side-by-side paragraphs in committed files.
- Remove machine translation notes, placeholders like `[TODO-TRANSLATE]`, and reviewer annotations before commit.

### Updating After English Changes

1. Diff English vs localized file.
2. For each changed English chunk: re-translate that chunk, replace the old localized chunk, ensure no duplicated text remains.
3. Commit with message pattern: `docs(<locale>): sync <file> <heading>`.

### Common Pitfalls

- Leaving both English and localized paragraph (fix: delete English in localized file).
- Translating identifiers inside code blocks (keep them).
- Altering frontmatter IDs (breaks links).
- Large unreviewed bulk translations (prefer incremental chunks).

### Commit Hygiene

- One locale per commit unless the change is trivial across all locales.
- Keep commits focused: translation only vs refactor. Refactor always happens in English first.

Following these rules keeps multilingual documentation maintainable, audit-friendly, and in sync with the English canonical source.
