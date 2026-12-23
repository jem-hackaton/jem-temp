"use client";

import { FileText } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { requestFile } from "@/lib/api";
import type { Portfolio } from "@/lib/types";

const MAX_MB = 10;
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`);
const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");

async function open(file: Portfolio) {
  const url = URL.createObjectURL(await requestFile("/api/spec/portfolio"));
  const link = Object.assign(document.createElement("a"), { href: url, target: "_blank", download: file.filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function PortfolioFile({ file, children }: { file: Portfolio; children?: React.ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-tint p-4">
        <FileText aria-hidden className="size-6 shrink-0 text-brand" />
        <p className="min-w-0 flex-1 basis-48">
          <span className="font-medium wrap-anywhere">{file.filename}</span>{" "}
          <span className="text-sm whitespace-nowrap text-muted-foreground">
            {size(file.size)}, {file.uploaded_at.slice(0, 10)}
          </span>
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => open(file).catch((e) => setError(message(e)))}>
          내려받기
        </Button>
        {children}
      </div>
      {!file.text && (
        <p className="text-sm break-keep text-urgent">
          이 PDF에서 글자를 읽지 못했어요. 파일은 보관했지만 AI 분석에는 쓰이지 않아요. 그림이 아닌 글자로 된 PDF를 올려 주세요.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-urgent">
          {error}
        </p>
      )}
    </div>
  );
}

/** 고르면 바로 올린다. 폼의 저장 버튼과 상관없다 */
export function PortfolioUpload({ file }: { file: Portfolio | null }) {
  const { savePortfolio } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(next: File | null) {
    setError(null);
    if (next && next.size > MAX_MB * 1024 * 1024) return setError(`${MAX_MB}MB까지 올릴 수 있어요.`);
    setBusy(true);
    try {
      await savePortfolio(next);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {file && (
        <PortfolioFile file={file}>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => save(null)}>
            삭제
          </Button>
        </PortfolioFile>
      )}
      <label className="flex flex-col gap-2 text-sm">
        <span className="font-medium">{file ? "다른 PDF로 바꾸기" : "PDF 올리기"}</span>
        <input
          type="file"
          accept="application/pdf,.pdf"
          disabled={busy}
          onChange={(e) => {
            const next = e.target.files?.[0];
            e.target.value = ""; // 같은 파일도 다시 고를 수 있게
            if (next) save(next);
          }}
          className="w-full cursor-pointer rounded-2xl border border-dashed border-input p-4 text-muted-foreground outline-none file:mr-4 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-secondary file:px-4 file:font-semibold file:text-secondary-foreground focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-50"
        />
      </label>
      <p className="text-sm break-keep text-muted-foreground">
        1개, {MAX_MB}MB까지. PDF의 글자는 공고 분석, 자소서, 면접, 취업 시뮬레이션에 쓰려고 AI에 보내요. 이메일과 전화번호는 가리고, 앞부분
        8,000자까지만 써요.
      </p>
      {busy && <p role="status">파일을 처리하는 중이에요.</p>}
      {error && (
        <p role="alert" className="text-sm text-urgent">
          {error}
        </p>
      )}
    </div>
  );
}
