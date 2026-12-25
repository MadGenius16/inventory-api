# User authentication

Status: done

> Roles were added later: Users now have a `role`, which the User representation includes. Where this spec says otherwise, `../stock-tracking/spec.md` applies.

Terms follow `GLOSSARY.md`: User, Session, Invite Code. The session token design follows ADR-0001.

## Problem Statement

The inventory API has no notion of who is calling it. Any endpoint added for managing stock would be open to anyone who can reach the server. The shop needs only its warehouse workers to have access, and needs to be able to take that access away when a worker leaves.

## Solution

A warehouse worker registers as a User with their email, name, password and the shop's Invite Code. Registering or logging in starts a Session, which the browser carries in a cookie for five days. The User can see who they are logged in as and can log out.

Every endpoint requires a valid Session unless it is explicitly public. Only the health check, registration and login are public, so an endpoint added later is protected without anyone having to remember it.

The shop revokes access through the database: deleting a Session logs the User out, and deleting the User while replacing the Invite Code keeps a former worker from coming back.

## User Stories

### Registration

1. As a warehouse worker, I want to register with my email, name, password and the Invite Code, so that I can use the inventory system.
2. As a warehouse worker, I want to be logged in as soon as I register, so that I do not have to enter my password twice.
3. As a warehouse worker, I want a clear error when the Invite Code is wrong, so that I know to ask for the current one.
4. As a warehouse worker, I want a clear error when my email is already registered, so that I know to log in instead.
5. As a warehouse worker, I want to know which submitted fields are invalid, so that I can correct them.
6. As a warehouse worker, I want to choose any password of 8 to 64 characters, so that I can use a passphrase or a password manager without composition rules.
7. As the shop owner, I want registration to require the Invite Code, so that strangers cannot become Users.
8. As the shop owner, I want someone without the Invite Code to be unable to find out which emails are registered, so that my workers' details stay private.
9. As the shop owner, I want each email to belong to at most one User, so that identities are unambiguous.

### Login

10. As a User, I want to log in with my email and password, so that I can start working.
11. As a User, I want the letter case of my email to be ignored, so that a capitalised first letter does not lock me out.
12. As a User, I want to be able to log in on a new device even if I am logged in elsewhere, so that a lost phone does not lock me out.
13. As a User, I want logging in on a new device to end my Session on the old one, so that a device I left behind loses access.
14. As the shop owner, I want an unknown email and a wrong password to produce the same answer, so that login does not reveal who is registered.
15. As the shop owner, I want repeated failed logins to be blocked for a while, so that passwords cannot be guessed at speed.
16. As a User sharing the warehouse's internet connection, I want successful logins not to count towards the limit, so that my colleagues' normal work does not block me.

### Working while logged in

17. As a User, I want to stay logged in for five days, so that I do not enter my password every shift.
18. As a User, I want to see which User I am logged in as, so that I know whose name my work is done under.
19. As a User, I want an unauthenticated answer once my Session has ended, so that the application can send me to login.
20. As a User, I want an unknown route to still answer "not found" while I am logged in, so that mistakes are easy to recognise.

### Logout and revocation

21. As a User, I want to log out, so that the next person at a shared computer cannot act as me.
22. As the shop owner, I want to end a Session by deleting it from the database, so that I can cut off access immediately.
23. As the shop owner, I want deleting a User to end their access even if I forget to delete their Session, so that a former worker cannot carry on.
24. As the shop owner, I want to replace the Invite Code without affecting existing Users, so that a former worker cannot register again and nobody else is disturbed.
25. As the shop owner, I want Sessions to end five days after login regardless of activity, so that no login lasts forever.

### Operating and developing the API

