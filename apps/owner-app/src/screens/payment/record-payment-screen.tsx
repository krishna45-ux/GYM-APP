import {
  buildWhatsAppUrl,
  formatDateDisplay,
  formatINR,
  PAYMENT_METHODS,
  previewPaymentAllocation,
  recordPaymentSchema,
  renderMessageTemplate,
  searchMembersElastic,
  type PaymentMethod,
} from "@gymkhata/shared";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  Switch,
  View,
} from "react-native";
import ViewShot from "react-native-view-shot";
import { ReceiptCard, type ReceiptPayload } from "@/components/receipt-card";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { FormField } from "@/components/ui/input";
import { ElasticSearchBar } from "@/components/ui/search-bar";
import { ErrorBanner } from "@/components/ui/state-view";
import { ThemedText } from "@/components/ui/themed-text";
import { logDeepLinkMessage, recordPaymentRpc } from "@/features/api";
import { useGymWorkspace, useInvalidateWorkspace } from "@/features/hooks";
import { radius, spacing, useAppPalette } from "@/theme";

export function RecordPaymentScreen() {
  const palette = useAppPalette();
  const params = useLocalSearchParams<{ memberId?: string }>();
  const { gym, today, membersWithStatus, plans, templates } =
    useGymWorkspace();
  const invalidate = useInvalidateWorkspace();
  const receiptViewRef = useRef<ComponentRef<typeof ViewShot>>(null);

  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    params.memberId ?? ""
  );
  const [memberQuery, setMemberQuery] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(today);
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [createRenewalCycle, setCreateRenewalCycle] = useState(false);
  const [renewalAnchor, setRenewalAnchor] = useState<"continuous" | "fresh">(
    "continuous"
  );
  const [renewalFee, setRenewalFee] = useState("");
  const [renewalDiscount, setRenewalDiscount] = useState("0");
  const [renewalDurationDays, setRenewalDurationDays] = useState("30");
  const [promisedDate, setPromisedDate] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedReceipt, setSavedReceipt] = useState<ReceiptPayload | null>(null);
  const [idempotencyKey] = useState(() =>
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const selectedItem = useMemo(
    () =>
      membersWithStatus.find((m) => m.member.id === selectedMemberId) ?? null,
    [membersWithStatus, selectedMemberId]
  );

  useEffect(() => {
    if (!selectedItem) return;
    const isRed = selectedItem.status.cardStatus === "red";
    const isGreen = selectedItem.status.cardStatus === "green";
    setCreateRenewalCycle(isRed || isGreen);
    setRenewalFee(String(selectedItem.member.default_fee));
    setRenewalDurationDays(String(selectedItem.member.default_duration_days));
    const suggestedAmount =
      isRed
        ? selectedItem.status.pendingFeesTotal
        : selectedItem.status.totalOpenBalance > 0
          ? selectedItem.status.totalOpenBalance
          : selectedItem.member.default_fee;
    setAmount(String(Math.max(0, suggestedAmount)));
  }, [selectedItem]);

  const memberMatches = useMemo(() => {
    const active = membersWithStatus.filter(
      (m) => m.member.lifecycle_status === "active"
    );
    return searchMembersElastic(active, memberQuery).slice(0, 12);
  }, [membersWithStatus, memberQuery]);

  const allocationPreview = useMemo(() => {
    if (!selectedItem) return null;
    const amt = Math.max(0, Number(amount) || 0);
    return previewPaymentAllocation({
      cycles: selectedItem.cycles,
      paymentAmount: amt,
      existingCreditBalance: selectedItem.member.credit_balance,
      applyExistingCredit: true,
      createRenewalCycle,
      renewalAnchor,
      paymentDate,
      renewalFee: Math.max(0, Number(renewalFee) || 0),
      renewalDiscount: Math.max(0, Number(renewalDiscount) || 0),
      renewalDurationDays: Math.max(
        1,
        Math.trunc(Number(renewalDurationDays) || 30)
      ),
    });
  }, [
    selectedItem,
    amount,
    createRenewalCycle,
    renewalAnchor,
    paymentDate,
    renewalFee,
    renewalDiscount,
    renewalDurationDays,
  ]);

  const handleSave = async () => {
    setError(null);
    if (!selectedItem) {
      setError("Select a member first.");
      return;
    }

    const parsed = recordPaymentSchema.safeParse({
      memberId: selectedItem.member.id,
      amount,
      paymentDate,
      method,
      applyCredit: true,
      createRenewalCycle,
      renewalAnchor,
      renewalFee: createRenewalCycle ? Number(renewalFee) : undefined,
      renewalDiscount: createRenewalCycle ? Number(renewalDiscount) : 0,
      renewalDurationDays: createRenewalCycle
        ? Number(renewalDurationDays)
        : 30,
      promisedPaymentDate: promisedDate.trim() || null,
      notes: notes.trim() || null,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid payment details.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await recordPaymentRpc({
        ...parsed.data,
        idempotencyKey,
      });

      if (process.env.EXPO_OS === "ios") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }

      await invalidate();

      const validTill =
        allocationPreview?.newCyclePreview?.expiryDate ??
        selectedItem.status.activeCycle?.expiry_date ??
        selectedItem.status.latestCycle?.expiry_date ??
        null;

      const remainingAfter = allocationPreview
        ? allocationPreview.allocations.reduce(
            (sum, a) => sum + a.remainingBalanceAfter,
            0
          )
        : 0;

      setSavedReceipt({
        gymName: gym?.name ?? "GymKhata",
        gymPhone: gym?.phone,
        memberName: selectedItem.member.full_name,
        memberCode: selectedItem.member.member_code,
        amountPaid: parsed.data.amount,
        paymentDate: parsed.data.paymentDate,
        method: parsed.data.method,
        validTill,
        balanceDue: remainingAfter,
        receiptId: res.payment_id,
        notes: parsed.data.notes ?? null,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not record payment"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareReceiptImage = async () => {
    try {
      const uri = await receiptViewRef.current?.capture?.();
      if (!uri) return;
      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        dialogTitle: "Share Payment Receipt",
      });
    } catch (err) {
      Alert.alert(
        "Share Error",
        err instanceof Error ? err.message : "Could not share receipt image"
      );
    }
  };

  const handleShareReceiptWhatsApp = async () => {
    if (!savedReceipt || !selectedItem || !gym) return;
    const tpl = templates.find((t) => t.event_key === "payment_receipt");
    const body = renderMessageTemplate(
      tpl?.body_template ??
        "Thank you {{member_name}}! Received {{paid_amount}} at {{gym_name}} on {{payment_date}}. Valid till {{expiry_date}}. Balance due: {{due_amount}}.",
      {
        member_name: savedReceipt.memberName,
        member_id: savedReceipt.memberCode,
        gym_name: gym.name,
        paid_amount: formatINR(savedReceipt.amountPaid),
        payment_date: formatDateDisplay(savedReceipt.paymentDate),
        expiry_date: savedReceipt.validTill
          ? formatDateDisplay(savedReceipt.validTill)
          : "-",
        due_amount: formatINR(savedReceipt.balanceDue),
      }
    );
    void logDeepLinkMessage({
      gymId: gym.id,
      memberId: selectedItem.member.id,
      templateId: tpl?.id,
      channel: "whatsapp",
      category: "utility",
      renderedBody: body,
    });
    await Linking.openURL(buildWhatsAppUrl(selectedItem.member.phone, body));
  };

  if (savedReceipt) {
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
        <ViewShot ref={receiptViewRef} options={{ format: "png", quality: 0.95 }}>
          <ReceiptCard data={savedReceipt} />
        </ViewShot>

        <View style={{ gap: spacing.sm }}>
          <AppButton
            title="Share Receipt Image (WhatsApp / Share)"
            onPress={() => void handleShareReceiptImage()}
          />
          <AppButton
            title="Send WhatsApp Receipt Message"
            variant="secondary"
            onPress={() => void handleShareReceiptWhatsApp()}
          />
          <AppButton
            title="Done"
            variant="ghost"
            onPress={() => router.back()}
          />
        </View>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: spacing.lg,
          gap: spacing.lg,
          paddingBottom: spacing.xxl,
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}

        {!selectedItem ? (
          <View style={{ gap: spacing.md }}>
            <ElasticSearchBar
              value={memberQuery}
              onChangeText={setMemberQuery}
              resultCount={memberMatches.length}
              placeholder="Search member by name, phone, or ID..."
            />
            <SurfaceCard padded={false}>
              {memberMatches.map((hit, idx) => {
                const m = hit.item;
                return (
                  <Pressable
                    key={m.member.id}
                    onPress={() => setSelectedMemberId(m.member.id)}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                      paddingHorizontal: spacing.lg,
                      paddingVertical: spacing.md,
                      backgroundColor: pressed
                        ? palette.surfaceSecondary
                        : palette.surface,
                      borderBottomWidth:
                        idx < memberMatches.length - 1 ? 1 : 0,
                      borderBottomColor: palette.separator,
                    })}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                        <HighlightedText
                          text={m.member.full_name}
                          highlights={hit.highlights.full_name}
                          variant="subhead"
                          style={{ fontWeight: "700" }}
                        />
                        <HighlightedText
                          text={m.member.member_code}
                          highlights={hit.highlights.member_code}
                          variant="caption"
                          muted
                        />
                      </View>
                      <HighlightedText
                        text={m.member.phone}
                        highlights={hit.highlights.phone}
                        variant="caption"
                        muted
                      />
                    </View>
                    <ThemedText
                      variant="caption"
                      style={{
                        fontWeight: "700",
                        color:
                          m.status.cardStatus === "green"
                            ? palette.greenText
                            : m.status.cardStatus === "yellow"
                              ? palette.yellowText
                              : palette.redText,
                      }}
                    >
                      {m.status.cardStatus === "green"
                        ? "PAID"
                        : m.status.cardStatus === "yellow"
                          ? "UDHAAR"
                          : "EXPIRED"}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </SurfaceCard>
          </View>
        ) : (
          <>
            <SurfaceCard
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <View style={{ gap: 2 }}>
                <ThemedText variant="headline">
                  {selectedItem.member.full_name} (
                  {selectedItem.member.member_code})
                </ThemedText>
                <ThemedText variant="caption" muted tabularNums>
                  Status: {selectedItem.status.cardStatus.toUpperCase()} •
                  Credit: {formatINR(selectedItem.member.credit_balance)}
                </ThemedText>
              </View>
              {!params.memberId ? (
                <AppButton
                  title="Change"
                  size="sm"
                  variant="secondary"
                  onPress={() => setSelectedMemberId("")}
                />
              ) : null}
            </SurfaceCard>

            <SurfaceCard style={{ gap: spacing.md }}>
              <FormField
                label="Amount Received (₹)"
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

              <View style={{ gap: spacing.xs }}>
                <ThemedText variant="subhead" style={{ fontWeight: "600" }}>
                  Payment Method
                </ThemedText>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
                  {PAYMENT_METHODS.map((m) => {
                    const selected = method === m.value;
                    return (
                      <Pressable
                        key={m.value}
                        onPress={() => setMethod(m.value)}
                        style={{
                          backgroundColor: selected
                            ? palette.tint
                            : palette.surfaceSecondary,
                          borderRadius: radius.sm,
                          paddingHorizontal: spacing.md,
                          paddingVertical: 8,
                        }}
                      >
                        <ThemedText
                          variant="caption"
                          style={{
                            color: selected ? palette.onTint : palette.text,
                            fontWeight: "600",
                          }}
                        >
                          {m.label}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <View style={{ flex: 1 }}>
                  <ThemedText variant="subhead" style={{ fontWeight: "600" }}>
                    Start / Queue Next Membership Cycle
                  </ThemedText>
                  <ThemedText variant="caption" muted>
                    Enable when renewing an expired cycle or paying in advance.
                  </ThemedText>
                </View>
                <Switch
                  value={createRenewalCycle}
                  onValueChange={setCreateRenewalCycle}
                />
              </View>

              {createRenewalCycle ? (
                <View style={{ gap: spacing.md, paddingTop: spacing.xs }}>
                  <View style={{ gap: spacing.xs }}>
                    <ThemedText variant="caption" muted>
                      Cycle Start Rule
                    </ThemedText>
                    <View style={{ flexDirection: "row", gap: spacing.xs }}>
                      {(
                        [
                          {
                            key: "continuous",
                            label: "Continuous (prev expiry + 1)",
                          },
                          {
                            key: "fresh",
                            label: "Fresh from Payment Date",
                          },
                        ] as const
                      ).map((opt) => (
                        <Pressable
                          key={opt.key}
                          onPress={() => setRenewalAnchor(opt.key)}
                          style={{
                            flex: 1,
                            backgroundColor:
                              renewalAnchor === opt.key
                                ? palette.tint
                                : palette.surfaceSecondary,
                            borderRadius: radius.sm,
                            padding: spacing.sm,
                            alignItems: "center",
                          }}
                        >
                          <ThemedText
                            variant="caption"
                            style={{
                              color:
                                renewalAnchor === opt.key
                                  ? palette.onTint
                                  : palette.text,
                              fontWeight: "600",
                              textAlign: "center",
                            }}
                          >
                            {opt.label}
                          </ThemedText>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  {plans.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: spacing.xs }}
                    >
                      {plans
                        .filter((p) => p.is_active)
                        .map((p) => (
                          <Pressable
                            key={p.id}
                            onPress={() => {
                              setRenewalFee(String(p.fee_amount));
                              setRenewalDurationDays(String(p.duration_days));
                            }}
                            style={{
                              backgroundColor: palette.surfaceSecondary,
                              borderRadius: radius.full,
                              paddingHorizontal: spacing.md,
                              paddingVertical: 6,
                            }}
                          >
                            <ThemedText variant="caption">
                              {p.name} ({formatINR(p.fee_amount)})
                            </ThemedText>
                          </Pressable>
                        ))}
                    </ScrollView>
                  ) : null}

                  <View style={{ flexDirection: "row", gap: spacing.md }}>
                    <View style={{ flex: 1 }}>
                      <FormField
                        label="Cycle Fee (₹)"
                        keyboardType="numeric"
                        value={renewalFee}
                        onChangeText={setRenewalFee}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <FormField
                        label="Discount (₹)"
                        keyboardType="numeric"
                        value={renewalDiscount}
                        onChangeText={setRenewalDiscount}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <FormField
                        label="Days"
                        keyboardType="number-pad"
                        value={renewalDurationDays}
                        onChangeText={setRenewalDurationDays}
                      />
                    </View>
                  </View>
                </View>
              ) : null}

              <FormField
                label="Promised Balance Date (Optional)"
                placeholder="YYYY-MM-DD"
                value={promisedDate}
                onChangeText={setPromisedDate}
              />

              <FormField
                label="Notes (Optional)"
                placeholder="UPI ref, cash note..."
                value={notes}
                onChangeText={setNotes}
              />
            </SurfaceCard>

            {/* Live FIFO Allocation Preview */}
            {allocationPreview ? (
              <SurfaceCard
                style={{
                  backgroundColor: palette.infoBg,
                  gap: spacing.xs,
                }}
              >
                <ThemedText
                  variant="subhead"
                  style={{ color: palette.infoText, fontWeight: "700" }}
                >
                  Live FIFO Allocation Preview
                </ThemedText>
                {allocationPreview.allocations.map((line) => (
                  <ThemedText
                    key={`${line.cycleId}-${line.cycleNumber}`}
                    variant="caption"
                    style={{ color: palette.infoText }}
                    tabularNums
                  >
                    • {line.label}: {formatINR(line.amountApplied)} applied (Bal:{" "}
                    {formatINR(line.remainingBalanceAfter)})
                  </ThemedText>
                ))}
                {allocationPreview.overpaymentCreditAdded > 0 ? (
                  <ThemedText
                    variant="caption"
                    style={{ color: palette.infoText, fontWeight: "700" }}
                    tabularNums
                  >
                    • Overpayment saved as advance credit:{" "}
                    {formatINR(allocationPreview.overpaymentCreditAdded)}
                  </ThemedText>
                ) : null}
              </SurfaceCard>
            ) : null}

            <AppButton
              title="Save Payment Record"
              size="lg"
              loading={submitting}
              onPress={() => void handleSave()}
            />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
