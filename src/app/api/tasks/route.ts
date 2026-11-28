import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureDb } from "@/db/ensure";
import { tasks } from "@/db/schema";
import { desc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET — task execution history, newest first. */
export async function GET() {
  try {
    await ensureDb();
    const rows = await db
      .select()
      .from(tasks)
      .orderBy(desc(tasks.createdAt))
      .limit(50);
    return NextResponse.json({ ok: true, tasks: rows });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}

/** POST { action: "cancel-all" } — emergency stop: mark running tasks cancelled. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { action?: string };
    if (body.action !== "cancel-all") {
      return NextResponse.json(
        { ok: false, error: "Unknown action." },
        { status: 400 }
      );
    }
    await ensureDb();
    await db
      .update(tasks)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(tasks.status, "running"));
    return NextResponse.json({
      ok: true,
      message: "All running tasks marked as cancelled.",
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
