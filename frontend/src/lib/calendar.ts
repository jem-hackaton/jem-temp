import type { PlanCard, Posting } from "./types";

export type CalendarEvent = {
  id: string; // 카드 id로 만든 고정 값. 다시 등록하면 같은 일정을 갱신한다
  title: string;
  description: string;
  start: string; // YYYY-MM-DD
  end: string; // 마지막 날 (포함)
};

/** Google 이벤트 id에는 0~9, a~v만 쓸 수 있어 16진수로 바꾼다 */
const eventId = (key: string) =>
  "jem" + Array.from(new TextEncoder().encode(key), (b) => b.toString(16).padStart(2, "0")).join("");

/** 종일 일정의 종료일은 마지막 날의 다음 날이다 */
export function nextDay(day: string): string {
  return new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
}

/** 완료하지 않았고 끝낼 날이 있는 카드를 캘린더 일정으로 바꾼다 */
export function planEvents(cards: PlanCard[], postings: Map<string, Posting>): CalendarEvent[] {
  return cards
    .flatMap((card) => {
      const { due, exam, kind } = card;
      if (card.status === "done" || !due) return [];
      const targets = card.posting_ids.flatMap((id) => postings.get(id) ?? []);
      const orgs = [...new Set(targets.map((p) => p.org ?? p.title))].join(", ");
      // 회사별 카드는 제목에 이미 회사 이름이 있다
      const withOrgs = (title: string) => (orgs && !title.includes(orgs) ? `${title} (${orgs})` : title);
      const target = targets.map((p) => `공고: ${[p.org, p.title].filter(Boolean).join(" ")}`);

      const prep = kind === "test" || kind === "interview";
      const oneDay = prep || kind === "submit";
      const events: CalendarEvent[] = [
        {
          id: eventId(card.id),
          title: withOrgs(prep ? `[준비 마감] ${card.title}` : card.title),
          description: [
            ...(prep
              ? [`실제 ${kind === "test" ? "시험" : "면접"}일이 아니라 준비를 끝낼 날이에요. 정확한 날짜는 공고에서 확인하세요.`]
              : []),
            ...card.steps.map((s, i) => `${i + 1}. ${s}`),
            ...target,
          ].join("\n"),
          start: oneDay ? due : (card.start ?? due),
          end: due,
        },
      ];
      if (kind === "cert" && exam) {
        const name = `${exam.name} ${exam.round}`;
        const unsure = exam.verified ? "" : " (확정 전)";
        const description = [
          ...(exam.verified ? [] : ["확정된 일정이 아니에요. 공식 사이트에서 확인하세요."]),
          `공식 사이트: ${exam.url}`,
          ...target,
        ].join("\n");
        if (exam.apply) {
          const [start, end] = exam.apply;
          events.push({ id: eventId(`${card.id}/apply`), title: withOrgs(`${name} 접수${unsure}`), description, start, end });
        }
        events.push({
          id: eventId(`${card.id}/exam`),
          title: withOrgs(`${name} 시험일${unsure}`),
          description,
          start: exam.exam_date,
          end: exam.exam_date,
        });
      }
      return events;
    })
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

// ---- .ics 파일 (RFC 5545) ----

const escapeText = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(/[\x00-\x09\x0b-\x1f\x7f]/g, " ")
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\n/g, "\\n");

/** 한 줄은 75바이트까지. 한글이 중간에서 잘리지 않게 글자 단위로 나눈다 */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      out += "\r\n ";
      size = 1; // 이어지는 줄 앞의 빈칸
    }
    out += char;
    size += bytes;
  }
  return out;
}

export function toIcs(events: CalendarEvent[], now = new Date()): string {
  const compact = (day: string) => day.replaceAll("-", "");
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//gaechwippo//plan//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.id}@gaechwippo`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.start)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(e.end))}`,
      `SUMMARY:${escapeText(e.title)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ]
    .map((line) => fold(line) + "\r\n")
    .join("");
}

// ---- Google 캘린더 ----

const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

type TokenResponse = { access_token?: string; error?: string };
type GoogleOAuth = {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (response: TokenResponse) => void;
    error_callback: (error: { type: string }) => void;
  }): { requestAccessToken(): void };
  hasGrantedAllScopes(response: TokenResponse, scope: string): boolean;
};
const googleOAuth = () => (window as { google?: { accounts?: { oauth2?: GoogleOAuth } } }).google?.accounts?.oauth2;

let loading: Promise<GoogleOAuth> | null = null;

/** Google 로그인 스크립트를 불러온다. 실패하면 다음에 다시 시도한다 */
export function loadGoogle(): Promise<GoogleOAuth> {
  loading ??= new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      loading = null;
      script.remove();
      reject(new Error("Google 로그인을 불러오지 못했어요."));
    };
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      const oauth = googleOAuth();
      if (oauth) resolve(oauth);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

/** 로그인 창을 띄워 토큰을 받는다. 토큰은 어디에도 저장하지 않는다 */
export async function requestToken(clientId: string): Promise<string> {
  const oauth = await loadGoogle();
  return new Promise((resolve, reject) => {
    oauth
      .initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        include_granted_scopes: false,
        callback: (response) => {
          if (response.access_token && oauth.hasGrantedAllScopes(response, SCOPE)) resolve(response.access_token);
          else reject(new Error("캘린더 권한을 허용하지 않아 등록하지 않았어요."));
        },
        error_callback: ({ type }) =>
          reject(
            new Error(
              type === "popup_failed_to_open"
                ? "로그인 창이 막혔어요. 브라우저에서 팝업을 허용해 주세요."
                : "Google 로그인을 끝내지 않아 등록하지 않았어요.",
            ),
          ),
      })
      .requestAccessToken();
  });
}

/** 일정 하나를 등록한다. 이미 있으면(지운 일정 포함) 갱신한다 */
export async function putEvent(token: string, event: CalendarEvent): Promise<void> {
  const send = (method: string, url: string) =>
    fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        id: event.id,
        status: "confirmed",
        summary: event.title,
        description: event.description,
        start: { date: event.start },
        end: { date: nextDay(event.end) },
        transparency: "transparent", // 준비 기간 내내 '바쁨'으로 보이지 않게
      }),
    });
  let res = await send("POST", EVENTS_URL);
  if (res.status === 409) res = await send("PUT", `${EVENTS_URL}/${event.id}`);
  if (!res.ok) throw new Error(`Google 캘린더가 요청을 거절했어요. (${res.status})`);
}
