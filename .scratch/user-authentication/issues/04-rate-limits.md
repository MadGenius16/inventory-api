# 04: Limit login and registration attempts

**What to build:** Repeated failed logins and registration attempts from one IP address are blocked for a while, so that passwords and the Invite Code cannot be guessed at speed. Workers sharing an internet connection are not blocked by each other's successful logins.

See `../spec.md`: Rate limiting, API contracts, Configuration.

**Blocked by:** 02 (Log in and protect every endpoint)

**Status:** ready-for-agent

- [ ] After 20 failed logins within 15 minutes, further logins from that IP address answer 429. Successful logins do not count.
- [ ] After 10 registration attempts within an hour, whatever their outcome, further ones from that IP address answer 429.
- [ ] The two limits are counted separately, and other endpoints are not limited.
- [ ] A 429 has the code `TOO_MANY_REQUESTS` and the existing error shape.
- [ ] The limit is checked before field validation and the Invite Code.
- [ ] `TRUST_PROXY` sets the number of proxies in front of the API and is disabled by default. While it is disabled, a client cannot change its counted IP address with a forwarding header. When it is set, clients behind the proxy are counted separately.
- [ ] `TRUST_PROXY` is validated at startup and is in the example environment file.
- [ ] Each application instance has its own counters, so tests do not affect each other.
- [ ] Behaviour is tested through HTTP requests, and the new variable through the environment loader.
