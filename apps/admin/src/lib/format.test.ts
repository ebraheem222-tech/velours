import { expect, it } from "vitest";
import { toMinor } from "./format";

it("reads prices the way people type them", () => {
  const typed: [string, number | null][] = [
    ["120", 12000],
    ["₪ 120", 12000],
    ["12.5", 1250],
    ["12,5", 1250],
    ["12,50", 1250],
    ["1,200", 120000],
    ["1,200.50", 120050],
    ["12,000", 1200000],
    ["١٢٠", 12000],
    ["١٢٫٥", 1250],
    ["١٢،٥", 1250],
    ["12،5", 1250],
    ["1،200", 120000],
    ["۱۲۰", 12000],
    ["", null],
    ["abc", null],
  ];
  for (const [text, minor] of typed) expect(toMinor(text), text).toBe(minor);
});
