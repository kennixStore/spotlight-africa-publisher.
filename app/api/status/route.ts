import { NextRequest, NextResponse } from "next/server";
import { readSession } from "@/lib/session";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const session = readSession(request);
  return NextResponse.json({ connected: !!session && session.expires_at > Date.now() });
}