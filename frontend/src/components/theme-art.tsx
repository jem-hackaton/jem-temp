import Image, { type ImageProps } from "next/image";
import { ART, type ArtName } from "@/lib/art";
import { cn } from "@/lib/utils";

type Props = Omit<ImageProps, "src" | "alt" | "preload" | "loading"> & {
  art: ArtName;
};

/** 숨긴 그림은 불러오지 않도록 기본 지연 로딩을 유지한다 */
export function ThemeArt({ art, className, ...props }: Props) {
  return (
    <>
      <Image {...props} src={ART[art].light} alt="" data-theme-art className={cn(className, "block dark:hidden")} />
      <Image {...props} src={ART[art].dark} alt="" data-theme-art className={cn(className, "hidden dark:block")} />
    </>
  );
}
