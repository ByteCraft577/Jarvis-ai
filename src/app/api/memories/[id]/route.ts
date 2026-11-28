import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureDb } from "@/db/ensure";
import { memories } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** PATCH { content, category? } — edit a single memory. */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const { id } = await params;
    const body = (await req.json()) as { content?: string; category?: string };
    const content = (body.content || "").trim().slice(0, 1000);
    if (!content) {
      return NextResponse.json(
        { ok: false, error: "Memory content is empty." },
        { status: 400 }
      );
    }
    await ensureDb();
    await db
      .update(memories)
      .set({
        content,
        category: (body.category || "general").slice(0, 40),
        updatedAt: new Date(),
      })
      .where(eq(memories.id, id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}

/** DELETE — remove a single memory. */
export async function DELETE(_req: Request, { params }: Params) {
  try {
    const { id } = await params;
    await ensureDb();
    await db.delete(memories).where(eq(memories.id, id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
