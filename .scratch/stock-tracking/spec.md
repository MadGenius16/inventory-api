# Stock tracking

Status: ready-for-agent

Terms follow `GLOSSARY.md`: User, Admin, Product, SKU, Movement, Receipt, Withdrawal, Correction, Stock Level. How the Stock Level is stored follows ADR-0003. Access builds on the existing authentication and respects ADR-0002.

## Problem Statement

The shop's Users can log in to the inventory API but cannot do anything with stock. There is no record of which Products the shop keeps, how much of each is in the warehouse, or who brought goods in and took them out. When the quantity on the shelf does not match expectations, nobody can find out why.

All Users are also equal, so the shop cannot limit who sets up Products or changes recorded quantities.

## Solution

Admins maintain the list of Products. Any User records Receipts and Withdrawals, sees the Stock Level of every Product, and sees the full history of Movements of one Product, including who recorded each of them.

A Withdrawal that exceeds the Stock Level is rejected, even when several Users record Withdrawals at the same moment. Mistakes stay traceable: Users record an opposite Movement, and Admins can make a Correction, which keeps the previous quantity.

## User Stories

### Roles

1. As the shop owner, I want every newly registered User to have no Admin rights, so that knowing the Invite Code is not enough to manage Products.
2. As the shop owner, I want Users who registered before this feature to keep working without Admin rights, so that nobody has to register again.
3. As an operator with access to the database, I want to make a User an Admin by email with a command, so that the first Admin can be assigned without an endpoint that could be abused.
4. As an operator, I want the command to fail clearly when no User has that email, so that I notice a typo.
5. As an operator, I want running the command again for the same User to be harmless, so that I can repeat it when unsure.
6. As a new Admin, I want my rights to apply without logging in again, so that I can start working immediately.
7. As a client developer, I want to receive the User's role on registration, login and when asking who is logged in, so that I can show only the available actions.
8. As a User, I want a clear refusal when an action requires an Admin, so that I know whom to ask.
9. As the shop owner, I want everything about stock to require a Session, so that outsiders see nothing.

### Products

10. As an Admin, I want to create a Product with a name, SKU and unit, so that Movements can be recorded for it.
11. As an Admin, I want a new Product to start with a Stock Level of zero, so that stock only ever comes from Movements.
12. As an Admin, I want a taken SKU to be rejected regardless of letter case, so that one SKU always means one Product.
13. As an Admin, I want to choose the unit from a fixed list, so that the same unit is never spelled in different ways.
14. As an Admin, I want to fix a typo in a Product's name, so that a mistake does not stay forever.
15. As a User, I want a Product's SKU and unit never to change, so that old Movements keep their meaning.
16. As an Admin, I want to delete a Product that has no Movements, so that I can remove one created by mistake.
17. As a User, I want a Product with Movements to be impossible to delete, so that history is never lost.

### Movements

18. As a User, I want to record a Receipt, so that arriving goods are added to the Stock Level.
19. As a User, I want to record a Withdrawal, so that goods leaving the warehouse for any reason are subtracted.
20. As a User, I want to add an optional comment to a Movement, so that I can explain the reason or the actual date.
21. As a User, I want to record fractional quantities of goods that are weighed, poured or measured, so that records match reality.
22. As a User, I want fractional pieces to be rejected, so that an obvious mistake is not saved.
23. As a User, I want a Withdrawal larger than the Stock Level to be rejected, so that the Stock Level is never negative.
24. As a User, I want to withdraw exactly the whole Stock Level, so that a Product can run out.
25. As a User, I want simultaneous Withdrawals to be unable to take more than there is, so that the records stay correct when several of us work at once.
26. As a User, I want a rejected Movement to leave no trace in the history or the Stock Level, so that the two always agree.
27. As the shop owner, I want the author and time of a Movement to be set by the server, so that they cannot be forged.

### Stock Levels and history

28. As a User, I want to see all Products with their Stock Levels in one list, so that I can check the warehouse at a glance.
29. As a User, I want Products with a Stock Level of zero in that list, so that I can see what has run out.
30. As a User, I want the list sorted by name, so that I can find a Product quickly.
31. As a User, I want repeated fractional Movements to add up exactly, so that the Stock Level does not drift.
32. As a User, I want to see the Movements of one Product from newest to oldest, so that recent changes come first.
33. As a User, I want the history split into pages, so that a long history still loads quickly.
34. As a User, I want to see who recorded each Movement, so that I can ask them about it.
35. As a User, I want Movements to keep showing their author even if that User is later deleted, so that history stays complete.

