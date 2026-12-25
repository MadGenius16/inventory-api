# 03: Record Receipts and Withdrawals

**What to build:** Any User records a Receipt or Withdrawal of a Product, and its Stock Level in the Product list changes accordingly. A Withdrawal larger than the Stock Level is rejected, even when several Users record Withdrawals at the same moment. See "Storage and consistency" in the spec and ADR-0003.

**Blocked by:** 02 (Create, list and rename Products)

**Status:** ready-for-agent

- [ ] `POST /products/:id/movements` records a Movement for every User and answers 201 with the Movement as the spec describes it, with empty `corrections`.
- [ ] A Receipt increases the Stock Level and a Withdrawal decreases it. The whole Stock Level can be withdrawn.
- [ ] A Withdrawal larger than the Stock Level answers 409 `INSUFFICIENT_STOCK`, saves no Movement and leaves the Stock Level unchanged.
- [ ] With a Stock Level of 10 and two simultaneous Withdrawals of 8, exactly one succeeds, the other answers 409, and the Stock Level is 2.
- [ ] The Movement and the Stock Level are saved in one transaction.
- [ ] Fractional quantities add up exactly: Receipts of 0.1 and 0.2 give a Stock Level of 0.3.
- [ ] Fractional pieces, more than three decimal places, zero, negative quantities and quantities above 1,000,000 answer 400 `VALIDATION_ERROR` and are never rounded.
- [ ] The comment is optional, is limited to 500 characters, and is `null` when absent or empty.
- [ ] The server sets the author and the time, and ignores those sent by the client. The author's email is not exposed.
- [ ] The Movement keeps the author's id and a copy of their name.
- [ ] The endpoint answers 401 without a Session, and 404 `PRODUCT_NOT_FOUND` for an unknown or malformed Product id.
- [ ] Tests that need transactions run against an in-memory replica set.
- [ ] The example environment file notes that MongoDB must run as a replica set.
