import type { Metadata } from "next";
import { Hahmlet } from "next/font/google";
import { LoginGate } from "@/components/login-gate";
import { SiteHeader } from "@/components/site-header";
import { AppProvider } from "@/hooks/use-app";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

const hahmlet = Hahmlet({ variable: "--font-hahmlet", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "취뽀챌린저",
  description: "공고를 담으면 무엇을 준비할지 알려 주는 취업 준비 도우미",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${hahmlet.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <AppProvider>
          <SiteHeader />
          <LoginGate>{children}</LoginGate>
        </AppProvider>
      </body>
    </html>
  );
}
