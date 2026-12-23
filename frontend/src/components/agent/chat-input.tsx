"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function ChatInput({
  onSend,
  disabled,
  suggestions = [],
}: {
  onSend: (text: string) => void;
  disabled?: boolean;
  suggestions?: string[]; // 데모용 원클릭 예시 질문
}) {
  const [text, setText] = useState("");
  const submit = (value: string) => {
    const v = value.trim();
    if (!v || disabled) return;
    onSend(v);
    setText("");
  };
  return (
    <div className="space-y-2">
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <Button key={s} variant="secondary" size="sm" disabled={disabled} onClick={() => submit(s)}>
              {s}
            </Button>
          ))}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit(text);
            }
          }}
          placeholder="무엇을 도와드릴까요?"
          className="min-h-11 resize-none"
          disabled={disabled}
        />
        <Button type="submit" disabled={disabled || !text.trim()} className="h-auto">
          보내기
        </Button>
      </form>
    </div>
  );
}
