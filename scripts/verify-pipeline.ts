// The pipeline, proved offline: no network, no database, no keys.
// Every person and business below is made up.
//
// A  the keyword table, LinkedIn    B  the traps in it
// C  follow-up dates                D  Instagram
// E  Broker                         F  groups, order and counts
// G  Toronto days and the date filter
// H  the three pipelines never share a row
// I  the business in a role         J  the source
// K  Broker's two boxes, plain notes, follow-up days and undo

import { existsSync, readFileSync } from "node:fs";
import {
  CHANNELS,
  CHANNEL_IDS,
  FOLLOW_UP,
  NONE,
  carriedOver,
  REPLY,
  actionFor,
  addDays,
  arrange,
  businessOf,
  dateIn,
  dayFromUrl,
  dayLabel,
  dayOf,
  dayToUrl,
  entriesOf,
  filterLabel,
  firstsToday,
  networkRank,
  followUp,
  groupOf,
  isChannel,
  isDay,
  kindOf,
  newState,
  offWeekend,
  pickStage,
  readNote,
  readingLine,
  sentInARow,
  stageCounts,
  stepLabel,
  stepShown,
  summaryLine,
  touchLabel,
  weekdayOf,
  type LeadState,
  type PastEvent,
  type Reading,
} from "@/lib/pipeline";
import { boxesOf, clickMeans, firstsOn, replay, unticked, type PastAction, type Worked } from "@/lib/pipeline-boxes";
import { emailWords, type EmailFacts } from "@/lib/broker";

let passed = 0;
const failed: string[] = [];
const check = (name: string, ok: boolean, detail = ""): void => {
  if (ok) passed++;
  else failed.push(`${name}${detail ? ` — ${detail}` : ""}`);
};
const eq = (name: string, got: unknown, want: unknown): void =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const { linkedin, instagram, broker } = CHANNELS;
/** A Wednesday. Three days on is a Saturday. */
const WED = "2026-12-23";
/** A Monday: three days on is Thursday, seven is the next Monday. */
const MON = "2026-12-07";
const at = (stage: string, more: Partial<LeadState> = {}, channel = linkedin): LeadState => ({ ...newState(channel), stage, next: channel.stages.find((s) => s.id === stage)!.next, ...more });
const brief = (r: Reading): [string, string, string | null] => [r.stage, r.next, r.dueOn];

/** Write notes one after another, the way the page does, and keep the history. */
function write(channel: typeof linkedin, notes: readonly [string, string][], start = newState(channel)): { state: LeadState; last: Reading; events: PastEvent[] } {
  let state = start;
  let last: Reading = { kind: "note", stage: state.stage, next: state.next, dueOn: state.dueOn, via: state.via };
  const events: PastEvent[] = [];
  for (const [text, today] of notes) {
    last = readNote(channel, text, { ...state, sent: sentInARow(events) }, today);
    events.push({ kind: last.kind, oldStage: state.stage, newStage: last.stage });
    state = { stage: last.stage, next: last.next, dueOn: last.dueOn, sent: sentInARow(events), via: last.via };
  }
  return { state, last, events };
}

// ── A: every row of the table, on LinkedIn ──────────────────────────────────
eq("A0 the LinkedIn stages, in order", linkedin.stages.map((s) => s.label), ["New", "Request sent", "Connected", "Messaged", "Replied", "Demo booked"]);
eq("A0b each stage's own next step", linkedin.stages.map((s) => linkedin.steps[s.next]), ["Connect", "Check if accepted", "Message", "Follow up", "Reply", "Prep the demo"]);
eq("A0c the quick picks", linkedin.quickPicks, ["Sent a request", "They accepted", "Sent a message", "They replied", "Booked a demo", "Not interested"]);

for (const text of ["Booked a demo", "Booked for Tuesday, 11:00 AM", "Scheduled a call", "Demo set for Friday"]) {
  eq(`A1 "${text}" is a booked demo`, brief(readNote(linkedin, text, at("replied"), WED)), ["booked", "prep", null]);
}
for (const text of ["Not interested", "Said no thanks", "Not a fit", "Wrong person", "He isn't interested"]) {
  const r = readNote(linkedin, text, at("messaged", { dueOn: "2026-12-28" }), WED);
  eq(`A2 "${text}" keeps the stage and leaves nothing to do`, brief(r), ["messaged", NONE, null]);
  eq(`A2b …and goes to the bottom`, groupOf(r.next, r.dueOn, WED), "bottom");
}
for (const text of ["No reply", "No answer", "Nothing back", "Still nothing", "Hasn't replied"]) {
  const r = readNote(linkedin, text, at("messaged", { dueOn: "2026-12-28" }), MON);
  eq(`A3 "${text}" keeps the stage and is followed up today`, brief(r), ["messaged", FOLLOW_UP, MON]);
  eq(`A3b …in Follow up today`, groupOf(r.next, r.dueOn, MON), "today");
}
eq("A4 after New Year: Replied, follow up the first weekday after Jan 1", brief(readNote(linkedin, "Said to talk after New Year", at("messaged"), WED)), ["replied", FOLLOW_UP, "2027-01-04"]);
eq("A4b next week: the Monday", brief(readNote(linkedin, "Try again next week", at("connected"), WED)), ["replied", FOLLOW_UP, "2026-12-28"]);
eq("A4c next month: the first, moved off the weekend", brief(readNote(linkedin, "Busy, next month", at("messaged"), "2026-07-10")), ["replied", FOLLOW_UP, "2026-08-03"]);
eq('A4d "Jan 8" said in December is next January', brief(readNote(linkedin, "Wants a call Jan 8", at("messaged"), WED)), ["replied", FOLLOW_UP, "2027-01-08"]);
eq('A4e "Monday" is the next one', brief(readNote(linkedin, "Back in the office Monday", at("messaged"), WED)), ["replied", FOLLOW_UP, "2026-12-28"]);
eq('A4f "later" with no date is 14 days', brief(readNote(linkedin, "Maybe later", at("messaged"), MON)), ["replied", FOLLOW_UP, "2026-12-21"]);
eq("A4g it waits in Everyone else until the day", [groupOf(FOLLOW_UP, "2027-01-04", WED), groupOf(FOLLOW_UP, "2027-01-04", "2027-01-04"), groupOf(FOLLOW_UP, "2027-01-04", "2027-01-06")], ["rest", "today", "today"]);
for (const text of ["I replied", "I answered", "Sent a reply", "Replied to him"]) {
  eq(`A5 "${text}" is my answer: Replied, follow up in 3 days`, brief(readNote(linkedin, text, at("replied"), MON)), ["replied", FOLLOW_UP, "2026-12-10"]);
}
for (const text of ["They replied", "Asked “Who is this for?”", "Said it looks good", "Wants to know the price", "Interested", "How much"]) {
  const r = readNote(linkedin, text.endsWith("much") ? `${text}?` : text, at("messaged", { dueOn: "2026-12-28" }), WED);
  eq(`A6 "${text}" is their reply`, brief(r), ["replied", REPLY, null]);
  eq("A6b …in Answer now", groupOf(r.next, r.dueOn, WED), "answer");
}
for (const text of ["Sent a message", "Messaged him", "DMed", "Sent the first message"]) {
  eq(`A7 "${text}" is a message: follow up in 3 days`, brief(readNote(linkedin, text, at("connected"), MON)), ["messaged", FOLLOW_UP, "2026-12-10"]);
}
eq('A7b "Followed up" on a lead not yet messaged counts as the first message', brief(readNote(linkedin, "Followed up", at("connected"), MON)), ["messaged", FOLLOW_UP, "2026-12-10"]);
for (const text of ["They accepted", "Accepted my request", "Connected"]) {
  eq(`A8 "${text}" is Connected`, brief(readNote(linkedin, text, at("request"), WED)), ["connected", "message", null]);
}
for (const text of ["Sent a request", "Sent a connection request", "Invited"]) {
  eq(`A9 "${text}" is Request sent`, brief(readNote(linkedin, text, at("new"), WED)), ["request", "check", null]);
}
for (const text of ["Looked at his profile", "Roof company, two crews", ""]) {
  const before = at("connected");
  eq(`A10 "${text}" changes nothing`, readNote(linkedin, text, before, WED), { kind: "note", stage: "connected", next: "message", dueOn: null, via: null });
}
eq("A11 every quick pick lands on its own row of the table", linkedin.quickPicks.map((p) => kindOf(linkedin, p, WED)), ["request", "accepted", "message", "reply", "booked", "dead"]);
eq("A12 the line under the field", readingLine(linkedin, readNote(linkedin, "Replied, wants to know the price", at("connected"), WED), WED), "Stage: Replied. Next step: Reply.");
eq("A12b …with a day when there is one", readingLine(linkedin, readNote(linkedin, "Sent the first message", at("connected"), WED), WED), "Stage: Messaged. Next step: Follow up Dec 28.");

