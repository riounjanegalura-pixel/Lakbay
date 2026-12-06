# Lakbay: business rules from the client round (2026-12-04)

## Intent
Lakbay is a capstone prototype. The client answered open questions about money, refunds and trip rules.
Build those rules in the existing front-end app in the shortest way that still follows how a real
marketplace works.

**Non-goals:** moving real money, PayMongo, Brevo, real login, server-side checks, staff or driver logins,
deducting from future payouts.

## Constraints
- No server. Money states are **records only**: held, released, refunded.
- Supabase sync stores one shared row (`supabase/README.md`). It is demo-level and not secure.

## Money
1. Lakbay holds every payment. Lakbay's commission is **10%**.
2. The **admin** checks receipts. The traveler gives a reference number; the admin enters the amount actually
   received. Less than required: not confirmed until the rest arrives.
3. A booking's money is released to the organizer **once**, only when fully paid (or after cancellation, for money
   that is kept), at the later of the full-payment deadline and the close of the refund window. Minus 10%.
4. Full payment is due **30 days before departure**. Booking later than that means paying in full.

## Refunds
5. Steps: traveler requests, **organizer** approves, **Lakbay** approves, money sent with a reference number.
   A rejection shows the reason of whoever rejected. The booking screen shows these steps visually.
6. If the organizer cancels the trip, the organizer step is already done; only Lakbay approves.
7. Before release Lakbay sends the money. After release the **organizer** sends it. If they do not, the admin
   suspends them.
8. Processing fee: set per package, **default 10%**, goes to the organizer (minus Lakbay's 10%).

| Case | Traveler gets back |
|---|---|
| Traveler cancels within the refund window | paid minus fee |
| Balance never paid | nothing: the down payment is non-refundable (client, 2026-12-05) |
| Organizer cancels, or traveler declines new dates | everything paid |

9. Organizer cancels after release: the organizer returns everything; Lakbay keeps its 10%.
10. A traveler who gave up a seat is refunded in full if the organizer later cancels the whole trip.
11. Refund GCash number: asked on the request form, visible to the organizer and the admin. (Field exists.)

27. **Unpaid balance a week before departure:** Lakbay cancels the booking by itself, the down payment is kept
    (the organizer gets it, minus 10%), and the seat stays empty. The client's words: "possible na po siyang ma-cancel,
    non-refundable na ang down payment... most likely hindi na po ulit io-open ang slot". The booking form warns of this.

## Trip moved because too few joiners
12. The traveler who declines picks **full refund** (no fee, even if non-refundable) or a **travel fund**:
    same organizer, valid 1 year.

## Booking rules
13. The person booking is **18 or older**.
14. One person may hold two bookings on a trip; they are marked as the same person.
15. Warn when another of the traveler's trips overlaps, or one starts within **3 days** after the other ends.
    The traveler ticks that Lakbay is not responsible if they miss a trip.
16. Optional child (ages 3 to 11) and infant (under 3) price per package. Everyone takes a seat.
17. **No approvals from departure day.**
18. Joiner swap closes **3 days before** departure.
19. **Walk-in bookings are removed.**
20. Only paid seats count toward the minimum.
21. First payment is due within 24 hours (already so).

## Organizer, admin, notices
22. Admin can suspend an organizer or remove a trip.
23. A report the traveler wins can end in a refund, a warning or a suspension.
24. Changing the meeting point or call time notifies booked travelers.
25. Date-change notice includes: "If no response is submitted before the deadline, your slot will automatically
    remain confirmed for the new schedule."
26. A receipt still unchecked on departure day reminds the admin.

## Approaches
- **A. Extend the current browser data layer (chosen).** Smallest, keeps tests and screens.
- B. Real backend with tables and auth. Correct for production, far too large for a capstone.

## Not confirmed by the client
Items marked "team decision" above were chosen by the team where the client said it depends on the operator
(fee default, release timing, who refunds after release, fee on unpaid balance). Payment methods stay GCash
and bank transfer until the client says GCash only.
