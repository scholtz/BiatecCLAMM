# Cena v poole a trhová cena

Pool pozná iba svoje vlastné zostatky. Nepozná trhovú cenu a nesnaží sa svoju cenu na blockchaine opraviť. **Protokol očakáva, že pooly budú vyvažovať arbitrážni obchodníci a DEX agregátory.** Táto stránka vysvetľuje, čo to znamená, keď sa cena v poole líši od trhu, napríklad v novom alebo takmer prázdnom poole.

## Prečo kontrakt nevyvažuje cenu {#-why-the-contract-does-not-balance-the-price}

Porovnávanie poolov, čítanie externých cien a vyvažovanie priamo v kontrakte by bolo príliš drahé: každá transakcia má obmedzený výpočtový rozpočet (opcode budget), počet referencií aj veľkosť programu. Kontrakt preto zaručuje iba účtovníctvo poolu a cenu určuje trh:

- Keď sa cena v poole líši od trhu o viac než poplatok poolu, swap smerom k trhovej cene je ziskový.
- Tento swap urobia arbitrážni obchodníci a agregátory, čím vrátia cenu poolu späť. Držitelia LP zarobia poplatok.

Rozdiel menší než poplatok a sieťové náklady môže zostať, pretože na jeho odstránení nikto nezarobí.

## Môže malá pozícia so zlou cenou zablokovať pool? {#-can-a-small-position-at-a-wrong-price-block-a-pool}

Nie. Pool s rovnakými aktívami, cenovým rozsahom, poplatkom a verifikačnou triedou možno zaregistrovať iba raz, preto je táto otázka dôležitá. Niekto môže pool vytvoriť, nechať v ňom jedinú mikrojednotku LP (0,000001 LP) a posunúť jeho cenu, ale:

- `addLiquidity` prijíma aktívum A a aktívum B v **ľubovoľnom pomere**. Nevyžaduje aktuálny pomer poolu. Z časti, ktorá nezodpovedá pomeru poolu, sa platí swapový poplatok, pozri [Poplatok za nevyvážené vklady](./unbalanced-deposits).
- Cena sa po vklade prepočíta zo zostatkov, takže vklad, ktorý je oveľa väčší než likvidita v poole, určí cenu.

Testy nechajú v poole jednu mikrojednotku LP pri zlej cene a potom vkladajú v pomere trhovej ceny. Prvý vklad sa pred druhým vyberie. Hodnoty sú v jednotkách aktíva B:

| Cenový rozsah | Trhová cena | Zlá cena v poole | Cena po vklade v hodnote 1 | Cena po samostatnom vklade v hodnote 100 |
| ------------- | ----------- | ---------------- | -------------------------- | ---------------------------------------- |
| 1 – 1.5625    | 1.25        | 1.5625           | 1.2503                     | 1.2500                                   |
| 0.01 – 100    | 1           | 100              | 1.0018                     | 1.0000                                   |
| 0.01 – 100    | 1           | 0.01             | 0.9982                     | 1.0000                                   |

## Vkladajte v pomere trhovej ceny {#-deposit-in-the-ratio-of-the-market-price}

Kontrakt nedokáže rozpoznať, že vklad vychádza zo zlej ceny, a `addLiquidity` nemá cenový limit ani minimálne množstvo LP. Ak sa sumy vkladu vypočítajú zo zlej ceny poolu, vklad túto cenu potvrdí a rozdiel získajú arbitrážni obchodníci.

Príklad z testov: rozsah je 0,5 – 2, trhová cena je 1 a takmer prázdny pool ukazuje cenu 2.

| Vklad v hodnote 100 | Strata po vyvážení poolu |
| ------------------- | ------------------------ |
| V pomere ceny 2     | približne 16             |
| V pomere ceny 1     | žiadna                   |

Pre trhovú cenu `P` vnútri rozsahu je pomer:

```
x = 1 / sqrt(P) - 1 / sqrt(priceMax)
y = sqrt(P) - sqrt(priceMin)

assetA : assetB = x : y
```

### Odporúčania pre aplikácie {#-recommendations-for-applications}

1. Porovnajte cenu poolu s nezávislou trhovou cenou a upozornite používateľa, keď sa líšia o viac než poplatok poolu.
2. **Takmer prázdny pool:** ignorujte jeho cenu a vypočítajte vklad z trhovej ceny.
3. **Pool s významnou likviditou pri zlej cene:** malý vklad cenu neopraví. Najprv pool vyvážte swapom alebo počkajte na arbitráž, a až potom vkladajte.
4. Stav poolu načítajte tesne pred vkladom. Cena sa môže zmeniť až do potvrdenia transakcie.
5. Pri swapoch vždy nastavte `minimumToReceive`. Swap v takmer prázdnom poole dostane zlú cenu alebo je odmietnutý.

## Malé vklady a hodnota jednotky LP {#-small-deposits-and-the-value-of-an-lp-unit}

Poplatky zvyšujú hodnotu LP tokenov. Keď sa poplatky zaúčtujú v čase, keď takmer žiadne LP nie je v obehu, jedna mikrojednotka LP môže mať vyššiu hodnotu než zvyčajne a malý vklad medzi dvoma celými mikrojednotkami je odmietnutý s `LP-LOSS-ERR` (od verzie `BIATEC-CLAMM-01-06-09`). Pool to neblokuje:

- Vklad, za ktorý sa vydá aspoň 1 000 mikrojednotiek LP (0,001 LP), touto kontrolou vždy prejde.
- Menší vklad prejde, keď je blízko celého počtu mikrojednotiek LP, takže stačí sumu mierne upraviť.
- Kým takmer žiadne LP nie je v obehu, držitelia LP dostávajú len malú časť poplatkov; zvyšok patrí Biatecu. Pozri [Ochrana likviditných poplatkov](./liquidity-fee-protection).

## Testy {#-tests}

Uvedené prípady pokrýva [`pool-price-balancing.test.ts`](https://github.com/scholtz/BiatecCLAMM/blob/main/__test__/pool/pool-price-balancing.test.ts).