// ── B: the traps ────────────────────────────────────────────────────────────
eq('B1 "no reply" is not a reply', kindOf(linkedin, "No reply", WED), "silent");
eq('B1b nor is "didn\'t reply"', kindOf(linkedin, "Still didn't reply", WED), "silent");
eq('B2 "I replied" is not their reply', kindOf(linkedin, "I replied", WED), "answered");
eq("B2b …so it leaves Answer now", groupOf(readNote(linkedin, "I replied", at("replied"), WED).next, "2026-12-28", WED), "rest");
eq('B3 "accepted, sent a message" ends at Messaged', brief(readNote(linkedin, "Accepted, sent a message", at("request"), MON)), ["messaged", FOLLOW_UP, "2026-12-10"]);
eq('B4 "not interested" is not "interested"', kindOf(linkedin, "Not interested", WED), "dead");
eq('B5 "booked" wins over the day in it', kindOf(linkedin, "Booked for Tuesday", WED), "booked");
eq("B6 a word that only looks like a month is not a date", dateIn("marketing 5 roofers, decided 3 things", WED), null);
eq("B6b a day already gone is not a plan", dateIn("Messaged him Dec 20", WED), null);
{
  // A note never moves a lead backwards.
  const stages = linkedin.stages.map((s) => s.id);
  let backwards = 0;
  for (const from of stages) {
    for (const text of [...linkedin.quickPicks, "No reply", "I replied", "Said next week", "Followed up", "Just a note"]) {
      const r = readNote(linkedin, text, at(from, { sent: 1 }), WED);
      if (stages.indexOf(r.stage) < stages.indexOf(from)) backwards++;
    }
  }
  eq("B7 no note moves any stage backwards", backwards, 0);
  eq("B7b a request logged late changes nothing on a lead already talking", brief(readNote(linkedin, "Sent a request", at("replied"), WED)), ["replied", REPLY, null]);
  eq("B7c only the dropdown goes back", brief(pickStage(linkedin, "connected", at("booked"), WED)), ["connected", "message", null]);
  eq("B7d …and each hand-picked stage sets its own step", linkedin.stages.map((s) => linkedin.steps[pickStage(linkedin, s.id, at("new"), WED).next]), ["Connect", "Check if accepted", "Message", "Follow up", "Reply", "Prep the demo"]);
  eq("B7e a hand-picked Messaged is followed up in 3 days", pickStage(linkedin, "messaged", at("new"), MON).dueOn, "2026-12-10");
}
eq("B8 a new note brings back a lead that had nothing left to do", brief(readNote(linkedin, "They replied", at("messaged", { next: NONE }), WED)), ["replied", REPLY, null]);

// ── C: follow-up dates ──────────────────────────────────────────────────────
{
  const first = write(linkedin, [["Sent a message", MON]]);
  eq("C1 day 3: three days after the first message", brief(first.last), ["messaged", FOLLOW_UP, "2026-12-10"]);
  const second = write(linkedin, [["Sent a message", MON], ["Followed up", "2026-12-10"]]);
  eq("C2 day 7: four days after the first follow-up", brief(second.last), ["messaged", FOLLOW_UP, "2026-12-14"]);
  const third = write(linkedin, [["Sent a message", MON], ["Followed up", "2026-12-10"], ["Followed up again", "2026-12-14"]]);
  eq("C3 two follow-ups with no reply: nothing left to do", brief(third.last), ["messaged", NONE, null]);
  eq("C3b …and it sits at the bottom", groupOf(third.last.next, third.last.dueOn, "2026-12-14"), "bottom");
  eq("C4 a message on a lead already Messaged is a follow-up", [first.state.sent, second.state.sent, third.state.sent], [1, 2, 3]);
  eq("C5 a weekend date moves to Monday", brief(readNote(linkedin, "Sent a message", at("connected"), WED)), ["messaged", FOLLOW_UP, "2026-12-28"]);
  eq("C5b Saturday and Sunday both do", [offWeekend("2026-12-26"), offWeekend("2026-12-27"), offWeekend("2026-12-28")], ["2026-12-28", "2026-12-28", "2026-12-28"]);
  const answered = write(linkedin, [["Sent a message", MON], ["They replied", "2026-12-08"], ["Sent a message", "2026-12-08"]]);
  eq("C6 after I answer, it stays at Replied with a follow-up in 3 days", brief(answered.last), ["replied", FOLLOW_UP, "2026-12-11"]);
  eq("C6b …so it leaves Answer now", groupOf(answered.last.next, answered.last.dueOn, "2026-12-08"), "rest");
  const quiet = write(linkedin, [["They replied", MON], ["I replied", MON], ["Followed up", "2026-12-10"], ["Followed up", "2026-12-14"]]);
  eq("C7 two follow-ups after my answer, then nothing", brief(quiet.last), ["replied", NONE, null]);
  const back = write(linkedin, [["Sent a message", MON], ["Followed up", "2026-12-10"], ["They replied", "2026-12-11"], ["I replied", "2026-12-11"]]);
  eq("C8 their reply starts the count again", [back.state.sent, back.last.dueOn], [1, "2026-12-14"]);
  eq("C9 the count comes from the history", sentInARow([{ kind: "message", oldStage: "connected", newStage: "messaged" }, { kind: "note", oldStage: "messaged", newStage: "messaged" }, { kind: "message", oldStage: "messaged", newStage: "messaged" }]), 2);
  eq("C9b a stage picked by hand starts it again", sentInARow([{ kind: "message", oldStage: "connected", newStage: "messaged" }, { kind: "message", oldStage: "messaged", newStage: "messaged" }, { kind: "stage", oldStage: "messaged", newStage: "messaged" }]), 1);
  eq("C10 3 days, then 4, then none", [followUp(linkedin, 1, MON), followUp(linkedin, 2, MON), followUp(linkedin, 3, MON)], [{ next: FOLLOW_UP, dueOn: "2026-12-10" }, { next: FOLLOW_UP, dueOn: "2026-12-11" }, { next: NONE, dueOn: null }]);
  eq('C11 "after New Year" said on Jan 1 itself', dateIn("after new year", "2027-01-01"), "2027-01-04");
  eq("C12 a silent lead with a day in the note waits for that day", brief(readNote(linkedin, "No reply, try Monday", at("messaged"), WED)), ["messaged", FOLLOW_UP, "2026-12-28"]);
}

