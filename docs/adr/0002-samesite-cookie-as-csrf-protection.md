# SameSite=Lax cookie as the only CSRF protection

Browsers attach the session cookie to requests on their own, so another site could try to act on behalf of a logged-in User. The cookie is `SameSite=Lax`, which keeps browsers from attaching it to cross-site POST requests. The API relies on this alone and has no CSRF tokens, because the future web client is expected to be on the same site as the API, such as `app.shop.com` and `api.shop.com`.

## Consequences

- GET endpoints must never change data: browsers still attach a `Lax` cookie when a User follows a link from another site.
- A web client on a different site requires revisiting the cookie attributes and the CSRF protection. Subdomains of shared hosting domains such as `vercel.app` count as different sites.
