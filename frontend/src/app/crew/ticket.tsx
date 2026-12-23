"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import styles from "./crew.module.css";

export function Ticket({ name, member, code }: { name: string; member: string; code?: string }) {
  return (
    <div className={styles.ticket} aria-label="크루 승차권">
      <div className={styles.ticketMain}>
        <div className="flex items-center justify-between gap-3 text-sm font-semibold">
          <span>취뽀챌린저</span><span className="text-primary">크루 승차권</span>
        </div>
        <p className={styles.ticketName}>{name.trim() || "우리의 다음 역"}</p>
        <div className="mt-6 border-t border-ink/15 pt-4">
          <p className="text-xs text-ink/70">탑승자</p>
          <p className="mt-1 break-all text-xl font-semibold">{member.trim() || "내 이름"}</p>
        </div>
      </div>
      <div className={styles.ticketStub}>
        <span className="text-xs font-medium">초대 코드</span>
        <strong className="mt-2 font-mono text-xl tracking-widest sm:text-2xl">{code || "······"}</strong>
        <div aria-hidden className={styles.barcode} />
        <span className="mt-3 text-xs">함께 준비하는 여정</span>
      </div>
    </div>
  );
}

async function saveTicket(name: string, member: string, code: string) {
  // 한글 글꼴은 글자 묶음별로 나뉘어 있어, 그릴 글자를 알려 줘야 받아 온다
  await document.fonts.load('600 40px "IBM Plex Sans KR"', `취뽀챌린저 크루 승차권 탑승자 함께 준비하는 여정 초대 코드 ${name}${member}${code}`);
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = 1400;
  canvas.height = 680;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#123bb8";
  ctx.fillRect(0, 0, 1400, 680);
  ctx.fillStyle = "#eef3ff";
  ctx.beginPath();
  ctx.roundRect(48, 48, 1304, 584, 36);
  ctx.fill();
  ctx.strokeStyle = "#a4b8df";
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(990, 64);
  ctx.lineTo(990, 616);
  ctx.stroke();
  ctx.setLineDash([]);
  const text = (value: string, x: number, y: number, width: number, size: number, color = "#0b1224") => {
    ctx.fillStyle = color;
    do { ctx.font = `600 ${size--}px "IBM Plex Sans KR", sans-serif`; }
    while (ctx.measureText(value).width > width && size > 18);
    ctx.fillText(value, x, y);
  };
  text("취뽀챌린저", 100, 135, 800, 32, "#1a4fe0");
  text("크루 승차권", 100, 204, 800, 24, "#55617a");
  text(name, 100, 310, 830, 62);
  text("탑승자", 100, 434, 800, 24, "#55617a");
  text(member, 100, 502, 830, 42);
  text("함께 준비하는 여정", 100, 579, 800, 24, "#55617a");
  text("초대 코드", 1030, 250, 280, 26, "#55617a");
  text(code, 1030, 320, 280, 48, "#1a4fe0");
  ctx.fillStyle = "#123bb8";
  // 장식용 선이며 실제 바코드는 아니에요.
  for (let i = 0; i < 36; i++) ctx.fillRect(1030 + i * 7, 380, i % 3 === 0 ? 4 : 2, 72);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error("png")), "image/png"));
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "취뽀챌린저-크루-승차권.png";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function InviteActions({ name, member, code }: { name: string; member: string; code: string }) {
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  async function copy(link: boolean) {
    const value = link ? `${window.location.origin}/crew?invite=${encodeURIComponent(code)}` : code;
    try {
      await navigator.clipboard.writeText(value);
      setStatus(link ? "초대 링크를 복사했어요." : "코드를 복사했어요.");
    } catch { setStatus(`복사하지 못했어요. 직접 복사해 주세요: ${value}`); }
  }
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="lg" variant="outline" onClick={() => copy(false)}>코드 복사</Button>
        <Button size="lg" variant="outline" onClick={() => copy(true)}>초대 링크 복사</Button>
        <Button size="lg" variant="outline" disabled={saving} onClick={async () => {
          setSaving(true);
          try { await saveTicket(name, member, code); setStatus("승차권을 저장했어요."); }
          catch { setStatus("승차권을 저장하지 못했어요. 다시 시도해 주세요."); }
          finally { setSaving(false); }
        }}>승차권 저장</Button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-center text-sm break-all text-muted-foreground">{status}</p>
    </div>
  );
}
