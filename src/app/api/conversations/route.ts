import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureDb } from "@/db/ensure";
import { conversations, messages } from "@/db/schema";
import { newId } from "@/lib/crypto";
import { desc, eq, inArray } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET — list all conversations, newest first. */
export async function GET() {
  try {
    await ensureDb();
    const rows = await db
      .select()
      .from(conversations)
      .orderBy(desc(conversations.updatedAt))
      .limit(100);
    return NextResponse.json({ ok: true, conversations: rows });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}

/** POST — create a new empty conversation. */
export async function POST() {
  try {
    await ensureDb();
    const id = newId();
    await db.insert(conversations).values({ id, title: "New conversation" });
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}

/** DELETE — clear ALL conversations and their messages. */
export async function DELETE() {
  try {
    await ensureDb();
    await db.delete(messages);
    await db.delete(conversations);
    return NextResponse.json({ ok: true, message: "All conversation history cleared." });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
