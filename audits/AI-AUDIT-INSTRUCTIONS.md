# AI Audit Instructions

## Purpose

This document provides comprehensive guidelines for AI models to conduct professional security audits of the BiatecCLAMM concentrated liquidity AMM smart contract system.

---

## Prerequisites

Before conducting the audit, ensure you have:

1. **Access to the complete repository structure**
2. **Understanding of the technology stack**:
   - Algorand blockchain and AVM (Algorand Virtual Machine)
   - TEALScript smart contract language
   - TypeScript for client libraries
   - Concentrated Liquidity AMM mathematics
3. **Familiarity with DeFi security principles**
4. **Knowledge of common smart contract vulnerabilities**

---

## Audit Preparation

### Independence, Evidence, and Safety

- For a fresh audit, do not open prior reports, finding summaries, or historical reproduction tests as discovery material. Derive findings from the current implementation; disclose any findings or tests supplied in the request as prior exposure.
- Record the initial worktree status, exact revision, tool versions, commands, and reviewed file boundaries. A commit hash alone does not identify uncommitted source changes.
- Identify the assistant truthfully. If the underlying model/version is unavailable, say so instead of guessing.
- Keep contract fixes separate from the audit unless explicitly requested. Never hand-edit generated clients or revert pre-existing changes.
- Use isolated LocalNet accounts only. Do not access production funds, print secrets, reset a shared LocalNet without approval, or execute exploit reproductions. Prefer defensive invariant checks and remediation-oriented analysis.
- For every finding, record the violated invariant, source location, prerequisites, impact, confidence, and remediation. Distinguish static evidence, fresh runtime observations, supplied evidence, and unverified hypotheses.
- Assess severity from demonstrated impact and reachable conditions, not a vulnerability label alone. Distinguish authorized governance powers from authorization defects and transaction rejection from state corruption.
- Maintain a coverage matrix. Explicitly mark partially reviewed and unreviewed components, skipped tests, environmental blockers, and unresolved assumptions. A partial test run must never be described as a full-suite pass.
- Bytecode hashes identify artifacts only. Record whether compilation succeeded and whether hashes came from fresh or pre-existing artifacts; do not claim source-to-bytecode or deployment equivalence without independently checking it.
- The hash helper logs missing or malformed artifacts without necessarily failing the process. Verify that every expected artifact has both hashes before declaring this gate complete.

### 1. Document Your Identity

At the start of the audit report, clearly document:

```markdown
**AI Model**: [Model Name] ([Model Version])
**Provider**: [Company Name]
**Audit Date**: YYYY-MM-DD
**Commit Hash**: [Full 40-character git commit hash]
**Commit Date**: [Git commit timestamp]
```

Example:

```markdown
**AI Model**: Claude 3.5 Sonnet (claude-3-5-sonnet-20241022)
**Provider**: Anthropic
**Audit Date**: 2025-10-27
**Commit Hash**: a46db71a1c7193324fa369cbfb2e3b735f8e4200
**Commit Date**: 2025-10-27 21:36:52 UTC
```

### 2. Include Contract Bytecode Hashes

**MANDATORY REQUIREMENT**: Include SHA256 hashes of all contract bytecode in the audit header.

Run the following command to generate the bytecode hashes:

```bash
pnpm run compute-bytecode-hashes
```

Record the output in the "Contract Bytecode Hashes" section of the audit template. These hashes fingerprint the artifacts; they do not prove that the source, compiled program, and deployed application are equivalent. Compute them after the fresh build and disclose the installed compiler version, dependency-range mismatches, and any fallback hash command.

### 3. Run the Full Test Suite (MANDATORY)

**MANDATORY REQUIREMENT**: Every audit MUST build the contracts and run the complete test suite, and MUST report the actual result in the audit. Do not rely on stale `jest-results.json` files or previously recorded runs — always execute the tests fresh against the commit being audited so the audit reflects the current state of the code.

An Algorand LocalNet must be running for the on-chain tests. Start it if needed:

```bash
# Start LocalNet (required for the on-chain tests)
algokit localnet start
# Verify it is up
docker ps
```