### Mistakes

36. As a User, I want to fix my mistake by recording an opposite Movement with a comment, so that I do not have to wait for an Admin.
37. As an Admin, I want to correct the quantity of a recorded Movement, so that the history shows the right number.
38. As an Admin, I want to correct a quantity to zero, so that a Movement recorded twice has no effect.
39. As a User, I want to see the previous quantities of a corrected Movement, and who changed them and when, so that nobody can change history unnoticed.
40. As an Admin, I want a Correction that would make the Stock Level negative to be rejected, so that the Stock Level stays valid.

## Implementation Decisions

### Roles and access

- A User has a role, `user` or `admin`. The default is `user`, and stored Users without a role are treated as `user`, so no data migration is needed.
- The role is read with the User on every request and is not stored in the Session, so a change applies to the next request.
- Registration ignores any role sent by the client.
- A reusable authorization middleware runs after authentication and allows only Admins through. It runs before the body is validated and before the Product is looked up.
- A command-line script, available as an npm script, takes an email and makes that User an Admin. It normalizes the email the same way as registration and uses the same configuration as the server. It exits with a non-zero code and a clear message when the email is missing or unknown. It succeeds when the User is already an Admin.

### API contracts

| Request | Purpose | Allowed for | Success |
| --- | --- | --- | --- |
| `GET /products` | List all Products with Stock Levels | every User | 200 |
| `POST /products` | Create a Product | Admin | 201 |
| `PATCH /products/:id` | Change the name | Admin | 200 |
| `DELETE /products/:id` | Delete a Product without Movements | Admin | 204 |
| `POST /products/:id/movements` | Record a Receipt or Withdrawal | every User | 201 |
| `GET /products/:id/movements` | List the Movements of a Product | every User | 200 |
| `PATCH /products/:id/movements/:movementId` | Make a Correction | Admin | 200 |

- A Product is represented by `id`, `name`, `sku`, `unit` and `stockLevel`. `GET /products` returns an array of all Products without pagination, sorted by name, then by SKU. Names may be in Ukrainian, English or both. Sorting ignores letter case and follows the Ukrainian locale: names starting with a digit come first, then Ukrainian names in Ukrainian alphabetical order, then English names in English alphabetical order.
- Creating a Product takes `name`, `sku` and `unit`. Changing it takes only `name`.
- Recording a Movement takes `type` (`receipt` or `withdrawal`), `quantity` and an optional `comment`.
- A Movement is represented by `id`, `type`, `quantity`, `comment` (`null` when absent), `author` (`id` and `name`), `createdAt` and `corrections`. `quantity` is the current quantity. The email of the author is not exposed.
- `corrections` lists Corrections from oldest to newest, each with `previousQuantity`, `correctedBy` (`id` and `name`) and `correctedAt`. It is empty for a Movement that was never corrected.
- The history takes an optional `page`, starting from 1, and returns `movements`, `page`, `pageSize` (always 50) and `total`. Movements are sorted from newest to oldest, with a stable order for equal times. A page after the last one has an empty `movements` array. An invalid `page` is a validation error.
- A Correction takes only `quantity`.
- Registration, login and `GET /auth/me` additionally return `role`.
- As in the existing endpoints, unknown body fields are ignored. This includes `sku` and `unit` when changing a Product, and an author or time when recording a Movement.

### Errors

Errors keep the existing `{ error: { code, message } }` format. New codes:

| Status | Code | When |
| --- | --- | --- |
| 403 | `FORBIDDEN` | The action requires an Admin |
| 404 | `PRODUCT_NOT_FOUND` | The Product does not exist, or its id is malformed |
| 404 | `MOVEMENT_NOT_FOUND` | The Movement does not exist, belongs to another Product, or its id is malformed |
| 409 | `SKU_TAKEN` | Another Product has the SKU |
| 409 | `PRODUCT_HAS_MOVEMENTS` | A Product with Movements cannot be deleted |
| 409 | `INSUFFICIENT_STOCK` | A Withdrawal or Correction would make the Stock Level negative |

Invalid input keeps using 400 `VALIDATION_ERROR`, including a quantity that does not suit the Product's unit.

### Validation

- `name`: 1 to 200 characters after trimming. Names may repeat.
- `sku`: 1 to 50 characters after trimming, from Latin letters, digits, `-`, `_`, `.` and `/`. It is stored and returned in upper case. A unique index enforces uniqueness, including for simultaneous requests.
- `unit`: `piece`, `kg`, `g`, `l`, `ml` or `m`.
- `quantity`: greater than 0 and at most 1,000,000. A Correction also allows 0. Pieces must be whole. Other units allow up to three decimal places, and more are rejected rather than rounded.
- `comment`: up to 500 characters after trimming. An empty comment counts as absent.