// ── D: Instagram ────────────────────────────────────────────────────────────
eq("D0 the Instagram stages", instagram.stages.map((s) => s.label), ["New", "Followed", "DMed", "Replied", "Call booked", "Signed"]);
eq("D0b each stage's own next step", instagram.stages.map((s) => instagram.steps[s.next]), ["Follow", "DM", "Follow up", "Reply", "Prep the call", "Ask for an intro"]);
eq("D0c the quick picks", instagram.quickPicks, ["Followed them", "Sent a DM", "They replied", "Booked a call", "Signed", "Not interested"]);
eq("D1 every quick pick lands on its own rule", instagram.quickPicks.map((p) => kindOf(instagram, p, WED)), ["followed", "message", "reply", "booked", "signed", "dead"]);
const ig = (stage: string, more: Partial<LeadState> = {}): LeadState => at(stage, more, instagram);
eq('D2 "followed" is Followed', brief(readNote(instagram, "Followed", ig("new"), WED)), ["followed", "dm", null]);
eq('D2b so is "followed them"', brief(readNote(instagram, "Followed them", ig("new"), WED)), ["followed", "dm", null]);
eq('D3 "followed up" is a follow-up, not a follow', kindOf(instagram, "Followed up", WED), "message");
eq("D3b …and it counts as one", brief(readNote(instagram, "Followed up", ig("messaged", { sent: 1 }), MON)), ["messaged", FOLLOW_UP, "2026-12-11"]);
for (const text of ["DMed", "Messaged", "Sent a DM"]) {
  eq(`D4 "${text}" is DMed, follow up in 3 days`, brief(readNote(instagram, text, ig("followed"), MON)), ["messaged", FOLLOW_UP, "2026-12-10"]);
}
eq('D5 "booked" is Call booked', brief(readNote(instagram, "Booked a call", ig("replied"), WED)), ["booked", "prep", null]);
eq('D6 "signed" is Signed', brief(readNote(instagram, "Signed", ig("booked"), WED)), ["signed", "intro", null]);
eq("D7 the shared rows hold here too", [kindOf(instagram, "No reply", WED), kindOf(instagram, "I replied", WED), kindOf(instagram, "Said after New Year", WED), kindOf(instagram, "Asked about the 20%", WED)], ["silent", "answered", "later", "reply"]);
eq("D8 Instagram dates move off the weekend too", readNote(instagram, "Sent a DM", ig("followed"), WED).dueOn, "2026-12-28");
eq("D9 a follow logged late changes nothing", brief(readNote(instagram, "Followed them", ig("replied"), WED)), ["replied", REPLY, null]);
{
  const reach = { href: "https://www.instagram.com/example", email: null, dm: "Hey Jo, first", followUpDm: "Hey Jo, second" };
  eq("D10 DM opens the profile and copies the first DM", actionFor(instagram, "dm", reach, null), { href: reach.href, copy: "Hey Jo, first", copied: "DM copied" });
  eq("D10b Follow up copies the follow-up", actionFor(instagram, FOLLOW_UP, reach, null).copy, "Hey Jo, second");
  eq("D10c every other step only opens the profile", ["follow", REPLY, "prep", "intro"].map((s) => actionFor(instagram, s, reach, null)), Array(4).fill({ href: reach.href, copy: null, copied: null }));
  eq("D11 the goal", instagram.bars, [{ label: "DMs today", goal: 10, stage: "messaged" }]);
}

// ── E: Broker ───────────────────────────────────────────────────────────────
eq("E0 the Broker stages", broker.stages.map((s) => s.label), ["New", "Request sent", "Connected", "Messaged", "Replied", "Call booked", "Applied", "Closed", "Not interested"]);
eq("E0b each stage's own next step", broker.stages.map((s) => broker.steps[s.next]), ["Connect", "Check if accepted", "Message", "Follow up", "Reply", "Prep the call", "Check on the deal", "None", "None"]);
eq("E0c there are no quick picks: the boxes do that, and a note is only a note", broker.quickPicks, []);
const br = (stage: string, more: Partial<LeadState> = {}): LeadState => at(stage, more, broker);
for (const text of ["Emailed", "Sent an email", "Sent the email"]) {
  const r = readNote(broker, text, br("request"), "2026-12-19");
  eq(`E2 "${text}" is Messaged, by email`, [r.stage, r.next, r.via], ["messaged", FOLLOW_UP, "email"]);
}
eq("E2b a LinkedIn message is Messaged, by LinkedIn", readNote(broker, "Sent a message", br("connected"), WED).via, "linkedin");
eq('E3 "booked" is Call booked', brief(readNote(broker, "Booked a call", br("replied"), WED)), ["booked", "prep", null]);
eq('E4 "applied" is Applied', brief(readNote(broker, "They applied", br("booked"), WED)), ["applied", "deal", null]);
eq('E5 "closed" is Closed, with nothing left to do', brief(readNote(broker, "Closed", br("applied"), WED)), ["closed", NONE, null]);
eq("E5b …but not when the note says they aren't interested", kindOf(broker, "Not interested, closed the file", WED), "dead");
eq("E6 accepting after an email stays Messaged, and the next step is Message", brief(readNote(broker, "They accepted", br("messaged", { via: "email", dueOn: "2026-12-22" }), "2026-12-20")), ["messaged", "message", null]);
eq("E7 Broker is weekend work: a Saturday stays a Saturday", readNote(broker, "Sent an email", br("request"), WED).dueOn, "2026-12-26");
eq("E7b …the 4-day one too", followUp(broker, 2, WED).dueOn, "2026-12-27");
eq("E8 a request with a found address not yet used becomes Email", [stepShown(broker, "check", true), stepShown(broker, "check", false)], ["email", "check"]);
eq("E8b …and only that step, and only on Broker", [stepShown(broker, "message", true), stepShown(linkedin, "check", true)], ["message", "check"]);
eq("E8c what it is called", [stepLabel(broker, stepShown(broker, "check", true), null, WED), stepLabel(broker, "check", null, WED)], ["Email", "Check if accepted"]);
{
  const reach = { href: "https://www.linkedin.com/in/example", email: "jo@example.com", dm: null, followUpDm: null };
  const guessOnly = { ...reach, email: null };
  eq("E9 Email copies the address", actionFor(broker, "email", reach, null), { href: null, copy: "jo@example.com", copied: "Address copied" });
  eq("E9b Follow up and Reply use whichever was used last", [FOLLOW_UP, REPLY].map((s) => [actionFor(broker, s, reach, "email").copy, actionFor(broker, s, reach, "linkedin").href]), Array(2).fill(["jo@example.com", reach.href]));
  eq("E9c everything else opens the LinkedIn link", ["connect", "check", "message", "prep", "deal"].map((s) => actionFor(broker, s, reach, "email")), Array(5).fill({ href: reach.href, copy: null, copied: null }));
  eq("E9d with no found address nothing is copied, whatever was used last", actionFor(broker, FOLLOW_UP, guessOnly, "email"), { href: reach.href, copy: null, copied: null });
  eq("E10 the goals", broker.bars.map((b) => `${b.label}, ${b.goal}`), ["Connects today, 15", "Emails today, 20"]);
}
eq("E11 the LinkedIn rows of the table hold here too", ["Sent a request", "They accepted", "No reply", "I replied", "Said next week", "Not a fit"].map((t) => kindOf(broker, t, WED)), ["request", "accepted", "silent", "answered", "later", "dead"]);
{
  // The status the Broker board used to keep, carried over.
  const was = (old: string) => {
    const s = carriedOver(broker, old);
    return s && [s.stage, broker.steps[s.next], s.via];
  };
  eq("E12 new starts like any other lead", [carriedOver(broker, "new"), carriedOver(broker, "something else")], [null, null]);
  eq("E12b emailed is Messaged, by email", was("emailed"), ["messaged", "Follow up", "email"]);
  eq("E12c …with its follow-up due now, as the first one sent", [groupOf(carriedOver(broker, "emailed")!.next, carriedOver(broker, "emailed")!.dueOn, WED), carriedOver(broker, "emailed")!.sent], ["today", 1]);
  eq("E12d connected, replied, call booked, applied via link and closed keep their stage", ["connected", "replied", "call_booked", "applied", "closed"].map(was), [
    ["connected", "Message", null],
    ["replied", "Reply", null],
    ["booked", "Prep the call", null],
    ["applied", "Check on the deal", null],
    ["closed", "None", null],
  ]);
  eq("E12e dead is Not interested, with nothing left to do", was("dead"), ["dead", "None", null]);
  eq("E12f a carried-over lead moves on like any other", brief(readNote(broker, "They replied", carriedOver(broker, "emailed")!, WED)), brief(readNote(broker, "They replied", br("messaged", { via: "email", sent: 1 }), WED)));
}

