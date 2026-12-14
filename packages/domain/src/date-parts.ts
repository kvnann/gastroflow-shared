const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Splits a `YYYY-MM-DD` string into year, month, day; throws `RangeError` for malformed or impossible dates. */
export function parts(value: string): [number, number, number] {
  const m = isoDate.exec(value);
  if (!m) throw new RangeError(`Expected an ISO calendar date (YYYY-MM-DD), got "${value}"`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (daysInMonth === undefined || day < 1 || day > daysInMonth) {
    throw new RangeError(`"${value}" is not a valid calendar date`);
  }
  return [year, month, day];
}
