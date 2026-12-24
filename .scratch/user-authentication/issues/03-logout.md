# 03: Log out

**What to build:** A User ends their Session through `POST /auth/logout`, so that the next person at a shared computer cannot act as them.

See `../spec.md`: API contracts, Session, Cookie.

**Blocked by:** 02 (Log in and protect every endpoint)

**Status:** ready-for-agent

- [ ] Logging out answers 204 and clears the cookie, using attributes that match the ones it was set with.
- [ ] The Session is removed from the database, so sending the old cookie again answers 401.
- [ ] Logging out without a valid Session answers 401 `UNAUTHENTICATED`.
- [ ] The User can log in again afterwards.
- [ ] Other Users' Sessions are unaffected.
- [ ] Behaviour is tested through HTTP requests.
