# Stock Level stored on the Product and updated in a transaction

A Stock Level must never be negative, even when several Users record Withdrawals at the same time. Calculating it from Movements would leave a gap between checking the Stock Level and recording the Withdrawal. The Product therefore stores its Stock Level, and a single conditional update changes it only if the result is not negative. The Movement or Correction is saved in the same transaction, so the Stock Level and the history cannot diverge.

## Consequences

- MongoDB must run as a replica set, because standalone servers do not support transactions. This also applies to local databases and tests.
- Every change to a Movement's quantity must update the Stock Level in the same transaction.
