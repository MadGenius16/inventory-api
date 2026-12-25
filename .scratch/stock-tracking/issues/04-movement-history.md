# 04: Movement history of a Product

**What to build:** Any User looks through the Movements of one Product, from newest to oldest and page by page, and sees who recorded each of them and when. See "API contracts" in the spec.

**Blocked by:** 03 (Record Receipts and Withdrawals)

**Status:** ready-for-agent

- [ ] `GET /products/:id/movements` returns `movements`, `page`, `pageSize` and `total` to every User, and contains only the Movements of that Product.
- [ ] Movements are sorted from newest to oldest, with a stable order for equal times, so that no Movement repeats or is missing across pages.
- [ ] A page contains 50 Movements. `page` starts from 1 and defaults to 1.
- [ ] A page after the last one, and the history of a Product without Movements, have an empty `movements` array.
- [ ] An invalid `page`, such as 0, a negative number, a fraction or text, answers 400 `VALIDATION_ERROR`.
- [ ] A rejected Withdrawal does not appear in the history.
- [ ] A Movement still shows its author's id and name after that User is deleted. The email is never exposed.
- [ ] An index supports the history of one Product in its sort order.
- [ ] The endpoint answers 401 without a Session, and 404 `PRODUCT_NOT_FOUND` for an unknown or malformed Product id.
