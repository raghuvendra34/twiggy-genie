import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import {
  createChatSession,
  getChatMessages,
  listChatSessions,
} from "@/lib/services/chat.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("sessionId");
    if (sessionId) {
      return NextResponse.json({
        sessionId,
        messages: await getChatMessages(user.id, sessionId),
      });
    }
    return NextResponse.json({ sessions: await listChatSessions(user.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const session = await createChatSession(user.id);
    return NextResponse.json({ session }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
