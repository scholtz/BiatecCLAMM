# Poplatok za nevyvážené vklady

`addLiquidity` prijíma aktívum A a aktívum B v ľubovoľnom pomere. Od verzie kontraktu `BIATEC-CLAMM-01-06-10` sa z časti vkladu, ktorá nezodpovedá aktuálnemu pomeru poolu, platí **swapový poplatok**. Vklad v pomere poolu neplatí nič.

## Prečo poplatok existuje {#-why-the-fee-exists}

LP tokeny sú podielom na oboch aktívach v poole. Kto vloží iba aktívum A, získa pozíciu zloženú z aktíva A aj B. Časť vkladu sa teda v skutočnosti vymení a cena v poole sa posunie rovnako ako pri swape. Likviditu na túto výmenu poskytujú držitelia LP, a preto za ňu dostávajú rovnaký poplatok ako za swap.

Výbery poplatok nemajú: `removeLiquidity` vždy vyplatí obe aktíva v pomere poolu, takže sa nič nevymieňa.

## Kto platí a koľko {#-who-pays-and-how-much}

| Vklad                                            | Poplatok                                                  |
| ------------------------------------------------ | --------------------------------------------------------- |
| V pomere poolu                                   | Žiadny (zaokrúhlenie súm môže stáť zanedbateľný poplatok) |
| V inom pomere                                    | Swapový poplatok z časti, ktorá sa v skutočnosti vymení   |
| Iba jedno aktívum                                | Swapový poplatok z časti, ktorá sa v skutočnosti vymení   |
| Prvý vklad do prázdneho poolu                    | Žiadny                                                    |
| Staking pool (rovnaké aktívum na oboch stranách) | Žiadny                                                    |
| Pool s nulovým swapovým poplatkom                | Žiadny                                                    |

Sadzba je rovnaká ako pri `swap`: poplatok poolu vynásobený násobiteľom poplatkov z Biatec Identity používateľa (2 bez záznamu identity).

Príklad: cenové rozpätie 0,5 – 2, cena v poole 1, v poole je 1 000 z každého aktíva, poplatok poolu 0,3 %, násobiteľ 2 (swapový poplatok 0,6 %). Každý vklad má hodnotu približne 100:

| Aktívum A | Aktívum B | Poplatok v % vkladu |
| --------- | --------- | ------------------- |
| 50        | 50        | 0                   |
| 60        | 40        | 0,057               |
| 75        | 25        | 0,143               |
| 100       | 0         | 0,288               |

Vklad iba jedného aktíva tu stojí približne polovicu swapového poplatku, pretože sa vymení približne polovica vkladu. Ak pool drží prevažne druhé aktívum, podiel je vyšší.

## Kto poplatok dostane {#-who-receives-the-fee}

Poplatok sa rozdelí ako každý swapový poplatok: podiel Biatecu ide do `LiquidityBiatecFromFees` a zvyšok do `LiquidityUsersFromFees`. Zaúčtuje sa pred namintovaním LP tokenov, takže patrí vtedajším držiteľom LP a vkladateľ na ňom nemá podiel. Ak nie je v obehu žiadne LP, celý poplatok dostane Biatec.

Vkladateľ neplatí žiadnu sumu navyše. Do poolu sa pridá celý vklad a namintuje sa menej LP tokenov.

## Výpočet {#-calculation}

`balanceA`, `balanceB` a likvidita `L` sú hodnoty **po** vklade a `delta` je likvidita pridaná vkladom. Všetky sumy sú v základnej škále (9 desatinných miest).

```
swappedA = |depositA - balanceA * delta / L|
swappedB = |balanceB * delta / L - depositB|

fee = swapFee * L * swappedA * swappedB / (swappedB * balanceA + swappedA * balanceB)
```

`delta / L` je podiel na poole, ktorý vklad predstavuje. `swappedA` a `swappedB` sú rozdiely medzi týmto podielom na zostatkoch a vkladom. Ich pomer je cena výmeny, takže iná cena nie je potrebná.

Zo zvyšku sa namintujú LP tokeny, pričom `Lu'` už obsahuje časť poplatku, ktorá patrí držiteľom LP:

```
delta' = delta - fee
minted = delta' * D / (D + Lu')
```

Výsledok sa zaokrúhli nadol na celé mikrojednotky LP, pozri [Ochrana poplatkov likvidity](./liquidity-fee-protection).

## Odporúčania pre aplikácie {#-recommendations-for-applications}

1. **Zobrazte poplatok pred vkladom.** Používatelia, ktorí vkladajú jedno aktívum, dostanú menej LP tokenov ako pred verziou `BIATEC-CLAMM-01-06-10`. Rovnaký výpočet mimo reťazca:

```typescript
const SCALE = 1_000_000_000n;
const abs = (n: bigint) => (n < 0n ? -n : n);

// zostatky a L po vklade, delta = L po vklade - L pred vkladom; všetko v základnej škále
const unbalancedDepositFee = (depositA: bigint, depositB: bigint, balanceA: bigint, balanceB: bigint, L: bigint, delta: bigint, poolFee: bigint, feeMultiplier: bigint, base: bigint) => {
  const swapFee = (poolFee * feeMultiplier) / base;
  const swappedA = abs(depositA * L - balanceA * delta);
  const swappedB = abs(balanceB * delta - depositB * L);
  const divisor = swappedB * balanceA + swappedA * balanceB;
  return divisor === 0n ? 0n : (((swappedA * swappedB) / divisor) * swapFee) / SCALE;
};
```

2. **Ponúknite vklad v pomere poolu.** Je bez poplatku. Ak sa cena v poole líši od trhovej ceny, najprv si prečítajte [Cena v poole a trhová cena](./pool-price-balancing).
3. **Nepočítajte s cenovým limitom.** `addLiquidity` nemá parameter pre minimálny počet LP tokenov. Stav poolu si načítajte bezprostredne pred vkladom.
4. Samotné volanie sa nezmenilo: ABI, referencie aj sieťový poplatok sú rovnaké.
5. Poplatok sa nehlási pool provideru. Jeho štatistiky objemu a poplatkov obsahujú iba swapy, preto príjem držiteľov LP počítajte zo stavu poolu.

## Testy {#-tests}

Správanie pokrýva [`unbalanced-deposit-fee.test.ts`](https://github.com/scholtz/BiatecCLAMM/blob/main/__test__/pool/unbalanced-deposit-fee.test.ts).