// ── F: groups, order and counts ─────────────────────────────────────────────
{
  const t = (iso: string): Date => new Date(iso);
  const row = (id: string, stage: string, next: string, dueOn: string | null, touched: string | null, generated = "2026-12-20T15:00:00Z") => ({ id, stage, next, dueOn, lastTouchAt: touched ? t(touched) : null, generatedAt: t(generated) });
  const rows = [
    row("new-old", "new", "connect", null, null, "2026-12-18T15:00:00Z"),
    row("new-new", "new", "connect", null, null, "2026-12-22T15:00:00Z"),
    row("dead", "messaged", NONE, null, "2026-12-23T15:00:00Z"),
    row("booked", "booked", "prep", null, "2026-12-21T15:00:00Z"),
    row("due-today", "messaged", FOLLOW_UP, WED, "2026-12-20T15:00:00Z"),
    row("overdue", "messaged", FOLLOW_UP, "2026-12-21", "2026-12-18T15:00:00Z"),
    row("waiting-2h", "replied", REPLY, null, "2026-12-23T13:00:00Z"),
    row("waiting-5h", "replied", REPLY, null, "2026-12-23T10:00:00Z"),
    row("later", "replied", FOLLOW_UP, "2027-01-04", "2026-12-22T15:00:00Z"),
    row("connected-old", "connected", "message", null, "2026-12-21T15:00:00Z"),
    row("connected-new", "connected", "message", null, "2026-12-23T15:00:00Z"),
  ];
  const sorted = arrange(linkedin, rows, WED);
  eq("F1 Answer now, Follow up today, Everyone else, then nothing-left-to-do", sorted.map((r) => r.id), [
    "waiting-5h", "waiting-2h", "overdue", "due-today", "booked", "later", "connected-new", "connected-old", "new-new", "new-old", "dead",
  ]);
  eq("F2 Answer now is longest wait first", sorted.filter((r) => r.group === "answer").map((r) => r.id), ["waiting-5h", "waiting-2h"]);
  eq("F3 Follow up today is most overdue first", sorted.filter((r) => r.group === "today").map((r) => r.id), ["overdue", "due-today"]);
  eq("F4 Everyone else is furthest stage first, then newest", sorted.filter((r) => r.group === "rest").map((r) => r.id), ["booked", "later", "connected-new", "connected-old", "new-new", "new-old"]);
  eq("F5 the tabs: All, then each stage, with counts", stageCounts(linkedin, rows).map((c) => `${c.label} ${c.count}`), ["All 11", "New 2", "Request sent 0", "Connected 2", "Messaged 3", "Replied 3", "Demo booked 1"]);
  eq("F6 the line on the preview", summaryLine(sorted), "2 to answer, 2 to follow up today");
  {
    // The leads pages are gone, so the sheet keeps their order: within one
    // batch, the best connected first, then the most followed, unknown last.
    const fresh = (id: string, rank?: number) => ({ ...row(id, "new", "connect", null, null, "2026-12-23T15:00:00Z"), rank });
    const batch = [fresh("unknown"), fresh("small", networkRank(120, 900)), fresh("big", networkRank(500, 40)), fresh("followed", networkRank(null, 8000)), fresh("big-and-followed", networkRank(500, 4000))];
    eq("F4b within one batch the best lead comes first", arrange(linkedin, batch, WED).map((r) => r.id), ["big-and-followed", "big", "small", "followed", "unknown"]);
    const older = { ...row("older-but-huge", "new", "connect", null, null, "2026-12-20T15:00:00Z"), rank: networkRank(500, 90000) };
    eq("F4c …and never ahead of a newer batch", arrange(linkedin, [older, ...batch], WED).map((r) => r.id).pop(), "older-but-huge");
    check("F4d the rank is a whole number a sort can hold", [networkRank(500, 2_000_000_000), networkRank(null, null), networkRank(0, 0)].every((n) => Number.isSafeInteger(n)) && networkRank(null, null) === 0);
  }
  eq("F6b …with nothing due", summaryLine(arrange(linkedin, rows.slice(0, 2), WED)), "Nothing to answer or follow up today");
  eq("F7 the next step carries its day until it is due", [stepLabel(linkedin, FOLLOW_UP, "2026-12-28", WED), stepLabel(linkedin, FOLLOW_UP, WED, WED), stepLabel(linkedin, FOLLOW_UP, "2026-12-21", WED)], ["Follow up Dec 28", "Follow up", "Follow up"]);
  eq("F8 last touch", [touchLabel(null, t("2026-12-23T18:00:00Z"), false), touchLabel(t("2026-12-23T17:59:30Z"), t("2026-12-23T18:00:00Z"), false), touchLabel(t("2026-12-23T15:00:00Z"), t("2026-12-23T18:00:00Z"), false), touchLabel(t("2026-12-23T15:00:00Z"), t("2026-12-23T18:00:00Z"), true), touchLabel(t("2026-12-22T15:00:00Z"), t("2026-12-23T18:00:00Z"), false), touchLabel(t("2026-12-18T15:00:00Z"), t("2026-12-23T18:00:00Z"), false)], ["Not yet", "Just now", "Today", "3 hours ago", "Yesterday", "5 days ago"]);
  // Connects today: leads that FIRST reached Request sent today.
  const ev = (leadId: string, oldStage: string, newStage: string, when: string, via: string | null = null) => ({ leadId, oldStage, newStage, via, createdAt: t(when) });
  const events = [
    ev("a", "new", "request", "2026-12-23T15:00:00Z"),
    ev("a", "request", "request", "2026-12-23T16:00:00Z"),
    ev("b", "new", "request", "2026-12-22T15:00:00Z"),
    ev("b", "connected", "request", "2026-12-23T15:00:00Z"),
    ev("c", "new", "connected", "2026-12-23T15:00:00Z"),
    ev("d", "new", "request", "2026-12-24T03:00:00Z"),
    ev("e", "request", "messaged", "2026-12-23T15:00:00Z", "email"),
    ev("e", "messaged", "messaged", "2026-12-23T16:00:00Z", "email"),
    ev("f", "request", "messaged", "2026-12-20T15:00:00Z", "email"),
    ev("f", "messaged", "messaged", "2026-12-23T15:00:00Z", "email"),
  ];
  eq("F9 Connects today counts a lead once, on the day it first got there", firstsToday(linkedin, linkedin.bars[0], events, WED), 2);
  eq("F9c a click undone is not a connect", firstsToday(linkedin, linkedin.bars[0], [...events, ev("g", "new", "request", "2026-12-23T15:00:00Z"), ev("g", "request", "new", "2026-12-23T15:01:00Z")], WED), 2);
  eq("F9d …and a lead that moved on still is", firstsToday(linkedin, linkedin.bars[0], [...events, ev("h", "new", "request", "2026-12-23T15:00:00Z"), ev("h", "request", "replied", "2026-12-23T18:00:00Z")], WED), 3);
  eq("F10 the goals", linkedin.bars, [{ label: "Connects today", goal: 12, stage: "request" }]);
}

