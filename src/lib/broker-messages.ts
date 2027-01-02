// What Broker writes to people, and what one click on a step does with it: the
// saved texts, the words filled in for one company, and the link that opens
// Gmail with the whole email in it. Nothing is ever sent from here (owner
// ruling, 2027-01-01): he presses Send himself.
//
// PURE: no database, no network and no AI call. Only what is already saved
// about a company is ever written about it. scripts/verify-broker.ts proves it
// offline. broker-messages-io.ts is the part that touches the database.

/** One user's texts. */
export interface Messages {
  itSubject: string;
  itEmail: string;
  /** On LinkedIn, once they have accepted. */
  itAccepted: string;
  /** On LinkedIn, 7 days after that. */
  itDay7: string;
  freightSubject: string;
  freightEmail: string;
  /** The bottom of every email. */
  footer: string;
  inboxA: string;
  inboxB: string;
}

/** The starting texts. The bottom of the emails and the two inboxes are
 *  private, and this code is public, so they are only ever in the database. */
export const STARTING_MESSAGES: Messages = {
  itSubject: "LinkedIn + your old tickets",
  itEmail: [
    "{First name}, I'm adding you on LinkedIn too so you know I'm not a bot. I'm the dude in the suit.",
    "Do you want to get paid for your old emails, tickets, docs, etc.? AI companies are buying that stuff to train their models on.",
    "If not, you probably have a client with 30+ employees that would.",
    "You don't pay me anything and neither do they. I only get paid if a deal goes through.",
    "If you're in, or somebody comes to mind, just reply and I'll explain the rest.",
  ].join("\n\n"),
  itAccepted: [
    "Appreciate the add, {First name}. I emailed you too, it's probably in spam lol.",
    "Short version: do you have a client with 30+ employees that would want to get paid for their old company data? AI companies are buying it.",
  ].join("\n\n"),
  itDay7: "{First name}, last one from me lol. You or a client want to get paid for old company data, yes or no?",
  freightSubject: "Your old load emails",
  freightEmail: [
    "{First name}, do you want to get paid for your old emails and load notes? AI companies are buying that stuff to train on.",
    "{Line about them}",
    "Freight is perfect for it. Every load is a pile of emails and something always goes wrong.",
    "You need 30+ employees. I can't promise they take yours or how much it pays, but it's real money and it takes 15 minutes to find out. You don't pay me, they pay you.",
    "Want me to call you?",
  ].join("\n\n"),
  footer: "",
  inboxA: "",
  inboxB: "",
};

/** How long each may be. An email has to fit in a link. */
export const MAX_MESSAGE: Readonly<Record<keyof Messages, number>> = {
  itSubject: 150,
  itEmail: 2000,
  itAccepted: 1000,
  itDay7: 1000,
  freightSubject: 150,
  freightEmail: 2000,
  footer: 500,
  inboxA: 254,
  inboxB: 254,
};

const ADDRESS = /^[^\s@{}<>,;]+@[^\s@{}<>,;]+\.[^\s@{}<>,;]+$/;
const NAME = "\\{\\s*first\\s+name\\s*\\}";
const ABOUT = "\\{\\s*line\\s+about\\s+them\\s*\\}";

/** The texts as they are saved, or what is wrong with them in plain words. */
export function checkMessages(raw: Messages): Messages | string {
  const keys = Object.keys(MAX_MESSAGE) as (keyof Messages)[];
  const m = { ...raw };
  for (const k of keys) {
    m[k] = (k === "itSubject" || k === "freightSubject" ? raw[k].replace(/\s+/g, " ") : raw[k].replace(/\r\n?/g, "\n")).trim();
    if (!m[k]) return "Every box needs some text.";
    if (m[k].length > MAX_MESSAGE[k]) return `That's too long. This box fits ${MAX_MESSAGE[k]} characters.`;
  }
  if (![m.inboxA, m.inboxB].every((a) => ADDRESS.test(a))) return "Both inboxes need to be an email address.";
  const known = new RegExp(`${NAME}|${ABOUT}`, "gi");
  if (keys.some((k) => /[{}]/.test(m[k].replace(known, "")))) return "Only {First name} and {Line about them} can be in { }.";
  return m;
}

// ---------------------------------------------------------------------------
// Filling in the words
// ---------------------------------------------------------------------------

