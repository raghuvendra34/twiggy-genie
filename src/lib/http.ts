import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { errorToResponseInit } from "@/lib/domain/errors";

export function jsonError(err: unknown) {
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Invalid request payload.",
        code: "VALIDATION_ERROR",
        issues: err.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 },
    );
  }
  const { status, body } = errorToResponseInit(err);
  return NextResponse.json(body, { status });
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
