import { describe, expect, it } from "vitest";
import {
  continueBulletList,
  hasBulletLines,
  parseDescription,
  stripBulletMarkers,
} from "@shared/vault/description-bullets";

describe("parseDescription", () => {
  it("reads -, *, • and – at line start as bullets", () => {
    expect(
      parseDescription("Intro\n- one\n* two\n• three\n– four\r\n  - five")
    ).toEqual([
      { kind: "text", text: "Intro" },
      { kind: "bullet", text: "one" },
      { kind: "bullet", text: "two" },
      { kind: "bullet", text: "three" },
      { kind: "bullet", text: "four" },
      { kind: "bullet", text: "five" },
    ]);
  });

  it("keeps old one-line-per-point descriptions as plain lines", () => {
    expect(parseDescription("Built the API\n\nLed three people")).toEqual([
      { kind: "text", text: "Built the API" },
      { kind: "text", text: "Led three people" },
    ]);
    expect(parseDescription(undefined)).toEqual([]);
  });

  it("does not treat a dash inside a word or a negative number as a bullet", () => {
    expect(parseDescription("-5% churn\nwell-known\n**bold**")).toEqual([
      { kind: "text", text: "-5% churn" },
      { kind: "text", text: "well-known" },
      { kind: "text", text: "**bold**" },
    ]);
  });

  it("drops a bullet with no text", () => {
    expect(parseDescription("- \n- real")).toEqual([
      { kind: "bullet", text: "real" },
    ]);
  });
});

describe("hasBulletLines and stripBulletMarkers", () => {
  it("tell whether there are bullets and remove the markers", () => {
    expect(hasBulletLines("a\nb")).toBe(false);
    expect(hasBulletLines("a\n- b")).toBe(true);
    expect(stripBulletMarkers("a\n- b\n• c")).toBe("a\nb\nc");
  });
});

describe("continueBulletList", () => {
  it("continues the list with the same marker", () => {
    expect(continueBulletList("- one", 5)).toEqual({
      text: "- one\n- ",
      caret: 8,
    });
    expect(continueBulletList("Intro\n• one\nlast", 11)).toEqual({
      text: "Intro\n• one\n• \nlast",
      caret: 14,
    });
  });

  it("ends the list on an empty bullet", () => {
    expect(continueBulletList("- one\n- ", 8)).toEqual({
      text: "- one\n",
      caret: 6,
    });
  });

  it("does nothing on a plain line or when the caret is inside the marker", () => {
    expect(continueBulletList("plain", 5)).toBeNull();
    expect(continueBulletList("- one", 1)).toBeNull();
  });
});
