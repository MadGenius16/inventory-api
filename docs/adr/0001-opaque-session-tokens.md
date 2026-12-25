# Opaque session tokens instead of JWT

A Session must be revocable by deleting it from the database, so every authenticated request looks the Session up in MongoDB. Given that lookup, a JWT's signature would add a signing secret and a dependency without adding protection. The session cookie therefore carries a random 32-byte token, and the database stores only its SHA-256 hash.

## Consequences

- Every authenticated request depends on the database being available.
- A fast hash is enough because the token is random; passwords still need a slow one.
