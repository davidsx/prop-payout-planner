import { NextRequest, NextResponse } from "next/server";
import { kvConfigured, planKey, rawRedis, redis, sanitizeSpace } from "@/lib/kv";
import type { PlannerState } from "@/lib/calc";
import { pruneDeletedAccounts } from "@/lib/account-history";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET /api/plan?space=xyz  -> { configured, state }
export async function GET(req: NextRequest) {
  if (!kvConfigured || !redis) {
    return NextResponse.json({ configured: false, state: null });
  }
  const space = sanitizeSpace(req.nextUrl.searchParams.get("space"));
  try {
    const state = await redis.get(planKey(space));
    return NextResponse.json({ configured: true, state: state ?? null });
  } catch (err) {
    console.error("KV GET failed", err);
    return NextResponse.json({ configured: true, state: null, error: true }, { status: 502 });
  }
}

// PUT /api/plan?space=xyz  (body = PlannerState) -> { configured, ok, state }
export async function PUT(req: NextRequest) {
  if (!kvConfigured || !rawRedis) {
    return NextResponse.json({ configured: false, ok: false });
  }
  const space = sanitizeSpace(req.nextUrl.searchParams.get("space"));
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ configured: true, ok: false, error: "bad json" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !Array.isArray((body as { accounts?: unknown }).accounts)) {
    return NextResponse.json({ configured: true, ok: false, error: "invalid plan" }, { status: 400 });
  }
  const now = Date.now();
  const incoming = body as PlannerState;
  const incomingState: PlannerState = {
    ...incoming,
    name: (incoming.name || "").trim() || "Untitled",
    createdAt: incoming.createdAt || now,
    updatedAt: now,
  };
  try {
    // Retry if a concurrent save or cleanup changed the deletion IDs we read.
    // This keeps an older client from resurrecting permanently removed data.
    for (let attempt = 0; attempt < 3; attempt++) {
      const previousJson = await rawRedis.get<string>(planKey(space));
      const previous = previousJson ? JSON.parse(previousJson) as PlannerState : null;
      const state = pruneDeletedAccounts(incomingState, previous?.deletedAccountIds);
      const saved = await rawRedis.eval<[string, string], number>(
        `if (redis.call("GET", KEYS[1]) or "") ~= ARGV[1] then return 0 end
         redis.call("SET", KEYS[1], ARGV[2])
         return 1`,
        [planKey(space)],
        [previousJson || "", JSON.stringify(state)],
      );
      if (saved === 1) return NextResponse.json({ configured: true, ok: true, state });
    }
    return NextResponse.json(
      { configured: true, ok: false, error: "Plan changed during save; try again." },
      { status: 409 },
    );
  } catch (err) {
    console.error("KV PUT failed", err);
    return NextResponse.json({ configured: true, ok: false, error: true }, { status: 502 });
  }
}

// DELETE /api/plan?space=xyz  -> { configured, ok }
export async function DELETE(req: NextRequest) {
  if (!kvConfigured || !redis) {
    return NextResponse.json({ configured: false, ok: false });
  }
  const space = sanitizeSpace(req.nextUrl.searchParams.get("space"));
  try {
    await redis.del(planKey(space));
    return NextResponse.json({ configured: true, ok: true });
  } catch (err) {
    console.error("KV DELETE failed", err);
    return NextResponse.json({ configured: true, ok: false, error: true }, { status: 502 });
  }
}
