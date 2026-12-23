import type { StaticImageData } from "next/image";
import hourglass from "@/art/hourglass.webp";
import hourglassLight from "@/art/hourglass-light.webp";
import papers from "@/art/papers.webp";
import papersLight from "@/art/papers-light.webp";
import cubes from "@/art/cubes.webp";
import cubesLight from "@/art/cubes-light.webp";
import mic from "@/art/mic.webp";
import micLight from "@/art/mic-light.webp";
import rings from "@/art/rings.webp";
import ringsLight from "@/art/rings-light.webp";
import magnifier from "@/art/magnifier.webp";
import magnifierLight from "@/art/magnifier-light.webp";
import idcard from "@/art/idcard.webp";
import idcardLight from "@/art/idcard-light.webp";
import book from "@/art/book.webp";
import bookLight from "@/art/book-light.webp";
import stairs from "@/art/stairs.webp";
import stairsLight from "@/art/stairs-light.webp";
import chairs from "@/art/chairs.webp";
import chairsLight from "@/art/chairs-light.webp";

export const ART = {
  hourglass: { dark: hourglass, light: hourglassLight },
  papers: { dark: papers, light: papersLight },
  cubes: { dark: cubes, light: cubesLight },
  mic: { dark: mic, light: micLight },
  rings: { dark: rings, light: ringsLight },
  magnifier: { dark: magnifier, light: magnifierLight },
  idcard: { dark: idcard, light: idcardLight },
  book: { dark: book, light: bookLight },
  stairs: { dark: stairs, light: stairsLight },
  chairs: { dark: chairs, light: chairsLight },
} satisfies Record<string, { dark: StaticImageData; light: StaticImageData }>;

export type ArtName = keyof typeof ART;
