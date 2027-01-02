// The pipeline, proved offline: no network, no database, no keys.
// Every person and business below is made up.
//
// A  the keyword table, LinkedIn    B  the traps in it
// C  follow-up dates                D  Instagram
// E  Broker                         F  groups, order and counts
// G  Toronto days and the date filter
// H  the three pipelines never share a row
// I  the business in a role         J  the source
// K  Broker's steps, boxes, plain notes, follow-up days and undo
// L  Broker's rules since 2027-01-01: one LinkedIn follow-up, emails that go out
//    by themselves, freight by email only, one click for a step, old history

import { existsSync, readFileSync } from "node:fs";
import {
  BY_ITSELF,
  GROUPS,
  groupLabel,
  CHANNELS,
  CHANNEL_IDS,
  FOLLOW_UP,
  NONE,
  REPLY,
  actionFor,
  addDays,
  arrange,
  businessOf,
  dateIn,
  dayFromUrl,
  dayLabel,
  dayOf,
  entriesOf,
  filterLabel,
  firstsToday,
  goalOn,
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
  storedState,
  stageCounts,
  stepLabel,
  summaryLine,
  touchLabel,
  weekdayOf,
  type LeadState,
  type PastEvent,
  type Reading,
  type Via,
} from "@/lib/pipeline";
import { BOXES, FRESH, OUTCOMES, STEPS, boxesOf, clickMeans, dayMoves, firstsOn, followUpName, lastOf, mineOf, nextDoes, nextOf, oneMore, owedOn, replay, stageNow, stepsOf, touchLine, unticked, type PastAction, type Worked } from "@/lib/pipeline-boxes";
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
  let last: Reading = { kind: "note", stage: state.stage, next: state.next, dueOn: state.dueOn };
  const events: PastEvent[] = [];
  for (const [text, today] of notes) {
    last = readNote(channel, text, { ...state, sent: sentInARow(events) }, today);
    events.push({ kind: last.kind, oldStage: state.stage, newStage: last.stage });
    state = { stage: last.stage, next: last.next, dueOn: last.dueOn, sent: sentInARow(events) };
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
  eq(`A10 "${text}" changes nothing`, readNote(linkedin, text, before, WED), { kind: "note", stage: "connected", next: "message", dueOn: null });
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
  eq("B7c only the dropdown goes back", brief(pickStage(linkedin, "connected", WED)), ["connected", "message", null]);
  eq("B7d …and each hand-picked stage sets its own step", linkedin.stages.map((s) => linkedin.steps[pickStage(linkedin, s.id, WED).next]), ["Connect", "Check if accepted", "Message", "Follow up", "Reply", "Prep the demo"]);
  eq("B7e a hand-picked Messaged is followed up in 3 days", pickStage(linkedin, "messaged", MON).dueOn, "2026-12-10");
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
eq("D0 the Instagram stages", instagram.stages.map((s) => s.label), ["New", "DMed", "Followed up", "Replied", "Call booked", "Signed"]);
eq("D0b each stage's own next step", instagram.stages.map((s) => instagram.steps[s.next]), ["DM", "Follow up", "Follow up", "Reply", "Prep the call", "Ask for an intro"]);
eq("D0c the quick picks", instagram.quickPicks, ["Sent a DM", "Followed up", "They replied", "Booked a call", "Signed", "Not interested"]);
eq("D1 every quick pick lands on its own rule", instagram.quickPicks.map((p) => kindOf(instagram, p, WED)), ["message", "message", "reply", "booked", "signed", "dead"]);
const ig = (stage: string, more: Partial<LeadState> = {}): LeadState => at(stage, more, instagram);
eq("D2 there is no Follow step: a new account's next step is the DM, and a follow is only a note", brief(readNote(instagram, "Followed them", ig("new"), WED)), ["new", "dm", null]);
eq("D2b an account left at Followed is New, ready to DM", brief({ kind: "note", ...storedState(instagram, { stage: "followed", nextStep: "dm", dueOn: null }, []) }), ["new", "dm", null]);
eq("D2c …and one whose next step was Follow is too", storedState(instagram, { stage: "new", nextStep: "follow", dueOn: null }, []).next, "dm");
eq("D2d a stage and step that still exist are kept", brief({ kind: "note", ...storedState(instagram, { stage: "messaged", nextStep: FOLLOW_UP, dueOn: "2027-01-01" }, []) }), ["messaged", FOLLOW_UP, "2027-01-01"]);
eq('D3 "followed up" is a follow-up, not a follow', kindOf(instagram, "Followed up", WED), "message");
eq("D3b …and it moves them to Followed up, with the second one 4 days on", brief(readNote(instagram, "Followed up", ig("messaged", { sent: 1 }), MON)), ["followed_up", FOLLOW_UP, "2026-12-11"]);
eq("D3c after the second there is nothing left to do", brief(readNote(instagram, "Followed up", ig("followed_up", { sent: 2 }), MON)), ["followed_up", NONE, null]);
eq("D3d picked by hand it is the same: 4 days on, moved off the weekend", [pickStage(instagram, "followed_up", MON).dueOn, pickStage(instagram, "followed_up", WED).dueOn, pickStage(instagram, "messaged", MON).dueOn], ["2026-12-11", "2026-12-28", "2026-12-10"]);
{
  const move = (kind: string, oldStage: string, newStage: string) => ({ kind, oldStage, newStage });
  const dm = move("message", "new", "messaged");
  const dmByHand = move("stage", "new", "messaged");
  const noted = move("message", "messaged", "followed_up");
  const byHand = move("stage", "messaged", "followed_up");
  eq("D3e written or picked, a DM and a follow-up are two messages", [[dm, noted], [dmByHand, noted], [dm, byHand], [dmByHand, byHand]].map(sentInARow), [2, 2, 2, 2]);
  eq("D3f …and a second follow-up is the third", [[dm, noted], [dmByHand, byHand]].map((past) => sentInARow([...past, move("message", "followed_up", "followed_up")])), [3, 3]);
  eq("D3g put back to DMed by hand, it is one again", sentInARow([dm, byHand, move("stage", "followed_up", "messaged")]), 1);
}
eq("D3h a reply after a follow-up is Replied, and no answer is followed up that day", [brief(readNote(instagram, "They replied", ig("followed_up", { sent: 2 }), WED)), brief(readNote(instagram, "No reply", ig("followed_up", { sent: 2 }), WED))], [["replied", REPLY, null], ["followed_up", FOLLOW_UP, WED]]);
eq("D3i only Instagram has the stage: a LinkedIn follow-up stays at Messaged", [linkedin, broker].map((c) => c.stages.some((s) => s.id === "followed_up")).concat(readNote(linkedin, "Followed up", at("messaged", { sent: 1 }), MON).stage === "messaged"), [false, false, true]);
for (const text of ["DMed", "Messaged", "Sent a DM"]) {
  eq(`D4 "${text}" is DMed, follow up in 3 days`, brief(readNote(instagram, text, ig("new"), MON)), ["messaged", FOLLOW_UP, "2026-12-10"]);
}
eq('D5 "booked" is Call booked', brief(readNote(instagram, "Booked a call", ig("replied"), WED)), ["booked", "prep", null]);
eq('D6 "signed" is Signed', brief(readNote(instagram, "Signed", ig("booked"), WED)), ["signed", "intro", null]);
eq("D7 the shared rows hold here too", [kindOf(instagram, "No reply", WED), kindOf(instagram, "I replied", WED), kindOf(instagram, "Said after New Year", WED), kindOf(instagram, "Asked about the 20%", WED)], ["silent", "answered", "later", "reply"]);
eq("D8 Instagram dates move off the weekend too", readNote(instagram, "Sent a DM", ig("new"), WED).dueOn, "2026-12-28");
eq("D9 a follow logged late changes nothing", brief(readNote(instagram, "Followed them", ig("replied"), WED)), ["replied", REPLY, null]);
{
  const reach = { href: "https://www.instagram.com/example", email: null, dm: "Hey Jo, first", followUpDm: "Hey Jo, second" };
  eq("D10 DM opens the profile and copies the first DM", actionFor(instagram, "dm", reach, null), { href: reach.href, copy: "Hey Jo, first", copied: "DM copied" });
  eq("D10b Follow up copies the follow-up", actionFor(instagram, FOLLOW_UP, reach, null).copy, "Hey Jo, second");
  eq("D10c every other step only opens the profile", [REPLY, "prep", "intro"].map((s) => actionFor(instagram, s, reach, null)), Array(3).fill({ href: reach.href, copy: null, copied: null }));
  eq("D11 the goal", instagram.bars, [{ label: "DMs today", goal: 10, stage: "messaged" }]);
}

// ── E: Broker ───────────────────────────────────────────────────────────────
eq("E0 the Broker stages", broker.stages.map((s) => s.label), ["New", "Request sent", "Connected", "Messaged", "Replied", "Call booked", "Applied", "Closed", "Not interested"]);
eq("E0b each stage's own next step", broker.stages.map((s) => broker.steps[s.next]), ["Connect", "Check if accepted", "Message", "Follow up", "Reply", "Prep the call", "Check on the deal", "None", "None"]);
eq("E0c a note there is never read: no quick picks and no rules", [broker.quickPicks, broker.rules], [[], []]);
{
  const reach = { href: "https://www.linkedin.com/in/example", email: "jo@example.com", dm: null, followUpDm: null };
  const guessOnly = { ...reach, email: null };
  eq("E9 Email copies the address", actionFor(broker, "email", reach, null), { href: null, copy: "jo@example.com", copied: "Address copied" });
  eq("E9b Follow up and Reply use whichever was used last", [FOLLOW_UP, REPLY].map((s) => [actionFor(broker, s, reach, "email").copy, actionFor(broker, s, reach, "linkedin").href]), Array(2).fill(["jo@example.com", reach.href]));
  eq("E9c everything else opens the LinkedIn link", ["connect", "check", "message", "prep", "deal"].map((s) => actionFor(broker, s, reach, "email")), Array(5).fill({ href: reach.href, copy: null, copied: null }));
  eq("E9d with no found address nothing is copied, whatever was used last", actionFor(broker, FOLLOW_UP, guessOnly, "email"), { href: reach.href, copy: null, copied: null });
  eq("E10 the goals: 30 connects on Saturday and 10 on Sunday, 40 emails on both, none on a weekday", ["2027-01-02", "2027-01-03", "2027-01-04", "2027-01-08"].map((d) => broker.bars.map((b) => goalOn(b, d))), [[30, 40], [10, 40], [null, null], [null, null]]);
  eq("E10b the other pipelines keep theirs every day", ["2027-01-02", "2027-01-04"].map((d) => [goalOn(linkedin.bars[0], d), goalOn(instagram.bars[0], d)]), [[12, 10], [12, 10]]);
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
  const undone = [ev("i", "new", "request", "2026-12-21T15:00:00Z"), ev("i", "request", "new", "2026-12-21T15:01:00Z")];
  const sent = [ev("i", "new", "request", "2026-12-23T15:00:00Z")];
  eq("F9e a click undone on an earlier day doesn't take today's away", firstsToday(linkedin, linkedin.bars[0], [...events, ...undone, ...sent], WED), 3);
  eq("F9f undone and done again today is one", firstsToday(linkedin, linkedin.bars[0], [...events, ...sent, ev("i", "request", "new", "2026-12-23T15:01:00Z"), ev("i", "new", "request", "2026-12-23T15:02:00Z")], WED), 3);
  eq("F9g a real one from an earlier day, put back and picked again today, is still from that day", firstsToday(linkedin, linkedin.bars[0], [...events, undone[0], ev("i", "request", "new", "2026-12-23T15:01:00Z"), ev("i", "new", "request", "2026-12-23T15:02:00Z")], WED), 2);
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
// The sheet opens on every date.
eq("G7 a pipeline page with no real day in its address is every date", [undefined, "", "all", "yesterday", "2026-13-45"].map((d) => dayFromUrl(d)), [null, null, null, null, null]);
eq("G7b a real day is that day, today too", ["2026-12-17", WED].map((d) => dayFromUrl(d)), ["2026-12-17", WED]);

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
check("J3 nothing is ever deleted", ALL.every((s) => !/(?<!unsaved\.current)\.delete\(|\.deleteMany\(|DELETE FROM/i.test(s)));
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
check("J11 Enter saves and Escape cancels, from anywhere on the page", /e\.key === "Enter"\) write\(r, draft\)/.test(SHEET) && /if \(!editing\) return;\s+const esc = \(e: KeyboardEvent\) => e\.key === "Escape" && drop\(\);\s+document\.addEventListener\("keydown", esc\);/.test(SHEET) && /const drop = useCallback\(\(\) => \{[^}]*setEditing\(null\);\s+\}/.test(SHEET));
check("J11b the row being written has an X that closes it without saving, on every pipeline", /aria-label="Close without saving" title="Close" onClick=\{drop\}/.test(SHEET) && (SHEET.match(/<PipelineSheet\b/g) ?? []).length === 0 && ["outbound/pipeline", "outbound/instagram/pipeline", "broker/pipeline"].every((p) => /<PipelineSheet /.test(read(`src/app/(dashboard)/${p}/page.tsx`))));
check("J12 the day and the tab are kept in the URL", /if \(day\) q\.set\("day", day\)/.test(SHEET) && /q\.set\("tab", tab\)/.test(SHEET));
check("J12b every pipeline page opens on every date", ["outbound/pipeline", "outbound/instagram/pipeline", "broker/pipeline"].every((p) => /\{ day: dayFromUrl\(searchParams\.day\), tab: searchParams\.tab(, limit: 5000)? \}\)/.test(read(`src/app/(dashboard)/${p}/page.tsx`))));
check("J12c today is always in the date list, with leads or without", /new Set\(\[today, \.\.\.all\.map\(\(r\) => dayOf\(r\.generatedAt\)\)\]\)/.test(IO));
check("J12d the row under the pointer lights up", /<tr key=\{r\.id\} className="row-hover">/.test(SHEET));
check("J12e every row has an X, on every pipeline, with an Undo", /className="row-remove" aria-label=\{`Remove \$\{r\.cells\[0\]\}`\}[^>]*onClick=\{\(\) => void remove\(r\)\}/.test(SHEET) && /label: "Undo",\s+onClick: async \(\) => \{\s+setGone/.test(SHEET));
check("J12f removing a lead only sets it aside, with its entry, for this user and channel", /updateMany\(\{ where: \{ userId, channel, leadId, deletedAt: from \}, data: \{ deletedAt: to \} \}\)/.test(IO) && /where: \{ id: leadId, userId, deletedAt: from \}, data: \{ deletedAt: to \}/.test(IO) && /if \(!\(await standing\(userId, channelId, leadId\)\)\) return null;/.test(IO));
check("J12g the Filter at the top lists every stage, and keeps the day", /\{view\.counts\.map\(\(c\) => \(\s+<Link\s+key=\{c\.id\}\s+role="menuitem"\s+href=\{href\(view\.day, c\.id\)\}/.test(SHEET));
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
  check("J17b Broker keeps its finder card, with its preview right below", /<BrokerGenerator latest=\{latest\} stamp=\{Date\.now\(\)\} \/>\s+\{pipeline && <PipelinePreview view=\{pipeline\} href="\/broker\/pipeline"/.test(brokerPage) && /pipelineView\(session\.user\.id, "broker", \{ limit: 5 \}\)/.test(brokerPage));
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
  check("J20 a guessed address never becomes an Email step", /const found = mail\.as === "theirs" \? mail\.email : null;/.test(IO) && /email: found,/.test(IO) && /const found = Boolean\(s\.reach\.email\);\s+const next = nextOf\(worked, today, found, s\.who\?\.freight\);/.test(IO) && !/emailGuess(?!: true|Why: true)/.test(IO));
  const runs = read("src/app/api/broker/companies/[id]/route.ts");
  check("J22 one status per company: only the pipeline writes it", !/setStage|change\.status/.test(brokerIo) && !/brokerCompany\.update[^;]*status:/.test(brokerIo) && /z\.object\(\{ cleared: z\.boolean\(\) \}\)/.test(runs));
  check("J22b …and Find emails and the CSV read it back", (brokerIo.match(/brokerStages\(userId, rows\)/g) ?? []).length === 3 && /status: stages\.get\(c\.id\) \?\? c\.status/.test(brokerIo));
  check("J22c an address that was written to is never swapped for another", /brokerEmailed\(userId\)/.test(brokerIo) && /\.filter\(\(c\) => !emailed\.has\(c\.id\) &&/.test(brokerIo) && /kind: \{ in: \[\.\.\.STEPS\.email\.map\(\(s\) => s\.id\), "again"\] \}, deletedAt: null/.test(IO));
  check("J23 Broker's link is the decision maker's profile, or the LinkedIn search for them", /href: find \?\? \(isProfile\(c\.leaderSource\) \? c\.leaderSource : linkedinSearchUrl\(c\.leaderName \?\? "", c\.name\)\)/.test(IO));
  check("J23b a company with no owner always has a link to look for them, at every stage", /const find = c\.leaderName \? null : findOwnerUrl\(c\);/.test(IO) && /mail: r\.mail,\s+find: r\.find \?\? null,/.test(IO) && /\{kept\?\.find \? \(\s+<a href=\{kept\.find\} target="_blank" rel="noopener noreferrer"/.test(SHEET));
}

// ── K: Broker's steps and boxes ─────────────────────────────────────────────
{
  const SAT = "2026-12-26";
  let n = 0;
  /** One thing done, on which day. The way pipeline-io.ts writes it:
   *  a click on the small box, a step ticked or unticked in the menu, a stage
   *  picked, a day set, a note. A step that is gone, or that goes out by itself
   *  now, is written the way old history has it. */
  type Did =
    | ["box", Via, string]
    | [Via, string, string]
    | ["stage", string, string]
    | ["date", string, string]
    | ["note", string, string];
  const work = (all: readonly Did[], from: readonly PastAction[] = [], found = true, today?: string): { events: PastAction[]; s: Worked } => {
    let events = [...from];
    for (const did of all) {
      const day = did[2];
      // A follow-up by hand is from before the emails went out by themselves.
      const s = did[1].startsWith("follow") ? replay(events) : replay(events, day);
      const add = (kind: string, text = "", via: string | null = null, newStage = "") => void (events = [...events, { id: `e${++n}`, kind, text, newStage, via, createdAt: new Date(Date.parse(`${day}T15:00:00Z`) + n * 1000) }]);
      const tick = (via: Via, step: number, steps = stepsOf(via, s)) => steps.slice(s.ticks[via].length, step + 1).forEach((x) => add(x.id, "", via));
      const off = (via: Via, step: number) => {
        const aside = unticked(events, via, step);
        events = events.filter((e) => !aside.includes(e.id));
      };
      if (did[0] === "stage") add("stage", "", null, did[1]);
      else if (did[0] === "note") add("note", did[1]);
      else if (did[0] === "date") {
        add("date", did[1], dayMoves(nextOf(s, day, found)));
      } else if (did[0] === "box") {
        const via = did[1];
        const means = clickMeans(s, via, day);
        if (means === "untick" && s.more[via]) events = events.filter((e) => !oneMore(events, via).includes(e.id));
        else if (means === "untick") off(via, lastOf(s, via));
        else if (means === "again") add("again", "", via);
        else tick(via, means);
      } else {
        const via = did[0];
        const steps = stepsOf(via, { ...s, day3: s.day3 || (via === "linkedin" && did[1] === "follow1") });
        const step = steps.findIndex((x) => x.id === did[1]);
        if (step === lastOf(s, via)) off(via, step);
        else if (step >= s.ticks[via].length) tick(via, step, steps);
      }
    }
    return { events, s: replay(events, today) };
  };
  /** The stage, the next step and its day. */
  const at = (all: readonly Did[], today: string, found = true) => {
    const { s } = work(all, [], found, today);
    const next = nextOf(s, today, found);
    return [stageNow(s), ([FOLLOW_UP, BY_ITSELF].includes(next.next) && followUpName(s, next)) || broker.steps[next.next], next.dueOn];
  };
  /** "✓" done, "!" something is waiting there, "·" empty. LinkedIn, then email. */
  const boxes = (all: readonly Did[], today: string): string => {
    const b = boxesOf(work(all, [], true, today).s, today, true);
    return [b.linkedin, b.email].map((x) => (x?.due ? "!" : x?.done ? "✓" : "·")).join("");
  };
  /** How many steps are ticked in the menu, LinkedIn then email. */
  const ticks = (all: readonly Did[]) => BOXES.map((b) => work(all).s.ticks[b].length);

  eq("K0 the steps in the menu", BOXES.map((b) => stepsOf(b, FRESH).map((x) => x.label)), [["Request sent", "Connected", "Message sent", "Follow-up"], ["Email sent", "Follow-up 1", "Follow-up 2"]]);
  eq("K0b the stages picked by hand, all of them real", OUTCOMES.map((id) => broker.stages.find((x) => x.id === id)?.label), ["Replied", "Call booked", "Applied", "Closed", "Not interested"]);

  eq("K1 nothing done yet: two empty boxes", [at([], SAT), boxes([], SAT)], [["new", "Connect", null], "··"]);
  const request: Did[] = [["box", "linkedin", SAT]];
  eq("K1b the first LinkedIn click is the request, and the next step is the email", [at(request, SAT), boxes(request, SAT)], [["request", "Email", null], "✓·"]);
  eq("K1c …or to check, when there is no found address", at(request, SAT, false), ["request", "Check if accepted", null]);
  const both: Did[] = [...request, ["box", "email", SAT]];
  eq("K1d an email moves them to Messaged, with a follow-up in 3 days", [at(both, SAT), boxes(both, SAT)], [["messaged", "Follow-up 1", "2026-12-29"], "✓✓"]);
  eq("K1e the day is the third one, whatever day that is", at([...request, ["box", "email", "2026-12-23"]], "2026-12-23")[2], SAT);

  eq("K2 when the day comes that box stays as it is: the email goes out by itself", ["2026-12-28", "2026-12-29", "2027-01-02"].map((d) => boxes(both, d)), ["✓✓", "✓✓", "✓✓"]);
  const once: Did[] = [...both, ["email", "follow1", "2026-12-29"]];
  eq("K2b once it has passed it is ticked. The second goes out on day 7 or 8, and is ticked once day 8 has passed", ["2026-12-29", "2026-12-30", "2027-01-02", "2027-01-03", "2027-01-04"].map((d) => at(both, d)), [["messaged", "Follow-up 1", "2026-12-29"], ["messaged", "Follow-up 2", "2027-01-03"], ["messaged", "Follow-up 2", "2027-01-03"], ["messaged", "Follow-up 2", "2027-01-03"], ["messaged", "None", null]]);
  eq("K2c …after a reply the follow-ups are mine, and stay 4 days apart", work([...both, ["stage", "replied", "2026-12-26"], ["box", "email", "2026-12-26"], ["email", "follow1", "2026-12-29"]], [], true, "2026-12-29").s.due.email, "2027-01-02");
  const twice: Did[] = [...once, ["email", "follow2", "2027-01-02"]];
  eq("K2c after the second there is nothing left to do", [at(twice, "2027-01-02"), groupOf(NONE, null, "2027-01-02")], [["messaged", "None", null], "bottom"]);

  const accepted: Did[] = [...request, ["linkedin", "connected", "2026-12-28"]];
  eq("K3 they accepted on a Monday: the first message is for the weekend", [at(accepted, "2026-12-28", false), ["2026-12-28", "2027-01-01", "2027-01-02"].map((d) => boxes(accepted, d))], [["connected", "Message", "2027-01-02"], ["✓·", "✓·", "!·"]]);
  eq("K3a …and the last touch says they accepted, as it is not something he sent", [touchLine(work(accepted).s, new Date("2026-12-28T19:00:00Z")), touchLine(work(request).s, new Date(`${SAT}T19:00:00Z`))], ["They accepted, today", "LinkedIn request, today"]);
  eq("K3b …after an email too, and the stage stays Messaged", at([...both, ["linkedin", "connected", "2026-12-27"]], "2026-12-27"), ["messaged", "Message", "2026-12-27"]);
  eq("K3c clicking it is that message, not an untick, and the one follow-up is the weekend after a week", [ticks([...accepted, ["box", "linkedin", "2026-12-28"]]), at([...accepted, ["box", "linkedin", "2026-12-28"]], "2026-12-28", false)], [[3, 0], ["messaged", "Follow-up", "2027-01-09"]]);

  eq("K3d …and is there every weekend until he writes, and never on a weekday", ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-09"].map((d) => groupOf("message", at(accepted, d)[2] as string | null, d)), ["rest", "today", "today", "rest", "today"]);
  const friday: Did[] = [["box", "email", "2027-01-01"], ["linkedin", "connected", "2027-01-01"]];
  eq("K3e the LinkedIn message comes before an email that goes out by itself, and so does its follow-up", [at(friday, "2027-01-01"), at([...friday, ["box", "linkedin", "2027-01-02"]], "2027-01-02"), boxes([...friday, ["box", "linkedin", "2027-01-02"]], "2027-01-04")], [["messaged", "Message", "2027-01-02"], ["messaged", "Follow-up", "2027-01-09"], "✓✓"]);
  eq("K3f with only an email sent, the next step is the LinkedIn request", at(friday.slice(0, 1), "2027-01-01"), ["messaged", "Connect", null]);
  eq("K3g a follow-up that wasn't sent on its weekend waits for the next one", ["2027-01-02", "2027-01-03", "2027-01-04", "2027-01-09"].map((d) => at([["linkedin", "message", SAT], ["box", "email", SAT]], d)[2]), ["2027-01-02", "2027-01-03", "2027-01-09", "2027-01-09"]);
  eq("K3h a day set by hand is that day, a weekday too", [at([...accepted, ["date", "2027-01-06", "2026-12-28"]], "2027-01-07", false), at([["linkedin", "message", SAT], ["date", "2027-01-06", SAT]], "2027-01-07", false)], [["connected", "Message", "2027-01-06"], ["messaged", "Follow-up", "2027-01-06"]]);

  // From before 2027-01-01: a LinkedIn and an email follow-up, both by hand.
  const two: Did[] = [["linkedin", "message", "2026-12-20"], ["email", "message", "2026-12-20"], ["linkedin", "follow1", "2026-12-23"], ["email", "follow1", "2026-12-24"]];
  eq("K4 old follow-ups by hand are kept on both, and each goes on to its last one", [ticks(two), work(two).s.due, work(two).s.auto], [[4, 2], { linkedin: "2026-12-27", email: null }, "2026-12-29"]);
  eq("K4b the next step is mine, and only LinkedIn turns yellow on its day", [at(two, "2026-12-24"), ["2026-12-26", "2026-12-27", "2026-12-28", "2027-01-02"].map((d) => boxes(two, d))], [["messaged", "Follow-up 2", "2026-12-27"], ["✓✓", "!✓", "✓✓", "!✓"]]);
  eq("K4c finishing mine leaves the email that goes out by itself", at([...two, ["linkedin", "follow2", "2026-12-27"]], "2026-12-27"), ["messaged", "Follow-up 2", "2026-12-29"]);
  eq("K4d a step ticks the ones before it, and only the last one can be unticked", [ticks([["linkedin", "follow2", SAT]]), ticks([["linkedin", "follow2", SAT], ["linkedin", "message", SAT]]), ticks([["linkedin", "follow2", SAT], ["linkedin", "follow2", SAT]])], [[4, 0], [4, 0], [3, 0]]);
  eq("K4d2 Request sent to Connected: clicking Request sent after it leaves them connected", at([...request, ["linkedin", "connected", SAT], ["linkedin", "request", SAT]], SAT), ["connected", "Message", SAT]);
  eq("K4d3 …and clicking Connected goes back to Request sent", at([...request, ["linkedin", "connected", SAT], ["linkedin", "connected", SAT]], SAT)[0], "request");
  eq("K4e when LinkedIn has run out and email was never tried, the next step is Email", at([["linkedin", "follow2", SAT]], SAT), ["messaged", "Email", null]);
  eq("K4f …and the other way round, Connect", at([["email", "follow2", SAT]], SAT), ["messaged", "Connect", null]);

  const replied: Did[] = [...two, ["stage", "replied", SAT]];
  eq("K5 a reply stops both and waits for an answer, on either one used", [at(replied, SAT), work(replied).s.due, groupOf(REPLY, null, SAT), boxes(replied, SAT)], [["replied", "Reply", null], { linkedin: null, email: null }, "answer", "!!"]);
  eq("K5b with only LinkedIn used, only that one waits", boxes([...request, ["stage", "replied", SAT]], SAT), "!·");
  eq("K5c my messages are unticked, and the first is now an answer", [ticks(replied), stepsOf("linkedin", work(replied).s)[2].label, stepsOf("email", work(replied).s)[0].label], [[2, 0], "Answer sent", "Answer sent"]);
  const answered: Did[] = [...replied, ["box", "email", SAT]];
  eq("K5d answering by email starts that count over, and only that one", [at(answered, SAT), boxes(answered, SAT), work(answered).s.due], [["replied", "Follow-up 1", "2026-12-29"], "✓✓", { linkedin: null, email: "2026-12-29" }]);
  eq("K5e clicking the other box then is an answer there too, never an untick", ticks([...answered, ["box", "linkedin", SAT]]), [3, 1]);
  eq("K5f unticking the answer means it is owed again", at([...answered, ["email", "message", SAT]], SAT), ["replied", "Reply", null]);
  eq("K5g they can reply again", at([...answered, ["stage", "replied", "2026-12-27"]], "2026-12-27"), ["replied", "Reply", null]);

  eq("K6 clicking a done box takes that click back", [at([...request, ["box", "linkedin", SAT]], SAT), boxes([...request, ["box", "linkedin", SAT]], SAT)], [["new", "Connect", null], "··"]);
  eq("K6b …the email with the follow-ups that went out after it, as those aren't mine to take off", [ticks([...once, ["box", "email", "2026-12-29"]]), ticks([...both, ["box", "email", "2027-01-10"]])], [[1, 0], [1, 0]]);
  eq("K6c unticking the email leaves the request alone", at([...both, ["box", "email", SAT]], SAT), ["request", "Email", null]);
  eq("K6d a day set after a step goes with it", at([...both, ["date", "2027-02-01", SAT], ["email", "message", SAT]], SAT), ["request", "Email", null]);
  eq("K6e unticking the request after they wrote takes LinkedIn off, and stays off", ticks([...replied, ["linkedin", "connected", SAT], ["linkedin", "request", SAT]]), [0, 0]);
  {
    // The way "Undo" puts an untick back: the same events again, in order.
    const { events } = work(two);
    const aside = unticked(events, "linkedin", 2);
    eq("K6f an untick sets aside exactly the steps it takes off", events.filter((e) => aside.includes(e.id)).map((e) => `${e.via} ${e.kind}`), ["linkedin message", "linkedin follow1"]);
  }

  eq("K7 a note changes nothing at all", [at([...both, ["note", "They replied, booked a call, not interested", SAT]], SAT), work([["note", "Wed 2pm", SAT]]).s.touch], [at(both, SAT), null]);

  const later: Did[] = [...replied, ["date", "2027-02-01", SAT]];
  eq("K8 'try me after Feb 1': a reply that is owed becomes a follow-up then", [at(later, SAT), boxes(later, "2027-01-31"), boxes(later, "2027-02-01")], [["replied", "Follow up", "2027-02-01"], "✓✓", "✓!"]);
  eq("K8a answering 'will do' after that keeps their day, on either channel", BOXES.map((b) => at([...later, ["box", b, SAT]], SAT)), [["replied", "Follow-up", "2027-02-01"], ["replied", "Follow-up 1", "2027-02-01"]]);
  eq("K8a2 …and from that day on the count is the usual one", at([...later, ["box", "email", "2027-02-01"]], "2027-02-01"), ["replied", "Follow-up 1", "2027-02-04"]);
  eq("K8a3 …and a new reply forgets it", at([...later, ["stage", "replied", "2026-12-28"], ["box", "email", "2026-12-28"]], "2026-12-28"), ["replied", "Follow-up 1", "2026-12-31"]);
  const talk: Did[] = [...answered, ["box", "linkedin", SAT]];
  eq("K8b moving the day moves the other one too, if it was sooner", work([...talk, ["date", "2027-01-10", SAT]]).s.due, { linkedin: "2027-01-10", email: "2027-01-10" });
  eq("K8c …and leaves it if it was later", work([...talk, ["date", "2026-12-28", SAT]]).s.due, { linkedin: "2027-01-02", email: "2026-12-28" });
  eq("K8d any other step only gets the day, and isn't yellow before it", [at([...accepted, ["date", "2027-01-05", "2026-12-28"]], "2026-12-28"), boxes([...accepted, ["date", "2027-01-05", "2026-12-28"]], "2026-12-28")], [["connected", "Email", "2027-01-05"], "✓·"]);
  const revived: Did[] = [...twice, ["date", "2027-03-01", "2027-01-02"]];
  eq("K8e a finished company can be brought back with a day", [at(revived, "2027-01-02"), boxes(revived, "2027-03-01")], [["messaged", "Follow up", "2027-03-01"], "✓!"]);
  eq("K8f …and is finished again once that is sent", at([...revived, ["box", "email", "2027-03-01"]], "2027-03-01"), ["messaged", "None", null]);
  const parked: Did[] = [...both, ["stage", "dead", "2026-12-27"], ["date", "2027-03-01", "2026-12-27"]];
  eq("K8g so can one who said no, for one message", [at(parked, "2027-03-01"), at([...parked, ["box", "email", "2027-03-01"]], "2027-03-01")], [["dead", "Follow up", "2027-03-01"], ["dead", "None", null]]);

  const booked: Did[] = [...two, ["stage", "booked", SAT]];
  eq("K9 a booked call stops the follow-ups", [at(booked, "2027-01-20"), boxes(booked, "2027-01-20")], [["booked", "Prep the call", null], "✓✓"]);
  eq("K9b a step ticked after that is only kept, and starts nothing", [at([...booked, ["linkedin", "follow2", SAT]], SAT), ticks([...booked, ["linkedin", "follow2", SAT]])], [["booked", "Prep the call", null], [5, 2]]);
  const call: Did[] = [...booked, ["date", "2027-01-07", SAT]];
  eq("K9b2 the day of the call stays when a message is ticked, before it or after a no-show", [at([...call, ["linkedin", "follow2", SAT]], SAT), at([...call, ["email", "follow2", "2027-01-08"]], "2027-01-09")], [["booked", "Prep the call", "2027-01-07"], ["booked", "Prep the call", "2027-01-07"]]);
  eq("K9b3 …and when one is unticked", at([...call, ["email", "follow1", SAT]], SAT), ["booked", "Prep the call", "2027-01-07"]);
  eq("K9c not interested drops to the bottom", at([...both, ["stage", "dead", "2026-12-27"]], "2027-01-20"), ["dead", "None", null]);
  {
    const { events } = work(booked);
    eq("K9d taking a stage off again brings back everything from before it", replay(events.filter((e) => e.kind !== "stage")).due, work(two).s.due);
  }

  const none = boxesOf(work([]).s, SAT, false);
  eq("K10 no address, no email box", none.email, null);
  eq("K10b …unless it was already used", boxesOf(work(both).s, SAT, false).email?.done, true);

  const day = [work(request).s, work([["box", "linkedin", "2026-12-25"], ["box", "email", SAT]]).s, work([["linkedin", "message", "2026-12-20"], ["email", "message", "2026-12-20"], ["email", "follow1", SAT]]).s, work([...request, ["box", "linkedin", SAT]]).s];
  eq("K11 today's goals count companies first reached today, not follow-ups and not a tick taken back", [firstsOn("linkedin", day, SAT), firstsOn("email", day, SAT)], [1, 1]);
  eq("K11b and they are the two goals", broker.bars.map((b) => [b.label, b.box]), [["Connects today", "linkedin"], ["Emails today", "email"]]);

  {
    const now = (d: string, h = 20) => new Date(`${d}T${h}:00:00Z`);
    eq("K12 the last touch says what it was, and when", [touchLine(work([]).s, now(SAT)), touchLine(work(both).s, now(SAT)), touchLine(work(two).s, now(SAT)), touchLine(work(replied).s, now(SAT)), touchLine(work(answered).s, now("2026-12-27")), touchLine(work(booked).s, now("2026-12-28"))], ["Not yet", "Email sent, today", "Email follow-up 1, 2d ago", "They replied, 4h ago", "Email answer, 1d ago", "Call booked, 2d ago"]);
  }

  {
    const sent = (id: string, text: string): PastAction => ({ id, kind: "message", text, newStage: "", via: "email", createdAt: new Date("2026-12-26T16:00:00Z") });
    eq("K13 the address an email went to is kept with it", [replay([sent("a", "dana@acme.example")]).to, replay([sent("a", "Email sent")]).to, replay([]).to], ["dana@acme.example", null, null]);
  }

  // Wherever a company stands, a click on a box and a click on any step does
  // what it says, and leaves a next step the sheet has a name for.
  {
    const odd: string[] = [];
    const starts: Did[][] = [[], request, both, accepted, two, twice, replied, answered, later, revived, parked, booked];
    const now = "2027-03-01";
    starts.forEach((start, i) => {
      for (const stage of [null, ...OUTCOMES]) {
        const from = work(stage ? [...start, ["stage", stage, now]] : start).events;
        const s = replay(from, now);
        for (const via of BOXES) {
          const was = boxesOf(s, now, true)[via];
          const then = work([["box", via, now]], from, true, now).s;
          const count = then.ticks[via].length - s.ticks[via].length;
          if (was?.next === null ? count >= 0 : was?.next === "again" ? then.due[via] !== null : count <= 0) odd.push(`${i} ${stage} box ${via}`);
          // Only the steps that are mine can be clicked in the menu.
          stepsOf(via, s).slice(0, mineOf(s, via)).forEach((step, k) => {
            const after = work([[via, step.id, now]], from, true, now).s;
            const had = s.ticks[via].length;
            // The last one of mine comes off. The ones before it are done, and stay.
            const off = lastOf(s, via) === k;
            const want = off ? k : Math.max(had, k + 1);
            if (after.ticks[via].length !== want && !(s.wrote && off)) odd.push(`${i} ${stage} ${via} ${step.id}: ${after.ticks[via].length}, not ${want}`);
            const next = nextOf(after, now, true);
            if (!broker.steps[next.next]) odd.push(`${i} ${stage} ${via} ${step.id}: ${next.next}`);
          });
        }
      }
    });
    eq("K13 every click does what it says, from everywhere", odd, []);
    // Three weeks of opening the sheet, with any step just done on any day.
    const weekdays: string[] = [], mine: string[] = [];
    for (let done = 0; done < 7; done++)
      for (const via of BOXES)
        for (const step of STEPS[via])
          for (const start of [[], request, both, two, answered])
            for (let d = 0; d < 21; d++) {
              const day = addDays("2027-03-01", done), today = addDays(day, d);
              const s = work([...start, [via, step.id, day]], [], true, today).s, next = nextOf(s, today, true);
              const answer = s.wrote && next.via === "email" && followUpName(s, next) === "Follow-up 1";
              const on = `${via} ${step.id} ${day} ${today}: ${next.next} ${next.dueOn}`;
              if (next.next !== BY_ITSELF && next.dueOn && [1, 2, 3, 4, 5].includes(weekdayOf(next.dueOn)) && !answer) weekdays.push(on);
              // Until they reply, no email follow-up is ever mine.
              if (!s.wrote && (s.due.email || owedOn(s, today).includes("email") || (next.next === FOLLOW_UP && next.via === "email"))) mine.push(on);
              if (next.next === BY_ITSELF && groupOf(next.next, next.dueOn, today) !== "rest") mine.push(on);
            }
    eq("K13b whatever is mine is for a weekend, except the first email after an answer", weekdays, []);
    eq("K13c an email follow-up is never mine to do: no yellow box, not in Follow up today", mine, []);
  }

  const reach = { href: "https://www.linkedin.com/in/example", email: null, guess: "jo@example.com", dm: null, followUpDm: null };
  eq("K14 a guess is never the Email step, but a follow-up to one he emailed copies it, and says so", [actionFor(broker, "email", reach, null).copy, actionFor(broker, FOLLOW_UP, reach, "email"), actionFor(broker, FOLLOW_UP, reach, "linkedin").copy], [null, { href: null, copy: "jo@example.com", copied: "Guessed address copied" }, null]);

  const facts: EmailFacts = { email: null, emailSource: null, emailKind: null, emailCheck: null, emailCheckBy: null, emailGuess: null, emailGuessWhy: null };
  const catchAll = "Can't be confirmed: their server accepts every address";
  eq("K15 what the i says", [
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
  check("K16 the box rules are pure, and nothing in them calls out or deletes", !/prisma|\bfetch\(|process\.env/.test(RULES) && [RULES, BOXCELLS, FIND].every((x) => !/openai|anthropic|\.delete\(|\.deleteMany\(/i.test(x)));
  check("K16b colours come from the app's tokens", [BOXCELLS, FIND].every((x) => !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(x)));
  check("K17 a click says what it was for, and does nothing if the row has moved on", /if \(\(means !== "untick"\) !== on\) return \{ undo: null \};/.test(IO));
  check("K17a2 a step before the last one ticked can't be taken off, in the menu or on the server", /const last = ahead\[via\] === undefined \? box\.last : Math\.min\(done, box\.mine\) - 1;/.test(BOXCELLS) && /const past = byItself \|\| \(on && n !== last\);/.test(BOXCELLS) && /if \(past\) return;\s+setAhead/.test(BOXCELLS) && /const last = lastOf\(before, box\);\s+if \(action\.step !== undefined && action\.step !== last\) return \{ undo: null \};/.test(IO));
  check("K17b a tab gone back to shows what was ticked, not what it looked like before", /staleTimes: \{ dynamic: 0 \}/.test(read("next.config.mjs")));
  check("K17c a row stays in its place while it is being worked", /home: r\.home \?\? r\.group/.test(SHEET));
  check("K17d the company says its place and its date when pointed at", /`Generated \$\{row\.generated\}`/.test(BOXCELLS) && /<CompanyCell row=\{r\}/.test(SHEET));
  check("K17e two quick clicks on one company are saved one after the other", /queue\.current\.get\(row\.id\) \?\? Promise\.resolve\(\)\)\.then\(\(\) => send\(row, change, said, opened\)\)/.test(SHEET));
  check("K17f a note is kept when another is opened, when the stage or the date is changed, and when the page is left", /if \(editing === row\.id\) return[^;]*;[^]{0,200}?keep\(\);\s+\}\s+setEditing\(row\.id\);/.test(SHEET) && /leave\.current\(\);\s+setEditing\(null\);/.test(SHEET) && /useEffect\(\(\) => \(\) => leave\.current\(\), \[\]\);/.test(SHEET));
  check("K17f2 …and one that couldn't be saved is still there when it is opened again", /setDraft\(unsaved\.current\.get\(row\.id\)\?\.text \?\? row\.note\);/.test(SHEET));
  check("K17f3 Escape on a menu closes the menu only", /e\.stopPropagation\(\);\s+close\(\);/.test(BOXCELLS) && /e\.stopPropagation\(\);\s+setMenuOpen\(null\);/.test(SHEET));
  check("K17g the browser's Back button never shows old boxes, or an old search", /if \(old\) router\.refresh\(\);/.test(SHEET) && /if \(SHOWN\.has\(stamp\)\) router\.refresh\(\);/.test(read("src/app/(dashboard)/broker/broker-generator.tsx")));
  check("K17h the page only moves to a note when it opens, never while other rows are ticked", /useEffect\(\(\) => \{[^}]*box\.current\?\.scrollIntoView\(\{ block: "nearest" \}\);\s+\}, \[editing\]\);/.test(SHEET) && (SHEET.match(/scrollIntoView\(/g) ?? []).length === 1);
  check("K17i rows keep their place when Find emails reads the page again", /if \(same\) \{\s+setView\(\(v\) => inPlace\(v, initial\)\);/.test(SHEET) && /if \(step\.changed && step\.next !== null\) router\.refresh\(\);/.test(FIND));
  check("K17j a sheet left open overnight is read again when it is gone back to", /visibilityState === "visible" && dayOf\(new Date\(\)\) !== initial\.today\) router\.refresh\(\);/.test(SHEET));
  check("K17k the address on screen is saved with the email, and stays on the row", /return \{ to: row\.kept\.mail\.email, \.\.\.\(from \? \{ from \} : \{\}\) \};/.test(SHEET) && /worked\.to !== s\.mail\.email/.test(IO));
  check("K17l an unused box says what a click means while an answer is owed", /kept\.owes\s+\? `not used yet\. Click once you have answered/.test(BOXCELLS));
  check("K17h today's sheet has everyone waiting today, whatever day they were generated", /dayOf\(r\.generatedAt\) === day \|\| \(day === today && forToday\(r\)\)/.test(IO) && /r\.worked !== null && \(\["answer", "today"\]\.includes\(groupOf/.test(IO));
  eq("K18 only Broker is kept with boxes", CHANNEL_IDS.filter((id) => CHANNELS[id].boxes), ["broker"]);

  // ── L: Broker's rules since 2027-01-01 ────────────────────────────────────
  /** What a click does: on the next step, then on each box. */
  const clicks = (all: readonly Did[], today: string, found = true, freight = false, address = found) => {
    const { s } = work(all, [], found, today);
    const b = boxesOf(s, today, address, found, freight);
    return [nextDoes(s, nextOf(s, today, found, freight), found, today), b.linkedin && b.linkedin.does, b.email && b.email.does];
  };
  eq("L1 a new IT company: the next step and the LinkedIn box are the request, and the email works on its own", clicks([], SAT), ["request", "request", "email"]);
  eq("L1b …once emailed the next step is the request, and the done box only unticks", clicks([["box", "email", SAT]], SAT), ["request", "request", null]);
  eq("L1c …once requested it is the email", clicks(request, SAT), ["email", null, "email"]);
  eq("L1d waiting for them to accept, with no address, is only a link", clicks(request, SAT, false), [null, null, null]);
  eq("L2 once they accept it is the message, by the next step and by the box, on a weekday too", [clicks(accepted, "2026-12-28", false), clicks(accepted, "2027-01-02")], [["message", "message", null], ["message", "message", "email"]]);
  const messaged: Did[] = [...both, ["linkedin", "connected", SAT], ["box", "linkedin", SAT]];
  eq("L2b then day 7, once its day has come: before that the step is only a link", [clicks(messaged, SAT), clicks(messaged, "2027-01-02"), boxes(messaged, "2027-01-02")], [[null, null, null], ["day7", "day7", null], "!✓"]);
  eq("L2c …and that is the last one", [at([...messaged, ["box", "linkedin", "2027-01-02"]], "2027-01-04"), ticks([...messaged, ["box", "linkedin", "2027-01-02"]])], [["messaged", "None", null], [4, 2]]);
  eq("L3 a guessed address is never the next step, and its box never writes to it", clicks(request, SAT, false, false, true), [null, null, "guess"]);
  eq("L4 once they have replied, or a stage was picked, no written text is offered", [clicks(replied, SAT), clicks(answered, SAT), ...OUTCOMES.map((o) => clicks([["stage", o, SAT]], SAT))], Array.from({ length: 2 + OUTCOMES.length }, () => [null, null, null]));
  eq("L5 picking Replied stops both, and the emails don't go on ticking themselves", [at([...messaged, ["stage", "replied", "2026-12-28"]], "2027-02-01"), ticks([...messaged, ["stage", "replied", "2026-12-28"]])], [["replied", "Reply", null], [2, 0]]);
  eq("L5b …nor do they once a call is booked", work([...messaged, ["stage", "booked", "2026-12-28"]], [], true, "2027-02-01").s.ticks.email.length, 1);

  const freight = (all: readonly Did[], today: string, found = true) => {
    const { s } = work(all, [], found, today);
    const next = nextOf(s, today, found, true);
    const b = boxesOf(s, today, found, found, true);
    return [next.next, next.dueOn, b.linkedin, Boolean(b.email)];
  };
  const mailed: Did[] = [["box", "email", SAT]];
  eq("L6 freight starts with the email, and never has a LinkedIn step or box", [[], mailed].map((d) => freight(d as Did[], SAT)), [["email", null, null, true], [BY_ITSELF, "2026-12-29", null, true]]);
  eq("L6b …with no address there is no next step", freight([], SAT, false), [NONE, null, null, false]);
  eq("L6c …and after both follow-ups nothing is left, no connect either", ["2026-12-30", "2027-01-03", "2027-01-04"].map((d) => freight(mailed, d).slice(0, 2)), [[BY_ITSELF, "2027-01-03"], [BY_ITSELF, "2027-01-03"], [NONE, null]]);
  {
    const { s } = work([...mailed, ["stage", "replied", SAT]], [], true, SAT);
    eq("L6d …a reply is answered by email", [nextOf(s, SAT, true, true).via, owedOn(s, SAT, true), owedOn(work([["stage", "replied", SAT]]).s, SAT, true)], ["email", ["email"], ["email"]]);
  }

  {
    const box = (today: string) => boxesOf(work(both, [], true, today).s, today, true).email;
    eq("L7 the menu shows the day of each email that goes out by itself, before it and after", ["2026-12-26", "2026-12-30", "2027-01-05"].map((d) => [box(d)?.ticked, box(d)?.days]), [[1, [null, "2026-12-29", "2027-01-03"]], [2, [null, "2026-12-29", "2027-01-03"]], [3, [null, "2026-12-29", "2027-01-03"]]]);
    eq("L7b only the email itself can be ticked or taken off", ["2026-12-26", "2027-01-05"].map((d) => [box(d)?.mine, box(d)?.last]), [[1, 0], [1, 0]]);
    eq("L7c the last touch says so once it went", touchLine(work(both, [], true, "2026-12-31").s, new Date("2026-12-31T20:00:00Z")), "Email follow-up 1, 2d ago");
    const s = (all: readonly Did[]) => work(all, [], true, "2027-01-10").s;
    eq("L7d …and it never changes how I last wrote to them, or a day I set", [s([...both, ["linkedin", "message", "2026-12-27"]]).last, s([...both, ["linkedin", "connected", "2026-12-27"], ["date", "2027-02-06", "2026-12-27"]]).day], ["linkedin", "2027-02-06"]);
  }
  eq("L8 a day set beside an email that goes out by itself is a reminder of mine, and the email still goes", [at([...both, ["date", "2027-01-16", SAT]], SAT), groupOf(FOLLOW_UP, "2027-01-16", "2027-01-16"), work([...both, ["date", "2027-01-16", SAT]], [], true, "2027-01-10").s.ticks.email.length], [["messaged", "Follow up", "2027-01-16"], "today", 3]);

  // Written before these rules. Nothing of it is lost.
  const old: Did[] = [["box", "linkedin", "2026-12-19"], ["linkedin", "connected", "2026-12-20"], ["linkedin", "message", "2026-12-20"], ["note", "Nice guy", "2026-12-20"], ["linkedin", "follow1", "2026-12-23"]];
  {
    const { s, events } = work(old, [], true, "2026-12-24");
    eq("L9 an old tick on the LinkedIn day 3 step still reads right", [stageNow(s), s.ticks.linkedin.length, touchLine(s, new Date("2026-12-24T20:00:00Z")), at(old, "2026-12-24", false)], ["messaged", 4, "LinkedIn follow-up 1, 1d ago", ["messaged", "Follow-up 2", "2026-12-27"]]);
    eq("L9b …its menu still shows that step, and nobody else's does", [stepsOf("linkedin", s).map((x) => x.label), stepsOf("linkedin", work(accepted).s).some((x) => x.id === "follow1")], [["Request sent", "Connected", "Message sent", "Follow-up 1", "Follow-up 2"], false]);
    eq("L9c …day 7 finishes it", [at([...old, ["box", "linkedin", "2026-12-27"]], "2026-12-27")[1], ticks([...old, ["box", "linkedin", "2026-12-27"]])], ["Email", [5, 0]]);
    eq("L9d …and taking it off leaves the message", events.filter((e) => unticked(events, "linkedin", lastOf(s, "linkedin")).includes(e.id)).map((e) => e.kind), ["follow1"]);
    eq("L9e notes never move anything", stageNow(replay(events.filter((e) => e.kind !== "note"), "2026-12-24")), stageNow(s));
  }
  check("L10 a follow-up that goes out by itself is refused on the server, and so is LinkedIn for freight", /if \(means >= mineOf\(before, box\)\) return \{ undo: null \};/.test(IO) && /if \(freight && box === "linkedin"\) return \{ undo: null \};/.test(IO));
  check("L10b where a company stands is always worked out for today", (IO.match(/\breplay\(/g) ?? []).length === 4 && !/\breplay\((past|live|events)\)/.test(IO) && /\.\.\.made\], today\);/.test(IO));
  check("L11 the tab opens inside the click, and a blocked one ticks nothing", /const doStep = \(row: PipelineRow[^]*?\): void => \{/.test(SHEET) && /if \(click\.open && !openTab\(click\.open\)\) return void toast\.error/.test(SHEET) && SHEET.indexOf("!openTab(click.open)") < SHEET.indexOf("void act(row, { box: via, step, on: true, ...sentTo(via, true, row) }"));
  check("L11b a tick that didn't save says so, and every other one has an Undo", /if \(opened\) toastTillSeen\(`\$\{row\.cells\[0\]\}: the tick didn't save\.[^`]*`, \{ wrong: true \}\);/.test(SHEET) && /if \(said && undo && opened\) toastTillSeen\(said, \{ undo: \(\) => void act\(now, undo\) \}\);/.test(SHEET));
  check("L12b pointing at the box of an email that was sent says which inbox it went from", /const from = via === "email" && box\?\.done \? kept\.from : null;/.test(BOXCELLS) && /useTip\(from \? \[`Sent from \$\{from\}`/.test(BOXCELLS) && /from: \(history\.get\(r\.id\) \?\? \[\]\)\.reduce<string \| null>\(\(last, e\) => e\.sentFrom \?\? last, null\)/.test(IO));
  check("E10c without a goal only the count is shown", /\{b\.goal === null \? b\.count : `\$\{b\.count\} of \$\{b\.goal\}`\}/.test(SHEET) && /\{b\.goal !== null && \(\s*<div role="progressbar"/.test(SHEET));
  check("L12 the stage menu only ticks: it opens and copies nothing", !/window\.open|openTab|clipboard|\bonDo\b/.test(BOXCELLS.slice(BOXCELLS.indexOf("export function StageCell"), BOXCELLS.indexOf("/** One click for the next step"))) && /onStep=\{\(via, step, tick\) => act\(r,/.test(SHEET));
  {
    const day = "2027-01-02";
    const row = (id: string, stage: string, next: string, dueOn: string | null = null) => ({ id, stage, next, dueOn, lastTouchAt: null, generatedAt: new Date("2027-01-01T17:00:00Z") });
    const rows = [row("out by itself, later", "messaged", BY_ITSELF, "2027-01-09"), row("over", "dead", NONE), row("out by itself", "messaged", BY_ITSELF, "2027-01-05"), row("look", "request", "check"), row("new", "new", "connect"), row("half done", "request", "email"), row("day 7 later", "messaged", FOLLOW_UP, "2027-01-08"), row("due", "messaged", FOLLOW_UP, day), row("call", "booked", "prep", "2027-01-07")];
    const sorted = arrange(broker, rows, day);
    eq("L13 what there is a step for comes before what only waits", sorted.map((r) => [r.id, r.group]), [["due", "today"], ["call", "rest"], ["half done", "rest"], ["new", "rest"], ["out by itself", "wait"], ["day 7 later", "wait"], ["out by itself, later", "wait"], ["look", "wait"], ["over", "bottom"]]);
    eq("L13d a day he set himself is waited for too, and comes up on that day", ["connect", "email", "check", "message", FOLLOW_UP].map((next) => ["2027-01-09", day].map((d) => arrange(broker, [row("a", "new", next, d)], day)[0].group)), Array.from({ length: 5 }, () => ["wait", "today"]));
    eq("L13b …on Broker only", CHANNEL_IDS.filter((id) => arrange(CHANNELS[id], [row("a", "new", FOLLOW_UP, "2027-02-01")], day)[0].group === "wait"), ["broker"]);
    eq("L13c …and the other two keep the headings they had", CHANNEL_IDS.map((id) => GROUPS.map((g) => groupLabel(CHANNELS[id], g)).slice(0, 3)[2]), ["Everyone else", "Everyone else", "Next up"]);
  }
  eq("L14 while their day is still ahead, an email never sent is the next step", [at(accepted, "2026-12-28"), at([...accepted, ["box", "linkedin", "2027-01-02"]], "2027-01-02"), at([...accepted, ["box", "email", "2026-12-28"]], "2026-12-28")], [["connected", "Email", null], ["messaged", "Email", null], ["messaged", "Message", "2027-01-02"]]);
  eq("L14b …not on the day itself, not when they are left until a day, and not once they replied", [at(accepted, "2027-01-02")[1], at([["linkedin", "message", SAT], ["date", "2027-01-16", SAT]], SAT), at([["linkedin", "message", SAT], ["stage", "replied", SAT], ["box", "linkedin", SAT]], SAT)[1]], ["Message", ["messaged", "Email", "2027-01-16"], "Follow-up"]);
  eq("L16 an email doesn't undo a day he set for LinkedIn", [at([...accepted, ["date", "2027-01-16", "2027-01-02"], ["box", "email", "2027-01-02"]], "2027-01-02"), at([["date", "2027-01-16", SAT], ["box", "email", SAT]], SAT)], [["messaged", "Message", "2027-01-16"], ["messaged", "Connect", "2027-01-16"]]);
  eq("L17 a day left from a stage that was taken off is the day of the next step, never a message to someone who hasn't accepted", [[], request].map((d) => {
    const { events } = work([...(d as Did[]), ["stage", "dead", SAT], ["date", "2027-01-16", SAT]]);
    const s = replay(events.filter((e) => e.kind !== "stage"), "2027-01-16");
    const next = nextOf(s, "2027-01-16", true);
    return [next.next, next.dueOn, boxesOf(s, "2027-01-16", true).linkedin?.does ?? null];
  }), [["connect", "2027-01-16", "request"], ["email", null, null]]);
  {
    const { s } = work([["linkedin", "message", SAT]]);
    eq("L18 a day set for freight is for its email, whatever LinkedIn history it has", [dayMoves(nextOf(s, SAT, true, true), true), dayMoves(nextOf(s, SAT, false, true), true), dayMoves(nextOf(s, SAT, false))], ["email", "email", "linkedin"]);
  }
  {
    // A reminder, the click that answers it, and the click that takes that back.
    const reminded: Did[] = [...both, ["date", "2027-01-09", "2027-01-01"]];
    const day = "2027-01-09";
    const look = (all: readonly Did[]) => [at(all, day), boxes(all, day), ticks(all)];
    eq("L21 a second click on a yellow box takes off only what the first one did", look([...reminded, ["box", "email", day], ["box", "email", day]]), look(reminded));
    const done: Did[] = [["linkedin", "message", "2026-12-12"], ["box", "email", "2026-12-12"], ["box", "linkedin", "2026-12-19"], ["date", "2027-01-09", "2026-12-26"]];
    eq("L21b …on LinkedIn too", look([...done, ["box", "linkedin", day], ["box", "linkedin", day]]), look(done));
    const s = work([...reminded, ["box", "email", day]], [], true, day).s;
    eq("L21c …and it says so", [boxesOf(s, day, true).email?.offs, boxesOf(work(both, [], true, SAT).s, SAT, true).email?.offs], ["Email follow-up", "Email sent"]);
    check("L21d …the server does the same", /action\.step === undefined && before\.more\[box\] \? oneMore\(live, box\) : unticked\(live, box, last\)/.test(IO));
  }
  eq("L22 a day to check if they accepted outlives an email", ["2027-01-03", "2027-01-09"].map((d) => at([...request, ["date", "2027-01-09", SAT], ["email", "message", "2027-01-03"]], d, false)), [["messaged", "Check if accepted", "2027-01-09"], ["messaged", "Check if accepted", "2027-01-09"]]);
  eq("L23 taking the email off again leaves a day set for LinkedIn", [at([["box", "email", SAT], ["date", "2027-01-09", SAT], ["box", "email", SAT]], SAT), at([...accepted, ["box", "email", "2026-12-28"], ["date", "2027-01-10", "2026-12-28"], ["box", "email", "2026-12-28"]], "2026-12-28")], [["new", "Connect", "2027-01-09"], ["connected", "Message", "2027-01-10"]]);
  {
    const s = (found: boolean) => {
      const day = "2027-01-02", later = "2027-01-09";
      const w = replay([{ id: "d", kind: "date", text: later, newStage: "", via: dayMoves(nextOf(FRESH, day, found, true), true), createdAt: new Date(`${day}T15:00:00Z`) }], later);
      const next = nextOf(w, later, found, true);
      return [next.next, next.dueOn, nextDoes(w, next, found, later), owedOn(w, later, true), boxesOf(w, later, found, found, true).email?.does ?? null];
    };
    eq("L24 a day set for freight: the email's day, or only a reminder when there is no address", [s(true), s(false)], [["email", "2027-01-09", "email", [], "email"], [FOLLOW_UP, "2027-01-09", null, [], null]]);
  }
  {
    const put = (day: string): Did[] => [...accepted, ["date", day, "2026-12-28"]];
    eq("L25 a day set on Email is the email's. The LinkedIn message is never moved to a weekday by it", [at(put("2026-12-30"), "2026-12-30"), boxes(put("2026-12-30"), "2026-12-30"), boxes(put("2026-12-30"), "2027-01-02")], [["connected", "Email", "2026-12-30"], "✓·", "!·"]);
    eq("L25b …and it goes back to its weekend once the email is sent", at([...put("2027-01-16"), ["box", "email", "2026-12-29"]], "2026-12-29"), ["messaged", "Message", "2027-01-02"]);
    eq("L25c …as does a LinkedIn follow-up", at([["linkedin", "message", SAT], ["date", "2027-01-06", SAT], ["box", "email", SAT]], SAT), ["messaged", "Follow-up", "2027-01-09"]);
  }
  check("L19 one short message at a time, and a yellow box never ticks in silence", /if \(!wrong && lastSeen !== undefined\) toast\.dismiss\(lastSeen\);/.test(SHEET) && /marked as answered/.test(SHEET));
  check("L20 every Broker company is loaded, so a search on the page finds whoever accepted", /limit: 5000/.test(read("src/app/(dashboard)/broker/pipeline/page.tsx")));
  check("L15 a double click never opens a second tab", /inHand\.current\.id === row\.id && Date\.now\(\) - inHand\.current\.at < 600\)\) return;/.test(SHEET));
  check("L12b clicking the address still only copies it", /<MailCell mail=\{kept\.mail\} dim=\{dim\} onCopy=\{\(\) => copyText\(kept\.mail\.email,/.test(SHEET));
}

console.log(`${passed} passed, ${failed.length} failed`);
if (failed.length) {
  for (const f of failed) console.error(`  ✗ ${f}`);
  process.exit(1);
}
