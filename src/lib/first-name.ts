// The first name the offer page greets the owner by.

/** The first name off Business.ownerName, for "Welcome, John." NEVER GUESSED:
 *  an empty field gives null, and so does one whose first word is not plainly a
 *  first name ("Smith, John", "J.", "The Smiths"). A title in front is stepped
 *  over ("Dr. Maya Chen" is Maya), and a title with only a surname gives null. */
export function firstNameOf(ownerName: string | null | undefined): string | null {
  const TITLE = /^(mr|mrs|ms|miss|mx|dr|prof)\.?$/i;
  const words = (ownerName ?? "").trim().split(/\s+/).filter(Boolean);
  const titled = words.length > 0 && TITLE.test(words[0]);
  if (titled) words.shift();
  // "Dr. Chen" is a title and a surname: there is no first name in it.
  if (titled && words.length < 2) return null;
  const first = words[0] ?? "";
  if (/^the$/i.test(first)) return null;
  return /^[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF][A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF'\u2019-]+$/.test(first) ? first : null;
}
