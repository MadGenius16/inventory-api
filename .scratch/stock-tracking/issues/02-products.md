# 02: Create, list and rename Products

**What to build:** An Admin creates Products and fixes typos in their names. Every User sees all Products in one sorted list with their Stock Levels, which are zero until Movements exist. See "API contracts", "Errors" and "Validation" in the spec.

**Blocked by:** 01 (Roles and the command that makes a User an Admin)

**Status:** ready-for-agent

- [ ] `POST /products` creates a Product with a Stock Level of zero and answers 201 with its `id`, `name`, `sku`, `unit` and `stockLevel`.
- [ ] `GET /products` returns all Products, including those with a Stock Level of zero, to every User.
- [ ] The list is sorted by name, then by SKU, as the spec describes. A test covers mixed Ukrainian and English names, letter case, names starting with a digit, and the letters ґ, є, і and ї.
- [ ] `PATCH /products/:id` changes the name. `sku` and `unit` in the body are ignored and stay unchanged.
- [ ] Creating and renaming answer 403 `FORBIDDEN` to a User who is not an Admin, before the body is validated or the Product is looked up.
- [ ] All Product endpoints answer 401 without a Session.
- [ ] The SKU is stored and returned in upper case. A taken SKU answers 409 `SKU_TAKEN` regardless of letter case, and exactly one of several simultaneous requests with the same SKU succeeds.
- [ ] The limits for name, SKU and unit are enforced with 400 `VALIDATION_ERROR`. Names may repeat.
- [ ] An unknown or malformed Product id answers 404 `PRODUCT_NOT_FOUND`.
