import { describe, expect, it } from "vitest";
import {
  formatPhoneFromAuthEmail,
  isSyntheticPhoneAuthEmail,
  phoneToSyntheticAuthEmail,
} from "./member-id";

describe("phone synthetic auth email helpers", () => {
  it("normalizes 10-digit, +91, 0-prefix, and 0091 IDD numbers consistently", () => {
    expect(phoneToSyntheticAuthEmail("9876543210")).toBe(
      "919876543210@phone.gymkhata.app"
    );
    expect(phoneToSyntheticAuthEmail("+91 98765-43210")).toBe(
      "919876543210@phone.gymkhata.app"
    );
    expect(phoneToSyntheticAuthEmail("09876543210")).toBe(
      "919876543210@phone.gymkhata.app"
    );
    expect(phoneToSyntheticAuthEmail("00919876543210")).toBe(
      "919876543210@phone.gymkhata.app"
    );
    expect(
      isSyntheticPhoneAuthEmail("919876543210@phone.gymkhata.app")
    ).toBe(true);
    expect(isSyntheticPhoneAuthEmail("owner@mygym.in")).toBe(false);
    expect(
      formatPhoneFromAuthEmail("919876543210@phone.gymkhata.app")
    ).toBe("+919876543210");
  });

  it("rejects short or overly long invalid phone numbers", () => {
    expect(() => phoneToSyntheticAuthEmail("12345")).toThrow();
    expect(() => phoneToSyntheticAuthEmail("1234567890123456")).toThrow();
  });
});
