import {
  formatDateDisplay,
  formatINR,
  type PaymentMethod,
} from "@gymkhata/shared";
import { Text, View } from "react-native";
import { radius, serifFont, spacing } from "@/theme";

const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  other: "Other",
};

export interface ReceiptPayload {
  gymName: string;
  gymPhone?: string | null;
  memberName: string;
  memberCode: string;
  amountPaid: number;
  paymentDate: string;
  method: PaymentMethod;
  validTill: string | null;
  balanceDue: number;
  receiptId: string;
  notes?: string | null;
}

/**
 * Paper Fee Voucher / Receipt Slip designed for clean WhatsApp sharing.
 * Always renders in crisp cotton paper light style regardless of dark mode.
 */
export function ReceiptCard({ data }: { data: ReceiptPayload }) {
  const isPaidFull = data.balanceDue <= 0;

  return (
    <View
      collapsable={false}
      style={{
        backgroundColor: "#FDFBF6",
        borderColor: "#C8BCA6",
        borderWidth: 1.25,
        borderRadius: radius.md,
        padding: spacing.lg + 2,
        gap: spacing.md,
        overflow: "hidden",
      }}
    >
      {/* Classic Maroon Margin Line */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 12,
          top: 0,
          bottom: 0,
          width: 1.5,
          backgroundColor: "rgba(139, 30, 36, 0.28)",
        }}
      />

      {/* Double-rule Voucher Header */}
      <View
        style={{
          borderBottomWidth: 2,
          borderBottomColor: "#641B1E",
          paddingBottom: spacing.sm + 2,
          paddingLeft: spacing.sm,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: spacing.md,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            style={{
              fontFamily: serifFont,
              fontSize: 22,
              fontWeight: "700",
              color: "#641B1E",
            }}
          >
            {data.gymName}
          </Text>
          <Text
            style={{
              fontSize: 11,
              fontWeight: "700",
              letterSpacing: 0.8,
              color: "#73685A",
            }}
          >
            FEE RECEIPT VOUCHER{data.gymPhone ? ` • ${data.gymPhone}` : ""}
          </Text>
        </View>

        {/* Rotated Rubber Ink Stamp */}
        <View
          style={{
            borderColor: isPaidFull ? "#165C32" : "#8A4A06",
            borderWidth: 2,
            borderRadius: 4,
            paddingHorizontal: 8,
            paddingVertical: 3,
            transform: [{ rotate: "-7deg" }],
          }}
        >
          <Text
            style={{
              color: isPaidFull ? "#165C32" : "#8A4A06",
              fontSize: 11,
              fontWeight: "900",
              letterSpacing: 1.2,
            }}
          >
            {isPaidFull ? "PAID" : "PARTIAL"}
          </Text>
        </View>
      </View>

      {/* Highlighted Amount Box */}
      <View
        style={{
          backgroundColor: "#F3EDE0",
          borderColor: "#D8CEB8",
          borderWidth: 1,
          borderRadius: radius.sm,
          paddingVertical: spacing.md,
          paddingHorizontal: spacing.md,
          marginLeft: spacing.sm,
          alignItems: "center",
          gap: 2,
        }}
      >
        <Text
          style={{
            fontSize: 10.5,
            fontWeight: "700",
            letterSpacing: 1,
            color: "#544B40",
          }}
        >
          AMOUNT RECEIVED
        </Text>
        <Text
          style={{
            fontFamily: serifFont,
            fontSize: 30,
            fontWeight: "700",
            color: "#165C32",
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatINR(data.amountPaid)}
        </Text>
      </View>

      {/* Ruled Ledger Rows */}
      <View style={{ paddingLeft: spacing.sm }}>
        <VoucherRow label="Member" value={`${data.memberName} (${data.memberCode})`} />
        <VoucherRow label="Date" value={formatDateDisplay(data.paymentDate)} />
        <VoucherRow label="Mode" value={METHOD_LABEL[data.method]} />
        {data.validTill ? (
          <VoucherRow
            label="Valid Till"
            value={formatDateDisplay(data.validTill)}
          />
        ) : null}
        <VoucherRow
          label="Balance Due"
          value={isPaidFull ? "NIL (Cleared)" : formatINR(data.balanceDue)}
          highlight={isPaidFull ? "#165C32" : "#8A4A06"}
        />
        {data.notes ? <VoucherRow label="Note" value={data.notes} /> : null}
      </View>

      {/* Perforated Tear Footer */}
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: "#C8BCA6",
          borderStyle: "dashed",
          paddingTop: spacing.sm,
          paddingLeft: spacing.sm,
          flexDirection: "row",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ fontSize: 10.5, color: "#73685A", fontWeight: "600" }}>
          VOUCHER #{data.receiptId.slice(0, 8).toUpperCase()}
        </Text>
        <Text style={{ fontSize: 10.5, color: "#73685A", fontWeight: "600" }}>
          GymKhata Digital Register
        </Text>
      </View>
    </View>
  );
}

function VoucherRow({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingVertical: 7,
        borderBottomWidth: 1,
        borderBottomColor: "rgba(92, 128, 178, 0.22)",
        gap: spacing.md,
      }}
    >
      <Text style={{ fontSize: 12.5, color: "#544B40", fontWeight: "600" }}>
        {label}
      </Text>
      <Text
        style={{
          fontSize: 13,
          color: highlight ?? "#221D18",
          fontWeight: "700",
          textAlign: "right",
          flexShrink: 1,
          fontVariant: ["tabular-nums"],
        }}
      >
        {value}
      </Text>
    </View>
  );
}
