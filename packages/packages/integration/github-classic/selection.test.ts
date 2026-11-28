import { describe, expect, it } from "bun:test";
import { readSelection, writeSelection } from "./selection";

const chosen = { owner: "org", repo: "participant-ann", ref: "main" };
const pinned = { ...chosen, sha: "0123abc" };
const inner = JSON.stringify(chosen);

/** The three shapes a body has carried the selection in, oldest last. */
const shapes = {
  "the form's field": JSON.stringify({ "github:ref": inner, language: "python" }),
  "a wrapped value": JSON.stringify({ value: { "github:ref": inner } }),
  "a wrapped string": JSON.stringify({ value: inner }),
  "a bare string": JSON.stringify(inner),
};

describe("readSelection", () => {
  for (const [name, body] of Object.entries(shapes)) {
    it(`reads the selection from ${name}`, () => {
      expect(readSelection(body, "org", "fallback")).toEqual(chosen);
    });
  }

  it("reads a bare branch name against the repository it is told", () => {
    const body = JSON.stringify({ "github:ref": "main" });
    expect(readSelection(body, "org", "participant-ann")).toEqual(chosen);
  });

  it("reads the commit when one was pinned", () => {
    const body = JSON.stringify({ "github:ref": JSON.stringify(pinned) });
    expect(readSelection(body, "org", "fallback")?.sha).toBe("0123abc");
  });

  it("finds nothing in a body that carries no ref", () => {
    // A track that takes an upload, or a house bot. Ordinary, not an error.
    expect(readSelection(JSON.stringify({ entry: "x" }), "org", "repo")).toBeUndefined();
    expect(readSelection("not json", "org", "repo")).toBeUndefined();
  });
});

describe("writeSelection", () => {
  for (const [name, body] of Object.entries(shapes)) {
    it(`pins a commit into ${name} and reads it back`, () => {
      const written = writeSelection(body, pinned);
      expect(readSelection(written, "org", "fallback")).toEqual(pinned);
    });
  }

  it("leaves every other answer on the form where it was", () => {
    const written = JSON.parse(writeSelection(shapes["the form's field"], pinned));
    expect(written.language).toBe("python");
    expect(Object.keys(written)).toEqual(["github:ref", "language"]);
  });

  it("keeps the shape it found", () => {
    expect(typeof JSON.parse(writeSelection(shapes["a bare string"], pinned))).toBe("string");
    expect(JSON.parse(writeSelection(shapes["a wrapped string"], pinned))).toEqual({
      value: JSON.stringify(pinned),
    });
  });

  it("returns a body with no ref untouched", () => {
    const body = JSON.stringify({ entry: "x" });
    expect(writeSelection(body, pinned)).toBe(body);
  });
});