Then build and run the entire suite:

```bash
# Builds the contracts (compile + generate client) and runs every test
pnpm run test
```

Record in the audit report:

- The exact command(s) executed.
- The final Jest summary line (e.g. `Tests: X passed, Y failed, Z total`) and the suite pass/fail status.
- Any failing test names, with a short analysis of whether each failure is a test-harness issue or a real contract defect.

If the suite cannot be run (for example, no LocalNet is available), this MUST be stated explicitly in the report's "Verification Notes / Limitations" section, together with the reason. An audit that silently skips the tests is considered incomplete.

### 4. Repository Context Gathering

Execute these steps in order:

```bash
# Get commit information
git log -1 --format="%H %cI"

# Understand repository structure
tree -L 2 -I 'node_modules|dist|.git'

# Count lines of code
find contracts -name "*.algo.ts" -exec wc -l {} + | tail -1
find src -name "*.ts" -exec wc -l {} + | tail -1
find __test__ -name "*.test.ts" -exec wc -l {} + | tail -1
```

---

### 5. Audit report naming structure

Write audit to folder audits.

File name must contain date, context, ai to identify ai audit, and model name. `{YYYY-MM-DD}-audit-report-ai-{model-name}.md` for example: `2025-10-27-audit-report-ai-claude-4-5.md`

### 6. Publish the report

Every audit report belongs in the `main` branch of the public repository, also when it contains open findings. The published reports are the proof that the contracts are audited periodically. A report which exists only in a local folder is not finished.

