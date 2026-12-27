import crypto from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { chatMessages, chatSessions } from "@/lib/db/schema";
import { AppError } from "@/lib/domain/errors";
import { type ToolTraceEntry } from "@/lib/domain/types";

export async function listChatSessions(userId: string) {
  const db = await getDb();
  return db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.userId, userId))
    .orderBy(desc(chatSessions.updatedAt))
    .limit(20);
}

export async function createChatSession(userId: string, title = "New order chat") {
  const db = await getDb();
  const now = Date.now();
  const id = `chat_${crypto.randomUUID()}`;
  const [created] = await db
    .insert(chatSessions)
    .values({
      id,
      userId,
      title: title.slice(0, 60),
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return created!;
}

export async function ensureChatSession(
  userId: string,
  sessionId?: string,
  seedTitle?: string,
) {
  if (!sessionId) return createChatSession(userId, seedTitle ?? "New order chat");
  const db = await getDb();
  const [existing] = await db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
    .limit(1);
  if (!existing) {
    throw new AppError("NOT_FOUND", "Chat session not found.", 404);
  }
  return existing;
}

export async function getChatMessages(userId: string, sessionId: string) {
  await ensureChatSession(userId, sessionId);
  const db = await getDb();
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, sessionId))
    .orderBy(asc(chatMessages.createdAt));

  return rows.map((row) => {
    let toolTrace: ToolTraceEntry[] = [];
    try {
      const parsed = JSON.parse(row.toolTraceJson) as unknown;
      if (Array.isArray(parsed)) toolTrace = parsed as ToolTraceEntry[];
    } catch {
      toolTrace = [];
    }
    return {
      id: row.id,
      role: row.role as "user" | "assistant",
      content: row.content,
      toolTrace,
      createdAt: row.createdAt,
    };
  });
}

export async function appendChatMessage(
  sessionId: string,
  role: "user" | "assistant",
  content: string,
  toolTrace: ToolTraceEntry[] = [],
) {
  const db = await getDb();
  const now = Date.now();
  const id = `msg_${crypto.randomUUID()}`;
  await db.insert(chatMessages).values({
    id,
    sessionId,
    role,
    content,
    toolTraceJson: JSON.stringify(toolTrace),
    createdAt: now,
  });

  await db
    .update(chatSessions)
    .set({ updatedAt: now })
    .where(eq(chatSessions.id, sessionId));

  return id;
}

export async function updateChatTitleIfDefault(sessionId: string, firstMessage: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.id, sessionId))
    .limit(1);
  if (row && row.title === "New order chat") {
    await db
      .update(chatSessions)
      .set({ title: firstMessage.trim().slice(0, 48) })
      .where(eq(chatSessions.id, sessionId));
  }
}
