# Cena w puli a cena rynkowa

Pula zna tylko własne salda. Nie zna ceny rynkowej i nie próbuje korygować swojej ceny on-chain. **Protokół zakłada, że pule równoważą arbitrażyści i agregatory DEX.** Ta strona wyjaśnia, co to oznacza, gdy cena w puli różni się od rynku, na przykład w nowej lub prawie pustej puli.

## Dlaczego kontrakt nie równoważy ceny {#-why-the-contract-does-not-balance-the-price}

Porównywanie pul, odczyt cen zewnętrznych i równoważenie wewnątrz kontraktu byłyby zbyt kosztowne: każda transakcja ma ograniczony budżet obliczeniowy (opcode budget), liczbę referencji i rozmiar programu. Kontrakt gwarantuje więc tylko rozliczenia puli, a cenę ustala rynek:

- Gdy cena w puli różni się od rynku o więcej niż opłata puli, swap w kierunku ceny rynkowej jest opłacalny.
- Taki swap wykonują arbitrażyści i agregatory, co przywraca cenę puli. Posiadacze LP zarabiają opłatę.

Różnica mniejsza niż opłata i koszty sieci może pozostać, ponieważ nikt nie zarobi na jej usunięciu.

## Czy mała pozycja po złej cenie może zablokować pulę? {#-can-a-small-position-at-a-wrong-price-block-a-pool}

Nie. Pulę z tymi samymi aktywami, zakresem cen, opłatą i klasą weryfikacji można zarejestrować tylko raz, dlatego to pytanie jest istotne. Ktoś może utworzyć pulę, zostawić w niej jedną mikrojednostkę LP (0,000001 LP) i przesunąć jej cenę, ale:

- `addLiquidity` przyjmuje aktywo A i aktywo B w **dowolnej proporcji**. Nie wymaga bieżącej proporcji puli. Od części, która nie odpowiada proporcji puli, pobierana jest opłata swapowa, zobacz [Opłata od niezrównoważonych depozytów](./unbalanced-deposits).
- Cena jest po depozycie przeliczana z sald, więc depozyt znacznie większy niż płynność w puli ustala cenę.

Testy zostawiają w puli jedną mikrojednostkę LP po złej cenie, a następnie wpłacają w proporcji ceny rynkowej. Pierwszy depozyt jest wypłacany przed drugim. Wartości podano w jednostkach aktywa B:

| Zakres cen | Cena rynkowa | Zła cena w puli | Cena po depozycie o wartości 1 | Cena po osobnym depozycie o wartości 100 |
| ---------- | ------------ | --------------- | ------------------------------ | ---------------------------------------- |
| 1 – 1.5625 | 1.25         | 1.5625          | 1.2503                         | 1.2500                                   |
| 0.01 – 100 | 1            | 100             | 1.0018                         | 1.0000                                   |
| 0.01 – 100 | 1            | 0.01            | 0.9982                         | 1.0000                                   |

## Wpłacaj w proporcji ceny rynkowej {#-deposit-in-the-ratio-of-the-market-price}

Kontrakt nie potrafi rozpoznać, że depozyt opiera się na złej cenie, a `addLiquidity` nie ma limitu ceny ani minimalnej ilości LP. Jeśli kwoty depozytu zostaną obliczone ze złej ceny puli, depozyt potwierdzi tę cenę, a różnicę przejmą arbitrażyści.

Przykład z testów: zakres wynosi 0,5 – 2, cena rynkowa to 1, a prawie pusta pula pokazuje cenę 2.

| Depozyt o wartości 100 | Strata po zrównoważeniu puli |
| ---------------------- | ---------------------------- |
| W proporcji ceny 2     | około 16                     |
| W proporcji ceny 1     | brak                         |

Dla ceny rynkowej `P` wewnątrz zakresu proporcja wynosi:

```
x = 1 / sqrt(P) - 1 / sqrt(priceMax)
y = sqrt(P) - sqrt(priceMin)

assetA : assetB = x : y
```

### Zalecenia dla aplikacji {#-recommendations-for-applications}

1. Porównaj cenę puli z niezależną ceną rynkową i ostrzeż użytkownika, gdy różnią się o więcej niż opłata puli.
2. **Prawie pusta pula:** zignoruj jej cenę i oblicz depozyt z ceny rynkowej.
3. **Pula ze znaczną płynnością po złej cenie:** mały depozyt jej nie skoryguje. Najpierw zrównoważ pulę swapem lub poczekaj na arbitraż, a dopiero potem wpłać.
4. Odczytaj stan puli bezpośrednio przed depozytem. Cena może się zmienić aż do potwierdzenia transakcji.
5. W swapach zawsze ustawiaj `minimumToReceive`. Swap w prawie pustej puli otrzyma złą cenę lub zostanie odrzucony.

## Małe depozyty i wartość jednostki LP {#-small-deposits-and-the-value-of-an-lp-unit}

Opłaty zwiększają wartość tokenów LP. Gdy opłaty są księgowane, a w obiegu prawie nie ma LP, jedna mikrojednostka LP może być warta więcej niż zwykle, a mały depozyt między dwiema całymi mikrojednostkami jest odrzucany z `LP-LOSS-ERR` (od wersji `BIATEC-CLAMM-01-06-09`). Nie blokuje to puli:

- Depozyt, za który zostanie wydane co najmniej 1000 mikrojednostek LP (0,001 LP), zawsze przechodzi tę kontrolę.
- Mniejszy depozyt przechodzi, gdy jest bliski całkowitej liczbie mikrojednostek LP, więc wystarczy nieco zmienić kwotę.
- Dopóki w obiegu prawie nie ma LP, posiadacze LP otrzymują tylko małą część opłat; reszta trafia do Biatec. Zobacz [Ochrona opłat płynności](./liquidity-fee-protection).

## Testy {#-tests}

Opisane przypadki obejmuje [`pool-price-balancing.test.ts`](https://github.com/scholtz/BiatecCLAMM/blob/main/__test__/pool/pool-price-balancing.test.ts).
