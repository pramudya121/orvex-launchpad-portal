import { describe, expect, it } from "vitest";
import { csvCell } from "@/lib/csv";

describe("CSV spreadsheet safety", () => {
  it.each(["=1+1", "+SUM(A1:A2)", "-2+3", "@SUM(A1)", "  =1+1", "\t=1+1"]) (
    "neutralizes formula-leading value %j",
    (value) => expect(csvCell(value)).toBe(`"'${value}"`),
  );

  it("keeps ordinary values and escapes quotes", () => {
    expect(csvCell('Token "One"')).toBe('"Token ""One"""');
  });
});