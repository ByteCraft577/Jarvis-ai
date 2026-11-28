import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureDb } from "@/db/ensure";
import { documents } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET — download a document produced by the agent. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await ensureDb();
    const rows = await db
      .select()
      .from(documents)
      .where(eq(documents.id, id))
      .limit(1);
    if (!rows.length) {
      return NextResponse.json(
        { ok: false, error: "Document not found." },
        { status: 404 }
      );
    }
    const doc = rows[0];
    const bytes =
      doc.encoding === "base64"
        ? Buffer.from(doc.content, "base64")
        : Buffer.from(doc.content, "utf8");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": doc.mime,
        "Content-Disposition": `attachment; filename="${doc.title.replace(
          /"/g,
          ""
        )}"`,
        "Content-Length": String(bytes.length),
      },
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
