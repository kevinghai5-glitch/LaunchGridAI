/** One channel's pipeline: "linkedin", "instagram" or "broker".
 *  GET ?day&tab&limit → the sheet.
 *  POST { leadId, note } writes what happened; POST { leadId, stage } picks the
 *  stage by hand. Both answer with the sheet as it now stands.
 *  POST { leadId, remove: true } takes a lead off, and answers with `removedAt`;
 *  POST { leadId, restore: removedAt } puts it back.
 *
 *  Broker is kept with boxes instead. It takes { note }, { stage, on },
 *  { box, on } for the small box or { box, step, on } for one step of it (with
 *  `to`, the address an email went to, and `from`, the inbox it was opened in),
 *  { date } for the day to follow up, and { events, aside } to take a change
 *  back. It answers with `undo` beside the sheet. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { CHANNELS, MAX_NOTE, isChannel, isDay } from "@/lib/pipeline";
import { actOn, pipelineReady, pipelineView, removeLead, restoreLead, setStage, writeNote } from "@/lib/pipeline-io";

export const dynamic = "force-dynamic";

const viewSchema = z.object({
  day: z.string().max(10).nullish(),
  tab: z.string().max(40).nullish(),
  limit: z.coerce.number().int().min(1).max(5000).optional(),
});

const bodySchema = viewSchema
  .extend({
    leadId: z.string().min(1).max(64),
    note: z.string().trim().min(1).max(MAX_NOTE).optional(),
    stage: z.string().min(1).max(40).optional(),
  })
  .refine((b) => (b.note === undefined) !== (b.stage === undefined));

const leadId = z.string().min(1).max(64);
const actionSchema = z.union([
  z.object({ leadId, note: z.string().trim().max(MAX_NOTE) }),
  z.object({ leadId, stage: z.string().min(1).max(40), on: z.boolean() }),
  z.object({ leadId, box: z.enum(["linkedin", "email"]), on: z.boolean(), step: z.number().int().min(0).max(9).optional(), to: z.string().max(254).regex(/^\S+@\S+$/).optional(), from: z.string().max(254).regex(/^\S+@\S+$/).optional() }),
  z.object({ leadId, date: z.string().refine(isDay) }),
  z.object({ leadId, events: z.array(z.string().max(64)).min(1).max(100), aside: z.boolean() }),
]);

const removeSchema = z.union([z.object({ leadId, remove: z.literal(true) }), z.object({ leadId, restore: z.string().datetime() })]);

type Params = { params: { channel: string } };

export async function GET(req: Request, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const query = viewSchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!isChannel(params.channel) || !pipelineReady(params.channel) || !query.success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ view: await pipelineView(session.user.id, params.channel, query.data) });
}

export async function POST(req: Request, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isChannel(params.channel) || !pipelineReady(params.channel)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body: unknown = await req.json().catch(() => null);
  const removing = removeSchema.safeParse(body);
  if (removing.success) {
    const showing = viewSchema.safeParse(body);
    const { leadId: id, ...change } = removing.data;
    const done = "remove" in change ? await removeLead(session.user.id, params.channel, id) : await restoreLead(session.user.id, params.channel, id, new Date(change.restore));
    if (!done) return NextResponse.json({ error: "That lead isn't in this pipeline." }, { status: 404 });
    return NextResponse.json({ view: await pipelineView(session.user.id, params.channel, showing.success ? showing.data : {}), removedAt: done instanceof Date ? done.toISOString() : null });
  }
  if (CHANNELS[params.channel].boxes) {
    const showing = viewSchema.safeParse(body);
    const action = actionSchema.safeParse(body);
    if (!showing.success || !action.success) return NextResponse.json({ error: "Couldn't save that. A note can be up to 500 characters." }, { status: 400 });
    const { leadId: id, ...change } = action.data;
    const done = await actOn(session.user.id, params.channel, id, change);
    if (!done) return NextResponse.json({ error: "date" in change ? "Pick today or a later day." : "That company isn't in this pipeline." }, { status: 404 });
    return NextResponse.json({ view: await pipelineView(session.user.id, params.channel, { ...showing.data, changed: id }), undo: done.undo });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Write what happened, up to 500 characters." }, { status: 400 });
  const { leadId, note, stage, ...view } = parsed.data;
  const saved = note !== undefined ? await writeNote(session.user.id, params.channel, leadId, note) : await setStage(session.user.id, params.channel, leadId, stage ?? "");
  if (!saved) return NextResponse.json({ error: "That lead isn't in this pipeline." }, { status: 404 });
  return NextResponse.json({ view: await pipelineView(session.user.id, params.channel, view) });
}
