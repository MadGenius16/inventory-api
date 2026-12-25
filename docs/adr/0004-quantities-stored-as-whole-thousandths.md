# Quantities stored as whole thousandths

Some Products are weighed, poured or measured, so quantities can be fractional. Sums of fractional JavaScript numbers drift: 0.1 + 0.2 is not exactly 0.3. A Stock Level changes with every Movement, so such errors would accumulate. Quantities and Stock Levels are therefore stored as whole numbers of thousandths, so 1.5 is stored as 1500. The API accepts and returns ordinary numbers.

## Consequences

- Quantities have at most three decimal places. The API rejects more instead of rounding them.
- The conversion lives only in `quantityService`. Code that reads or writes stored quantities must use it, otherwise values are wrong by a factor of 1000.
- Anyone reading the database directly sees thousandths.
- Changing the precision requires migrating all stored Movements, Corrections and Stock Levels.