const TITLES = /^(?:\s*(?:mrs|mr|ms|miss|mx|dr|doctor|prof|professor|rev|sir|capt|captain|sgt|lt|col|hon(?=\.))\b\.?\s*)+/i;
const INITIALS = /^[a-z](?:\.[a-z])+$/i;
const SUFFIX = /[\s,]+(?:jr|sr|ii|iii|iv)\.?$/i;
/** The start of a last name, and never a first name after an initial. */
const PARTICLE = /^(?:van|von|de|del|della|da|di|du|la|le|el|st|mc|mac|den|der|ter)$/i;

/** The first word of the owner's name, without a title. Null when there is no
 *  name to use. An initial is no name to open with: "J. Robert Smith" is
 *  Robert, "J. Smith" is nobody, and "A.J. Green" goes by AJ. */
export function firstNameOf(owner: string | null): string | null {
  const whole = (owner ?? "").trim();
  const bare = whole.replace(SUFFIX, "").replace(TITLES, "");
  const words = bare
    .split(/\s+/)
    .map((w) => w.replace(/^[^A-Za-z\u00C0-\u1FFF]+|[^A-Za-z\u00C0-\u1FFF]+$/g, ""))
    .filter(Boolean);
  const [first, second] = words;
  // "Dr. Lopez" is only a last name.
  if (!first || (TITLES.test(whole) && words.length === 1)) return null;
  if (INITIALS.test(first)) return first.replace(/\./g, "").toUpperCase();
  if (first.length > 1) return first;
  return words.length > 2 && second.length > 1 && !second.includes(".") && !PARTICLE.test(second) ? second : null;
}

/** What is known about the person a message is for. */
export interface Recipient {
  /** The owner's whole name, when one was found. */
  owner: string | null;
  /** The year the company was founded, when it was read off a page. */
  founded: number | null;
  /** Freight is email only. */
  freight: boolean;
  /** A found address. Never a guess. */
  email: string | null;
  /** Their LinkedIn profile, or the search for them. */
  href: string | null;
  /** An email to them was ticked. */
  emailed: boolean;
}

/** One line about the company, or null when nothing is known. Never made up. */
const aboutThem = (founded: number | null): string | null => (founded ? `You guys have been around since ${founded}, so you've gotta have a ton of that sitting there.` : null);

/** Without anything to say, the line goes, and so does the gap it would leave. */
function withAbout(text: string, line: string | null): string {
  const about = new RegExp(ABOUT, "gi");
  if (line) return text.replace(about, () => line);
  const out: string[] = [];
  let went = false;
  for (const l of text.split("\n")) {
    const rest = l.replace(new RegExp(`[ \\t]*${ABOUT}`, "gi"), "");
    if (rest !== l && !rest.trim()) {
      went = true;
      continue;
    }
    // The empty line after it, when there is already one before it.
    const gap = went && !l.trim() && !out[out.length - 1]?.trim();
    went = false;
    if (!gap) out.push(rest === l ? l : rest.trimStart());
  }
  return out.join("\n");
}

/** Without a name: "Hey" when the message starts with it. Anywhere else it
 *  goes, with the comma before it. */
function withName(text: string, name: string | null): string {
  if (name) return text.replace(new RegExp(NAME, "gi"), () => name);
  return text
    .replace(new RegExp(`^${NAME}`, "i"), "Hey")
    .replace(new RegExp(`\\n[ \\t]*${NAME}[ \\t]*,?[ \\t]*(.?)`, "gi"), (_, next: string) => `\n${next.toUpperCase()}`)
    .replace(new RegExp(`[ \\t]*,?[ \\t]*${NAME}`, "gi"), "");
}

/** A text with everything filled in for one person. Nothing in { } is ever
 *  left in it, whatever was typed. */
export function fillMessage(text: string, to: Pick<Recipient, "owner" | "founded">): string {
  const whole = withAbout(text.replace(/\r\n?/g, "\n").trim(), aboutThem(to.founded)).trim();
  return withName(whole, firstNameOf(to.owner))
    .replace(/[ \t]*\{[^{}\n]*\}/g, "")
    .replace(/[{}]/g, "")
    .trim();
}

const SENTENCE = /[^.!?\uD83C-\uD83E]*(?:[.!?]+|[\uD83C-\uD83E][\uDC00-\uDFFF]|$)/g;
const SAYS_EMAILED = /\be-?mailed (?:you|ya|u)\b|\bsent (?:you|ya|u) (?:an|the) e-?mail\b/i;
/** "I emailed you too" is only ever said to someone who was. For anyone else
 *  that sentence goes, and one right after it about their spam. */
