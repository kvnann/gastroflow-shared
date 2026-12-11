const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(value: string): [number, number, number] {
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

/** Full years between a birth date and a date, using calendar arithmetic without time zones. */
export function ageOn(birthDate: string, onDate: string): number {
  const [by, bm, bd] = parts(birthDate);
  const [y, m, d] = parts(onDate);
  // A 29 February birthday is not reached before 1 March in common years.
  const birthdayPassed = m > bm || (m === bm && d >= bd);
  return y - by - (birthdayPassed ? 0 : 1);
}

/** Tells whether the person is under 18 on the given date. */
export function isMinor(birthDate: string, onDate: string): boolean {
  return ageOn(birthDate, onDate) < 18;
}
