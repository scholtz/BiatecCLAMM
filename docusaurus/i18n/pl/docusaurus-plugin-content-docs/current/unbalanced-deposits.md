# Opłata od niezrównoważonych depozytów

`addLiquidity` przyjmuje aktywo A i aktywo B w dowolnej proporcji. Od wersji kontraktu `BIATEC-CLAMM-01-06-10` od części depozytu, która nie odpowiada bieżącej proporcji puli, pobierana jest **opłata swapowa**. Depozyt w proporcji puli jest bezpłatny.

## Dlaczego opłata istnieje {#-why-the-fee-exists}

Tokeny LP są udziałem w obu aktywach puli. Kto wpłaca tylko aktywo A, otrzymuje pozycję złożoną z aktywów A i B. Część depozytu jest więc w rzeczywistości wymieniana, a cena w puli przesuwa się tak jak przy swapie. Płynność dla tej wymiany zapewniają posiadacze LP, dlatego otrzymują taką samą opłatę jak za swap.

Wypłaty nie mają opłaty: `removeLiquidity` zawsze wypłaca oba aktywa w proporcji puli, więc nic nie jest wymieniane.

## Kto płaci i ile {#-who-pays-and-how-much}

| Depozyt                                          | Opłata                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| W proporcji puli                                 | Brak (zaokrąglenie kwot może kosztować znikomą opłatę)           |
| W innej proporcji                                | Opłata swapowa od części, która jest w rzeczywistości wymieniana |
| Tylko jedno aktywo                               | Opłata swapowa od części, która jest w rzeczywistości wymieniana |
| Pierwszy depozyt do pustej puli                  | Brak                                                             |
| Pula stakingowa (to samo aktywo po obu stronach) | Brak                                                             |
| Pula z opłatą swapową 0                          | Brak                                                             |

Stawka jest taka sama jak w `swap`: opłata puli pomnożona przez mnożnik opłat z Biatec Identity użytkownika (2 bez rekordu tożsamości).

Przykład: zakres cen 0,5 – 2, cena w puli 1, w puli jest 1000 każdego aktywa, opłata puli 0,3%, mnożnik 2 (opłata swapowa 0,6%). Każdy depozyt ma wartość około 100:

| Aktywo A | Aktywo B | Opłata w % depozytu |
| -------- | -------- | ------------------- |
| 50       | 50       | 0                   |
| 60       | 40       | 0,057               |
| 75       | 25       | 0,143               |
| 100      | 0        | 0,288               |

Wpłata tylko jednego aktywa kosztuje tutaj około połowy opłaty swapowej, ponieważ wymieniana jest około połowa depozytu. Udział ten jest wyższy, gdy pula zawiera głównie drugie aktywo.

## Kto otrzymuje opłatę {#-who-receives-the-fee}

Opłata jest dzielona jak każda opłata swapowa: udział Biatec trafia do `LiquidityBiatecFromFees`, a reszta do `LiquidityUsersFromFees`. Jest księgowana przed mintowaniem tokenów LP, więc należy do ówczesnych posiadaczy LP, a wpłacający nie ma w niej udziału. Jeśli żadne LP nie jest w obiegu, całą opłatę otrzymuje Biatec.

Wpłacający nie płaci dodatkowej kwoty. Cały depozyt trafia do puli, a mintowanych jest mniej tokenów LP.

## Obliczenie {#-calculation}

`balanceA`, `balanceB` i płynność `L` to wartości **po** depozycie, a `delta` to płynność dodana przez depozyt. Wszystkie kwoty są w skali bazowej (9 miejsc dziesiętnych).

```
swappedA = |depositA - balanceA * delta / L|
swappedB = |balanceB * delta / L - depositB|

fee = swapFee * L * swappedA * swappedB / (swappedB * balanceA + swappedA * balanceB)
```

`delta / L` to udział w puli, który reprezentuje depozyt. `swappedA` i `swappedB` to różnice między tym udziałem w saldach a depozytem. Ich stosunek jest ceną wymiany, więc żadna inna cena nie jest potrzebna.

Z pozostałej części mintowane są tokeny LP, przy czym `Lu'` zawiera już część opłaty należną posiadaczom LP:

```
delta' = delta - fee
minted = delta' * D / (D + Lu')
```

Wynik jest zaokrąglany w dół do pełnych mikrojednostek LP, zobacz [Ochrona opłat płynności](./liquidity-fee-protection).

## Zalecenia dla aplikacji {#-recommendations-for-applications}

1. **Pokaż opłatę przed depozytem.** Użytkownicy wpłacający jedno aktywo otrzymują mniej tokenów LP niż przed wersją `BIATEC-CLAMM-01-06-10`. To samo obliczenie poza łańcuchem:

```typescript
const SCALE = 1_000_000_000n;
const abs = (n: bigint) => (n < 0n ? -n : n);

// salda i L po depozycie, delta = L po depozycie - L przed depozytem; wszystko w skali bazowej
const unbalancedDepositFee = (depositA: bigint, depositB: bigint, balanceA: bigint, balanceB: bigint, L: bigint, delta: bigint, poolFee: bigint, feeMultiplier: bigint, base: bigint) => {
  const swapFee = (poolFee * feeMultiplier) / base;
  const swappedA = abs(depositA * L - balanceA * delta);
  const swappedB = abs(balanceB * delta - depositB * L);
  const divisor = swappedB * balanceA + swappedA * balanceB;
  return divisor === 0n ? 0n : (((swappedA * swappedB) / divisor) * swapFee) / SCALE;
};
```

2. **Zaproponuj depozyt w proporcji puli.** Jest bezpłatny. Gdy cena w puli różni się od ceny rynkowej, najpierw przeczytaj [Cena w puli a cena rynkowa](./pool-price-balancing).
3. **Nie licz na limit ceny.** `addLiquidity` nie ma parametru minimalnej liczby tokenów LP. Odczytaj stan puli bezpośrednio przed depozytem.
4. Samo wywołanie się nie zmieniło: ABI, referencje i opłata sieciowa są takie same.
5. Opłata nie jest zgłaszana do pool providera. Jego statystyki wolumenu i opłat obejmują tylko swapy, dlatego dochód posiadaczy LP obliczaj ze stanu puli.

## Testy {#-tests}

Zachowanie jest objęte testami [`unbalanced-deposit-fee.test.ts`](https://github.com/scholtz/BiatecCLAMM/blob/main/__test__/pool/unbalanced-deposit-fee.test.ts).
