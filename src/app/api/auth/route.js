import { auth } from "@/auth";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  console.log(session);
  return NextResponse.json({ id: 1 });
}
