# Inventory

The inventory system of a small shop: warehouse workers use it to manage stock.

## Language

**User**:
A warehouse worker who has registered with the system, identified by their email address.
_Avoid_: Employee, worker, account, member

**Session**:
A period during which a User stays logged in, from login until logout, revocation, or five days after login. A User has at most one Session at a time.
_Avoid_: Login, token

**Invite Code**:
A secret shared by the shop with its warehouse workers that a person must present to register as a User. One code is valid at a time, and replacing it does not affect existing Users.
_Avoid_: Registration code, invitation, access code
