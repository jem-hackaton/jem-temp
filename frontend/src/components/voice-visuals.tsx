"use client";

import { useEffect, useRef, type JSX } from "react";

type Props = { analyser: AnalyserNode | null; active: boolean; className?: string };
type Mode = "orb" | "bars";
const BANDS = 64;
const mix = (value: number, target: number, dt: number, seconds: number) =>
  value + (target - value) * (1 - Math.exp(-dt / seconds));

function useVoiceCanvas(props: Props, mode: Mode) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const input = useRef({ analyser: props.analyser, active: props.active });
  useEffect(() => {
    input.current = { analyser: props.analyser, active: props.active };
  }, [props.analyser, props.active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const levels = new Float32Array(BANDS);
    let data = new Uint8Array(0);
    let width = 0, height = 0, ratio = 0, frame = 0, previous = 0, time = 0;
    let loudness = 0;
    let colors = { brand: "", primary: "", ring: "" };
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = motion.matches;
    const onMotion = () => { reduced = motion.matches; };
    const readColors = () => {
      const css = getComputedStyle(canvas);
      const token = (name: string) => css.getPropertyValue(name).trim();
      colors = { brand: token("--brand"), primary: token("--primary"),
        ring: token("--ring") };
    };
    const resize = () => {
      const box = canvas.getBoundingClientRect();
      width = box.width;
      height = box.height;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const observer = new ResizeObserver(resize);
    const theme = new MutationObserver(readColors);
    observer.observe(canvas);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    motion.addEventListener("change", onMotion);
    readColors();
    resize();

    const draw = (now: number) => {
      const dt = previous ? Math.min((now - previous) / 1000, 0.1) : 1 / 60;
      previous = now;
      time += dt;
      if (ratio !== Math.min(window.devicePixelRatio || 1, 2)) resize();
      const { analyser, active } = input.current;
      if (analyser && active) {
        if (data.length !== analyser.frequencyBinCount) data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);
      }
      let total = 0;
      for (let i = 0; i < BANDS; i++) {
        let target = 0;
        if (active && analyser) {
          const binHz = analyser.context.sampleRate / analyser.fftSize;
          const upper = Math.min(6000, analyser.context.sampleRate / 2);
          const low = Math.max(1, Math.ceil(80 * (upper / 80) ** (i / BANDS) / binHz));
          const high = Math.min(data.length, Math.ceil(80 * (upper / 80) ** ((i + 1) / BANDS) / binHz));
          let sum = 0;
          for (let bin = low; bin < high; bin++) sum += (data[bin] / 255) ** 2;
          target = high > low ? Math.sqrt(sum / (high - low)) : (data[low] ?? 0) / 255;
          // ?? ????? ??? ??? ???.
        } else if (active) {
          // 겹친 파형으로 말의 리듬을 만든다.
          const envelope = (0.5 + 0.5 * Math.sin(time * 3.7 + 0.8 * Math.sin(time * 1.3))) ** 2;
          target = (0.18 + 0.65 * envelope) * (0.72 + 0.28 * Math.sin(time * 7.1 + i * 0.31));
        }
        levels[i] = mix(levels[i], target, dt, target > levels[i] ? 0.025 : 0.16);
        total += levels[i];
      }
      const energy = total / BANDS;
      loudness = mix(loudness, energy, dt, reduced ? 0.25 : energy > loudness ? 0.025 : 0.18);
      if (width > 0 && height > 0) {
        ctx.clearRect(0, 0, width, height);
        if (mode === "orb") {
          const size = Math.min(width, height);
          const cx = width / 2, cy = height / 2;
          // 움직임 줄이기에서는 물결을 빼고, 말하는 중인지 알 수 있게 크기와 밝기만 천천히 바꾼다.
          const breath = reduced ? 0 : Math.sin(time * 0.85);
          const radius = size * (0.255 + 0.012 * breath + (reduced ? 0.12 : 0.025) * loudness);
          // 빛은 가장자리 안에서 완전히 사라진다. "transparent"는 검정이라 밝은 화면에서 회색으로 번진다.
          const halo = ctx.createRadialGradient(cx, cy, size * 0.12, cx, cy, size * 0.48);
          halo.addColorStop(0, colors.ring);
          halo.addColorStop(0.55, colors.primary);
          halo.addColorStop(1, `${colors.primary}00`);
          ctx.globalAlpha = 0.25 + loudness * (reduced ? 0.5 : 0.2);
          ctx.fillStyle = halo;
          ctx.fillRect(0, 0, width, height);
          let treble = 0;
          for (let i = 40; i < BANDS; i++) treble += levels[i] / 24;
          for (let layer = 0; layer < 4; layer++) {
            let band = 0;
            const start = layer * 16;
            for (let i = start; i < start + 16; i++) band += levels[i] / 16;
            const drive = Math.min(1, Math.max(band, loudness * 0.7));
            const amplitude = reduced ? 0 : size * 0.078 * (0.005 + 0.995 * drive);
            const phase = time * (0.8 + layer * 0.27) * (layer % 2 ? -1 : 1) + layer * 1.7;
            ctx.beginPath();
            // 정수 주파수로 이음새를 맞춘다.
            for (let point = 0; point < 160; point++) {
              const angle = point / 160 * Math.PI * 2;
              const wave = 0.55 * Math.sin((2 + layer) * angle + phase) +
                0.3 * Math.sin((5 + layer * 2) * angle - phase * 1.3) +
                0.15 * Math.sin((8 + layer) * angle + phase * 0.7);
              const fine = reduced ? 0 : size * 0.012 * treble * Math.sin((12 + layer * 3) * angle - phase);
              const offset = reduced ? 0 : layer * size * 0.012 * loudness;
              const r = radius + offset + amplitude * wave + fine;
              const x = cx + Math.cos(angle) * r, y = cy + Math.sin(angle) * r;
              if (point === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.closePath();
            if (layer < 2) {
              const fill = ctx.createLinearGradient(cx, cy - radius, cx, cy + radius);
              fill.addColorStop(0, colors.ring);
              fill.addColorStop(1, colors.primary);
              ctx.fillStyle = fill;
              ctx.globalAlpha = layer === 0 ? 0.7 : 0.22;
              ctx.fill();
            }
            ctx.strokeStyle = layer % 2 ? colors.brand : colors.ring;
            ctx.lineWidth = Math.max(1, size / 240);
            ctx.globalAlpha = 0.22 + loudness * 0.75;
            ctx.stroke();
          }
        } else {
          const count = Math.max(1, Math.floor((width + 4) / 9));
          const spacing = width / count;
          const thickness = Math.min(5, spacing * 0.56, height * 0.16);
          const gradient = ctx.createLinearGradient(0, 0, width, 0);
          gradient.addColorStop(0, colors.primary);
          gradient.addColorStop(0.5, colors.brand);
          gradient.addColorStop(1, colors.primary);
          ctx.strokeStyle = gradient;
          ctx.lineWidth = thickness;
          ctx.lineCap = "round";
          ctx.globalAlpha = 0.8 + loudness * 0.2;
          for (let i = 0; i < count; i++) {
            const distance = count === 1 ? 0 : Math.abs((i - (count - 1) / 2) / ((count - 1) / 2));
            const spectral = levels[Math.round(distance * (BANDS - 1))];
            // 막대는 마이크가 듣고 있다는 표시라 움직임 줄이기에서도 그대로 움직인다.
            const level = 0.97 * spectral ** 1.65;
            const length = Math.max(0, (height * 0.96 - thickness) * level);
            const x = spacing * (i + 0.5);
            ctx.beginPath();
            ctx.moveTo(x, (height - length) / 2);
            // 아주 짧은 선도 둥근 점으로 보인다.
            ctx.lineTo(x, (height + length) / 2 + 0.01);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      theme.disconnect();
      motion.removeEventListener("change", onMotion);
    };
  }, [mode]);
  return canvasRef;
}

export function VoiceOrb(props: Props): JSX.Element {
  const ref = useVoiceCanvas(props, "orb");
  return <canvas ref={ref} aria-hidden className={props.className} style={{ display: "block" }} />;
}

export function VoiceBars(props: Props): JSX.Element {
  const ref = useVoiceCanvas(props, "bars");
  return <canvas ref={ref} aria-hidden className={props.className} style={{ display: "block" }} />;
}