// ── G: Toronto days and the date filter ─────────────────────────────────────
eq("G1 23:30 in Toronto is still that day", dayOf(new Date("2026-12-23T04:30:00Z")), "2026-12-22");
eq("G1b …and 00:30 is the next", dayOf(new Date("2026-12-23T05:30:00Z")), "2026-12-23");
eq("G1c in summer the line is an hour earlier", [dayOf(new Date("2026-07-10T03:59:00Z")), dayOf(new Date("2026-07-10T04:01:00Z"))], ["2026-07-09", "2026-07-10"]);
{
  // A lead generated at 11:58 pm and one at 12:02 am belong to different days.
  const generated = [new Date("2026-12-23T04:58:00Z"), new Date("2026-12-23T05:02:00Z")];
  eq("G2 the filter splits leads at midnight Toronto time", generated.map((g) => dayOf(g) === "2026-12-22"), [true, false]);
}
eq("G3 the Generated column", dayLabel("2026-12-22"), "Dec 22");
eq("G4 the filter's list", ["2026-12-23", "2026-12-22", "2026-12-21", "2026-12-18"].map((d) => filterLabel(d, WED)), ["Today, Dec 23", "Yesterday, Dec 22", "Mon, Dec 21", "Fri, Dec 18"]);
eq("G5 only a real day is taken from the URL", [isDay("2026-12-22"), isDay("2026-13-45"), isDay("yesterday"), isDay(undefined)], [true, false, false, false]);
eq("G6 day arithmetic crosses months and years", [addDays("2026-12-30", 3), addDays("2027-03-01", -1), weekdayOf(WED)], ["2027-01-02", "2027-02-28", 3]);
// The sheet opens on today: not every date, and not the last day leads were generated.
eq("G7 a pipeline page with no day in its address is today", [dayFromUrl(undefined, WED), dayFromUrl("", WED), dayFromUrl("yesterday", WED), dayFromUrl("2026-13-45", WED)], [WED, WED, WED, WED]);
eq("G7b every date has to be asked for, and a real day is that day", [dayFromUrl("all", WED), dayFromUrl("2026-12-17", WED), dayFromUrl(WED, WED)], [null, "2026-12-17", WED]);
eq("G7c the address a choice is written as", [dayToUrl(WED, WED), dayToUrl(null, WED), dayToUrl("2026-12-17", WED)], [null, "all", "2026-12-17"]);
eq("G7d …and it reads back as the same choice", [WED, null, "2026-12-17"].map((d) => dayFromUrl(dayToUrl(d, WED) ?? undefined, WED)), [WED, null, "2026-12-17"]);

// ── H: the three pipelines never share a row ────────────────────────────────
{
  const entry = (channel: string, leadId: string) => ({ channel, leadId, stage: "replied" });
  const stored = [entry("linkedin", "same-id"), entry("instagram", "same-id"), entry("broker", "same-id"), entry("broker", "only-broker")];
  for (const id of CHANNEL_IDS) {
    const mine = entriesOf(CHANNELS[id], stored);
    check(`H1 ${id} reads only its own entries`, Array.from(mine.values()).every((e) => e.channel === id));
  }
  eq("H2 the same lead id in another channel is not picked up", [entriesOf(linkedin, stored).size, entriesOf(instagram, stored).size, entriesOf(broker, stored).size], [1, 1, 2]);
  eq("H3 there are three channels and no others", [...CHANNEL_IDS], ["linkedin", "instagram", "broker"]);
  eq("H4 anything else is refused", [isChannel("linkedin"), isChannel("email"), isChannel(""), isChannel(null)], [true, false, false, false]);
}

// ── I: the business in a role ───────────────────────────────────────────────
eq("I1 the company part of a role", [
  "Owner at Example Pest Control",
  "Owner, Example Door & Window Systems Inc.",
  "Business Owner of Example Pest",
  "President OF EXAMPLE PEST SOLUTIONS",
  "Co-Founder and CEO, Example Pest | Residential and Commercial Pest Control",
  "Co-Owner - Example Roofing & Construction",
  "President @ Example Roofing",
  "CEO | Example Roofing",
  "CEO at Example - Pest Management Services",
  "Founder, CEO at Example Roofing",
].map(businessOf), [
  "Example Pest Control",
  "Example Door & Window Systems Inc.",
  "Example Pest",
  "EXAMPLE PEST SOLUTIONS",
  "Example Pest",
  "Example Roofing & Construction",
  "Example Roofing",
  "Example Roofing",
  "Example - Pest Management Services",
  "Example Roofing",
]);
eq("I2 none stated: a dash, never a guess", ["Owner", "Building Awesome Roofs! - Founder, CEO", "Helping roofers grow", ""].map(businessOf), [null, null, null, null]);

