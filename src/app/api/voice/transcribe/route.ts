import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { AppError } from "@/lib/domain/errors";
import { jsonError } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireAuthFromHeaders(request.headers);
    const { apiKeys } = getConfig();
    if (!apiKeys.groq) {
      throw new AppError(
        "LLM_NOT_CONFIGURED",
        "GROQ_API_KEY is required for server-side Whisper voice transcription.",
        503,
      );
    }

    const incoming = await request.formData();
    const audio = incoming.get("audio");
    if (!(audio instanceof Blob) || audio.size === 0) {
      throw new AppError("VALIDATION_ERROR", "Audio recording is empty.", 400);
    }

    const forward = new FormData();
    forward.append("file", audio, "voice.webm");
    forward.append("model", "whisper-large-v3-turbo");
    forward.append("response_format", "json");

    const resp = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKeys.groq}`,
      },
      body: forward,
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "Transcription failed");
      throw new Error(`Groq Whisper HTTP ${resp.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await resp.json()) as { text?: string };
    return NextResponse.json({ text: (data.text ?? "").trim() });
  } catch (err) {
    return jsonError(err);
  }
}
