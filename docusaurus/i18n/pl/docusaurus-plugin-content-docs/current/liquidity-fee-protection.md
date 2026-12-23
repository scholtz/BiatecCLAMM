# Ochrona akumulacji opłat gdy dołączają nowi LP

Data: 2025-10-26, zaktualizowano: 2026-09-26
Repozytorium: BiatecCLAMM (projects/BiatecCLAMM)
Główny plik: `contracts/BiatecClammPool.algo.ts`

## Tło {#-background}

Gdy pula zbiera opłaty ze swapów, stan on-chain śledzi je jako dodatkową płynność (`LiquidityUsersFromFees`, `Lu`) bez mintowania dodatkowych tokenów LP. Pierwotny przepływ dodawania płynności mintował nowe tokeny LP bezpośrednio z surowego przyrostu płynności (`newLiquidity - oldLiquidity`). W rezultacie nowy uczestnik mógł dodać płynność i natychmiast ją wycofać, przejmując proporcjonalny udział w historycznych opłatach, które powinny należeć do dotychczasowych dostawców płynności (LP).

Regresja ujawniła się w teście puli „new liquidity provider does not scoop pre-existing fees”, w którym konto C dodaje płynność po scenariuszu z opłatami swap i natychmiast ją wycofuje. Oczekiwanym zachowaniem jest to, że konto otrzymuje dokładnie tyle, ile wpłaciło (zerowy zysk netto).

## Niezmiennik księgowy {#-accounting-invariant}

Każda jednostka płynności puli musi mieć właściciela:

```
Liquidity == distributedLp + LiquidityUsersFromFees + LiquidityBiatecFromFees
```

- `distributedLp` (`D`) to podaż LP będąca w obiegu poza kontem puli, przeskalowana do precyzji bazowej,
- `Lu` to płynność z opłat należąca proporcjonalnie (pro rata) do wszystkich posiadaczy tokenów LP (wypłacana przez `removeLiquidity`),
- `Lb` to płynność z opłat należąca do Biatec (wypłacana przez `removeLiquidityAdmin`).

Metoda `swap` zachowuje ten niezmiennik, ponieważ cały przyrost płynności jest dzielony pomiędzy `Lu` oraz `Lb`.

## Podsumowanie poprawki {#-fix-summary}

Każdy będący w obiegu token LP ma pokrycie w `(D + Lu) / D` jednostkach płynności, ponieważ płynność opłat użytkowników `Lu` jest dzielona proporcjonalnie przez wszystkie tokeny LP przy wywołaniu `removeLiquidity`. Deponent dodający płynność `delta` otrzymuje zatem

```
X = delta * D / (D + Lu)
```

tokenów LP (zaokrąglonych w dół do miejsc dziesiętnych tokenu LP), a część odpowiadająca rozwodnieniu opłat `delta - X` zostaje zaksięgowana w `Lu` (wynosi ona dokładnie 0, dopóki pula nie zebrała żadnych opłat). Przy `Lu' = Lu + delta - X`:

- roszczenie nowego uczestnika przy wyjściu: `X * (D + Lu + delta) / (D + X) == delta` — dokładnie tyle, ile wpłacono, bez historycznych opłat,
- dotychczasowi LP: `D * (D + Lu + delta) / (D + X) == D + Lu` — zachowują wszystkie historyczne opłaty,
- niezmiennik: `D + X + Lu' == D + Lu + delta` — żadna płynność nie pozostaje bez właściciela.

Gdy pula nie ma naliczonych opłat, wzór redukuje się do pierwotnego zachowania „wymintuj przyrost płynności”.

### Dlaczego zastąpiono wariant kwadratowy {#-why-the-quadratic-variant-was-replaced}

Między 2025-10-26 a 2026-09-26 kontrakt mintował `min(delta, root)`, gdzie `root` był pierwiastkiem równania `X^2 + X(D + Lu - Q) - Q * D = 0`, a `Q = depositA * newLiquidity / assetABalance` (lub udział aktywa B, gdy nie wpłacono aktywa A). Powodowało to dwa problemy:

1. `Q` jest oszacowaniem jednostronnym. Dla depozytu, który nie jest w bieżącej proporcji puli (co jest dozwolone i przesuwa cenę puli), wartość `Q` jest mniejsza od faktycznie dodanej płynności, przez co deponent otrzymywał mniej tokenów LP niż wniesiona przez niego płynność.
2. Różnica `delta - X` nie była nigdzie księgowana. Zwiększała ona `Liquidity`, ale nie należała ani do posiadaczy LP, ani do Biatec, przez co nigdy nie mogła zostać wypłacona.

Pokazuje to pula mainnetowa `3720188642` (Gold/GoldDAO, zakres 128–256, opłata LP 0,1%, udział Biatec 20%): po trzech depozytach, 238 swapach i umorzeniu 100% tokenów LP w puli pozostało `L = 57.3` (około 1.04 Gold i 61.6 GoldDAO), podczas gdy udział opłat Biatec wynosił zaledwie `Lb = 0.045`. Pełna historia jest odtwarzana w `__test__/pool/mainnet-replay-3720188642.test.ts` z pliku `__test__/test-data/mainnet-pool-3720188642.json`; po zastosowaniu poprawionego wzoru umorzenie zwraca całą pozycję, a w puli pozostaje wyłącznie `Lb`.

### Dalsze zmiany w wersji 01-06-05 {#-further-changes}

