# Inventory

The inventory system of a small shop: warehouse workers use it to manage stock.

## Language

**User**:
A warehouse worker who has registered with the system, identified by their email address.
_Avoid_: Employee, worker, account, member

**Admin**:
A User who may also manage Products and correct recorded mistakes.
_Avoid_: Administrator, manager, superuser

**Session**:
A period during which a User stays logged in, from login until logout, revocation, or five days after login. A User has at most one Session at a time.
_Avoid_: Login, token

**Invite Code**:
A secret shared by the shop with its warehouse workers that a person must present to register as a User. One code is valid at a time, and replacing it does not affect existing Users.
_Avoid_: Registration code, invitation, access code

**Product**:
A kind of goods the shop keeps in its warehouse, measured in one unit.
_Avoid_: Item, good, article

**SKU**:
The unique code the shop gives a Product. Letter case does not distinguish SKUs.
_Avoid_: Article number, product code

**Movement**:
A permanent record that a quantity of one Product entered or left the warehouse, made by one User. Every Movement is either a Receipt or a Withdrawal.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A Movement that brings a quantity of a Product into the warehouse.
_Avoid_: Delivery, arrival, income

**Withdrawal**:
A Movement that takes a quantity of a Product out of the warehouse for any reason, such as sale, damage, or loss.
_Avoid_: Write-off, issue, dispatch

**Correction**:
A change an Admin makes to the quantity of a recorded Movement, which keeps the previous quantity, the Admin, and the time. Correcting the quantity to zero cancels the Movement's effect.
_Avoid_: Edit, adjustment, reversal

**Stock Level**:
The quantity of a Product currently in the warehouse: its Receipts minus its Withdrawals. It is never negative.
_Avoid_: Balance, remainder, inventory
