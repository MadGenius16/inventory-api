# Movements are permanent, and only their quantity can be corrected

When the quantity on the shelf does not match the Stock Level, the history must show why. A Movement therefore cannot be deleted, and its Product, type, author, time and comment never change. Only an Admin can change its quantity, through a Correction that keeps the previous quantity, the Admin and the time. A mistaken Movement is cancelled by correcting its quantity to zero.

Corrections are stored inside their Movement, so the quantity and its trace are always saved together and reading the history needs no additional query.

## Consequences

- A Product with Movements cannot be deleted, even if all of them have been corrected to zero.
- A Movement keeps the author's id and a copy of their name, and a Correction does the same for the Admin. The history stays readable after a User is deleted, but it would keep showing the old name if Users could change theirs.
- New features must not edit or delete Movements in any other way.
