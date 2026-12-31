import { describe, expect, it } from "vitest";
import { parseMembersImportCsv, toCsvString } from "./csv";

describe("csv import & export", () => {
  it("parses valid and invalid CSV rows with BOM and quoted commas", () => {
    const csv =
      '\uFEFFfull_name,phone,joining_date,monthly_fee,amount_paid,payment_method,due_date,notes\n"Verma, Amit",9876543210,2026-01-01,1200,500,UPI,2026-01-05,"Morning batch, cash balance"\nBad User,123,2026-99-99,-50,0,cash,,';

    const rows = parseMembersImportCsv(csv, {
      fee: 1000,
      durationDays: 30,
      today: "2026-02-01",
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]!.errors).toEqual([]);
    expect(rows[0]!.fullName).toBe("Verma, Amit");
    expect(rows[0]!.paymentMethod).toBe("upi");
    expect(rows[0]!.amountPaid).toBe(500);
    expect(rows[1]!.errors.length).toBeGreaterThanOrEqual(3);
  });

  it("escapes commas and quotes cleanly on CSV export", () => {
    const output = toCsvString(["Name", "Notes"], [['A, B', 'Said "hi"']]);
    expect(output).toBe('Name,Notes\n"A, B","Said ""hi"""');
  });

  it("neutralizes spreadsheet formula injection prefixes on string cells", () => {
    const output = toCsvString(
      ["Name", "Delta", "Notes"],
      [["=CMD|'/C calc'!A0", -50, "+919876543210"]]
    );
    expect(output).toBe("Name,Delta,Notes\n'=CMD|'/C calc'!A0,-50,'+919876543210");
  });
});
