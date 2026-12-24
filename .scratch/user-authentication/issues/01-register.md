# 01: Register with an Invite Code

**What to build:** A warehouse worker who knows the Invite Code can register as a User through `POST /auth/register` and receives their User representation. Nobody can register without the code. Registration does not start a Session yet; ticket 02 adds that.

See `../spec.md`: API contracts, User, Configuration, Dependencies and structure.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Valid `email`, `name`, `password` and `inviteCode` answer 201 with exactly `id`, `email` and `name`.
- [ ] Email is trimmed and lowercased; name is trimmed and must not be empty.
- [ ] Passwords of 8 and 64 characters are accepted, 7 and 65 are rejected, and there are no composition rules. Passwords are never trimmed or altered.
- [ ] Invalid fields answer 400 `VALIDATION_ERROR`, naming the invalid fields without repeating submitted values.
- [ ] Malformed JSON answers 400 in the existing error shape. Unexpected errors still answer 500 without details.
- [ ] A wrong Invite Code answers 403 `INVALID_INVITE_CODE`, also when the email is already taken. The code is compared in constant time.
- [ ] A taken email answers 409 `EMAIL_TAKEN`, regardless of letter case.
- [ ] Two simultaneous registrations with one email produce one User and one 409, enforced at the database level.
- [ ] The password is stored only as an Argon2id hash with the spec's parameters, a random salt per password, and the parameters stored alongside the hash.
- [ ] The server refuses to start when `INVITE_CODE` is missing or shorter than 16 characters, and the error does not reveal its value. The variable is in the example environment file.
- [ ] The application factory receives its configuration as arguments, like the logger.
- [ ] The supported Node version is `^24.7`.
- [ ] Logs contain neither the password nor the Invite Code.
- [ ] Behaviour is tested through HTTP requests, and the new variable through the environment loader.
