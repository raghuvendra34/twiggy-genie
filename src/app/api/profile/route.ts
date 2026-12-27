import { NextResponse } from "next/server";
import { ProfileUpdateSchema } from "@/lib/domain/schemas";
import { jsonError, parseJsonBody } from "@/lib/http";
import { requireAuthFromHeaders, updateUserProfile } from "@/lib/services/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    return NextResponse.json({ profile: user });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const patch = ProfileUpdateSchema.parse(await parseJsonBody(request));
    const updated = await updateUserProfile(user.id, patch);
    return NextResponse.json({ profile: updated });
  } catch (err) {
    return jsonError(err);
  }
}
