// Renders the small Markdown subset Omni AI replies use: ### headings, **bold**,
// `code`, "- " bullets and "1. " numbered lists. Builds React elements only
// (never raw HTML), so a reply can't inject markup.

import { parseBlocks } from "../utils/parseBlocks.js";

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`)/g;

function renderInline(text, keyPrefix) {
  return text.split(INLINE).map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }
    return part;
  });
}

// trailing: extra node (the typing caret) placed at the end of the last block
export default function FormattedText({ text, trailing = null }) {
  const blocks = parseBlocks(text);

  return (
    <div className="formatted-text">
      {blocks.map((block, b) => {
        const last = b === blocks.length - 1;
        const tail = last ? trailing : null;

        if (block.type === "h") {
          return (
            <h4 key={b}>
              {renderInline(block.lines[0], b)}
              {tail}
            </h4>
          );
        }

        if (block.type === "ul" || block.type === "ol") {
          const List = block.type;
          return (
            <List key={b}>
              {block.lines.map((line, i) => (
                <li key={i}>
                  {renderInline(line, `${b}-${i}`)}
                  {i === block.lines.length - 1 ? tail : null}
                </li>
              ))}
            </List>
          );
        }

        return (
          <p key={b}>
            {block.lines.map((line, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {renderInline(line, `${b}-${i}`)}
              </span>
            ))}
            {tail}
          </p>
        );
      })}
      {blocks.length === 0 && trailing}
    </div>
  );
}
