import type { Metadata } from "next";
import { LoginGate } from "@/components/login-gate";
import { Motion } from "@/components/motion";
import { SiteHeader } from "@/components/site-header";
import { AppProvider } from "@/hooks/use-app";
import "@fontsource/ibm-plex-sans-kr/400.css";
import "@fontsource/ibm-plex-sans-kr/500.css";
import "@fontsource/ibm-plex-sans-kr/600.css";
import "@fontsource/ibm-plex-sans-kr/700.css";
import "./globals.css";

// 화면을 그리기 전에 <head>에서 실행한다. 고른 적이 없으면 기기 설정을 따른다
const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem("theme")}catch(e){}if(t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.classList.add("dark")})()`;

export const metadata: Metadata = {
  title: "취뽀챌린저",
  description: "공고를 담으면 무엇을 준비할지 알려 주는 취업 준비 도우미",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <AppProvider>
          <Motion>
            <SiteHeader />
            <LoginGate>{children}</LoginGate>
          </Motion>
        </AppProvider>
      </body>
    </html>
  );
}
