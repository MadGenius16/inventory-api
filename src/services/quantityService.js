// Quantities are stored as whole thousandths, because sums of fractional numbers drift.
const THOUSANDTHS = 1000;

// Rounding only removes the multiplication error: more than three decimal places
// are rejected by validation.
export const toStoredQuantity = (quantity) => Math.round(quantity * THOUSANDTHS);

export const fromStoredQuantity = (storedQuantity) => storedQuantity / THOUSANDTHS;