// ── J: the source ───────────────────────────────────────────────────────────
const read = (path: string): string => readFileSync(path, "utf8");
const PURE = read("src/lib/pipeline.ts");
const IO = read("src/lib/pipeline-io.ts");
const ROUTE = read("src/app/api/pipeline/[channel]/route.ts");
const SHEET = read("src/components/pipeline/PipelineSheet.tsx");
const PREVIEW = read("src/components/pipeline/PipelinePreview.tsx");
const ALL = [PURE, IO, ROUTE, SHEET, PREVIEW];
check("J1 the rules are pure: no database, no network", !/from "@\/lib\/prisma"|@prisma\/client|\bfetch\(|next\/server|process\.env/.test(PURE));
check("J2 no AI call anywhere in the pipeline", ALL.every((s) => !/openai|anthropic|chat\.completions/i.test(s)));
check("J3 nothing is ever deleted", ALL.every((s) => !/\.delete\(|\.deleteMany\(|DELETE FROM/i.test(s)));
check("J4 the server never fetches a profile", !/\bfetch\(/.test(IO) && !/\bfetch\(/.test(ROUTE));
check("J5 every read and write is for the signed-in user", (ROUTE.match(/getServerSession\(authOptions\)/g) ?? []).length === 2 && (ROUTE.match(/status: 401/g) ?? []).length === 2);
{
  const queries = IO.match(/prisma\.pipeline(Entry|Event)\.(findMany|findFirst)\(\{[^]*?\}\)/g) ?? [];
  check("J6 every pipeline query names the user and the channel", queries.length >= 4 && queries.every((q) => /where: \{ userId, channel: (channelId|"broker")/.test(q)), `${queries.length} queries`);
  const withAside = queries.filter((q) => !/deletedAt: null/.test(q));
  check("J6b …and skips rows that were set aside, except where a change is taken back", withAside.length === 1 && /select: \{ \.\.\.EVENT_FIELDS, deletedAt: true \}/.test(withAside[0]) && /const live = past\.filter\(\(e\) => e\.deletedAt === null\);/.test(IO));
}
check("J7 a lead is checked against its own channel before anything is saved", /const at = await standing\(userId, channelId, leadId\);\s+if \(!at\) return false;/.test(IO) && /if \(!at \|\| !isStage\(channel, stage\)\) return false;/.test(IO));
check("J8 every save is kept as an event, in the same transaction", /prisma\.\$transaction\(\[\s+prisma\.pipelineEntry\.upsert\([^]*?prisma\.pipelineEvent\.create\(/.test(IO));
check("J9 LinkedIn leads: handed over by a run and not cleared, or already worked", /runId: \{ not: null \}/.test(IO) && /OR: \[\{ deletedAt: null, run: \{ deletedAt: null \} \}, \{ id: \{ in: \[\.\.\.worked\] \} \}\]/.test(IO));
check("J10 the profile opens in the browser, in a new tab", /href=\{r\.action\.href\} target="_blank" rel="noopener noreferrer"/.test(SHEET));
check("J11 Enter saves and Escape cancels, from anywhere on the page", /e\.key === "Enter"\) write\(r, draft\)/.test(SHEET) && /if \(!editing\) return;\s+const esc = \(e: KeyboardEvent\) => e\.key === "Escape" && setEditing\(null\);\s+document\.addEventListener\("keydown", esc\);/.test(SHEET));
check("J11b the row being written has an X that closes it without saving, on every pipeline", /aria-label="Close without saving" title="Close" onClick=\{\(\) => setEditing\(null\)\}/.test(SHEET) && (SHEET.match(/<PipelineSheet\b/g) ?? []).length === 0 && ["outbound/pipeline", "outbound/instagram/pipeline", "broker/pipeline"].every((p) => /<PipelineSheet /.test(read(`src/app/(dashboard)/${p}/page.tsx`))));
check("J12 the day and the tab are kept in the URL", /const d = dayToUrl\(day, view\.today\);\s+if \(d\) q\.set\("day", d\)/.test(SHEET) && /q\.set\("tab", tab\)/.test(SHEET));
check("J12b every pipeline page opens on today", ["outbound/pipeline", "outbound/instagram/pipeline", "broker/pipeline"].every((p) => /\{ day: dayFromUrl\(searchParams\.day, dayOf\(now\)\), tab: searchParams\.tab \}, now\)/.test(read(`src/app/(dashboard)/${p}/page.tsx`))));
check("J12c today is always in the date list, with leads or without", /new Set\(\[today, \.\.\.all\.map\(\(r\) => dayOf\(r\.generatedAt\)\)\]\)/.test(IO));
check("J12d the row under the pointer lights up", /<tr key=\{r\.id\} className="row-hover">/.test(SHEET));
check("J13 the preview is read-only: one link, no buttons or fields", /<Link href=\{href\}/.test(PREVIEW) && !/<button|<input|<select|onClick/.test(PREVIEW) && !/"use client"/.test(PREVIEW));
check("J14 colours come from the app's tokens", [SHEET, PREVIEW].every((s) => !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(s)));
check("J15 100 rows at a time", /export const PAGE_SIZE = 100;/.test(PURE) && /limit: String\(loaded \+ PAGE_SIZE\)/.test(SHEET));
{
  const pages: [string, string][] = [
    ["src/app/(dashboard)/outbound/pipeline/page.tsx", "linkedin"],
    ["src/app/(dashboard)/outbound/instagram/pipeline/page.tsx", "instagram"],
    ["src/app/(dashboard)/broker/pipeline/page.tsx", "broker"],
  ];
  for (const [page, channel] of pages) {
    const asked = (read(page).match(/pipelineView\(session\.user\.id, "(\w+)"/g) ?? []).map((m) => m.split('"')[1]);
    eq(`J16 the ${channel} pipeline page asks for its own channel and no other`, asked, [channel]);
  }
  // One Outbound tab in the sidebar, two pages inside it: LinkedIn and
  // Instagram. Each page shows its own preview and no other channel's.
  const outbound = read("src/app/(dashboard)/outbound/page.tsx");
  const outboundInstagram = read("src/app/(dashboard)/outbound/instagram/page.tsx");
  const channelsOn = (src: string) => (src.match(/pipelineView\(session\.user\.id, "(\w+)"/g) ?? []).map((m) => m.split('"')[1]);
  check("J17 the LinkedIn page of Outbound shows the LinkedIn preview only, linked to its sheet",
    channelsOn(outbound).join() === "linkedin" && /pipelineView\(session\.user\.id, "linkedin", \{ limit: 5 \}\)/.test(outbound) &&
      /href="\/outbound\/pipeline"/.test(outbound) && !/PartnerGenerator/.test(outbound));
  check("J17a the Instagram page of Outbound shows the Instagram preview only, linked to its sheet",
    channelsOn(outboundInstagram).join() === "instagram" && /pipelineView\(session\.user\.id, "instagram", \{ limit: 5 \}\)/.test(outboundInstagram) &&
      /href="\/outbound\/instagram\/pipeline"/.test(outboundInstagram) && !/LinkedinGenerator/.test(outboundInstagram));
  {
    const tabs = read("src/app/(dashboard)/outbound/outbound-tabs.tsx");
    const nav = read("src/components/dashboard/Sidebar.tsx");
    check("J17c the two pages switch at the top of each, LinkedIn first",
      /label: "LinkedIn", href: "\/outbound"[^]*label: "Instagram", href: "\/outbound\/instagram"/.test(tabs) &&
        /<OutboundTabs current="linkedin" \/>/.test(outbound) && /<OutboundTabs current="instagram" \/>/.test(outboundInstagram));
    check("J17d Outbound is one tab in the sidebar, with no Instagram tab beside it",
      (nav.match(/href: "\/outbound/g) ?? []).length === 1 && !/label: "Instagram"|label: "Partners"/.test(nav));
  }
  const brokerPage = read("src/app/(dashboard)/broker/page.tsx");
  check("J17b Broker keeps its finder card, with its preview right below", /<BrokerGenerator latest=\{latest\} \/>\s+\{pipeline && <PipelinePreview view=\{pipeline\} href="\/broker\/pipeline"/.test(brokerPage) && /pipelineView\(session\.user\.id, "broker", \{ limit: 5 \}\)/.test(brokerPage));
  check("J18 Instagram accounts: handed over by a run and not cleared, or already worked", /prisma\.partnerLead\.findMany\(\{\s+where: \{\s+userId,\s+runId: \{ not: null \}/.test(IO));

  // The separate leads pages are gone (owner ruling, 2026-12-23: "since we
  // have the pipeline just remove these pages, the pipeline does the job. for
  // all"). A finder hands its leads to the pipeline shown right under it.
  const gone = ["src/app/(dashboard)/outbound/leads", "src/app/(dashboard)/outbound/instagram/partners", "src/app/(dashboard)/broker/leads"];
  eq("J24 there is no leads page beside any pipeline", gone.filter((dir) => existsSync(dir)), []);
  const cards = ["outbound/linkedin-generator.tsx", "outbound/instagram/partner-generator.tsx", "broker/broker-generator.tsx"].map((f) => read(`src/app/(dashboard)/${f}`));
  check("J24b no finder card links to one", cards.every((c) => !/\/leads|\/partners|Open leads|All leads|Open partners|All partners|target="_blank"/.test(c.replace(/\/\/.*$/gm, ""))));
  check("J24c a finished run shows up in the pipeline under its card without a reload", cards.every((c) => /if \(step && !step\.run\.running\) \{[^]{0,200}?return router\.refresh\(\);/.test(c)));
  check("J24d the sheet keeps the old pages' order: best connected first, then most followed",
    /rank: networkRank\(l\.connections, l\.followers\),/.test(IO) && /rank: networkRank\(null, l\.followers\),/.test(IO) && /\(b\.rank \?\? 0\) - \(a\.rank \?\? 0\) \|\|/.test(PURE));
  check("J24e the two DMs the Instagram pipeline copies can still be edited, on the Instagram page",
    /\{templates && <DmTemplates templates=\{templates\} \/>\}/.test(outboundInstagram) && /partnerTemplates\(session\.user\.id\)/.test(outboundInstagram) &&
      /fetch\("\/api\/partner-leads\/templates", \{ method: "PUT"/.test(read("src/app/(dashboard)/outbound/instagram/dm-templates.tsx")));
}
{
  const brokerIo = read("src/lib/broker-io.ts");
  check("J19 Broker companies: handed over by a list and not cleared, or already worked", /prisma\.brokerCompany\.findMany\(\{\s+where: \{\s+userId,\s+runId: \{ not: null \}/.test(IO));
  check("J20 a guessed address never becomes an Email step", /const found = mail\.as === "theirs" \? mail\.email : null;/.test(IO) && /email: found,/.test(IO) && /emailReady: Boolean\(found\)/.test(IO) && !/emailGuess(?!: true|Why: true)/.test(IO));
  check("J21 an address already used is not offered again", /emailReady: s\.emailReady && !worked\.done\.email/.test(IO));
  check("J22 one status per company: the board writes the pipeline's stage", /if \(change\.status && !\(await setStage\(userId, "broker", id, change\.status\)\)\) return false;/.test(brokerIo) && !/data: \{[^}]*status:/.test(brokerIo));
  check("J22b …and the board and the CSV read it back", (brokerIo.match(/await brokerStages\(userId, rows\)/g) ?? []).length === 3 && /status: stages\.get\(c\.id\) \?\? c\.status/.test(brokerIo));
  check("J22c the old status is carried over when nothing is written yet", /start: carriedOver\(CHANNELS\.broker, c\.status\)/.test(IO) && /s\.start \?\? newState\(channel\)/.test(IO) && /lead\.start \?\? newState\(channel\)/.test(IO));
  check("J23 Broker's link is the decision maker's profile, or the LinkedIn search for them", /href: isProfile\(c\.leaderSource\) \? c\.leaderSource : linkedinSearchUrl\(c\.leaderName \?\? "CEO", c\.name\)/.test(IO));
}

// ── K: Broker's boxes ───────────────────────────────────────────────────────
{
  const SAT = "2026-12-26";
  let n = 0;
  /** What was clicked, on which day. The way pipeline-io.ts writes it. */
  type Click = ["linkedin" | "email", string] | ["stage", string, string] | ["date", string, string] | ["note", string, string];
  const work = (clicks: readonly Click[], from: PastAction[] = []): { events: PastAction[]; s: Worked } => {
    let events = [...from];
    for (const c of clicks) {
      const day = c[c.length - 1];
      const createdAt = new Date(Date.parse(`${day}T15:00:00Z`) + ++n * 1000);
      const s = replay(broker, null, events);
      const add = (kind: string, text: string, newStage: string, via: string | null) => void (events = [...events, { id: `e${n}`, kind, text, newStage, via, createdAt }]);
      if (c[0] === "stage") add("stage", "", c[1], null);
      else if (c[0] === "date") add("date", c[1], s.stage, null);
      else if (c[0] === "note") add("memo", c[1], s.stage, null);
      else {
        const box = c[0];
        const means = clickMeans(s, box, day);
        if (means === "untick") {
          const aside = unticked(broker, null, events, box, day);
          events = events.filter((e) => !aside.includes(e.id));
        } else add(means, "", s.stage, box);
      }
    }
    return { events, s: replay(broker, null, events) };
  };
  const at = (clicks: readonly Click[]) => {
    const { s } = work(clicks);
    return [s.stage, s.next, s.dueOn];
  };
  /** "✓" done, "!" something is waiting there, "·" empty. LinkedIn, then email. */
  const boxes = (clicks: readonly Click[], today: string): string => {
    const b = boxesOf(work(clicks).s, today, true);
    return [b.linkedin, b.email].map((x) => (x?.due ? "!" : x?.done ? "✓" : "·")).join("");
  };

  eq("K1 nothing done yet: two empty boxes", [at([]), boxes([], SAT)], [["new", "connect", null], "··"]);
  eq("K1b the first LinkedIn tick is the request", [at([["linkedin", SAT]]), boxes([["linkedin", SAT]], SAT)], [["request", "check", null], "✓·"]);
  const both: Click[] = [["linkedin", SAT], ["email", "2026-12-27"]];
  eq("K1c an email moves them to Messaged, with a follow-up in 3 days", [at(both), boxes(both, "2026-12-27")], [["messaged", FOLLOW_UP, "2026-12-30"], "✓✓"]);
  eq("K1d either can come first, and both stay ticked", [at([["email", SAT], ["linkedin", SAT]]), boxes([["email", SAT], ["linkedin", SAT]], SAT)], [["messaged", FOLLOW_UP, "2026-12-29"], "✓✓"]);

  eq("K2 when the day comes, the box used last turns yellow", [boxes(both, "2026-12-29"), boxes(both, "2026-12-30"), boxes(both, "2027-01-02")], ["✓✓", "✓!", "✓!"]);
  const once: Click[] = [...both, ["email", "2027-01-02"]];
  eq("K2b clicking it logs the follow-up, and the next is 4 days on", [at(once), boxes(once, "2027-01-02")], [["messaged", FOLLOW_UP, "2027-01-06"], "✓✓"]);
  const twice: Click[] = [...once, ["email", "2027-01-09"]];
  eq("K2c after the second follow-up there is nothing left to do", [at(twice), groupOf(NONE, null, "2027-01-09")], [["messaged", NONE, null], "bottom"]);

  const accepted: Click[] = [["linkedin", SAT], ["stage", "connected", "2026-12-28"]];
  eq("K3 they accepted: the LinkedIn box waits for the first message", [at(accepted), boxes(accepted, "2026-12-28")], [["connected", "message", null], "!·"]);
  eq("K3b clicking it is that message, not an untick", [at([...accepted, ["linkedin", "2026-12-28"]]), boxes([...accepted, ["linkedin", "2026-12-28"]], "2026-12-28")], [["messaged", FOLLOW_UP, "2026-12-31"], "✓·"]);
  const afterEmail: Click[] = [...both, ["stage", "connected", "2026-12-28"], ["linkedin", "2026-12-28"]];
  eq("K3c LinkedIn and email share one count: this was the second message", [work(afterEmail).s.sent, at(afterEmail)], [2, ["messaged", FOLLOW_UP, "2027-01-01"]]);

  const replied: Click[] = [...both, ["stage", "replied", "2026-12-28"]];
  eq("K4 they replied: answer now, on either one that was used", [at(replied), groupOf(REPLY, null, "2026-12-28"), boxes(replied, "2026-12-28")], [["replied", REPLY, null], "answer", "!!"]);
  eq("K4b with only LinkedIn used, only that one waits", boxes([["linkedin", SAT], ["stage", "replied", SAT]], SAT), "!·");
  const answered: Click[] = [...replied, ["email", "2026-12-28"]];
  eq("K4c clicking one is the answer: still Replied, and the count starts over", [at(answered), work(answered).s.sent, boxes(answered, "2026-12-28")], [["replied", FOLLOW_UP, "2026-12-31"], 1, "✓✓"]);

  eq("K5 unticking takes the click back", [at([["linkedin", SAT], ["linkedin", SAT]]), boxes([["linkedin", SAT], ["linkedin", SAT]], SAT)], [["new", "connect", null], "··"]);
  eq("K5b …the last one only, so a follow-up is waiting again", [at([...once, ["email", "2027-01-02"]]), boxes([...once, ["email", "2027-01-02"]], "2027-01-02")], [["messaged", FOLLOW_UP, "2026-12-30"], "✓!"]);
  eq("K5c unticking the email leaves the request alone", [at([...both, ["email", "2026-12-27"]]), boxes([...both, ["email", "2026-12-27"]], "2026-12-27")], [["request", "check", null], "✓·"]);
  const booked: Click[] = [...accepted, ["linkedin", "2026-12-28"], ["stage", "booked", "2026-12-29"]];
  eq("K5d an untick always shows: past a booked call it clears the box, and the stage stays", [at([...booked, ["linkedin", "2026-12-29"]]), boxes([...booked, ["linkedin", "2026-12-29"]], "2026-12-29")], [["booked", "prep", null], "··"]);
  {
    // The way "Undo" puts an untick back: the same events again, in order.
    const { events } = work(once);
    const aside = unticked(broker, null, events, "email", "2027-01-02");
    eq("K5e one untick sets one click aside, and only the last", aside, [events[events.length - 1].id]);
  }

  eq("K6 a note changes nothing at all", at([...both, ["note", "They replied, booked a call, not interested", "2026-12-28"]]), at(both));
  eq("K6b …not even the last touch", work([["note", "Wed 2pm", SAT]]).s.touchedAt, null);
  eq("K7 a day set by hand: a reply that is owed becomes a follow-up then", [at([...replied, ["date", "2027-02-01", "2026-12-28"]]), boxes([...replied, ["date", "2027-02-01", "2026-12-28"]], "2026-12-28")], [["replied", FOLLOW_UP, "2027-02-01"], "✓✓"]);
  eq("K7b …and it waits, then comes up on the day", [groupOf(FOLLOW_UP, "2027-02-01", "2027-01-31"), groupOf(FOLLOW_UP, "2027-02-01", "2027-02-01"), boxes([...replied, ["date", "2027-02-01", "2026-12-28"]], "2027-02-01")], ["rest", "today", "✓!"]);
  eq("K7c any other step only gets the day", at([["linkedin", SAT], ["date", "2027-01-02", SAT]]), ["request", "check", "2027-01-02"]);
  eq("K7d a finished company can be brought back with a day", at([...twice, ["date", "2027-03-01", "2027-01-09"]]), ["messaged", FOLLOW_UP, "2027-03-01"]);
  {
    const later: Click[] = [...both, ["stage", "dead", "2026-12-28"], ["date", "2027-03-01", "2026-12-28"], ["email", "2027-03-01"]];
    eq("K7e a follow-up set past Replied is over once it is sent", [at(later), boxes(later, "2027-03-02")], [["dead", NONE, null], "✓✓"]);
  }

  eq("K8 not interested has its own stage, and drops to the bottom", [at([...both, ["stage", "dead", "2026-12-28"]]), broker.stages[broker.stages.length - 1].label], [["dead", NONE, null], "Not interested"]);
  eq("K8b picking New starts again from nothing", [at([...both, ["stage", "new", "2026-12-28"]]), boxes([...both, ["stage", "new", "2026-12-28"]], "2026-12-28")], [["new", "connect", null], "··"]);
  eq("K8c picking Request sent ticks LinkedIn, and unticking it goes back", [boxes([["stage", "request", SAT]], SAT), at([["stage", "request", SAT], ["linkedin", SAT]])], ["✓·", ["new", "connect", null]]);
  eq("K8d a stage moves on from a booked call without a message changing it", at([...booked, ["email", "2026-12-29"]]), ["booked", "prep", null]);

  const none = boxesOf(work([]).s, SAT, false);
  eq("K9 no address, no email box", none.email, null);
  eq("K9b …unless it was already used", boxesOf(work([["email", SAT]]).s, SAT, false).email, { done: true, due: false });

  const day = [work([["linkedin", SAT]]).s, work([["linkedin", "2026-12-25"], ["email", SAT]]).s, work([["linkedin", "2026-12-20"], ["email", "2026-12-20"], ["email", SAT]]).s, work([["linkedin", SAT], ["linkedin", SAT]]).s, work([["stage", "request", SAT]]).s];
  eq("K10 today's goals count companies first reached today, not follow-ups and not a tick taken back", [firstsOn("linkedin", day, SAT), firstsOn("email", day, SAT)], [2, 1]);
  eq("K10b and they are the two goals", broker.bars.map((b) => [b.label, b.goal, b.box]), [["Connects today", 15, "linkedin"], ["Emails today", 20, "email"]]);

  // Every stage, with either box clicked, always leaves something that makes sense.
  const odd: string[] = [];
  for (const stage of broker.stages.map((x) => x.id)) {
    for (const lead of [[], [["linkedin", SAT]], both] as Click[][]) {
      for (const box of ["linkedin", "email"] as const) {
        const start = work([...lead, ["stage", stage, "2026-12-28"]]);
        const was = boxesOf(start.s, "2026-12-28", true)[box];
        const then = boxesOf(work([[box, "2026-12-28"]], start.events).s, "2026-12-28", true)[box];
        if (JSON.stringify(was) === JSON.stringify(then)) odd.push(`${stage}/${lead.length}/${box}`);
      }
    }
  }
  eq("K11 a click on a box always changes that box, at every stage", odd, []);

  const reach = { href: "https://www.linkedin.com/in/example", email: null, guess: "jo@example.com", dm: null, followUpDm: null };
  eq("K12 a guess is never the Email step, but a follow-up to one he emailed copies it, and says so", [actionFor(broker, "email", reach, null).copy, actionFor(broker, FOLLOW_UP, reach, "email"), actionFor(broker, FOLLOW_UP, reach, "linkedin").copy], [null, { href: null, copy: "jo@example.com", copied: "Guessed address copied" }, null]);

  const facts: EmailFacts = { email: null, emailSource: null, emailKind: null, emailCheck: null, emailCheckBy: null, emailGuess: null, emailGuessWhy: null };
  const catchAll = "Can't be confirmed: their server accepts every address";
  eq("K13 what the i says", [
    emailWords({ ...facts, email: "jo@example.com", emailKind: "hunter", emailCheck: "valid" }),
    emailWords({ ...facts, email: "jo@example.com", emailKind: "datagma", emailCheck: "catchAll" }),
    emailWords({ ...facts, email: "jo@example.com", emailKind: "prospeo" }),
    emailWords({ ...facts, email: "jo@example.com", emailKind: "site", emailSource: "https://example.com/team" }),
    emailWords({ ...facts, email: "jo@example.com", emailKind: "search", emailSource: "https://www.example.org/list" }),
    emailWords({ ...facts, emailGuess: "jo@example.com" }),
    emailWords({ ...facts, emailGuess: "jo@example.com", emailCheck: "catchAll" }),
    emailWords(facts),
  ], [
    ["Found by Hunter", "Mailbox confirmed"],
    ["Found by Datagma", catchAll],
    ["Found by Prospeo", "Mailbox not checked yet"],
    ["On their own site", "Published by them"],
    ["Shown on example.org", "Published there"],
    ["Built from their name", "Not found anywhere"],
    ["Built from their name", catchAll],
    null,
  ]);

  const BOXCELLS = read("src/components/pipeline/BoxCells.tsx");
  const RULES = read("src/lib/pipeline-boxes.ts");
  const FIND = read("src/app/(dashboard)/broker/pipeline/find-emails.tsx");
  check("K14 the box rules are pure, and nothing in them calls out or deletes", !/prisma|\bfetch\(|process\.env/.test(RULES) && [RULES, BOXCELLS, FIND].every((x) => !/openai|anthropic|\.delete\(|\.deleteMany\(/i.test(x)));
  check("K14b colours come from the app's tokens", [BOXCELLS, FIND].every((x) => !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(x)));
  check("K15 a click says what it was for, and does nothing if the row has moved on", /if \(\(means !== "untick"\) !== action\.on\) return \{ undo: null \};/.test(IO));
  check("K15b a tab gone back to shows what was ticked, not what it looked like before", /staleTimes: \{ dynamic: 0 \}/.test(read("next.config.mjs")));
  check("K15c a row stays in its place while it is being worked", /home: r\.home \?\? r\.group/.test(SHEET));
  eq("K16 only Broker is kept with boxes", CHANNEL_IDS.filter((id) => CHANNELS[id].boxes), ["broker"]);
}

console.log(`${passed} passed, ${failed.length} failed`);
if (failed.length) {
  for (const f of failed) console.error(`  ✗ ${f}`);
  process.exit(1);
}
