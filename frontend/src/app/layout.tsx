import type { Metadata } from "next";
import { LoginGate } from "@/components/login-gate";
import { SiteHeader } from "@/components/site-header";
import { AppProvider } from "@/hooks/use-app";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@kfonts/neodgm/index.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "개취뽀",
  description: "공고를 담으면 무엇을 준비할지 알려 주는 취업 준비 도우미",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="relative isolate flex min-h-full flex-col">
        <div aria-hidden className="aurora absolute inset-x-0 top-0 -z-10 h-[56rem]" />
        <AppProvider>
          <SiteHeader />
          <LoginGate>{children}</LoginGate>
        </AppProvider>
      </body>
    </html>
  );
}
