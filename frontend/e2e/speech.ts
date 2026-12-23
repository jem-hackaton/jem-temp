// 가짜 음성 인식: 답변을 끝내면 window.__say에 넣은 말을 인식한 것처럼 돌려준다
export const fakeSpeech = () => {
  class FakeRecognition {
    onresult: ((e: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    start() {}
    stop() {
      const transcript = (window as unknown as { __say: string }).__say;
      this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript } }] });
      setTimeout(() => this.onend?.(), 0);
    }
    abort() {}
  }
  // Chrome에는 접두사 없는 SpeechRecognition도 있어서 둘 다 바꾼다
  Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
};
