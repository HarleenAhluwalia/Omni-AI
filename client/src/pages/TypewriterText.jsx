import { useEffect, useRef, useState } from "react";
import FormattedText from "./FormattedText";

const CHARS_PER_TICK = 2;
const TICK_MS = 15;

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

// Writes `text` out a few characters at a time, then calls onDone once.
// Screen readers get the full text right away; the animated copy is hidden from them.
export default function TypewriterText({ text, onDone }) {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? text.length : 0));
  const ref = useRef(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (shown >= text.length) {
      doneRef.current?.();
      return undefined;
    }
    const timer = window.setTimeout(
      () => setShown((count) => Math.min(text.length, count + CHARS_PER_TICK)),
      TICK_MS
    );
    // keep the line being written in view
    const box = ref.current?.closest(".chat-messages");
    if (box) box.scrollTop = box.scrollHeight;
    return () => window.clearTimeout(timer);
  }, [shown, text]);

  // hide a half-typed "**" so bold text never flashes raw asterisks
  let partial = text.slice(0, shown);
  if ((partial.split("**").length - 1) % 2 === 1) {
    partial = partial.slice(0, partial.lastIndexOf("**")) + partial.slice(partial.lastIndexOf("**") + 2);
  }

  return (
    <div>
      <span className="sr-only">{text}</span>
      <div ref={ref} aria-hidden="true">
        <FormattedText
          text={partial}
          trailing={shown < text.length ? <span className="typing-caret" /> : null}
        />
      </div>
    </div>
  );
}
