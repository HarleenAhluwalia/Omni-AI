// lines -> [{ type: "h" | "p" | "ul" | "ol", lines: [...] }]
export function parseBlocks(text) {
  const blocks = [];
  let current = null;

  const push = (type, line) => {
    if (!current || current.type !== type || type === "h") {
      current = { type, lines: [] };
      blocks.push(current);
    }
    current.lines.push(line);
  };

  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    let match;

    if (!line.trim()) {
      current = null;
    } else if ((match = line.match(/^#{1,4}\s+(.*)$/))) {
      push("h", match[1]);
    } else if ((match = line.match(/^\s*[-*•]\s+(.*)$/))) {
      push("ul", match[1]);
    } else if ((match = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      push("ol", match[1]);
    } else {
      push("p", line);
    }
  }

  return blocks;
}
