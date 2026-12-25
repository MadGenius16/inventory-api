# 01: Roles and the command that makes a User an Admin

**What to build:** Every User has a role, `user` or `admin`, and sees it when they register, log in and ask who is logged in. An operator with access to the database makes a User an Admin by email with a command, and the new role applies to that User's next request. See "Roles and access" in the spec.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Registration, login and `GET /auth/me` return `role`.
- [ ] A newly registered User has the role `user`, even if the registration request contains another role.
- [ ] A stored User without a role is treated as `user`, without a data migration.
- [ ] An npm script takes an email and makes that User an Admin. The email is normalized the same way as on registration.
- [ ] The new role is visible in the existing Session, without logging in again.
- [ ] The script exits with a non-zero code and a clear message when the email is missing or no User has it.
- [ ] Running the script for a User who is already an Admin succeeds.
- [ ] The script is tested by running it as a separate process against the in-memory database and checking the result over HTTP.
- [ ] Existing tests that compare the whole User representation expect `role`.
