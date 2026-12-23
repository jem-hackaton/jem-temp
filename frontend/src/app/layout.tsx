import type { Metadata } from "next";
import { LoginGate } from "@/components/login-gate";
import { SiteHeader } from "@/components/site-header";
import { AppProvider } from "@/hooks/use-app";
import "@fontsource/ibm-plex-sans-kr/400.css";
import "@fontsource/ibm-plex-sans-kr/500.css";
import "@fontsource/ibm-plex-sans-kr/600.css";
import "@fontsource/ibm-plex-sans-kr/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "취뽀챌린저",
  description: "공고를 담으면 무엇을 준비할지 알려 주는 취업 준비 도우미",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <AppProvider>
          <SiteHeader />
          <LoginGate>{children}</LoginGate>
        </AppProvider>
      </body>
    </html>
  );
}
