"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const VERTEX = "attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }";

// 세로 그라데이션 위에 유리 방울을 뒤에서 앞으로 겹친다. 앞 방울은 뒤 방울의 테두리까지 굴절시킨다
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time, side;

vec3 sky(float y) {
  y = clamp(y, 0., 1.) * mix(1., .7, side);
  vec3 c = mix(vec3(.365, .741, .949), vec3(.604, .847, .976), smoothstep(0., .45, y));
  c = mix(c, vec3(.839, .937, .992), smoothstep(.45, .8, y));
  return mix(c, vec3(1.), smoothstep(.8, 1., y));
}

// xy: 중심, z: 반지름 (히어로 높이가 1)
vec3 bubble(int i, float w) {
  float a = sin(time * .22), b = cos(time * .17), c = sin(time * .13 + 2.);
  if (side > .5) {
    if (i == 0) return vec3(w * .74 + a * .02, .42 + b * .03, .52);
    if (i == 1) return vec3(w * .74 + .52 - b * .03, .74 + a * .03, .44);
    if (i == 2) return vec3(w * .74 - .66, .86 + c * .04, .09);
    return vec3(w * .74 - .5, .3 - c * .05, .035);
  }
  float r = min(.62, w * .52);
  if (i == 0) return vec3(w * .5 + a * .015, .2 + b * .012, r);
  if (i == 1) return vec3(w * .5 - b * .02, .52 + r * .82 + a * .012, r * .92);
  if (i == 2) return vec3(w * .5 - r * 1.32, .62 + c * .03, r * .13);
  return vec3(w * .5 + r * 1.42, .4 - c * .03, r * .2);
}

vec3 shade(vec2 p, float w, float bend) {
  float light = 0.;
  vec3 dark = vec3(0.);
  for (int k = 0; k < 4; k++) {
    int i = 3 - k;
    vec3 b = i == 3 ? bubble(3, w) : i == 2 ? bubble(2, w) : i == 1 ? bubble(1, w) : bubble(0, w);
    vec2 d = p - b.xy;
    float r = length(d) / b.z;
    float px = 1.5 / (size.y * b.z);
    float inside = 1. - smoothstep(1. - px, 1. + px, r);
    vec2 n = d / max(length(d), 1e-4);
    float edge = pow(min(r, 1.), 9.);
    dark += inside * edge * vec3(.3, .14, .05) * smoothstep(1., -.9, n.y); // 위쪽 가장자리는 짙은 하늘색
    light += inside * (pow(min(r, 1.), 22.) * .5 * smoothstep(-.3, 1., n.y) + .05);
    light += inside * smoothstep(1. - px * 3., 1. - px, r) * (.35 + .4 * abs(n.y));
    p -= inside * n * b.z * pow(min(r, 1.), 7.) * bend;
  }
  return mix(sky(p.y) - dark, vec3(1.), min(light, 1.));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size.y;
  float w = size.x / size.y;
  vec3 c = vec3(shade(p, w, .5).r, shade(p, w, .53).g, shade(p, w, .56).b);
  gl_FragColor = vec4(mix(c, vec3(1.), (1. - side) * smoothstep(.78, .99, p.y)), 1.); // 아래 흰 본문과 이어지게
}`;

function start(canvas: HTMLCanvasElement, side: boolean): (() => void) | undefined {
  const gl = canvas.getContext("webgl", { antialias: false, powerPreference: "low-power" });
  if (!gl) return; // 뒤에 깔린 CSS 그라데이션만 보인다
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "p");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1f(gl.getUniformLocation(program, "side"), side ? 1 : 0);
  const size = gl.getUniformLocation(program, "size");
  const time = gl.getUniformLocation(program, "time");

  const draw = (now: number) => {
    gl.uniform1f(time, now / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const resize = new ResizeObserver(() => {
    const scale = Math.min(window.devicePixelRatio, 1.5);
    canvas.width = Math.round(canvas.clientWidth * scale);
    canvas.height = Math.round(canvas.clientHeight * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(size, canvas.width, canvas.height);
    draw(performance.now());
  });
  resize.observe(canvas);

  // 화면에 보일 때만, 1초에 30번까지만 그린다. 계속 느린 기기에서는 멈춘 그림으로 둔다
  let frame = 0;
  let last = 0;
  let slow = 0;
  let still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const loop = (now: number) => {
    if (still) return;
    frame = requestAnimationFrame(loop);
    if (now - last < 32) return;
    slow = Math.max(0, slow + (now - last > 45 ? 1 : -1));
    still = slow > 12;
    last = now;
    draw(now);
  };
  const visible = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry.isIntersecting && !still) frame = requestAnimationFrame(loop);
  });
  visible.observe(canvas);
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    visible.disconnect();
  };
}

/** 페이지 위쪽의 하늘색 배경과 유리 방울. side면 방울을 오른쪽에 둔다 */
export function Hero({ side = false, className, children }: { side?: boolean; className?: string; children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => (canvas.current ? start(canvas.current, side) : undefined), [side]);
  return (
    <div className={cn("sky relative isolate overflow-hidden", side && "sky-side", className)}>
      <canvas ref={canvas} aria-hidden className="absolute inset-0 -z-10 size-full" />
      {children}
    </div>
  );
}