- Depozyt, który nie osiąga jednej mikrojednostki LP (`1e-6` LP), jest odrzucany z błędem `LP-ZERO-ERR`. Wcześniej był zaokrąglany w górę do jednego tokenu LP, co pozwalało wpłacającemu 1 jednostkę bazową wypłacić więcej niż wpłacił (audyt 2026-09-07, H-01).
- Depozyt jest odrzucany z błędem `LP-LOSS-ERR`, gdy zaokrąglenie mintowanych LP w dół do całych mikrojednostek (`1e-6` LP) kosztowałoby wpłacającego więcej niż 0,1% depozytu (od wersji kontraktu `BIATEC-CLAMM-01-06-09`). Mintowanie co najmniej 1000 mikrojednostek LP (0,001 LP) zawsze przechodzi; mniejszy depozyt przechodzi, gdy jest wystarczająco bliski całkowitej liczbie mikrojednostek.
- Od tej samej wersji każda opłata jest dzielona tak, jakby Biatec posiadał dodatkowe 0,0001 LP (`VIRTUAL_LP`): posiadacze LP otrzymują `D / (D + 0.0001)` części użytkowników, a reszta zwiększa `LiquidityBiatecFromFees`, gdzie `D` to LP w obiegu w chwili księgowania opłaty. Wzory mintowania i wykupu się nie zmieniają, a wcześniej zaksięgowane opłaty pozostają bez zmian, z tym że `reconcileLiquidity` dzieli w ten sposób także część opłat przypadającą na płynność bez właściciela. Tokeny LP wysłane do puli zwykłym przelewem zamiast przez `removeLiquidity` nadal wchodzą w skład `D`: przepadają razem ze swoim udziałem w puli, dopóki `reconcileLiquidity` nie podzieli obu jak opłaty według rzeczywistej podaży LP. Dzięki temu podniesienie wartości pojedynczej mikrojednostki LP, a wraz z nią najmniejszego praktycznego depozytu, jest kosztowne, gdy w obiegu prawie nie ma LP. W zwykłych pulach efekt jest pomijalny (0,0001% opłat przy 100 LP), ale w bardzo małych zauważalny (około 1% przy 0,01 LP). `D` jest wyliczane z zaokrąglonej płynności puli, dlatego gdy w puli z bardzo wąskim zakresem cen zostaje tylko pył, część Biatec może być większa, nawet do całej opłaty.
- Metoda `reconcileLiquidity` (tylko dla wykonawcy opłat) księguje płynność, którą starsze pule pozostawiły bez właściciela; zobacz [Naprawa działających pul](./live-pool-reconciliation).
- `removeLiquidity` i `removeLiquidityAdmin` korzystają ze wspólnej procedury wypłaty (`payOutLiquidity`). Od wersji `BIATEC-CLAMM-01-06-09` obie odczytują podaż LP, dlatego wywołania `removeLiquidityAdmin` muszą zawierać token LP w odwołaniach do aktywów.
- **Niezrównoważone depozyty** płacą opłatę swapową od części, która nie odpowiada proporcji puli (od wersji `BIATEC-CLAMM-01-06-10`). Jest ona księgowana jak opłata swapowa przed mintowaniem LP, więc `delta` w powyższych wzorach to płynność po odjęciu tej opłaty. Zobacz [Opłata od niezrównoważonych depozytów](./unbalanced-deposits).

## Oczekiwania dotyczące zaokrąglania {#-rounding-expectations}

- Tokeny LP są zaokrąglane w dół do 6 miejsc dziesiętnych; reszta poniżej mikro-LP (`< 1e-6` LP na depozyt) zwiększa `LiquidityBiatecFromFees`. Reszta z zaokrąglenia wypłaty jest dzielona tak jak opłata. Jeśli przez zaokrąglenia płynność puli spadnie nieco poniżej sumy wszystkich roszczeń, wypłaty dzielą różnicę proporcjonalnie, więc każdy posiadacz zawsze może wykupić wszystko. Nie jest to przychód z opłat posiadaczy LP, dlatego `liquidityUsersFromFees` pozostaje równe 0 aż do pierwszego swapu. W wersjach przed `BIATEC-CLAMM-01-06-09` pozostawała bez właściciela do wywołania `reconcileLiquidity`.
- Metoda `removeLiquidity` nadal zaokrągla w dół wysyłane kwoty aktywów, więc wypłaty mogą być mniejsze od wpłat o kilka jednostek bazowych, które pozostają w puli.
- Zestaw testów Jest weryfikuje, że saldo nowego uczestnika nigdy nie wzrasta i toleruje jedynie minimalny deficyt, a odtworzenie historii z mainnetu sprawdza niezmiennik po każdej operacji płynnościowej z tolerancją jednej mikrojednostki LP na operację.

## Uwagi operacyjne {#-operational-notes}

- Każda zmiana kontraktu wymaga ponownej kompilacji artefaktów TEAL (`pnpm run compile-contract`) i wygenerowania klientów (`pnpm run generate-client` lub `pnpm run build`) przed publikacją pakietów.
- Funkcje pomocnicze off-chain lub symulacje szacujące liczbę mintowanych tokenów LP muszą używać wzoru `delta * D / (D + Lu)`, aby zachować zgodność z łańcuchem. Od wersji `BIATEC-CLAMM-01-06-10` od `delta` najpierw odejmowana jest [opłata od niezrównoważonych depozytów](./unbalanced-deposits).
- Pule wdrożone w wersji `BIATEC-CLAMM-01-06-04` lub wcześniejszej powinny zostać zaktualizowane; płynność osierocona wcześniej w takich pulach nie jest odzyskiwana automatycznie przez samą aktualizację.
- Pełny wieloepokowy dowód matematyczny, konkretne przykłady liczbowe oraz pokrycie w zestawach testów dla wielu podmiotów (`__test__/pool/multi-party-fee-aggregation.test.ts`) znajdują się w dokumencie [Agregacja płynności wielu podmiotów i dowód uczciwości opłat](./multi-party-fee-aggregation).
