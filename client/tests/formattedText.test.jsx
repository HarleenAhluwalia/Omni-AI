import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import FormattedText from "../src/pages/FormattedText.jsx";
import { parseBlocks } from "../src/utils/parseBlocks.js";

describe("FormattedText", () => {
  it("groups headings, bullets, numbered steps and paragraphs", () => {
    const blocks = parseBlocks("### Today\n- **Gym** at 6\n- Read\n\n1. First\n2. Second\nDone.");
    expect(blocks.map((b) => b.type)).toEqual(["h", "ul", "ol", "p"]);
    expect(blocks[1].lines).toEqual(["**Gym** at 6", "Read"]);
  });

  it("renders bold as <strong> and never injects raw HTML", () => {
    const { container } = render(
      <FormattedText text={'Start with **Sprint 3 Report** <img src=x onerror="alert(1)">'} />
    );
    expect(screen.getByText("Sprint 3 Report").tagName).toBe("STRONG");
    expect(container.querySelector("img")).toBeNull();
  });
});
