import {
  buildSmsUrl,
  buildWhatsAppUrl,
  extendCycleSchema,
  formatDateDisplay,
  formatINR,
  INACTIVITY_REASONS,
  renderMessageTemplate,
} from "@gymkhata/shared";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { FormField } from "@/components/ui/input";
import { ErrorBanner, LoadingState } from "@/components/ui/state-view";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import {
  anonymizeMemberRpc,
  extendCycleRpc,
  logDeepLinkMessage,
  updateMemberLifecycleRpc,
  updateMemberNotesOrPhoto,
} from "@/features/api";
import { useAuth } from "@/features/auth-context";
import {
  useGymWorkspace,
  useInvalidateWorkspace,
  useMemberHistory,
} from "@/features/hooks";
import {
  getSignedGymMediaUrl,
  pickAndCompressImage,
  uploadGymMediaImage,
} from "@/lib/media";
import { radius, spacing, useAppPalette } from "@/theme";

type ProfileSection = "cycles" | "payments" | "history";

export function MemberProfileScreen() {
  const palette = useAppPalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { gymContext } = useAuth();
  const { gym, today, membersWithStatus, payments, templates } =
    useGymWorkspace();
  const invalidate = useInvalidateWorkspace();
  const historyQuery = useMemberHistory(id);

  const [section, setSection] = useState<ProfileSection>("cycles");
  const [signedPhoto, setSignedPhoto] = useState<string | null>(null);
  const [showExtendBox, setShowExtendBox] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [extendDays, setExtendDays] = useState("7");
  const [extendReason, setExtendReason] = useState("");
  const [showLifecycleBox, setShowLifecycleBox] = useState<
    "inactive" | "left" | "active" | null
  >(null);
  const [selectedReason, setSelectedReason] = useState<string>("");
  const [statusNotes, setStatusNotes] = useState("");
  const [rejoinFee, setRejoinFee] = useState("");
  const [rejoinPaid, setRejoinPaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const item = useMemo(
    () => membersWithStatus.find((m) => m.member.id === id) ?? null,
    [membersWithStatus, id]
  );

  const memberPayments = useMemo(
    () => payments.filter((p) => p.member_id === id),
    [payments, id]
  );

  useEffect(() => {
    if (!item?.member.photo_url) {
      setSignedPhoto(null);
      return;
    }
    void getSignedGymMediaUrl(item.member.photo_url).then(setSignedPhoto);
  }, [item?.member.photo_url]);

  if (!item) {
    return <LoadingState message="Loading member profile..." />;
  }

  const { member, cycles, status } = item;
  const canWrite = gymContext?.subscription?.can_write ?? true;
  const sortedCycles = [...cycles].sort(
    (a, b) => b.cycle_number - a.cycle_number
  );

  const handleSendMessage = async (channel: "whatsapp" | "sms") => {
    if (!gym) return;
    const eventKey =
      member.lifecycle_status !== "active"
        ? "comeback_offer"
        : status.cardStatus === "yellow"
          ? "udhaar_reminder"
          : status.cardStatus === "red"
            ? "expired_renewal"
            : "upcoming_due";
    const tpl =
      templates.find((t) => t.event_key === eventKey) ?? templates[0];
    const body = renderMessageTemplate(
      tpl?.body_template ??
        "Hi {{member_name}}, update from {{gym_name}}. Balance: {{due_amount}}.",
      {
        member_name: member.full_name,
        member_id: member.member_code,
        gym_name: gym.name,
        fee_amount: formatINR(member.default_fee),
        due_amount: formatINR(
          status.cardStatus === "red"
            ? status.pendingFeesTotal
            : status.totalOpenBalance
        ),
        due_date: status.activeCycle?.promised_payment_date
          ? formatDateDisplay(status.activeCycle.promised_payment_date)
          : "-",
        expiry_date: status.latestCycle
          ? formatDateDisplay(status.latestCycle.expiry_date)
          : "-",
        offer: "Special renewal comeback offer",
      }
    );

    if (canWrite) {
      void logDeepLinkMessage({
        gymId: gym.id,
        memberId: member.id,
        templateId: tpl?.id,
        channel,
        category: tpl?.category ?? "utility",
        renderedBody: body,
      });
    }

    const url =
      channel === "whatsapp"
        ? buildWhatsAppUrl(member.phone, body)
        : buildSmsUrl(member.phone, body);
    await Linking.openURL(url);
  };

  const handleExtendCycle = async () => {
    if (!status.latestCycle) return;
    setError(null);
    const parsed = extendCycleSchema.safeParse({
      cycleId: status.latestCycle.id,
      daysAdded: extendDays,
      reason: extendReason,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check extension input.");
      return;
    }

    setBusy(true);
    try {
      await extendCycleRpc(parsed.data);
      await invalidate();
      setShowExtendBox(false);
      setExtendReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not extend cycle");
    } finally {
      setBusy(false);
    }
  };

  const handleLifecycleSubmit = async () => {
    if (!showLifecycleBox) return;
    setError(null);
    setBusy(true);
    try {
      await updateMemberLifecycleRpc({
        memberId: member.id,
        targetStatus: showLifecycleBox,
        eventDate: today,
        reason: selectedReason || null,
        notes: statusNotes.trim() || null,
        rejoinFee:
          showLifecycleBox === "active" && rejoinFee
            ? Number(rejoinFee)
            : null,
        rejoinDurationDays: member.default_duration_days,
        rejoinAmountPaid:
          showLifecycleBox === "active" && rejoinPaid
            ? Number(rejoinPaid)
            : 0,
      });
      await invalidate();
      setShowLifecycleBox(null);
      setSelectedReason("");
      setStatusNotes("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update member status"
      );
    } finally {
      setBusy(false);
    }
  };

  const handleChangePhoto = async () => {
    if (!gym || !canWrite) return;
    try {
      const uri = await pickAndCompressImage();
      if (!uri) return;
      setBusy(true);
      const path = await uploadGymMediaImage({
        gymId: gym.id,
        objectPath: `members/${member.id}.jpg`,
        localUri: uri,
      });
      await updateMemberNotesOrPhoto(member.id, { photo_url: path });
      await invalidate();
    } catch (err) {
      Alert.alert(
        "Photo Error",
        err instanceof Error ? err.message : "Could not upload photo"
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAnonymize = () => {
    Alert.alert(
      "Anonymize Member Data?",
      "This permanently erases name, phone, photo, DOB, and notes for DPDP compliance while preserving historical revenue and payment ledger totals. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Anonymize Permanently",
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await anonymizeMemberRpc({
                memberId: member.id,
                photoUrl: member.photo_url,
              });
              await invalidate();
            } catch (err) {
              setError(
                err instanceof Error ? err.message : "Anonymization failed"
              );
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const bannerTone =
    member.lifecycle_status !== "active"
      ? {
          bg: palette.surfaceSecondary,
          border: palette.border,
          text: palette.text,
          label: member.lifecycle_status.toUpperCase(),
        }
      : status.cardStatus === "green"
        ? {
            bg: palette.greenBg,
            border: palette.greenBorder,
            text: palette.greenText,
            label: "PAID IN FULL",
          }
        : status.cardStatus === "yellow"
          ? {
              bg: palette.yellowBg,
              border: palette.yellowBorder,
              text: palette.yellowText,
              label: status.isOverduePromise
                ? "UDHAAR • PROMISE OVERDUE"
                : "UDHAAR • PAYMENT DUE",
            }
          : {
              bg: palette.redBg,
              border: palette.redBorder,
              text: palette.redText,
              label: "EXPIRED • RENEWAL PENDING",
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

      {/* Header Card */}
      <SurfaceCard style={{ gap: spacing.md }}>
        <View style={{ flexDirection: "row", gap: spacing.md, alignItems: "center" }}>
          <Pressable
            onPress={() => void handleChangePhoto()}
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: palette.surfaceSecondary,
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            {signedPhoto ? (
              <Image
                source={{ uri: signedPhoto }}
                style={{ width: 64, height: 64 }}
              />
            ) : (
              <ThemedText variant="title" style={{ color: palette.tint }}>
                {member.full_name.slice(0, 1).toUpperCase()}
              </ThemedText>
            )}
          </Pressable>

          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText variant="title">{member.full_name}</ThemedText>
            <ThemedText variant="subhead" muted selectable>
              {member.member_code} • {member.phone}
            </ThemedText>
            <ThemedText variant="caption" muted>
              Joined {formatDateDisplay(member.joining_date)} • Default Fee{" "}
              {formatINR(member.default_fee)} / {member.default_duration_days}d
            </ThemedText>
          </View>
        </View>

        <View
          style={{
            backgroundColor: bannerTone.bg,
            borderColor: bannerTone.border,
            borderWidth: 1,
            borderRadius: radius.md,
            padding: spacing.md,
            gap: spacing.xs,
          }}
        >
          <ThemedText
            variant="subhead"
            style={{ color: bannerTone.text, fontWeight: "700" }}
          >
            {bannerTone.label}
          </ThemedText>
          {status.activeCycle ? (
            <ThemedText variant="caption" style={{ color: bannerTone.text }} tabularNums>
              Current Cycle #{status.activeCycle.cycle_number}:{" "}
              {formatDateDisplay(status.activeCycle.start_date)} →{" "}
              {formatDateDisplay(status.activeCycle.expiry_date)} (
              {status.daysRemaining}d left)
            </ThemedText>
          ) : status.latestCycle ? (
            <ThemedText variant="caption" style={{ color: bannerTone.text }} tabularNums>
              Last Cycle #{status.latestCycle.cycle_number} expired{" "}
              {formatDateDisplay(status.latestCycle.expiry_date)} (
              {status.daysExpired}d ago)
            </ThemedText>
          ) : null}
        </View>

        {/* Financial Figures */}
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <ThemedText variant="caption" muted>
              Total Paid
            </ThemedText>
            <ThemedText variant="headline" tabularNums>
              {formatINR(status.totalPaidAllTime)}
            </ThemedText>
          </View>
          <View style={{ flex: 1 }}>
            <ThemedText variant="caption" muted>
              Pending / Due
            </ThemedText>
            <ThemedText
              variant="headline"
              tabularNums
              style={{
                color:
                  status.cardStatus === "red"
                    ? palette.redText
                    : status.totalOpenBalance > 0
                      ? palette.yellowText
                      : palette.greenText,
              }}
            >
              {formatINR(
                status.cardStatus === "red"
                  ? status.pendingFeesTotal
                  : status.totalOpenBalance
              )}
            </ThemedText>
          </View>
          <View style={{ flex: 1 }}>
            <ThemedText variant="caption" muted>
              Advance Credit
            </ThemedText>
            <ThemedText variant="headline" tabularNums style={{ color: palette.tint }}>
              {formatINR(member.credit_balance)}
            </ThemedText>
          </View>
        </View>
      </SurfaceCard>

      {/* Action Buttons */}
      {!member.is_anonymized ? (
        <SurfaceCard style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <AppButton
              title={
                status.cardStatus === "red"
                  ? "Record Renewal"
                  : "Record Payment"
              }
              style={{ flex: 1 }}
              disabled={!canWrite || member.lifecycle_status !== "active"}
              onPress={() =>
                router.push({
                  pathname: "/payment/new",
                  params: { memberId: member.id },
                })
              }
            />
            <AppButton
              title="Extend Days"
              variant="secondary"
              disabled={!canWrite || !status.latestCycle}
              onPress={() => setShowExtendBox((v) => !v)}
            />
          </View>

          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <AppButton
              title="WhatsApp"
              size="sm"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => void handleSendMessage("whatsapp")}
            />
            <AppButton
              title="SMS"
              size="sm"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => void handleSendMessage("sms")}
            />
            <AppButton
              title="Call"
              size="sm"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => void Linking.openURL(`tel:${member.phone}`)}
            />
          </View>

          {canWrite ? (
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs }}>
              {member.lifecycle_status === "active" ? (
                <>
                  <AppButton
                    title="Mark Inactive"
                    size="sm"
                    variant="secondary"
                    style={{ flex: 1 }}
                    onPress={() => {
                      setShowLifecycleBox("inactive");
                      setSelectedReason("");
                    }}
                  />
                  <AppButton
                    title="Mark Left"
                    size="sm"
                    variant="destructive"
                    style={{ flex: 1 }}
                    onPress={() => {
                      setShowLifecycleBox("left");
                      setSelectedReason("");
                    }}
                  />
                </>
              ) : (
                <AppButton
                  title="Reactivate / Rejoin Gym"
                  size="sm"
                  style={{ flex: 1 }}
                  onPress={() => {
                    setShowLifecycleBox("active");
                    setRejoinFee(String(member.default_fee));
                    setRejoinPaid(String(member.default_fee));
                  }}
                />
              )}
            </View>
          ) : null}
        </SurfaceCard>
      ) : null}

      {/* Extend Expiry Sheet Box */}
      {showExtendBox ? (
        <SurfaceCard style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Extend Current Cycle Expiry</ThemedText>
          <FormField
            label="Days to Add"
            required
            keyboardType="number-pad"
            value={extendDays}
            onChangeText={setExtendDays}
          />
          <FormField
            label="Reason"
            required
            placeholder="e.g. Medical leave, festival promo"
            value={extendReason}
            onChangeText={setExtendReason}
          />
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <AppButton
              title="Cancel"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => setShowExtendBox(false)}
            />
            <AppButton
              title="Apply Extension"
              loading={busy}
              style={{ flex: 1 }}
              onPress={() => void handleExtendCycle()}
            />
          </View>
        </SurfaceCard>
      ) : null}

      {/* Lifecycle Update Box */}
      {showLifecycleBox ? (
        <SurfaceCard style={{ gap: spacing.md }}>
          <ThemedText variant="headline">
            {showLifecycleBox === "active"
              ? "Reactivate / Rejoin Member"
              : showLifecycleBox === "inactive"
                ? "Mark Member Inactive"
                : "Mark Member as Left"}
          </ThemedText>

          {showLifecycleBox !== "active" ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
              {INACTIVITY_REASONS.map((r) => (
                <Pressable
                  key={r}
                  onPress={() =>
                    setSelectedReason((prev) => (prev === r ? "" : r))
                  }
                  style={{
                    backgroundColor:
                      selectedReason === r
                        ? palette.tint
                        : palette.surfaceSecondary,
                    borderRadius: radius.full,
                    paddingHorizontal: spacing.md,
                    paddingVertical: 6,
                  }}
                >
                  <ThemedText
                    variant="caption"
                    style={{
                      color:
                        selectedReason === r ? palette.onTint : palette.text,
                      fontWeight: "600",
                    }}
                  >
                    {r}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <FormField
                  label="Rejoin Cycle Fee (₹)"
                  keyboardType="numeric"
                  value={rejoinFee}
                  onChangeText={setRejoinFee}
                />
              </View>
              <View style={{ flex: 1 }}>
                <FormField
                  label="Amount Paid Today (₹)"
                  keyboardType="numeric"
                  value={rejoinPaid}
                  onChangeText={setRejoinPaid}
                />
              </View>
            </View>
          )}

          <FormField
            label="Notes (Optional)"
            value={statusNotes}
            onChangeText={setStatusNotes}
          />
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <AppButton
              title="Cancel"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => setShowLifecycleBox(null)}
            />
            <AppButton
              title="Confirm"
              loading={busy}
              style={{ flex: 1 }}
              onPress={() => void handleLifecycleSubmit()}
            />
          </View>
        </SurfaceCard>
      ) : null}

      {/* Section Switcher */}
      <View
        style={{
          flexDirection: "row",
          backgroundColor: palette.surfaceSecondary,
          borderRadius: radius.md,
          padding: 4,
          gap: 4,
        }}
      >
        {(
          [
            { key: "cycles", label: `Cycles (${sortedCycles.length})` },
            { key: "payments", label: `Payments (${memberPayments.length})` },
            { key: "history", label: "History & Notes" },
          ] as const
        ).map((s) => {
          const active = section === s.key;
          return (
            <Pressable
              key={s.key}
              onPress={() => setSection(s.key)}
              style={{
                flex: 1,
                paddingVertical: spacing.sm,
                borderRadius: radius.sm,
                backgroundColor: active ? palette.surface : "transparent",
                alignItems: "center",
              }}
            >
              <ThemedText
                variant="caption"
                style={{
                  fontWeight: active ? "700" : "500",
                  color: active ? palette.text : palette.textSecondary,
                }}
              >
                {s.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {section === "cycles" ? (
        <View style={{ gap: spacing.sm }}>
          {sortedCycles.map((c) => (
            <SurfaceCard key={c.id} style={{ gap: spacing.xs }}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <ThemedText variant="headline">
                  Cycle #{c.cycle_number} ({c.anchor_type.replace("_", " ")})
                </ThemedText>
                <StatusBadge
                  label={
                    c.balance_due <= 0
                      ? "Paid"
                      : `Due ${formatINR(c.balance_due)}`
                  }
                  tone={c.balance_due <= 0 ? "green" : "yellow"}
                />
              </View>
              <ThemedText variant="subhead" muted tabularNums>
                {formatDateDisplay(c.start_date)} → {formatDateDisplay(c.expiry_date)} ({c.duration_days}d)
              </ThemedText>
              <ThemedText variant="caption" muted tabularNums>
                Net Due: {formatINR(c.net_total_due)} • Paid:{" "}
                {formatINR(c.amount_paid)}
                {c.promised_payment_date
                  ? ` • Promised: ${formatDateDisplay(c.promised_payment_date)}`
                  : ""}
              </ThemedText>
            </SurfaceCard>
          ))}
        </View>
      ) : null}

      {section === "payments" ? (
        <View style={{ gap: spacing.sm }}>
          {memberPayments.length === 0 ? (
            <SurfaceCard>
              <ThemedText variant="subhead" muted>
                No payments recorded for this member yet.
              </ThemedText>
            </SurfaceCard>
          ) : (
            memberPayments.map((p) => (
              <Pressable
                key={p.id}
                onPress={() =>
                  router.push({ pathname: "/payment/[id]", params: { id: p.id } })
                }
              >
                <SurfaceCard style={{ gap: 2 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                    }}
                  >
                    <ThemedText
                      variant="headline"
                      tabularNums
                      style={{
                        textDecorationLine:
                          p.status === "voided" ? "line-through" : "none",
                      }}
                    >
                      {formatINR(p.amount)}
                    </ThemedText>
                    <StatusBadge
                      label={p.status === "voided" ? "Voided" : p.method.toUpperCase()}
                      tone={p.status === "voided" ? "red" : "green"}
                    />
                  </View>
                  <ThemedText variant="caption" muted>
                    {formatDateDisplay(p.payment_date)}
                    {p.notes ? ` • ${p.notes}` : ""}
                  </ThemedText>
                </SurfaceCard>
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      {section === "history" ? (
        <View style={{ gap: spacing.sm }}>
          <SurfaceCard style={{ gap: spacing.xs }}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <ThemedText variant="headline">Member Notes</ThemedText>
              {canWrite && !member.is_anonymized ? (
                <AppButton
                  title={editingNotes ? "Cancel" : "Edit"}
                  size="sm"
                  variant="ghost"
                  onPress={() => {
                    setNotesDraft(member.notes ?? "");
                    setEditingNotes((v) => !v);
                  }}
                />
              ) : null}
            </View>
            {editingNotes ? (
              <View style={{ gap: spacing.sm }}>
                <FormField
                  label="Notes"
                  multiline
                  value={notesDraft}
                  onChangeText={setNotesDraft}
                />
                <AppButton
                  title="Save Notes"
                  size="sm"
                  loading={busy}
                  onPress={async () => {
                    setBusy(true);
                    try {
                      await updateMemberNotesOrPhoto(member.id, {
                        notes: notesDraft.trim() || null,
                      });
                      await invalidate();
                      setEditingNotes(false);
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : "Could not save notes"
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </View>
            ) : (
              <ThemedText variant="subhead" muted selectable>
                {member.notes ?? "No notes saved."}
              </ThemedText>
            )}
          </SurfaceCard>

          {(historyQuery.data?.adjustments ?? []).map((adj) => (
            <SurfaceCard key={adj.id} style={{ gap: 2 }}>
              <ThemedText variant="subhead" style={{ fontWeight: "600" }}>
                Extended +{adj.days_added} days
              </ThemedText>
              <ThemedText variant="caption" muted>
                {formatDateDisplay(adj.old_expiry_date)} →{" "}
                {formatDateDisplay(adj.new_expiry_date)} • {adj.reason}
              </ThemedText>
            </SurfaceCard>
          ))}

          {(historyQuery.data?.statusEvents ?? []).map((ev) => (
            <SurfaceCard key={ev.id} style={{ gap: 2 }}>
              <ThemedText variant="subhead" style={{ fontWeight: "600" }}>
                Status: {ev.from_status ?? "new"} → {ev.to_status}
              </ThemedText>
              <ThemedText variant="caption" muted>
                {formatDateDisplay(ev.event_date)}
                {ev.reason ? ` • ${ev.reason}` : ""}
              </ThemedText>
            </SurfaceCard>
          ))}

          {!member.is_anonymized && canWrite ? (
            <AppButton
              title="Anonymize Member PII (DPDP Erasure)"
              variant="destructive"
              size="sm"
              loading={busy}
              onPress={handleAnonymize}
            />
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}
