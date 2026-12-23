"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { loadGoogle, planEvents, putEvent, requestToken, toIcs, type CalendarEvent } from "@/lib/calendar";
import { daysLeft } from "@/lib/postings";
import type { PlanCard, Posting } from "@/lib/types";

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

const md = (day: string) => `${Number(day.slice(5, 7))}.${Number(day.slice(8))}`;
const period = (e: CalendarEvent) => (e.start === e.end ? md(e.start) : `${md(e.start)}~${md(e.end)}`);

function download(events: CalendarEvent[]) {
  const url = URL.createObjectURL(new Blob([toIcs(events)], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "준비일정.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 준비 일정을 골라 Google 캘린더에 등록하거나 .ics 파일로 내려받는다 */
export function CalendarExport({ cards, postings }: { cards: PlanCard[]; postings: Map<string, Posting> }) {
  const [open, setOpen] = useState(false);
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);

  const events = planEvents(cards, postings);
  // 이미 지난 일정은 처음에 빼 둔다
  const isChecked = (e: CalendarEvent) => toggled.get(e.id) ?? daysLeft(e.end)! >= 0;
  const selected = events.filter(isChecked);

  const toggleOpen = () => {
    if (!open && CLIENT_ID) loadGoogle().catch(() => {}); // 미리 불러와야 누르자마자 로그인 창이 열린다
    setOpen(!open);
    setStatus("");
    setError(null);
  };

  const register = async (clientId: string) => {
    setBusy(true);
    setError(null);
    setStatus("Google 로그인 창에서 계정을 고르고 권한을 허용해 주세요.");
    let done = 0;
    try {
      const token = await requestToken(clientId);
      for (const event of selected) {
        setStatus(`등록하고 있어요. ${done}/${selected.length}`);
        await putEvent(token, event);
        done++;
      }
      setStatus(`${done}개 일정을 Google 캘린더에 등록했어요.`);
    } catch (e) {
      setStatus("");
      const reason = e instanceof TypeError ? "Google 캘린더에 연결하지 못했어요." : e instanceof Error ? e.message : "";
      setError(
        [
          reason,
          done > 0 && `${selected.length}개 중 ${done}개만 등록했어요. 다시 등록해도 중복되지 않아요.`,
          ".ics 파일을 내려받아 캘린더에 넣을 수도 있어요.",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } finally {
      setBusy(false);
    }
  };

  if (events.length === 0) return null;
  return (
    <div className="mt-6">
      <Button variant="outline" aria-expanded={open} disabled={busy} onClick={toggleOpen}>
        캘린더에 등록
      </Button>
      {open && (
        <section aria-label="캘린더 등록" className="glass mt-3 p-4 sm:p-8">
          <h2 className="text-xl font-bold break-keep">
            {selected.length === 0
              ? "등록할 일정을 골라 주세요."
              : CLIENT_ID
                ? `${selected.length}개 일정을 Google 캘린더에 등록할까요?`
                : `${selected.length}개 일정을 캘린더 파일로 내려받을까요?`}
          </h2>
          {!CLIENT_ID && (
            <p className="mt-2 text-sm break-keep text-muted-foreground">
              Google 연결이 설정되지 않아 파일로만 받을 수 있어요. 받은 파일은 Google 캘린더 설정의 가져오기에서 넣으세요.
            </p>
          )}
          <ul className="mt-4 max-h-96 divide-y overflow-y-auto rounded-lg border bg-card">
            {events.map((e) => (
              <li key={e.id}>
                <label className="flex cursor-pointer items-start gap-3 px-4 py-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                    checked={isChecked(e)}
                    disabled={busy}
                    onChange={(ev) => setToggled(new Map(toggled).set(e.id, ev.target.checked))}
                  />
                  <span className="min-w-0 flex-1 break-keep wrap-anywhere">{e.title}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{period(e)}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            {CLIENT_ID && (
              <Button disabled={busy || selected.length === 0} onClick={() => void register(CLIENT_ID)}>
                Google 캘린더에 등록
              </Button>
            )}
            <Button
              variant={CLIENT_ID ? "outline" : "default"}
              disabled={selected.length === 0}
              onClick={() => download(selected)}
            >
              .ics 파일 내려받기
            </Button>
            <Button variant="ghost" disabled={busy} onClick={toggleOpen}>
              닫기
            </Button>
          </div>
          <p role="status" className="mt-3 text-sm break-keep empty:hidden">
            {status}
          </p>
          {error && (
            <p role="alert" className="mt-3 text-sm break-keep text-urgent">
              {error}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
