import {
  editPaymentSchema,
  formatDateDisplay,
  formatINR,
  PAYMENT_METHODS,
  voidPaymentSchema,
  type PaymentMethod,
} from "@gymkhata/shared";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import ViewShot from "react-native-view-shot";
import { ReceiptCard } from "@/components/receipt-card";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { FormField } from "@/components/ui/input";
import { ErrorBanner, LoadingState } from "@/components/ui/state-view";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import {
  editPaymentRpc,
  fetchPaymentAuditLogs,
  voidPaymentRpc,
} from "@/features/api";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace, useInvalidateWorkspace } from "@/features/hooks";
import { radius, spacing, useAppPalette } from "@/theme";

export function PaymentDetailScreen() {
  const palette = useAppPalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { gymContext } = useAuth();
  const { gym, membersWithStatus, payments } = useGymWorkspace();
  const invalidate = useInvalidateWorkspace();
  const receiptRef = useRef<ComponentRef<typeof ViewShot>>(null);

  const payment = useMemo(
    () => payments.find((p) => p.id === id) ?? null,
    [payments, id]
  );

  const memberItem = useMemo(
    () =>
      payment
        ? membersWithStatus.find((m) => m.member.id === payment.member_id) ??
          null
        : null,
    [membersWithStatus, payment]
  );

  const auditQuery = useQuery({
    queryKey: ["payment-audit", id],
    enabled: Boolean(id),
    queryFn: () => fetchPaymentAuditLogs(id!),
  });

  const [editing, setEditing] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!payment) return;
    setAmount(String(payment.amount));
    setPaymentDate(payment.payment_date);
    setMethod(payment.method);
    setNotes(payment.notes ?? "");
  }, [payment]);

  if (!payment || !memberItem) {
    return <LoadingState message="Loading payment record..." />;
  }

  const canWrite = gymContext?.subscription?.can_write ?? true;
  const isVoided = payment.status === "voided";

  const handleSaveEdit = async () => {
    setError(null);
    const parsed = editPaymentSchema.safeParse({
      paymentId: payment.id,
      amount,
      paymentDate,
      method,
      notes: notes.trim() || null,
      reason,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check edit fields.");
      return;
    }

    setBusy(true);
    try {
      await editPaymentRpc({
        ...parsed.data,
        notes: parsed.data.notes ?? null,
      });
      await invalidate();
      await auditQuery.refetch();
      setEditing(false);
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update payment");
    } finally {
      setBusy(false);
    }
  };

  const handleVoid = async () => {
    setError(null);
    const parsed = voidPaymentSchema.safeParse({
      paymentId: payment.id,
      reason,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Void reason is required.");
      return;
    }

    setBusy(true);
    try {
      await voidPaymentRpc(parsed.data);
      await invalidate();
      await auditQuery.refetch();
      setVoiding(false);
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not void payment");
    } finally {
      setBusy(false);
    }
  };

  const handleShareReceipt = async () => {
    try {
      const uri = await receiptRef.current?.capture?.();
      if (!uri) return;
      await Sharing.shareAsync(uri, { mimeType: "image/png" });
    } catch (err) {
      Alert.alert(
        "Share Error",
        err instanceof Error ? err.message : "Unable to share receipt"
      );
    }
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        padding: spacing.lg,
        gap: spacing.lg,
        paddingBottom: spacing.xxl,
      }}
    >
      {error ? <ErrorBanner message={error} /> : null}

      {isVoided ? (
        <SurfaceCard
          style={{
            backgroundColor: palette.redBg,
            borderColor: palette.redBorder,
            gap: spacing.xs,
          }}
        >
          <StatusBadge label="VOIDED ENTRY" tone="red" />
          <ThemedText variant="subhead" style={{ color: palette.redText }}>
            Reason: {payment.void_reason ?? "No reason recorded"}
          </ThemedText>
        </SurfaceCard>
      ) : (
        <ViewShot ref={receiptRef} options={{ format: "png", quality: 0.95 }}>
          <ReceiptCard
            data={{
              gymName: gym?.name ?? "GymKhata",
              gymPhone: gym?.phone,
              memberName: memberItem.member.full_name,
              memberCode: memberItem.member.member_code,
              amountPaid: payment.amount,
              paymentDate: payment.payment_date,
              method: payment.method,
              validTill: memberItem.status.latestCycle?.expiry_date ?? null,
              balanceDue: memberItem.status.totalOpenBalance,
              receiptId: payment.id,
              notes: payment.notes,
            }}
          />
        </ViewShot>
      )}

      {!isVoided ? (
        <View style={{ gap: spacing.sm }}>
          <AppButton
            title="Share Receipt Image"
            onPress={() => void handleShareReceipt()}
          />
          {canWrite ? (
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <AppButton
                title="Edit Entry"
                variant="secondary"
                style={{ flex: 1 }}
                onPress={() => {
                  setEditing((v) => !v);
                  setVoiding(false);
                }}
              />
              <AppButton
                title="Void / Reverse"
                variant="destructive"
                style={{ flex: 1 }}
                onPress={() => {
                  setVoiding((v) => !v);
                  setEditing(false);
                }}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {editing ? (
        <SurfaceCard style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Correct Payment Record</ThemedText>
          <FormField
            label="Corrected Amount (₹)"
            required
            keyboardType="numeric"
            value={amount}
            onChangeText={setAmount}
          />
          <FormField
            label="Payment Date (YYYY-MM-DD)"
            required
            value={paymentDate}
            onChangeText={setPaymentDate}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
            {PAYMENT_METHODS.map((m) => (
              <Pressable
                key={m.value}
                onPress={() => setMethod(m.value)}
                style={{
                  backgroundColor:
                    method === m.value ? palette.tint : palette.surfaceSecondary,
                  borderRadius: radius.sm,
                  paddingHorizontal: spacing.md,
                  paddingVertical: 8,
                }}
              >
                <ThemedText
                  variant="caption"
                  style={{
                    color: method === m.value ? palette.onTint : palette.text,
                    fontWeight: "600",
                  }}
                >
                  {m.label}
                </ThemedText>
              </Pressable>
            ))}
          </View>
          <FormField label="Notes" value={notes} onChangeText={setNotes} />
          <FormField
            label="Audit Reason for Edit"
            required
            placeholder="e.g. Typo in amount entered"
            value={reason}
            onChangeText={setReason}
          />
          <AppButton
            title="Save Correction"
            loading={busy}
            onPress={() => void handleSaveEdit()}
          />
        </SurfaceCard>
      ) : null}

      {voiding ? (
        <SurfaceCard style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Void Payment Entry</ThemedText>
          <ThemedText variant="caption" muted>
            Payment rows are never deleted; voiding marks this entry inactive and recalculates member balances.
          </ThemedText>
          <FormField
            label="Mandatory Void Reason"
            required
            placeholder="e.g. Recorded under wrong member"
            value={reason}
            onChangeText={setReason}
          />
          <AppButton
            title="Confirm Void"
            variant="destructive"
            loading={busy}
            onPress={() => void handleVoid()}
          />
        </SurfaceCard>
      ) : null}

      <AppButton
        title={`Open ${memberItem.member.full_name}'s Profile`}
        variant="secondary"
        onPress={() =>
          router.push({
            pathname: "/member/[id]",
            params: { id: memberItem.member.id },
          })
        }
      />

      <SurfaceCard style={{ gap: spacing.sm }}>
        <ThemedText variant="headline">Audit History</ThemedText>
        {(auditQuery.data ?? []).map((log) => (
          <View
            key={String(log.id)}
            style={{
              borderTopWidth: 1,
              borderTopColor: palette.border,
              paddingTop: spacing.sm,
              gap: 2,
            }}
          >
            <ThemedText variant="subhead" style={{ fontWeight: "700" }}>
              {String(log.action).toUpperCase()}
            </ThemedText>
            <ThemedText variant="caption" muted>
              {formatDateDisplay(String(log.created_at).slice(0, 10))} •{" "}
              {String(log.reason ?? "")}
            </ThemedText>
          </View>
        ))}
      </SurfaceCard>
    </ScrollView>
  );
}
