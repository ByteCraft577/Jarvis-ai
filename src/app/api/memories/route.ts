import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureDb } from "@/db/ensure";
import { memories } from "@/db/schema";
import { newId } from "@/lib/crypto";
import { desc, ilike, or } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET ?q= — list/search long-term memory. */
export async function GET(req: Request) {
  try {
    await ensureDb();
    const q = new URL(req.url).searchParams.get("q")?.trim();
    const rows = q
      ? await db
          .select()
          .from(memories)
          .where(
            or(ilike(memories.content, `%${q}%`), ilike(memories.category, `%${q}%`))
          )
          .orderBy(desc(memories.updatedAt))
          .limit(100)
      : await db
          .select()
          .from(memories)
          .orderBy(desc(memories.updatedAt))
          .limit(200);
    return NextResponse.json({ ok: true, memories: rows });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}

/** POST { content, category? } — add a memory manually. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { content?: string; category?: string };
    const content = (body.content || "").trim().slice(0, 1000);
    if (!content) {
      return NextResponse.json(
        { ok: false, error: "Memory content is empty." },
        { status: 400 }
      );
    }
    if (/password|otp|api[_\s]?key|secret|cvv/i.test(content)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Refused: do not store passwords, OTPs or API secrets in ordinary memory.",
        },
        { status: 400 }
      );
    }
    const id = newId();
    await db.insert(memories).values({
      id,
      content,
      category: (body.category || "general").slice(0, 40),
    });
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}

/** DELETE — clear ALL memories. */
export async function DELETE() {
  try {
    await ensureDb();
    await db.delete(memories);
    return NextResponse.json({ ok: true, message: "All memories cleared." });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
