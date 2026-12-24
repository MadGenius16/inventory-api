# 02: Log in and protect every endpoint

**What to build:** A User logs in through `POST /auth/login`, stays logged in for five days through a cookie, and sees who they are through `GET /auth/me`. Registering logs them in too. Every endpoint except `GET /health`, registration and login now requires a valid Session, including endpoints added later.

See `../spec.md`: Access control, API contracts, Session, Cookie, Configuration. The token design follows ADR-0001.

**Blocked by:** 01 (Register with an Invite Code)

**Status:** ready-for-agent

Login:

- [ ] Correct credentials answer 200 with the User representation and set the cookie. The letter case of the email and spaces around it do not matter.
- [ ] An unknown email and a wrong password give identical 401 `INVALID_CREDENTIALS` answers, and both do the same password hashing work.
- [ ] Missing or invalid fields answer 400 `VALIDATION_ERROR`. The password length rule does not apply at login.
- [ ] Registration also starts a Session and sets the cookie.

Session and cookie:

- [ ] The token is 32 random bytes, and the database stores only its SHA-256 hash.
- [ ] A Session ends exactly five days after login, and activity does not extend it. An expired Session is rejected even while its record still exists.
- [ ] A TTL index removes expired Sessions.
- [ ] A new login ends the User's previous Session. Simultaneous logins leave exactly one valid Session without a server error, enforced at the database level.
- [ ] The cookie is `HttpOnly`, `SameSite=Lax`, `Secure`, with path `/` and a five-day lifetime. `COOKIE_SECURE=false` removes only `Secure`; the default is `true`. The variable is in the example environment file.
- [ ] Logs contain neither the password nor the token.

Access:

- [ ] `GET /auth/me` answers 200 with the User representation.
- [ ] Missing, unknown, expired and revoked Sessions answer 401 `UNAUTHENTICATED`, as does the Session of a deleted User.
- [ ] Authentication is applied centrally, so a new endpoint is protected without any code of its own, and its handler can read the current User.
- [ ] `GET /health`, registration and login work without a Session.
- [ ] Unknown routes and unsupported methods answer 401 without a Session and 404 with one. Existing tests that expect 404 without a Session are updated.
- [ ] Behaviour is tested through HTTP requests, and the new variable through the environment loader.
