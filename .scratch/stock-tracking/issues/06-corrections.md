# 06: Correct the quantity of a Movement

**What to build:** An Admin corrects the quantity of a recorded Movement, or cancels its effect by correcting it to zero. The Stock Level follows, and every User sees in the history what the previous quantities were, who changed them and when. See "Storage and consistency" in the spec and ADR-0003.

**Blocked by:** 04 (Movement history of a Product), 05 (Delete a Product without Movements)

**Status:** ready-for-agent

- [ ] `PATCH /products/:id/movements/:movementId` answers 200 with the Movement, its new `quantity` and its `corrections`.
- [ ] Correcting a Receipt or a Withdrawal, up or down, changes the Stock Level by the difference, in the same transaction that saves the Correction.
- [ ] The history shows all Corrections from oldest to newest, each with `previousQuantity`, `correctedBy` (`id` and `name`) and `correctedAt`. They remain readable after the Admin is deleted.
- [ ] A quantity can be corrected to zero. The Movement stays in the history, and its Product still cannot be deleted.
- [ ] A Correction that would make the Stock Level negative answers 409 `INSUFFICIENT_STOCK` and changes nothing.
- [ ] A Correction to the current quantity answers 200 and records nothing.
- [ ] Simultaneous Corrections of the same Movement leave a Stock Level that matches the final quantity and a complete trace.
- [ ] The quantity follows the same rules as for a new Movement, except that zero is allowed.
- [ ] The Movement's Product, type, author, time and comment never change, even if they are sent.
- [ ] A User who is not an Admin gets 403 `FORBIDDEN`, and a request without a Session gets 401.
- [ ] An unknown or malformed Product id answers 404 `PRODUCT_NOT_FOUND`. An unknown or malformed Movement id, or a Movement of another Product, answers 404 `MOVEMENT_NOT_FOUND`.
