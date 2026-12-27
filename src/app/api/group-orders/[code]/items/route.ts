import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, parseJsonBody } from "@/lib/http";
import {
  addItemToGroupOrder,
  removeGroupOrderItem,
} from "@/lib/services/group.service";

export const runtime = "nodejs";

const AddGroupItemSchema = z.object({
  participant_name: z.string().trim().min(1).max(40),
  dish_id: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(1).max(20).default(1),
});

const DeleteGroupItemSchema = z.object({
  item_id: z.string().trim().min(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await context.params;
    const input = AddGroupItemSchema.parse(await parseJsonBody(request));
    const group = await addItemToGroupOrder(code, input);
    return NextResponse.json({ group }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await context.params;
    const input = DeleteGroupItemSchema.parse(await parseJsonBody(request));
    const group = await removeGroupOrderItem(code, input.item_id);
    return NextResponse.json({ group });
  } catch (err) {
    return jsonError(err);
  }
}
