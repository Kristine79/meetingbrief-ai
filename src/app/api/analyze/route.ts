import { handleAnalyzeRequest } from "@/lib/server/http/analyze-handler";

// Route Handler использует node:crypto, потоковое чтение тела и fetch к LLM —
// поэтому только Node.js runtime, без edge и без статической оптимизации.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleAnalyzeRequest(request);
}

// Неподдерживаемые методы проходят через общий handler, чтобы вернуть
// согласованный JSON error envelope (405 METHOD_NOT_ALLOWED + Allow).
export async function GET(request: Request): Promise<Response> {
  return handleAnalyzeRequest(request);
}

export async function PUT(request: Request): Promise<Response> {
  return handleAnalyzeRequest(request);
}

export async function PATCH(request: Request): Promise<Response> {
  return handleAnalyzeRequest(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return handleAnalyzeRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return handleAnalyzeRequest(request);
}

export async function HEAD(request: Request): Promise<Response> {
  const response = await handleAnalyzeRequest(request);
  return new Response(null, { status: response.status, headers: response.headers });
}
