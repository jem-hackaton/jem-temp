import { Link2 } from "lucide-react";
import {
  siBehance,
  siFigma,
  siGithub,
  siGitlab,
  siInstagram,
  siKaggle,
  siMedium,
  siNaver,
  siNotion,
  siStackoverflow,
  siTistory,
  siVelog,
  siVercel,
  siYoutube,
} from "simple-icons";
import { safeUrl } from "@/lib/postings";

const SITES = [
  { host: /(^|\.)github\.(com|io)$/, icon: siGithub },
  { host: /(^|\.)gitlab\.com$/, icon: siGitlab },
  { host: /(^|\.)velog\.io$/, icon: siVelog },
  { host: /(^|\.)tistory\.com$/, icon: siTistory },
  { host: /(^|\.)naver\.com$/, icon: siNaver },
  { host: /(^|\.)notion\.(so|site|com)$/, icon: siNotion },
  { host: /(^|\.)medium\.com$/, icon: siMedium },
  { host: /(^|\.)figma\.com$/, icon: siFigma },
  { host: /(^|\.)behance\.net$/, icon: siBehance },
  { host: /(^|\.)stackoverflow\.com$/, icon: siStackoverflow },
  { host: /(^|\.)kaggle\.com$/, icon: siKaggle },
  { host: /(^|\.)youtube\.com$|^youtu\.be$/, icon: siYoutube },
  { host: /(^|\.)instagram\.com$/, icon: siInstagram },
  { host: /(^|\.)vercel\.app$/, icon: siVercel },
];

/** 주소만 적으면 https://를 붙인다 */
export const withScheme = (url: string) => (/^[a-z][a-z\d+.-]*:/i.test(url) ? url : `https://${url}`);

function siteOf(url: string) {
  try {
    const host = new URL(withScheme(url)).hostname;
    return SITES.find((s) => s.host.test(host))?.icon;
  } catch {
    return undefined;
  }
}

/** 주소를 보고 고른 사이트 아이콘. 모르는 곳은 링크 모양이다 */
export function SiteIcon({ url }: { url: string }) {
  const site = siteOf(url);
  if (!site) return <Link2 aria-hidden className="size-5 shrink-0 text-muted-foreground" />;
  return (
    <svg role="img" aria-label={site.title} viewBox="0 0 24 24" className="size-5 shrink-0 fill-current">
      <path d={site.path} />
    </svg>
  );
}

export function SiteLink({ url }: { url: string }) {
  const href = safeUrl(url);
  const text = url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  return (
    <span className="flex items-center gap-2.5">
      <SiteIcon url={url} />
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="min-w-0 wrap-anywhere underline underline-offset-4 hover:text-brand">
          {text}
        </a>
      ) : (
        <span className="min-w-0 wrap-anywhere">{text}</span>
      )}
    </span>
  );
}
