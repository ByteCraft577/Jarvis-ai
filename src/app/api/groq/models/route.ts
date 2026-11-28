import { NextResponse } from "next/server";
import { getSecret, setSetting } from "@/lib/config";
import { groqFetchModels } from "@/lib/groq";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET — fetch the REAL model list from the configured Groq account. */
export async function GET() {
  try {
    const key = await getSecret("groq_api_key");
    if (!key.value) {
      return NextResponse.json(
        { ok: false, error: "No Groq API key configured." },
        { status: 400 }
      );
    }
    const models = await groqFetchModels(key.value);
    return NextResponse.json({
      ok: true,
      models: models.map((m) => ({
        id: m.id,
        ownedBy: m.owned_by,
        contextWindow: m.context_window,
      })),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message });
  }
}

/** POST { model } — persist the preferred model. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { model?: string };
    const model = (body.model || "").trim();
    if (!model) {
      return NextResponse.json(
        { ok: false, error: "No model specified." },
        { status: 400 }
      );
    }
    await setSetting("groq_model", model);
    return NextResponse.json({
      ok: true,
      message: `Model set to ${model}. All future conversations will use it.`,
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