### Storage and consistency

- Quantities and Stock Levels are stored as whole numbers of thousandths, so 1.5 is stored as 1500. The API accepts and returns ordinary numbers. The conversion lives in one place.
- The Product stores its Stock Level. Recording a Movement and making a Correction change it with a conditional update that refuses a negative result, in the same transaction that saves the Movement (ADR-0003).
- A Correction changes the Stock Level by the difference between the new and the current quantity. For a Receipt the difference is added, for a Withdrawal it is subtracted. Only the current Stock Level is checked, not the Stock Level at past moments.
- Simultaneous Corrections of the same Movement must each be applied to the latest quantity.
- A Correction to the quantity the Movement already has succeeds and changes nothing, so no Correction is recorded.
- Deleting a Product checks for Movements and deletes in one transaction, so a Movement recorded at the same moment cannot be left without its Product. A Movement corrected to zero still prevents deletion.
- A Movement keeps the author's id and a copy of their name, and a Correction does the same for the Admin. The history therefore stays readable if the User is deleted.
- Movements are indexed to support the history of one Product in its sort order.
- Only the quantity of a Movement can change. Its Product, type, author, time and comment cannot, and Movements cannot be deleted.

### Dependencies and structure

- No new dependencies are needed.
- New code follows the existing split into routers, controllers, services, models, validation and middlewares.
- The example environment file notes that MongoDB must run as a replica set. MongoDB Atlas already does.

## Testing Decisions

- A good test sends a request and checks what a client can observe: status, body and the effect on later requests. It does not check which internal functions were called.
- Two seams are used:
  - **HTTP requests to the application** through supertest with an in-memory MongoDB. This existing seam covers all behaviour of roles, Products, Movements, Corrections and Stock Levels. The session tests are the prior art. The in-memory database runs as a replica set, because transactions need one; the installed test package supports this.
  - **The script that makes a User an Admin**, a new seam. The test runs it as a separate process against the in-memory database and then checks over HTTP that the User has Admin rights.
- Services, models and quantity conversion are not unit tested separately.
- Tests that only need an Admin as a precondition may set the role directly in the database. Otherwise tests touch the database directly only to simulate a stored User without a role or a deleted User.
- The following must be covered:
  - roles: the default role, a role sent on registration being ignored, a stored User without a role, every Admin action refused for a User with 403, every endpoint refused without a Session with 401;
  - the script: success without a new login, email in different letter case, unknown and missing email, a repeated run;
  - Products: creation, taken SKU with different letter case, simultaneous creation with the same SKU, every validation limit, name change, SKU and unit staying unchanged, deletion with and without Movements, sorting of mixed Ukrainian and English names including the letters ґ, є, і and ї, a zero Stock Level in the list;
  - Movements: Receipt, Withdrawal, withdrawing the whole Stock Level and slightly more, fractional pieces, three and four decimal places, quantity limits, exact sums such as 0.1 and 0.2, a rejected Withdrawal leaving the history and Stock Level unchanged, a forged author and time being ignored;
  - simultaneous Withdrawals: with a Stock Level of 10 and two Withdrawals of 8, exactly one succeeds, the other answers 409, and the Stock Level is 2;
  - history: order, page boundaries, a page after the last one, invalid pages, a deleted author, no email exposed;
  - Corrections: of a Receipt and of a Withdrawal, up and down, to zero, repeated, to the same quantity, simultaneous, one that would make the Stock Level negative, a Movement of another Product, the trace of previous quantities;
  - unknown and malformed ids.
- Existing authentication tests that compare the whole User representation are updated to expect `role`.

## Out of Scope

- Several warehouses and transfers between them.
- Documents that group several Products into one Receipt or Withdrawal.
- Prices, suppliers and structured reasons for Withdrawals.
- Archiving Products.
- Backdated Movements.
- Protection against a repeated submission of the same request. An optional key can be added later without breaking the API.
- Assigning roles through the API, and a command that removes Admin rights.
- Search, filters, reports and low stock alerts.
- A web client.

## Further Notes

- Roles come first, because Product management depends on them.
- An ordinary Movement that fixes a mistake cannot be told apart from a real one in future reports, except by its comment. This was accepted in favour of simplicity.
