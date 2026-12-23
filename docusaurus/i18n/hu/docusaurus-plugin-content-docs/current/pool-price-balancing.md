# A pool ára és a piaci ár

A pool csak a saját egyenlegeit ismeri. Nem ismeri a piaci árat, és nem próbálja az árát a láncon kijavítani. **A protokoll arra számít, hogy a poolokat arbitrázs kereskedők és DEX aggregátorok tartják egyensúlyban.** Ez az oldal bemutatja, mit jelent ez, ha a pool ára eltér a piactól, például egy új vagy majdnem üres poolban.

## Miért nem egyensúlyozza a szerződés az árat {#-why-the-contract-does-not-balance-the-price}

A poolok összehasonlítása, a külső árak olvasása és az egyensúlyozás a szerződésen belül túl drága lenne: minden tranzakció számítási kerete (opcode budget), hivatkozásainak száma és a program mérete is korlátozott. A szerződés ezért csak a pool elszámolását garantálja, az árat pedig a piac határozza meg:

- Ha a pool ára a pool díjánál nagyobb mértékben tér el a piactól, a piaci ár felé irányuló csere nyereséges.
- Ezt a cserét arbitrázs kereskedők és aggregátorok hajtják végre, ami visszaállítja a pool árát. Az LP tulajdonosok megkapják a díjat.

A díjnál és a hálózati költségeknél kisebb eltérés megmaradhat, mert a megszüntetésén senki sem keres.

## Blokkolhatja a poolt egy rossz árú kis pozíció? {#-can-a-small-position-at-a-wrong-price-block-a-pool}

Nem. Azonos eszközökkel, ártartománnyal, díjjal és ellenőrzési osztállyal csak egy pool regisztrálható, ezért fontos ez a kérdés. Valaki létrehozhatja a poolt, benne hagyhat egyetlen LP mikro-egységet (0,000001 LP), és elmozdíthatja az árát, de:

- Az `addLiquidity` az A és a B eszközt **tetszőleges arányban** elfogadja. Nem követeli meg a pool aktuális arányát. A pool arányától eltérő rész után swap díjat kell fizetni, lásd: [A kiegyensúlyozatlan betétek díja](./unbalanced-deposits).
- Az ár a betét után az egyenlegekből újraszámolódik, így a pool likviditásánál jóval nagyobb betét határozza meg az árat.

A tesztek egy LP mikro-egységet hagynak a poolban rossz áron, majd a piaci ár arányában helyeznek el betétet. Az első betétet a második előtt kiveszik. Az értékek a B eszköz egységeiben értendők:

| Ártartomány | Piaci ár | Rossz ár a poolban | Ár egy 1 értékű betét után | Ár egy külön, 100 értékű betét után |
| ----------- | -------- | ------------------ | -------------------------- | ----------------------------------- |
| 1 – 1.5625  | 1.25     | 1.5625             | 1.2503                     | 1.2500                              |
| 0.01 – 100  | 1        | 100                | 1.0018                     | 1.0000                              |
| 0.01 – 100  | 1        | 0.01               | 0.9982                     | 1.0000                              |

## Betét a piaci ár arányában {#-deposit-in-the-ratio-of-the-market-price}

A szerződés nem tudja felismerni, hogy egy betét rossz árat követ, és az `addLiquidity` metódusnak nincs árkorlátja vagy minimális LP mennyisége. Ha a betét összegeit a pool rossz árából számítják, a betét megerősíti ezt az árat, és a különbséget az arbitrázs kereskedők viszik el.

Példa a tesztekből: a tartomány 0,5 – 2, a piaci ár 1, a majdnem üres pool pedig 2-es árat mutat.

| 100 értékű betét          | Veszteség a pool kiegyensúlyozása után |
| ------------------------- | -------------------------------------- |
| A 2-es ár aránya szerint  | körülbelül 16                          |
| Az 1-es ár aránya szerint | nincs                                  |

A tartományon belüli `P` piaci árnál az arány:

```
x = 1 / sqrt(P) - 1 / sqrt(priceMax)
y = sqrt(P) - sqrt(priceMin)

assetA : assetB = x : y
```

### Ajánlások alkalmazásoknak {#-recommendations-for-applications}

1. Hasonlítsa össze a pool árát egy független piaci árral, és figyelmeztesse a felhasználót, ha az eltérés nagyobb a pool díjánál.
2. **Majdnem üres pool:** hagyja figyelmen kívül az árát, és a piaci árból számítsa ki a betétet.
3. **Jelentős likviditású pool rossz áron:** egy kis betét nem javítja ki. Előbb egyensúlyozza ki a poolt egy cserével, vagy várja meg az arbitrázst, és csak utána helyezzen el betétet.
4. Közvetlenül a betét előtt olvassa be a pool állapotát. Az ár a tranzakció megerősítéséig még változhat.
5. Cseréknél mindig állítsa be a `minimumToReceive` értékét. Egy majdnem üres poolban a csere rossz árat kap, vagy elutasításra kerül.

## Kis betétek és az LP egység értéke {#-small-deposits-and-the-value-of-an-lp-unit}

A díjak növelik az LP tokenek értékét. Ha a díjak elszámolásakor szinte nincs LP forgalomban, egy LP mikro-egység a szokásosnál többet érhet, és a két egész mikro-egység közé eső kis betétet a szerződés `LP-LOSS-ERR` hibával elutasítja (a `BIATEC-CLAMM-01-06-09` verziótól). Ez nem blokkolja a poolt:

- Az a betét, amelyért legalább 1000 LP mikro-egység (0,001 LP) jár, mindig átmegy ezen az ellenőrzésen.
- Kisebb betét akkor megy át, ha közel esik egész számú LP mikro-egységhez, ezért elég az összeget kissé módosítani.
- Amíg szinte nincs LP forgalomban, az LP tulajdonosok a díjaknak csak kis részét kapják; a többi a Biatecé. Lásd: [Díjvédelem](./liquidity-fee-protection).

## Tesztek {#-tests}

A fenti eseteket a [`pool-price-balancing.test.ts`](https://github.com/scholtz/BiatecCLAMM/blob/main/__test__/pool/pool-price-balancing.test.ts) fedi le.
