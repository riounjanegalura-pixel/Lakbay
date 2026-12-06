# Dev report para kay Ced: client rules

- Branch: `feat/client-rules` (galing sa `wip/refund-gcash`)
- PR: https://github.com/cedcedie/lakbay/pull/5 (base `master`, **hindi pa merged**)
- Spec: `docs/superpowers/specs/2026-12-04-lakbay-rules-design.md`
- Plan: `docs/superpowers/plans/2026-12-04-lakbay-client-rules.md`

## Basahin muna bago i-merge

1. **Shared database.** `DB_VERSION` 4 na ang saved data. Kapag na-deploy sa iisang Supabase row, titigil mag-sync ang lumang app. Ikaw ang magdedesisyon kung kailan.
2. **Vercel check: Blocked.** Hindi miyembro ng Vercel team mo ang nag-commit, kaya hindi nag-deploy ang preview. Access ang problema, hindi build. I-add si miravilwow sa team (kailangan ng Pro) o i-connect ang account.

## Nagawa (10/10 tasks)

1. Inalis ang walk-in bookings; dina-drop din sila sa migration ng lumang data.
2. Naka-prefill na ang refund GCash number.
3. Bagong booking rules (18+ ang nagbu-book, 30-day full payment, 3-day joiner cutoff, paid seats lang ang bilang sa minimum, atbp.).
4. Babala sa magkakalapit na trip at marka kapag iisang tao ang dalawang booking.
5. Optional na presyo para sa bata at sanggol.
6. Suspension ng organizer, pag-alis ng trip at mga resulta ng report.
7. Lakbay na ang humahawak ng bayad: admin Receipts at Payouts.
8. Dalawang approval sa refund, may processing fee at reference number.
9. Refund o travel fund kapag inilipat ang trip.
10. In-update ang `README.md` at `PRODUCT.md`.

Inayos din: sa phone, nawawala ang tap sa Send habang may naka-focus na text field.

Recorded lang ang pera. Walang totoong payment at walang bagong dependency.

## Test results

| Check | Resulta |
|---|---|
| typecheck, lint | pasado |
| Unit tests | 368/368 |
| Build at end-to-end | 9/9 |
| GitHub CI `verify` (commit `7256e53`) | pasado |
| Vercel | Blocked (access) |

Baseline bago magbago: 314 unit at 8 e2e, lahat pasado.

Sinubukan sa Chromium (360px at 1280px): request, bayad, receipts, payouts, refund at mga admin screen. Walang console error o sideways scroll pagkatapos ng Send fix.

Ang huling whole-branch review ay may 1 critical at 5 important, lahat naayos at may test:

- Critical: puwedeng lumabas nang doble ang pera gamit ang travel fund.
- Naiipit ang down payment kapag natapos ang trip na hindi bayad ang balance.
- Hindi na ma-verify ang receipt pagkatapos ng trip.
- Sinasabi pa ng booking page na sa organizer magbayad.
- Puwedeng i-reject ang refund na ipinangako ng rules.

## Mga desisyon ng owner habang ginagawa

- Ang kulang na bayad na nag-expire ay buong refund.
- Ang report na nanalo na may refund ay kina-cancel din ang booking.
- Ang tumanggi sa bagong petsa ay buong refund, kahit non-refundable o sarado na ang window.
- Ang trip na natapos na kulang ang bayad ay nananatiling confirmed at overdue.

## Mga assumption ko (pakicheck)

| Ginawa | Kung mali |
|---|---|
| Inurong ng +30 araw ang seed departures (may kasamang fixture dates sa 6 na test file) | Ibalik ang petsa; iba ang demo dates |
| "No approvals from departure day" ay sa booking approval lang | Lagyan din ng guard ang receipt at refund approval |
| Hindi puwedeng i-reject ang refund na ipinangako ng rules; nagsisimula sa organizer approved | Payagan ang reject |
| Ang refund na tumaas ang halaga ay bumabalik sa Lakbay para i-approve | May dagdag na approval step na aalisin |
| Ina-apply ang travel fund sa organizer approval; bumabalik sa fund kapag nag-expire ang part-paid booking; bawal ang fund habang may bukas na refund | Baguhin ang timing ng fund |
| Ang "minimum" na dahilan ng travel fund ay sa organizer reschedule lang, hindi sa date edit na in-approve ng admin | Mas maraming traveler ang dapat may fund option |
| Sa reschedule, nananatiling start minus 30 o mas maaga ang balance date; ngayon ang pinakamaaga para sa tumanggap | Mali ang due date pagkalipat |
| Inalis ang amount override ng organizer sa refund (rule 5) at ang "cash" na payment method | Ibalik |
| Booking na na-release lang ang binibilang sa "to refund" total ng organizer | Mali ang total |
| Dagdag: "Published trips" list para sa Remove, demo bank placeholder ng Lakbay, "lakbay" waiting state, "Joiner confirmed" notice | Alisin o palitan |
| Inilipat ang SwapReview sa sariling file | Wala sa behaviour |

May mga lumang test na binago dahil nagbago mismo ang rule (one-step at partial refund, walang refund pagtanggi sa bagong petsa, organizer ang nagche-check ng receipt, lumang seed dates, `DB_VERSION` 3, pag-complete ng part-paid trip). Ang `walkin-swap` ay `swap-checkin` na.

## Kailangan ng sagot ng client

- Ano ang mangyayari sa travel fund na nag-expire nang hindi nagamit?
- Hindi magagamit ang travel fund sa organizer na suspended. Ok ba iyon, o dapat i-refund?

## Known issues (hindi inayos)

- Hindi ma-resolve ang lumang report tungkol sa inalis na walk-in booking.
- Ang pag-record ng refund ay puwedeng mag-mark na cancelled sa completed o expired na booking.
- Nananatiling blocked ang seat kapag report refund sa upuang binitawan na.
- Ang receipt na naghihintay pa ay nire-reject, hindi nire-refund, kapag na-cancel ang trip o tinanggihan ang petsa.
- May mga screen pang organizer ang pangalan kahit Lakbay ang gumawa.
- Mali ang dahilang ipinapakita sa nag-expire na part payment.
- Dalawang beses nabibilang sa "Collected" ng organizer ang nagamit na fund money.
- Ang approved refunds galing v3 ay lumalaktaw sa approval ng Lakbay, at lumalabas na hawak pa ang perang natanggap na ng organizer.

## Hindi pa nasubukan

- Sa browser: child/infant pricing, close-trip warning, pagpili at paggamit ng travel fund, suspension, pag-alis ng trip, report outcomes, mga bagong field sa editor.
- Totoong phone, Safari, Firefox.
- Supabase sync (sadyang walang keys at walang `.env.local`).
