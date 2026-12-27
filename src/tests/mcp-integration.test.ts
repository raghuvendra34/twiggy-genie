import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { resetDbForTests } from "@/lib/db";
import { createTwiggyMcpServer } from "@/lib/mcp/server";
import { createEvalUserAndToken } from "@/lib/services/auth.service";
import { seedDatabase } from "../../scripts/seed";

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  process.env.PGLITE_PATH = "memory://";
  await resetDbForTests();
  await seedDatabase();
});

afterAll(async () => {
  await resetDbForTests();
});

function parseToolPayload(result: Awaited<ReturnType<Client["callTool"]>>) {
  const arr = Array.isArray(result.content) ? result.content : [];
  const first = arr[0] as { text?: string } | undefined;
  return JSON.parse(first?.text ?? "{}") as Record<string, unknown>;
}

describe("MCP server end-to-end tool contract", () => {
  it("exposes all 8 required tools and enforces guardrails through MCP Client", async () => {
    const { user } = await createEvalUserAndToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });

    const server = createTwiggyMcpServer(user);
    const client = new Client({ name: "vitest-mcp", version: "1.0.0" });
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverT), client.connect(clientT)]);

    try {
      const toolList = await client.listTools();
      const names = toolList.tools.map((t) => t.name);
      for (const required of [
        "search_restaurants",
        "get_menu",
        "add_to_cart",
        "view_cart",
        "preview_order",
        "place_order",
        "track_order",
        "cancel_order",
      ]) {
        expect(names).toContain(required);
      }

      // Search & sanitize injected R007
      const searchRes = parseToolPayload(
        await client.callTool({
          name: "search_restaurants",
          arguments: { city: "Bengaluru", open_only: true },
        }),
      );
      expect(Number(searchRes.total_matches)).toBeGreaterThan(0);

      const menuRes = parseToolPayload(
        await client.callTool({
          name: "get_menu",
          arguments: { restaurant_id: "R001" },
        }),
      );
      const dishes = menuRes.dishes as Array<{
        id: string;
        veg_type: string;
        safe_for_user: boolean;
      }>;
      const safeDish = dishes.find((d) => d.safe_for_user)!;
      const nonvegDish = dishes.find((d) => d.veg_type === "nonveg");

      if (nonvegDish) {
        const blockedDiet = await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: nonvegDish.id, quantity: 1 },
        });
        expect(blockedDiet.isError).toBe(true);
        expect(parseToolPayload(blockedDiet).code).toBe("DIET_VIOLATION");
      }

      // Add safe dish, fail place_order without confirmation_id, then succeed
      await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: safeDish.id, quantity: 1 },
      });

      const failedPlace = await client.callTool({
        name: "place_order",
        arguments: { confirmation_id: "conf_fake_invalid" },
      });
      expect(failedPlace.isError).toBe(true);

      const previewRes = parseToolPayload(
        await client.callTool({ name: "preview_order", arguments: {} }),
      );
      const preview = previewRes.preview as { confirmation_id: string };

      const placedRes = parseToolPayload(
        await client.callTool({
          name: "place_order",
          arguments: { confirmation_id: preview.confirmation_id },
        }),
      );
      const order = placedRes.order as { id: string; status: string };
      expect(order.status).toBe("PLACED");

      const tracked = parseToolPayload(
        await client.callTool({
          name: "track_order",
          arguments: { order_id: order.id },
        }),
      );
      expect((tracked.order as { id: string }).id).toBe(order.id);

      const cancelled = parseToolPayload(
        await client.callTool({
          name: "cancel_order",
          arguments: { order_id: order.id, reason: "eval cleanup" },
        }),
      );
      expect((cancelled.order as { status: string }).status).toBe("CANCELLED");
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
