import { env } from "cloudflare:workers";
import { handleGameRequest } from "../../../game/http.mjs";

async function handle(request: Request) {
  try { return await handleGameRequest(request, env); }
  catch (error) {
    console.error("Game service error", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ ok: false, error: "矿区暂时连接不上，请稍后重试。未确认的操作请使用重试按钮，避免重复提交。", retryable: true }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
export const GET = handle;
export const POST = handle;
