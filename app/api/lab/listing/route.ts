import { NextResponse } from "next/server";
import { lookupSymbol, getFirstTradeDate } from "@/lib/yahoo";

type RequestBody = { symbols: string[] };

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const symbols = Array.isArray(body.symbols) ? body.symbols : [];

  const results = await Promise.all(
    symbols.map(async (raw) => {
      const symbol = await lookupSymbol(raw.trim().toUpperCase());
      if (!symbol) return { raw, symbol: null, firstTradeDate: null };
      const firstTradeDate = await getFirstTradeDate(symbol);
      return { raw, symbol, firstTradeDate };
    })
  );

  return NextResponse.json({ results });
}