26. As a developer, I want new endpoints to require authentication by default, so that I cannot leave one open by accident.
27. As a developer, I want endpoint code to know the current User, so that later features can use it.
28. As an operator, I want the health check to work without authentication, so that monitoring keeps working.
29. As an operator, I want the server to refuse to start without a sufficiently long Invite Code, so that registration is never accidentally unprotected.
30. As an operator, I want a leaked database to contain neither usable passwords nor usable session tokens, so that a leak does not hand over access.
31. As an operator, I want logs to contain no passwords, session tokens or Invite Codes, so that log access does not grant system access.
32. As an operator, I want expired Sessions removed automatically, so that the database does not fill up with them.
33. As an operator, I want to tell the API that it runs behind a proxy, so that rate limits apply to each client rather than to the proxy.
34. As a developer, I want to be able to disable the cookie's HTTPS requirement locally, so that I can try the API over plain HTTP.

## Implementation Decisions

### Access control

- Authentication is applied once, centrally, after the public routes and before everything else. Endpoints do not opt in.
- Public endpoints: `GET /health`, `POST /auth/register`, `POST /auth/login`. Logout requires a Session.
- An unauthenticated request to an unknown route, or to a known path with an unsupported method, answers 401. An authenticated one answers 404. This intentionally changes current behaviour.
- All Users have the same rights. There are no roles.
- GET endpoints must never change data: the CSRF protection relies on it (see Cookie).

### API contracts

The User representation in responses is `id`, `email`, `name`. It never includes the password hash. Errors keep the existing shape: an `error` object with `code` and `message`.

| Endpoint | Request body | Success | Errors |
| --- | --- | --- | --- |
| `POST /auth/register` | `email`, `name`, `password`, `inviteCode` | 201, User, cookie set | 400, 403 `INVALID_INVITE_CODE`, 409 `EMAIL_TAKEN`, 429 |
| `POST /auth/login` | `email`, `password` | 200, User, cookie set | 400, 401 `INVALID_CREDENTIALS`, 429 |
| `POST /auth/logout` | none | 204, cookie cleared | 401 `UNAUTHENTICATED` |
| `GET /auth/me` | none | 200, User | 401 `UNAUTHENTICATED` |

- Invalid fields answer 400 `VALIDATION_ERROR`, with a message naming the invalid fields and not repeating submitted values.
- Malformed JSON answers 400 `MALFORMED_JSON`. Other requests that the body parser rejects keep their 4xx status, such as 413 for a body that is too large, and answer with the code `BAD_REQUEST` and a generic message. The central error handler distinguishes these client errors from unexpected ones, which answer 500 without details.
- Exceeding a rate limit answers 429 `TOO_MANY_REQUESTS` in the same error shape.
- Registration checks run in this order: rate limit, field validation, Invite Code, email uniqueness. The Invite Code is compared in constant time.

### User

- Stored fields: email, name, password hash.
- Emails are trimmed and lowercased before storage and lookup, and are unique at the database level. Two simultaneous registrations with one email produce one User and one 409.
- Names are trimmed and must not be empty.
- Passwords are 8 to 64 characters with no composition rules, and are never trimmed or altered. The length rule applies at registration; login only requires a non-empty password.
- Passwords are hashed with Argon2id from Node's built-in crypto module: 19 MiB of memory, 2 passes, parallelism 1, and a random salt per password. The parameters are stored with the hash so that they can be raised later.
- Login for an unknown email does the same amount of hashing work as for a known one, so that response time does not reveal registered emails.

### Session

- The token is 32 random bytes. The database stores only its SHA-256 hash (ADR-0001).
- A Session belongs to one User and expires exactly five days after login. Activity does not extend it.
- A User has at most one Session, enforced at the database level. A new login or registration replaces the existing Session atomically; simultaneous logins leave exactly one valid Session and do not fail with a server error.
- Each authenticated request checks that the Session exists, has not expired, and belongs to an existing User. A TTL index removes expired Sessions, but its delay means that it cannot replace the expiry check.
- The authenticated User is made available to later request handlers.

### Cookie

- `HttpOnly`, `SameSite=Lax`, path `/`, with a lifetime of five days matching the Session.
- `Secure` by default. It can be disabled through configuration for local use over HTTP.
- `SameSite=Lax` is the CSRF protection: browsers do not attach the cookie to cross-site POST requests.

### Rate limiting

