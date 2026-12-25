# 05: Delete a Product without Movements

**What to build:** An Admin deletes a Product created by mistake. A Product with at least one Movement cannot be deleted, so its history is never lost. See "Storage and consistency" in the spec.

**Blocked by:** 03 (Record Receipts and Withdrawals)

**Status:** ready-for-agent

- [ ] `DELETE /products/:id` answers 204, and the Product disappears from the list.
- [ ] The SKU of a deleted Product can be used again.
- [ ] A Product with Movements answers 409 `PRODUCT_HAS_MOVEMENTS` and stays unchanged, even if its Stock Level is zero.
- [ ] When a Product is deleted while a Movement is being recorded for it, only one of the two succeeds, and no Movement is left without its Product.
- [ ] A User who is not an Admin gets 403 `FORBIDDEN`, and a request without a Session gets 401.
- [ ] An unknown, malformed or already deleted Product id answers 404 `PRODUCT_NOT_FOUND`.
