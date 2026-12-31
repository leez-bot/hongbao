import { NextResponse } from "next/server"
import { publicStatus } from "@/lib/env"

export async function GET() {
  return NextResponse.json(publicStatus())
}
