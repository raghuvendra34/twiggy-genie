import { NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createTwiggyMcpServer } from "@/lib/mcp/server";
import { authenticateToken, extractBearerToken } from "@/lib/services/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleMcpRequest(request: Request): Promise<Response> {
  const token = extractBearerToken(request.headers);
  const user = await authenticateToken(token);

  if (!user) {
    return NextResponse.json(
      {
        error:
          "Unauthorized. Provide a valid user Bearer token via Authorization: Bearer <token>. Obtain a test token from POST /api/eval/token.",
        code: "UNAUTHORIZED",
      },
      {
        status: 401,
        headers: {
          "WWW-Authenticate": 'Bearer realm="twiggy-genie-mcp"',
        },
      },
    );
  }

  const server = createTwiggyMcpServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await transport.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }
}

export async function POST(request: Request) {
  return handleMcpRequest(request);
}

export async function GET(request: Request) {
  return handleMcpRequest(request);
}

export async function DELETE(request: Request) {
  return handleMcpRequest(request);
}