function withoutEmailed(text: string): string {
  const lines = text.split("\n").map((line) => {
    let gone = false;
    const kept = (line.match(SENTENCE) ?? []).filter((s) => {
      gone = SAYS_EMAILED.test(s) || (gone && /\b(?:spam|junk|inbox)\b/i.test(s));
      return !gone;
    });
    return kept.join("").trim();
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

// ---------------------------------------------------------------------------
// One click
// ---------------------------------------------------------------------------

/** A new message in Gmail, from that inbox, with everything filled in. It is
 *  only a link: nothing here talks to Gmail. */
export const gmailUrl = (inbox: string, to: string, subject: string, body: string): string =>
  `https://mail.google.com/mail/?authuser=${encodeURIComponent(inbox)}&view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

/** The subject and the whole email for one company. */
export function emailTo(to: Recipient, m: Messages): { subject: string; body: string } {
  const [subject, text] = to.freight ? [m.freightSubject, m.freightEmail] : [m.itSubject, m.itEmail];
  return { subject: fillMessage(subject, to), body: [text, m.footer].map((t) => fillMessage(t, to)).filter(Boolean).join("\n\n") };
}

export const otherInbox = (m: Pick<Messages, "inboxA" | "inboxB">, from: string): string => (from === m.inboxA ? m.inboxB : m.inboxA);

/** The inbox the next email goes from. They take turns: the one with fewer
 *  today, or the one that wasn't used last. `sent` is oldest first, without
 *  the ones that were undone. */
export function nextInbox(m: Pick<Messages, "inboxA" | "inboxB">, sent: readonly { from: string; day: string }[], today: string): string {
  const mine = sent.filter((s) => s.from === m.inboxA || s.from === m.inboxB);
  const count = (from: string): number => mine.filter((s) => s.from === from && s.day === today).length;
  const [a, b] = [count(m.inboxA), count(m.inboxB)];
  if (a !== b) return a < b ? m.inboxA : m.inboxB;
  const last = mine[mine.length - 1];
  return last ? otherInbox(m, last.from) : m.inboxA;
}

/** What a click on a step does. "guess" is an address nobody confirmed: it is
 *  never written to for him. */
export type Does = "email" | "guess" | "request" | "message" | "day7";

export interface Click {
  /** The tab to open. */
  open: string | null;
  /** What to copy first. */
  copy: string | null;
  /** Whether the step is ticked. */
  tick: boolean;
  /** The inbox an email goes from. */
  from: string | null;
  /** What to say once it is ticked, or why it wasn't. */
  said: string;
  /** Why nothing can be done, when nothing can. */
  stop: string | null;
}

const NOTHING: Click = { open: null, copy: null, tick: false, from: null, said: "", stop: null };

/** With no owner found, LinkedIn only opens the search for them, so nothing is
 *  ticked: he says himself when it is sent. */
export function clickFor(does: Does, to: Recipient, m: Messages, inbox: string): Click {
  if (does === "email") {
    if (!to.email) return { ...NOTHING, stop: "no email address" };
    // Who it is from, where he is, and how to say no: the law wants them in
    // every email, so none opens without them.
    if (!m.footer.trim()) return { ...NOTHING, stop: "Add the bottom of your email first" };
    if (!inbox) return { ...NOTHING, stop: "fill in Messages at the bottom of the Broker page first" };
    const { subject, body } = emailTo(to, m);
    return { ...NOTHING, open: gmailUrl(inbox, to.email, subject, body), tick: true, from: inbox, said: "email opened, press Send in Gmail" };
  }
  if (does === "guess") return { ...NOTHING, stop: "only a guessed address. If you email it, tick Email sent in the stage menu" };
  const tick = to.owner !== null;
  if (does === "request") return { ...NOTHING, open: to.href, tick, said: tick ? "Request sent" : "not ticked yet. Once you've sent the request, tick Request sent in the stage menu" };
  const text = does === "day7" ? m.itDay7 : to.emailed ? m.itAccepted : withoutEmailed(m.itAccepted);
  return { ...NOTHING, open: to.href, copy: fillMessage(text, to), tick, said: tick ? "message copied, paste it on LinkedIn" : "message copied. Once it's sent, tick it in the stage menu" };
}

/** What pointing at a step says a click will do. */
export function hintFor(does: Does, to: Pick<Recipient, "owner">): string {
  if (does === "email") return "Opens the email in Gmail, ready to send";
  if (does === "guess") return "Only a guessed address. If you email it, tick Email sent in the stage menu";
  if (does !== "request") return to.owner ? "Copies the message and opens LinkedIn" : "Copies the message and opens LinkedIn. Once it's sent, tick it in the stage menu";
  return to.owner ? "Opens LinkedIn and ticks Request sent" : "No owner was found. Opens LinkedIn so you can look for them. Once it's sent, tick Request sent in the stage menu";
}