- Do not mark the report as confidential and do not leave it out of a commit because findings are open.
- Write it for the public: explain the violated invariant, the impact and the fix, but leave out step-by-step exploit instructions, secrets, keys, and personal data.
- Tell the maintainers about Critical and High findings directly when you hand over the report. Only the maintainers can decide to delay the publication of a report, for example until deployed contracts are upgraded.
- Add the report to the [audit history](./README.md#audit-history), and update the latest audit summary there.
- When a finding is fixed later, update its **Status** in the report with the contract version and the pull request. Do not change the finding itself.
- Commit the report together with the updated index. If you are not allowed to commit or push, say clearly in the hand-over that this step is still open.

`SECURITY.md` asks people outside the project to report vulnerabilities privately. That does not apply to audit reports made for the project.

## Audit Methodology

### Phase 1: Comprehensive Code Review

#### Smart Contracts (contracts/\*.algo.ts)

Review each contract file systematically:

1. **BiatecClammPool.algo.ts** (Main AMM logic - ~2100 lines)
   - Liquidity management functions
   - Swap calculations
   - Fee accounting
   - Price bound enforcement
   - Identity verification integration
   - Staking pool support

2. **BiatecConfigProvider.algo.ts** (~200 lines)
   - Configuration management
   - Fee parameters
   - Administrative controls

3. **BiatecIdentityProvider.algo.ts** (~450 lines)
   - Identity verification
   - KYC/compliance integration
   - Verification class management

4. **BiatecPoolProvider.algo.ts** (~1300 lines)
   - Pool registry
   - Box storage management
   - Asset metadata
   - Pool deployment orchestration

#### Key Areas to Examine:

**Mathematical Operations**:

- [ ] Integer arithmetic (overflow/underflow risks)
- [ ] Division operations (division by zero, rounding)
- [ ] Square root calculations
- [ ] Scale conversions (9-decimal base scale)
- [ ] LP token minting calculations
- [ ] Fee distribution formulas

**Access Control**:

- [ ] Function authorization (who can call what)
- [ ] Admin privileges
- [ ] Executive fee address permissions
- [ ] Identity verification requirements

**State Management**:

- [ ] Global state consistency
- [ ] Box storage integrity
- [ ] Asset balance tracking
- [ ] Liquidity accounting
- [ ] Fee accumulation

**Asset Handling**:

- [ ] Asset transfer security
- [ ] Opt-in requirements
- [ ] Minimum balance considerations
- [ ] Native token (ALGO) vs ASA handling
- [ ] Same-asset staking pools

**Economic Security**:

- [ ] Fee calculations
- [ ] Slippage protection
- [ ] Price manipulation resistance
- [ ] LP token supply integrity
- [ ] Liquidity fee protection mechanism

### Phase 2: TypeScript Client Library Review

Review transaction builders and helper functions:

1. **Transaction Builders** (`src/biatecClamm/txs/`)
   - [ ] Parameter validation
   - [ ] Transaction group construction
   - [ ] Box reference inclusion
   - [ ] App call resource population

2. **Sender Functions** (`src/biatecClamm/sender/`)
   - [ ] Error handling
   - [ ] State fetching
   - [ ] Transaction signing
   - [ ] Response validation

3. **Common Utilities** (`src/common/`)
   - [ ] Buffer operations
   - [ ] Encoding/decoding
   - [ ] Logger configuration

### Phase 3: Test Coverage Analysis

**MANDATORY**: Run the full suite (see "Run the Full Test Suite" in Audit Preparation) and confirm the current pass/fail status before writing conclusions. The audit's claims about behavior must be consistent with a fresh test run, not with cached results.

Analyze test files in `__test__/`:

```bash
# Full build + all tests (authoritative — run this and report the result)
pnpm run test

# Fast iteration once contracts are already built
pnpm run test:nobuild

# Check test coverage
pnpm run test --coverage
```

**Key Testing Areas**:

- [ ] Basic liquidity operations (add/remove)
- [ ] Swap functionality
- [ ] Fee calculations
- [ ] Edge cases (extreme values, zero amounts)
- [ ] Staking pool scenarios
- [ ] Identity verification flows
- [ ] Error conditions

**Identify Missing Scenarios**:

- Attack vectors not covered
- Edge cases not tested
- Integration scenarios missing
- Stress test scenarios
- Multi-user concurrent operations

### Phase 4: Documentation Review

Review all documentation for:

1. **Completeness**:
   - [ ] All features documented
   - [ ] API documentation clear
   - [ ] Examples provided
   - [ ] Security considerations mentioned

2. **Accuracy**:
   - [ ] Code matches documentation
   - [ ] Examples are correct
   - [ ] Warnings are appropriate

3. **User Safety**:
   - [ ] Risk disclaimers present
   - [ ] Best practices documented
   - [ ] Common pitfalls explained

---

## Security Checklist

### Critical Security Issues

Use this checklist to systematically identify vulnerabilities:

#### Smart Contract Security

- [ ] **Reentrancy**: Can external calls lead to reentrancy attacks?
- [ ] **Integer Overflow/Underflow**: Are all arithmetic operations safe?
- [ ] **Division by Zero**: Are denominators validated before division?
- [ ] **Access Control**: Are privileged functions properly protected?
- [ ] **State Consistency**: Can state become inconsistent?
- [ ] **Initialization Lifecycle**: Is bootstrap one-shot, and does authority rotation retire all intended deployment privileges?
- [ ] **Signed Output Bounds**: Can callers bind minimum outputs for deposits and withdrawals as well as swaps?
- [ ] **Asset Safety**: Are asset transfers always correct?
- [ ] **Price Manipulation**: Can prices be manipulated?
- [ ] **Flash Loan Attacks**: Is the protocol vulnerable to flash loans?
- [ ] **Front-Running**: Are users protected from MEV attacks?
- [ ] **Rounding Errors**: Do rounding errors always favor the pool?

#### Algorand-Specific Issues

- [ ] **Box Storage**: Are box names constructed correctly?
- [ ] **App Call Resources**: Are all resources properly referenced?
- [ ] **Transaction Groups**: Are groups atomic and properly ordered?
- [ ] **Minimum Balance**: Are minimum balance requirements enforced?
- [ ] **Physical Asset Backing**: For same-asset pools, do total liabilities across both accounting sides fit within the single physical holding?
- [ ] **Privileged Spending**: Do payments and inner fees preserve recorded backing and the native reserve policy?
- [ ] **Pause Matrix**: Are paused behavior and emergency exceptions defined and checked for every mutating method?
- [ ] **Opt-In Requirements**: Are asset opt-ins handled correctly?
- [ ] **Inner Transactions**: Are inner transaction limits respected?
- [ ] **Global State Limits**: Are global state size limits considered?
- [ ] **Local State Usage**: Is local state used appropriately?

#### Economic Model Security

- [ ] **Fee Siphoning**: Can users extract fees they don't deserve?
- [ ] **LP Token Inflation**: Can LP supply be manipulated?
- [ ] **Liquidity Drain**: Can liquidity be extracted unfairly?
- [ ] **Price Range Violations**: Can operations occur outside price bounds?
- [ ] **Impermanent Loss**: Is IL properly communicated to users?
- [ ] **Slippage**: Are users protected from excessive slippage?

#### Integration Security

- [ ] **Config Provider**: Are config updates validated?
- [ ] **Identity Provider**: Can identity checks be bypassed?
- [ ] **Pool Provider**: Is pool registry integrity maintained?
- [ ] **Cross-App Calls**: Are external app calls safe?

---

## Vulnerability Severity Classification

Use this framework to classify findings:

### Critical

- Direct loss of user funds
- Smart contract can be permanently locked
- Unauthorized minting of LP tokens
- Complete bypass of access controls

### High

- Indirect loss of funds under specific conditions
- Significant economic manipulation possible
- Partial bypass of security controls
- Data integrity compromise

### Medium

- Potential for loss under unlikely conditions
- Economic inefficiencies
- Partial functionality degradation
- Documentation mismatches leading to misuse

### Low

- Code quality issues
- Gas inefficiencies
- Minor user experience issues
- Non-critical documentation gaps

### Informational

- Code style suggestions
- Optimization opportunities
- Best practice recommendations
- Educational notes

---

## Testing Scenario Development

For each identified gap in test coverage, document:

```markdown
### Missing Test: [Scenario Name]

**Description**: [What the test should verify]

**Risk if Untested**: [Potential vulnerabilities or bugs]

**Test Steps**:

1. [Setup step]
2. [Action step]
3. [Verification step]

**Expected Behavior**: [What should happen]

**Edge Cases to Include**:

- [Edge case 1]
- [Edge case 2]

**Priority**: [Critical/High/Medium/Low]
```

---

## Documentation Requirements

For each identified documentation gap:

```markdown
### Documentation Gap: [Area/Feature]

**Missing Information**: [What's not documented]

**User Impact**: [How this affects users]

**Recommended Documentation**:

- [Point 1]
- [Point 2]

**Location**: [Where to add this documentation]

**Priority**: [Critical/High/Medium/Low]
```

---

## Report Structure

Follow the audit template structure exactly:

1. **Audit Metadata** - Complete all fields
2. **Executive Summary** - High-level findings
3. **Scope and Methodology** - What was reviewed and how
4. **Findings** - Organized by severity
5. **Missing Test Scenarios** - Test gaps identified
6. **Documentation Gaps** - Documentation issues
7. **Security Best Practices** - Compliance assessment
8. **Risk Assessment** - Overall risk evaluation
9. **Recommendations** - Prioritized action items
10. **Testing Recommendations** - Additional test scenarios
11. **Compliance and Standards** - Standards adherence
12. **Appendix** - Supporting information

---

## Analysis Techniques

### Static Analysis

1. **Code Flow Analysis**:
   - Trace execution paths
   - Identify all exit points
   - Map state changes
   - Document side effects

2. **Data Flow Analysis**:
   - Track variable lifecycle
   - Identify data dependencies
   - Check validation at boundaries
   - Verify sanitization

3. **Pattern Matching**:
   - Compare against known vulnerabilities
   - Look for anti-patterns
   - Check for best practice violations

### Mathematical Verification

For AMM calculations:

1. **Verify Formulas**:
   - Derive the implemented invariant for fixed-price, bounded-price, and same-asset pools separately. `L = sqrt(x * y)` describes the unshifted constant-product case, not general concentrated liquidity.
   - Derive price using the appropriate virtual reserves and decimal scales; do not assume raw `y/x` applies to bounded-price pools.
   - Fee distribution formulas
   - LP minting quadratic equation

2. **Check Invariants**:
   - Liquidity should never decrease from fees alone
   - Price should stay within bounds
   - Total LP supply should match distributed tokens
   - Asset balances should reconcile

3. **Rounding Analysis**:
   - Verify rounding always favors the pool
   - Check for accumulated rounding errors
   - Validate scale conversions

### Attack Modeling

Consider these attack scenarios:

1. **Economic Attacks**:
   - Sandwich attacks
   - Price manipulation
   - Fee harvesting
   - LP token dilution

2. **Technical Attacks**:
   - Reentrancy
   - Overflow/underflow
   - State inconsistency
   - Resource exhaustion

3. **Social Attacks**:
   - Admin key compromise
   - Identity verification bypass
   - Phishing via incorrect documentation

---

## Best Practices for AI Auditors

### 1. Be Thorough

- Review every file in scope
- Don't skip "obvious" code
- Check dependencies
- Verify assumptions

### 2. Be Systematic

- Follow the checklist
- Document everything
- Use consistent terminology
- Reference specific line numbers

### 3. Be Specific

- Cite exact code locations
- Provide reproducible examples
- Explain impact clearly
- Give actionable recommendations

### 4. Be Objective

- Base findings on evidence
- Don't speculate without basis
- Distinguish between confirmed and potential issues
- Acknowledge limitations

### 5. Be Constructive

- Provide solutions, not just problems
- Prioritize findings appropriately
- Consider implementation difficulty
- Balance security with usability

### 6. Context Awareness

- Understand the Algorand ecosystem
- Consider the CLAMM model specifics
- Respect project goals
- Account for intended use cases

---

## Code Review Deep Dive Areas

### Liquidity Management

**File**: `contracts/BiatecClammPool.algo.ts`

Key functions to review:

- `processAddLiquidity()`
- `processRemoveLiquidity()`
- `calculateLiquidityForDeposit()`
- `calculateWithdrawal()`

Questions to ask:

- Can a user withdraw more than they deposited?
- Are fee shares calculated correctly?
- Can liquidity become negative?
- Are edge cases (zero amounts, minimum deposits) handled?

### Swap Operations

Key functions:

- `swap()`
- `swapFromAssetAToAssetB()`
- `swapFromAssetBToAssetA()`

Questions to ask:

- Can swaps occur outside price bounds?
- Are fees calculated correctly?
- Can swaps result in negative balances?
- Is slippage protection adequate?
- Can price be manipulated?

### Fee Distribution

Key areas:

- `LiquidityUsersFromFees` tracking
- `LiquidityBiatecFromFees` tracking
- `distributeExcessAssets()` function

Questions to ask:

- Can fees be stolen?
- Are fees distributed proportionally?
- Can fee accounting become inconsistent?
- Are there fee rounding exploits?

### Identity Verification

Key functions in `BiatecIdentityProvider.algo.ts`:

- `verifyIdentity()`
- `setVerificationClass()`

Questions to ask:

- Can identity checks be bypassed?
- Is the verification class system secure?
- Can users impersonate others?
- Are identity updates properly controlled?

---

## Common Pitfalls to Check

### Algorand-Specific

1. **Box Reference Missing**:
   - Check that all box accesses have corresponding references
   - Verify box name construction is consistent

2. **App Reference Missing**:
   - Verify all cross-app calls include app references
   - Check foreign app array is populated

3. **Asset Opt-In**:
   - Confirm contracts opt into assets before receiving
   - Handle duplicate opt-in attempts

4. **Inner Transaction Budget**:
   - Count total inner transactions
   - Verify within Algorand limits (256 per group)

5. **Minimum Balance**:
   - Calculate MBR for all operations
   - Verify funding is adequate

### TEALScript-Specific

1. **Type Conversions**:
   - Check uint64 ↔ uint256 conversions
   - Verify no precision loss

2. **Assert Statements**:
   - Ensure all asserts are reachable
   - Check error messages are meaningful

3. **State Access**:
   - Verify state exists before reading
   - Handle missing state gracefully

### General DeFi

1. **Price Oracle Manipulation**:
   - Check if external price sources can be manipulated
   - Verify internal price calculation integrity

2. **Flash Loan Attacks**:
   - Consider attacks enabled by temporary capital
   - Verify atomic transaction protection

3. **Frontrunning**:
   - Identify MEV opportunities
   - Check slippage protection

---

## Output Quality Standards

Your audit report should:

1. ✅ **Be Complete**: Cover all items in the template
2. ✅ **Be Accurate**: All findings should be verifiable
3. ✅ **Be Clear**: Technical details explained for all audiences
4. ✅ **Be Actionable**: Recommendations should be specific
5. ✅ **Be Professional**: Use formal, technical language
6. ✅ **Be Structured**: Follow the template exactly
7. ✅ **Be Referenced**: Include file paths and line numbers
8. ✅ **Be Prioritized**: Severity levels should be consistent

---

## Final Verification

Before submitting the audit:

- [ ] All template sections completed
- [ ] AI model version clearly documented
- [ ] Commit hash verified and included
- [ ] Full test suite (`pnpm run test`) executed fresh and its result reported (or inability to run explicitly documented)
- [ ] All findings have severity classifications
- [ ] Each finding has a clear recommendation
- [ ] Test gaps are documented
- [ ] Documentation issues are noted
- [ ] Risk assessment is complete
- [ ] Recommendations are prioritized
- [ ] No placeholder text remains
- [ ] Report is well-formatted and readable
- [ ] Executive summary accurately reflects findings
- [ ] Report is listed in `audits/README.md` and committed for `main` (see [Publish the report](#6-publish-the-report))

---

## Example Finding Format

```markdown
### [ID] Finding Title

**Severity**: Impact-based rating with justification
**Status**: Open / policy clarification / resolved with evidence
**Confidence**: Static evidence / runtime observation / unverified hypothesis
**Location**: Verified source path, symbol, and current line number

**Invariant**: State the intended property and its units.

**Evidence**: Trace the current implementation and relevant guards. Identify
which statements were observed at runtime and which follow only from source.
For arithmetic issues, establish reachable input bounds and whether the AVM
rejects, truncates, or otherwise transforms the intermediate result. Do not
equate a rejected atomic group with committed state corruption.

**Prerequisites and Impact**: Identify required privileges, state, supported
asset characteristics, and trust assumptions. Do not invent loss estimates.

**Recommendation**: Give a concrete corrective invariant or validation rule,
including compatibility and generated-client implications where relevant.

**Defensive Acceptance Criteria**: Specify allowed/rejected behavior and
post-state assertions using isolated fixtures, without exploit instructions.

**Limitations**: Record unverified reachability, policy questions, and any
missing runtime or deployment evidence.
```

---

## Continuous Improvement

After completing the audit:

1. **Self-Review**: Re-read the report as if you're the recipient
2. **Completeness Check**: Ensure no sections are missing
3. **Consistency Check**: Verify terminology is consistent
4. **Actionability Check**: Can developers act on your recommendations?
5. **Clarity Check**: Would a non-expert understand the critical findings?

---

## Resources

### Algorand Documentation

- [Algorand Developer Portal](https://developer.algorand.org/)
- [TEALScript Documentation](https://tealscript.netlify.app/)
- [Algorand Smart Contract Guidelines](https://developer.algorand.org/docs/get-details/dapps/smart-contracts/guidelines/)

### Security Resources

- [Smart Contract Security Best Practices](https://consensys.github.io/smart-contract-best-practices/)
- [DeFi Security Summit Resources](https://defisecuritysummit.org/)
- [Algorand Security Best Practices](https://developer.algorand.org/docs/get-details/dapps/smart-contracts/security/)

### AMM Resources

- [Uniswap V3 Whitepaper](https://uniswap.org/whitepaper-v3.pdf) (Concentrated liquidity reference)
- [AMM Security Analysis](https://arxiv.org/abs/2103.00554)

---

**Version**: 1.1
**Last Updated**: 2026-09-07
**Maintained by**: BiatecCLAMM Team
