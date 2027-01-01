// Broker's messages, the part that touches the database — SERVER ONLY.
// broker-messages.ts is what they say and how they are filled in.

import { STARTING_MESSAGES, type Messages } from "@/lib/broker-messages";
import { prisma } from "@/lib/prisma";

/** This user's own texts, or the starting ones. */
export async function brokerMessages(userId: string): Promise<Messages> {
  const select = { itSubject: true, itEmail: true, itAccepted: true, itDay7: true, freightSubject: true, freightEmail: true, footer: true, inboxA: true, inboxB: true } as const;
  return (await prisma.brokerMessages.findUnique({ where: { userId }, select })) ?? STARTING_MESSAGES;
}

export async function saveBrokerMessages(userId: string, m: Messages): Promise<Messages> {
  await prisma.brokerMessages.upsert({ where: { userId }, create: { userId, ...m }, update: m });
  return m;
}
