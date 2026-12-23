import { getSupabase, hasSupabase } from "./supabase";
import type { AgentEvent } from "./types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/** 서버가 done/error/approval_request 없이 스트림을 닫았을 때 (네트워크 끊김, 서버 재시작 등) */
export class StreamCutError extends Error {
  constructor() {
    super("연결이 끊겼어요.");
    this.name = "StreamCutError";
  }
}

const TERMINAL: ReadonlySet<AgentEvent["type"]> = new Set(["done", "error", "approval_request"]);

/** POST + SSE 스트림을 읽어 이벤트마다 콜백 호출 (EventSource는 POST를 못 써서 fetch로 직접 파싱) */
export async function streamEvents(
  path: string,
  body: unknown,
  onEvent: (ev: AgentEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`요청 실패 (${res.status})`);

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value.replace(/\r\n/g, "\n");
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const chunk = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const data = chunk
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (data) {
        const ev = JSON.parse(data) as AgentEvent;
        if (TERMINAL.has(ev.type)) finished = true;
        onEvent(ev);
      }
    }
  }
  if (!finished) throw new StreamCutError();
}

export async function postJson<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`요청 실패 (${res.status})`);
  return res.json() as Promise<T>;
}

/** 로그인한 사용자의 토큰. 만료됐으면 Supabase가 새로 받아 온다 */
async function authHeader(): Promise<Record<string, string>> {
  if (!hasSupabase) return {};
  const { data } = await getSupabase().auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

/** 사용자별 JSON API. 실패하면 서버가 보낸 안내 문구로 에러를 던진다 */
export async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const res = await send(method, path, body);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** 소리처럼 JSON이 아닌 응답을 받는다 */
export async function requestBlob(method: Method, path: string): Promise<Blob> {
  return (await send(method, path)).blob();
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** 로그인해야 받을 수 있는 파일 */
export async function requestFile(path: string): Promise<Blob> {
  return (await send("GET", path)).blob();
}

async function send(method: Method, path: string, body?: unknown): Promise<Response> {
  const form = body instanceof FormData; // 파일을 보낼 때는 브라우저가 Content-Type을 정한다
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: { ...(form ? {} : { "Content-Type": "application/json" }), ...(path === "/api/postings" ? {} : await authHeader()) },
      body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
  if (!res.ok) {
    const detail: unknown = (await res.json().catch(() => null))?.detail;
    throw new Error(typeof detail === "string" ? detail : `요청을 처리하지 못했어요 (${res.status}).`);
  }
  return res;
}
