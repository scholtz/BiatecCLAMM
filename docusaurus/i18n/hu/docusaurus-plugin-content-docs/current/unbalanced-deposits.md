# A kiegyensúlyozatlan betétek díja

Az `addLiquidity` az A és a B eszközt tetszőleges arányban elfogadja. A szerződés `BIATEC-CLAMM-01-06-10` verziójától a betét azon része után, amely nem felel meg a pool aktuális arányának, **swap díjat** kell fizetni. A pool arányában végzett betét ingyenes.

## Miért van díj {#-why-the-fee-exists}

Az LP tokenek a pool mindkét eszközéből részesedést jelentenek. Aki csak az A eszközt helyezi be, az A és a B eszközből álló pozíciót kap. A betét egy része tehát valójában átváltásra kerül, és a pool ára ugyanúgy elmozdul, mint egy swapnál. Az átváltáshoz a likviditást az LP tulajdonosok adják, ezért ugyanazt a díjat kapják érte, mint egy swapért.

A kivételnek nincs díja: a `removeLiquidity` mindig mindkét eszközt a pool arányában fizeti ki, így nem történik átváltás.

## Ki fizet és mennyit {#-who-pays-and-how-much}

| Betét                                            | Díj                                                         |
| ------------------------------------------------ | ----------------------------------------------------------- |
| A pool arányában                                 | Nincs (az összegek kerekítése elhanyagolható díjjal járhat) |
| Más arányban                                     | Swap díj a ténylegesen átváltott rész után                  |
| Csak az egyik eszköz                             | Swap díj a ténylegesen átváltott rész után                  |
| Az első betét egy üres poolba                    | Nincs                                                       |
| Staking pool (mindkét oldalon ugyanaz az eszköz) | Nincs                                                       |
| 0 swap díjú pool                                 | Nincs                                                       |

A mérték ugyanaz, mint a `swap` esetében: a pool díja szorozva a felhasználó Biatec Identity rekordjában szereplő díjszorzóval (identitásrekord nélkül 2).

Példa: 0,5 – 2 ártartomány, a pool ára 1, a poolban mindkét eszközből 1000 van, a pool díja 0,3%, a szorzó 2 (a swap díj 0,6%). Minden betét értéke körülbelül 100:

| A eszköz | B eszköz | Díj a betét %-ában |
| -------- | -------- | ------------------ |
| 50       | 50       | 0                  |
| 60       | 40       | 0,057              |
| 75       | 25       | 0,143              |
| 100      | 0        | 0,288              |

Egyetlen eszköz betéte itt körülbelül a swap díj felébe kerül, mert a betétnek körülbelül a fele kerül átváltásra. Ez az arány magasabb, ha a pool főleg a másik eszközt tartja.

## Ki kapja a díjat {#-who-receives-the-fee}

A díj ugyanúgy oszlik meg, mint bármely swap díj: a Biatec része a `LiquidityBiatecFromFees`, a többi a `LiquidityUsersFromFees` értékét növeli. A könyvelés az LP tokenek mintelése előtt történik, ezért a díj az akkori LP tulajdonosoké, és a betétes nem részesül belőle. Ha nincs forgalomban LP, a teljes díjat a Biatec kapja.

A betétes nem fizet külön összeget. A teljes betét a poolba kerül, és kevesebb LP token készül.

## Számítás {#-calculation}

A `balanceA`, a `balanceB` és az `L` likviditás a betét **utáni** érték, a `delta` pedig a betéttel hozzáadott likviditás. Minden összeg alapskálában értendő (9 tizedesjegy).

```
swappedA = |depositA - balanceA * delta / L|
swappedB = |balanceB * delta / L - depositB|

fee = swapFee * L * swappedA * swappedB / (swappedB * balanceA + swappedA * balanceB)
```

A `delta / L` a poolnak az a része, amelyet a betét képvisel. A `swappedA` és a `swappedB` az egyenlegek ezen része és a betét közötti különbség. Az arányuk az átváltás ára, így más árra nincs szükség.

A maradékból készülnek az LP tokenek, ahol az `Lu'` már tartalmazza a díjnak az LP tulajdonosokat illető részét:

```
delta' = delta - fee
minted = delta' * D / (D + Lu')
```

Az eredményt a szerződés egész LP mikroegységre kerekíti lefelé, lásd: [Likviditási díjvédelem](./liquidity-fee-protection).

## Javaslatok alkalmazásoknak {#-recommendations-for-applications}

1. **Mutassa meg a díjat a betét előtt.** Aki egyetlen eszközt helyez be, kevesebb LP tokent kap, mint a `BIATEC-CLAMM-01-06-10` verzió előtt. Ugyanez a számítás off-chain:

```typescript
const SCALE = 1_000_000_000n;
const abs = (n: bigint) => (n < 0n ? -n : n);

// egyenlegek és L a betét után, delta = L a betét után - L a betét előtt; minden alapskálában
const unbalancedDepositFee = (depositA: bigint, depositB: bigint, balanceA: bigint, balanceB: bigint, L: bigint, delta: bigint, poolFee: bigint, feeMultiplier: bigint, base: bigint) => {
  const swapFee = (poolFee * feeMultiplier) / base;
  const swappedA = abs(depositA * L - balanceA * delta);
  const swappedB = abs(balanceB * delta - depositB * L);
  const divisor = swappedB * balanceA + swappedA * balanceB;
  return divisor === 0n ? 0n : (((swappedA * swappedB) / divisor) * swapFee) / SCALE;
};
```

2. **Kínáljon betétet a pool arányában.** Ez ingyenes. Ha a pool ára eltér a piaci ártól, előbb olvassa el: [A pool ára és a piaci ár](./pool-price-balancing).
3. **Ne számítson árkorlátra.** Az `addLiquidity` metódusnak nincs paramétere az LP tokenek minimális mennyiségére. A pool állapotát közvetlenül a betét előtt olvassa be.
4. Maga a hívás nem változott: az ABI, a hivatkozások és a hálózati díj ugyanaz.
5. A díjat a pool nem jelenti a pool providernek. Annak forgalmi és díjstatisztikái csak a swapokat tartalmazzák, ezért az LP tulajdonosok bevételét a pool állapotából számítsa.

## Tesztek {#-tests}

A viselkedést az [`unbalanced-deposit-fee.test.ts`](https://github.com/scholtz/BiatecCLAMM/blob/main/__test__/pool/unbalanced-deposit-fee.test.ts) teszteli.