- Login: 20 failed attempts per 15 minutes per IP address. Successful logins do not count.
- Registration: 10 attempts per hour per IP address, whatever their outcome.
- Counters are held in memory, so a restart resets them and they are not shared between instances. Each application instance created in tests has its own counters.

### Configuration

| Variable | Required | Meaning |
| --- | --- | --- |
| `INVITE_CODE` | yes, at least 16 characters | The current Invite Code. Changing it requires a restart |
| `COOKIE_SECURE` | no, default `true` | Whether the cookie requires HTTPS |
| `TRUST_PROXY` | no, disabled by default | Number of proxies in front of the API, used to determine the client IP address |

- Validation errors must not reveal the value of `INVITE_CODE`.
- The example environment file documents all three.
- The application factory receives the configuration it needs as arguments, in the same way it already receives the logger, rather than reading the environment itself.

### Dependencies and structure

- New packages: `express-rate-limit` for rate limits, `cookie-parser` for reading the cookie, and `http-errors` for client errors.
- Client errors are created with `http-errors`, with the API's error code in the `errorCode` property: `createError(409, 'Email is already registered', { errorCode: 'EMAIL_TAKEN' })`. The central error handler sends only the messages of errors that have an `errorCode`, because library messages may repeat submitted values.
- The supported Node version rises to `^24.7`, the first 24.x release with built-in Argon2.
- Code follows the existing layers: routers, controllers, services, models, middlewares and config. Joi schemas for request bodies live in `src/validation/`, one file per area: `auth.js` holds the registration and login schemas.

## Testing Decisions

- A good test sends a request and checks what a client can observe: status, body, cookie and the effect on later requests. It does not check which internal functions were called.
- Two existing seams are used and no new ones are added:
  - **HTTP requests to the application** through supertest with an in-memory MongoDB. This covers all authentication behaviour. The health check tests are the prior art.
  - **The environment loader**, for the new variables. Its existing tests are the prior art.
- Services, models and hashing are not unit tested separately.
- Tests touch the database directly only where the behaviour itself involves it: revoking a Session, deleting a User, and checking that neither passwords nor tokens are stored in readable form.
- Session expiry is tested by controlling the clock or the stored expiry date, never by waiting. The test must show that an expired Session is rejected while its record still exists.
- The following must be covered:
  - registration: success, wrong Invite Code, taken email with different letter case, wrong Invite Code with a taken email answering 403, password lengths 7, 8, 64 and 65, simultaneous registrations;
  - login: success, identical answers for an unknown email and a wrong password, replacement of the previous Session, simultaneous logins;
  - access: missing, unknown, expired and revoked Sessions, a deleted User, public endpoints, unknown routes with and without a Session;
  - logout: the old cookie stops working even if it is sent again;
  - cookie attributes, with `Secure` both enabled and disabled;
  - both rate limits, including that successful logins do not count;
  - malformed JSON answering 400, and unexpected errors still answering 500 without details;
  - logs containing no password, token or Invite Code.
- Existing tests that expect 404 from `/unknown` and `POST /health` without authentication are updated to expect 401. The authenticated 404 gets its own test. Log assertions for these requests change accordingly.

## Out of Scope

- CORS. It is added together with a web client, once its address is known.
- Roles and permissions.
- Password reset, password change and email confirmation. The API sends no email.
- Two-factor authentication.
- Endpoints for managing Users, Sessions or the Invite Code. The shop owner uses the database and configuration.
- Several simultaneous Sessions per User.
- Shared rate-limit storage for multiple API instances.
- Deployment, including the choice of hosting and the production value of `TRUST_PROXY`.

## Further Notes

- The cookie design assumes that a future web client is on the same site as the API, such as `app.shop.com` and `api.shop.com`. Subdomains of shared hosting domains such as `vercel.app` count as different sites. A client on a different site requires revisiting the cookie attributes and CSRF protection.
- A password minimum of 8 characters is below OWASP's recommendation of 15 for systems without two-factor authentication. This was a deliberate choice; the login limit partly compensates for it.
- Removing a former worker takes two steps: delete the User, and replace the Invite Code. Skipping the second lets them register again. Deleting the Session as well is tidy but not required.
