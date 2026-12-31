import {
  DEFAULT_SAAS_PLANS,
  formatDateDisplay,
  formatINR,
  type SubscriptionPlanCode,
} from "@gymkhata/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminInput,
  AdminSectionHeader,
  AdminText,
} from "@/components/ui";
import {
  activateGymSubscription,
  approveGymAccount,
  fetchAdminGymDetail,
  fetchGymSaasPayments,
  fetchSubscriptionPlans,
  toggleGymAccountStatus,
} from "@/features/admin-api";
import {
  formatCapacityText,
  formatExpiryCountdown,
  formatIsoDateOnly,
  formatLocation,
  formatRelativeActivity,
  getAccountBadgeTone,
  getStatusLabel,
  getSubBadgeTone,
} from "@/features/gym-display";
import { useAdminPalette } from "@/theme/palette";

export function GymDetailScreen() {
  const p = useAdminPalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();

  const detailQuery = useQuery({
    queryKey: ["admin-gym-detail", id],
    enabled: Boolean(id),
    queryFn: () => fetchAdminGymDetail(id!),
  });
  const plansQuery = useQuery({
    queryKey: ["admin-plans"],
    queryFn: fetchSubscriptionPlans,
  });
  const paymentsQuery = useQuery({
    queryKey: ["admin-gym-payments", id],
    enabled: Boolean(id),
    queryFn: () => fetchGymSaasPayments(id!),
  });

  const planOptions = useMemo(() => {
    const live = plansQuery.data ?? [];
    if (live.length > 0) {
      return live.map((pl) => ({
        code: pl.code,
        label: pl.name.replace(" (30 Days)", ""),
        price: pl.monthly_price_inr,
      }));
    }
    return DEFAULT_SAAS_PLANS.map((pl) => ({
      code: pl.code,
      label: pl.name.replace(" (30 Days)", ""),
      price: pl.monthlyPriceInr,
    }));
  }, [plansQuery.data]);

  const gym = detailQuery.data ?? null;

  const [trialDays, setTrialDays] = useState("30");
  const [approvalNotes, setApprovalNotes] = useState("");

  const [planCode, setPlanCode] = useState<SubscriptionPlanCode>("basic");
  const [durationDays, setDurationDays] = useState("30");
  const [amountPaid, setAmountPaid] = useState("299");
  const [method, setMethod] = useState<"upi" | "bank_transfer" | "cash" | "other">(
    "upi"
  );
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  if (detailQuery.isLoading && !gym) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: p.bg,
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
        }}
      >
        <ActivityIndicator color={p.accent} />
        <AdminText muted>Loading gym account...</AdminText>
      </View>
    );
  }

  if (detailQuery.error && !gym) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, padding: 16 }}>
        <AdminCard
          style={{
            backgroundColor: p.redBg,
            borderColor: p.redBorder,
            gap: 10,
          }}
        >
          <AdminText variant="headline" style={{ color: p.redText }}>
            Could not load gym
          </AdminText>
          <AdminText variant="subhead" style={{ color: p.redText }}>
            {detailQuery.error.message}
          </AdminText>
          <AdminButton
            title="Retry"
            variant="secondary"
            onPress={() => void detailQuery.refetch()}
          />
        </AdminCard>
      </View>
    );
  }

  if (!gym) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, padding: 16 }}>
        <AdminCard>
          <AdminText muted style={{ textAlign: "center" }}>
            Gym record not found.
          </AdminText>
        </AdminCard>
      </View>
    );
  }

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-gyms"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-gym-detail", id] }),
      queryClient.invalidateQueries({ queryKey: ["admin-overview"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-gym-payments", id] }),
    ]);
  };

  const openExternal = async (url: string, label: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Unavailable", `Could not open ${label} on this device.`);
    }
  };

  const handleCall = (rawPhone: string) => {
    void openExternal(`tel:${rawPhone.replace(/[^\d+]/g, "")}`, "Phone dialer");
  };

  const handleWhatsApp = (rawPhone: string) => {
    const digits = rawPhone.replace(/\D/g, "");
    const waNumber = digits.length === 10 ? `91${digits}` : digits;
    void openExternal(`https://wa.me/${waNumber}`, "WhatsApp");
  };

  const handleEmail = (addr: string) => {
    void openExternal(`mailto:${addr}`, "Email");
  };

  const handleApprove = async () => {
    setBusy(true);
    try {
      const days = Math.max(1, Math.trunc(Number(trialDays) || 30));
      await approveGymAccount(gym.id, days, approvalNotes.trim() || null);
      setApprovalNotes("");
      await refreshAll();
      Alert.alert(
        "Gym Approved",
        `${gym.name} is now active with a ${days}-day free trial.`
      );
    } catch (err) {
      Alert.alert(
        "Approval Failed",
        err instanceof Error ? err.message : "Could not approve gym."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReject = () => {
    Alert.alert(
      "Reject Registration?",
      `Mark ${gym.name} as rejected? You can still approve it later if needed.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reject",
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await toggleGymAccountStatus(gym.id, "rejected");
              await refreshAll();
            } catch (err) {
              Alert.alert(
                "Error",
                err instanceof Error ? err.message : "Could not reject gym."
              );
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleActivate = async () => {
    setBusy(true);
    try {
      await activateGymSubscription({
        gymId: gym.id,
        planCode,
        durationDays: Math.max(1, Math.trunc(Number(durationDays) || 30)),
        amountPaidInr: Math.max(0, Number(amountPaid) || 0),
        method,
        referenceNo: referenceNo.trim() || null,
        notes: notes.trim() || null,
      });
      setReferenceNo("");
      setNotes("");
      await refreshAll();
      const selectedLabel =
        planOptions.find((opt) => opt.code === planCode)?.label ?? planCode;
      Alert.alert("Activated", `${gym.name} updated to ${selectedLabel}.`);
    } catch (err) {
      Alert.alert(
        "Error",
        err instanceof Error ? err.message : "Activation failed"
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSuspend = () => {
    const next = gym.account_status === "active" ? "suspended" : "active";
    if (next === "suspended") {
      Alert.alert(
        "Suspend Gym Account?",
        `${gym.name} will lose write access until restored.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Suspend",
            style: "destructive",
            onPress: async () => {
              setBusy(true);
              try {
                await toggleGymAccountStatus(gym.id, "suspended");
                await refreshAll();
              } catch (err) {
                Alert.alert(
                  "Error",
                  err instanceof Error ? err.message : "Update failed"
                );
              } finally {
                setBusy(false);
              }
            },
          },
        ]
      );
      return;
    }

    void (async () => {
      setBusy(true);
      try {
        await toggleGymAccountStatus(gym.id, "active");
        await refreshAll();
      } catch (err) {
        Alert.alert("Error", err instanceof Error ? err.message : "Update failed");
      } finally {
        setBusy(false);
      }
    })();
  };

  const isPending = gym.account_status === "pending_approval";
  const isRejected = gym.account_status === "rejected";
  const isSuspended = gym.account_status === "suspended";
  const st = gym.effective_subscription_status;

  const contactPhone = gym.owner_phone ?? gym.phone;
  const contactEmail = gym.owner_email ?? gym.email;
  const maxMembers = gym.max_active_members;
  const hasCap = typeof maxMembers === "number" && maxMembers > 0;
  const usageRatio = hasCap ? Math.min(1, gym.active_members / maxMembers) : 0;
  const capBarColor =
    usageRatio >= 0.9 ? p.redSolid : usageRatio >= 0.75 ? p.yellowSolid : p.accent;
  const limits = gym.limits_json;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: p.bg }}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
      refreshControl={
        <RefreshControl
          refreshing={detailQuery.isRefetching || paymentsQuery.isRefetching}
          onRefresh={() => {
            void detailQuery.refetch();
            void paymentsQuery.refetch();
          }}
        />
      }
    >
      {/* Hero Profile Header */}
      <AdminCard variant="hero" style={{ gap: 12 }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <AdminText variant="title" style={{ color: p.heroText }}>
              {gym.name}
            </AdminText>
            <AdminText variant="subhead" style={{ color: p.heroMuted }}>
              {formatLocation(gym.city, gym.state)}
            </AdminText>
          </View>
          <View style={{ alignItems: "flex-end", gap: 5 }}>
            <AdminBadge
              label={getStatusLabel(gym.account_status).toUpperCase()}
              tone={getAccountBadgeTone(gym.account_status)}
            />
            {gym.account_status === "active" ? (
              <AdminBadge
                label={getStatusLabel(st).toUpperCase()}
                tone={getSubBadgeTone(st)}
                dot={false}
              />
            ) : null}
          </View>
        </View>

        {gym.address ? (
          <AdminText variant="caption" style={{ color: p.heroMuted }}>
            {gym.address}
          </AdminText>
        ) : null}

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
            borderTopWidth: 1,
            borderTopColor: "rgba(148, 163, 184, 0.2)",
            paddingTop: 10,
          }}
        >
          {contactPhone ? (
            <>
              <AdminButton
                title="Call"
                size="sm"
                variant="secondary"
                sf="phone.fill"
                md="call"
                style={{ flex: 1 }}
                onPress={() => handleCall(contactPhone)}
              />
              <AdminButton
                title="WhatsApp"
                size="sm"
                variant="success"
                sf="message.fill"
                md="chat"
                style={{ flex: 1 }}
                onPress={() => handleWhatsApp(contactPhone)}
              />
            </>
          ) : null}
          {contactEmail ? (
            <AdminButton
              title="Email"
              size="sm"
              variant="secondary"
              sf="envelope.fill"
              md="email"
              style={{ flex: 1 }}
              onPress={() => handleEmail(contactEmail)}
            />
          ) : null}
        </View>
      </AdminCard>

      {/* Approval Decision Card (Pending or Rejected) */}
      {isPending || isRejected ? (
        <AdminCard
          style={{
            backgroundColor: isPending ? p.yellowBg : p.redBg,
            borderColor: isPending ? p.yellowBorder : p.redBorder,
            gap: 12,
          }}
        >
          <AdminBadge
            label={isPending ? "APPROVAL REQUIRED" : "REGISTRATION REJECTED"}
            tone={isPending ? "amber" : "red"}
          />
          <AdminText
            variant="subhead"
            style={{ color: isPending ? p.yellowText : p.redText }}
          >
            {isPending
              ? "Approving unlocks the gym owner's workspace and starts their free trial automatically."
              : "This gym was previously rejected. You can approve it anytime to activate its trial."}
          </AdminText>
          <AdminInput
            label="Free Trial Days"
            keyboardType="number-pad"
            value={trialDays}
            onChangeText={setTrialDays}
          />
          <AdminInput
            label="Admin Notes (Optional)"
            value={approvalNotes}
            onChangeText={setApprovalNotes}
            placeholder="e.g. Verified owner phone via call"
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <AdminButton
                title="Approve & Start Trial"
                variant="success"
                loading={busy}
                sf="checkmark.circle.fill"
                md="check-circle"
                onPress={() => void handleApprove()}
              />
            </View>
            {isPending ? (
              <AdminButton
                title="Reject"
                variant="destructive"
                disabled={busy}
                onPress={handleReject}
              />
            ) : null}
          </View>
        </AdminCard>
      ) : null}

      {/* Owner & Gym Defaults */}
      <AdminSectionHeader title="Account & Owner Profile" />
      <AdminCard style={{ gap: 8 }}>
        <InfoRow label="Owner Name" value={gym.owner_name ?? "—"} />
        <InfoRow label="Phone" value={contactPhone ?? "—"} />
        <InfoRow label="Email" value={contactEmail ?? "—"} />
        {gym.email && gym.owner_email && gym.email !== gym.owner_email ? (
          <InfoRow label="Gym Desk Email" value={gym.email} />
        ) : null}
        <View
          style={{
            height: 1,
            backgroundColor: p.border,
            marginVertical: 2,
          }}
        />
        <InfoRow label="Onboarded" value={formatIsoDateOnly(gym.created_at)} />
        <InfoRow label="Member ID Prefix" value={gym.member_id_prefix ?? "M"} />
        {typeof gym.default_fee === "number" ? (
          <InfoRow
            label="Default Fee / Cycle"
            value={`${formatINR(gym.default_fee)} / ${gym.default_duration_days ?? 30} days`}
          />
        ) : null}
        {typeof gym.default_admission_fee === "number" &&
        gym.default_admission_fee > 0 ? (
          <InfoRow
            label="Admission Fee"
            value={formatINR(gym.default_admission_fee)}
          />
        ) : null}
        <InfoRow
          label="Locale"
          value={`${gym.timezone ?? "Asia/Kolkata"} • ${gym.currency ?? "INR"}`}
        />
      </AdminCard>

      {/* Usage & Member Stats */}
      <AdminSectionHeader
        title="Usage & Member Stats"
        right={formatRelativeActivity(gym.last_activity_at)}
      />
      <AdminCard style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <MiniStat label="Active" value={String(gym.active_members)} />
          <MiniStat label="Inactive" value={String(gym.inactive_members ?? 0)} />
          <MiniStat label="Left" value={String(gym.left_members ?? 0)} />
          <MiniStat label="Total" value={String(gym.total_members)} />
          <MiniStat
            label="New (30d)"
            value={
              typeof gym.new_members_30d === "number"
                ? `+${gym.new_members_30d}`
                : "—"
            }
          />
          <MiniStat
            label="Payments (30d)"
            value={
              typeof gym.payments_count_30d === "number"
                ? String(gym.payments_count_30d)
                : "—"
            }
          />
        </View>

        <View style={{ gap: 5 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <AdminText variant="caption" muted>
              Plan Member Capacity
            </AdminText>
            <AdminText variant="caption" tabular style={{ fontWeight: "700" }}>
              {formatCapacityText(gym.active_members, maxMembers)}
            </AdminText>
          </View>
          {hasCap ? (
            <View
              style={{
                height: 6,
                borderRadius: 3,
                backgroundColor: p.surfaceAlt,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${Math.round(usageRatio * 100)}%`,
                  height: "100%",
                  borderRadius: 3,
                  backgroundColor: capBarColor,
                }}
              />
            </View>
          ) : null}
        </View>

        {gym.last_member_added_at || gym.last_payment_at ? (
          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: p.border,
              paddingTop: 8,
              gap: 6,
            }}
          >
            <InfoRow
              label="Last Member Added"
              value={formatIsoDateOnly(gym.last_member_added_at)}
            />
            <InfoRow
              label="Last Fee Logged"
              value={formatIsoDateOnly(gym.last_payment_at)}
            />
          </View>
        ) : null}
      </AdminCard>

      {/* Subscription & SaaS Billing Summary */}
      <AdminSectionHeader title="Subscription & Billing" />
      <AdminCard style={{ gap: 8 }}>
        <InfoRow label="Current Plan" value={gym.plan_name ?? "Not Provisioned"} />
        <InfoRow label="Subscription Status" value={getStatusLabel(st)} />
        {gym.starts_at ? (
          <InfoRow label="Started" value={formatDateDisplay(gym.starts_at)} />
        ) : null}
        <InfoRow
          label="Valid Till"
          value={
            gym.ends_at
              ? `${formatDateDisplay(gym.ends_at)} (${formatExpiryCountdown(gym.ends_at)})`
              : "—"
          }
        />
        {gym.grace_ends_at ? (
          <InfoRow
            label="Grace Ends"
            value={formatDateDisplay(gym.grace_ends_at)}
          />
        ) : null}
        <InfoRow
          label="Total SaaS Paid"
          value={`${formatINR(gym.saas_total_paid_inr ?? 0)} (${gym.saas_payment_count ?? 0})`}
        />
        {gym.last_saas_payment_date ? (
          <InfoRow
            label="Last SaaS Payment"
            value={formatDateDisplay(gym.last_saas_payment_date)}
          />
        ) : null}
        {limits ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 6,
              paddingTop: 4,
            }}
          >
            <AdminBadge
              label={
                limits.max_active_members === null
                  ? "Unlimited Members"
                  : `Cap ${limits.max_active_members}`
              }
              tone="blue"
              dot={false}
            />
            <AdminBadge
              label={`WA ${limits.wa_credits_monthly}/mo`}
              tone="neutral"
              dot={false}
            />
            <AdminBadge
              label={`SMS ${limits.sms_credits_monthly}/mo`}
              tone="neutral"
              dot={false}
            />
            {limits.csv_export ? (
              <AdminBadge label="CSV" tone="green" dot={false} />
            ) : null}
            {limits.advanced_reports ? (
              <AdminBadge label="Adv Reports" tone="green" dot={false} />
            ) : null}
            {limits.campaigns ? (
              <AdminBadge label="Campaigns" tone="green" dot={false} />
            ) : null}
          </View>
        ) : null}
        {gym.subscription_notes ? (
          <AdminText variant="caption" muted style={{ paddingTop: 2 }}>
            Note: {gym.subscription_notes}
          </AdminText>
        ) : null}
      </AdminCard>

      {/* Subscription History */}
      {(gym.subscription_history ?? []).length > 0 ? (
        <>
          <AdminSectionHeader title="Subscription History" />
          <AdminCard style={{ gap: 10 }}>
            {(gym.subscription_history ?? []).map((h, idx) => (
              <View
                key={h.id}
                style={{
                  borderTopWidth: idx === 0 ? 0 : 1,
                  borderTopColor: p.border,
                  paddingTop: idx === 0 ? 0 : 10,
                  gap: 3,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <AdminText variant="subhead" style={{ fontWeight: "700" }}>
                    {h.plan_name}
                  </AdminText>
                  <AdminBadge
                    label={getStatusLabel(h.status).toUpperCase()}
                    tone={getSubBadgeTone(h.status)}
                    dot={false}
                  />
                </View>
                <AdminText variant="caption" muted tabular>
                  {formatDateDisplay(h.starts_at)} → {formatDateDisplay(h.ends_at)}
                </AdminText>
                {h.notes ? (
                  <AdminText variant="caption" muted>
                    {h.notes}
                  </AdminText>
                ) : null}
              </View>
            ))}
          </AdminCard>
        </>
      ) : null}

      {/* Activate / Upgrade */}
      <AdminSectionHeader title="Activate or Upgrade Plan" />
      <AdminCard style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {planOptions.map((opt) => (
            <Pressable
              key={opt.code}
              onPress={() => {
                setPlanCode(opt.code);
                setAmountPaid(String(opt.price));
              }}
              style={{
                backgroundColor: planCode === opt.code ? p.accent : p.surfaceAlt,
                borderColor: planCode === opt.code ? p.accent : p.border,
                borderWidth: 1,
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <AdminText
                variant="caption"
                style={{
                  color: planCode === opt.code ? "#FFFFFF" : p.text,
                  fontWeight: "700",
                }}
              >
                {opt.label} ({formatINR(opt.price)})
              </AdminText>
            </Pressable>
          ))}
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <AdminInput
              label="Duration (Days)"
              keyboardType="number-pad"
              value={durationDays}
              onChangeText={setDurationDays}
            />
          </View>
          <View style={{ flex: 1 }}>
            <AdminInput
              label="Offline Fee Paid (₹)"
              keyboardType="numeric"
              value={amountPaid}
              onChangeText={setAmountPaid}
            />
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {(["upi", "bank_transfer", "cash", "other"] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => setMethod(m)}
              style={{
                backgroundColor: method === m ? p.accent : p.surfaceAlt,
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 7,
              }}
            >
              <AdminText
                variant="caption"
                style={{
                  color: method === m ? "#FFFFFF" : p.text,
                  fontWeight: "700",
                }}
              >
                {m.replace("_", " ").toUpperCase()}
              </AdminText>
            </Pressable>
          ))}
        </View>

        <AdminInput
          label="UTR / Reference No (Optional)"
          value={referenceNo}
          onChangeText={setReferenceNo}
        />
        <AdminInput label="Notes" value={notes} onChangeText={setNotes} />

        <AdminButton
          title="Activate Plan & Save Payment"
          loading={busy}
          sf="checkmark.seal.fill"
          md="verified"
          onPress={() => void handleActivate()}
        />
      </AdminCard>

      {/* Account Access Control */}
      {!isPending && !isRejected ? (
        <>
          <AdminSectionHeader title="Account Access Control" />
          <AdminCard style={{ gap: 10 }}>
            <AdminText variant="caption" muted>
              {isSuspended
                ? "This gym is suspended and cannot add members or record fees."
                : "Suspending blocks owner writes immediately while preserving all records."}
            </AdminText>
            <AdminButton
              title={isSuspended ? "Restore Gym Account" : "Suspend Gym Account"}
              variant={isSuspended ? "success" : "destructive"}
              loading={busy}
              onPress={handleToggleSuspend}
            />
          </AdminCard>
        </>
      ) : null}

      {/* SaaS Payment Ledger */}
      <AdminSectionHeader title="SaaS Payment Ledger" />
      <AdminCard style={{ gap: 10 }}>
        {(paymentsQuery.data ?? []).length === 0 ? (
          <AdminText variant="caption" muted>
            No offline SaaS payments recorded yet.
          </AdminText>
        ) : (
          (paymentsQuery.data ?? []).map((sp, idx) => (
            <View
              key={sp.id}
              style={{
                borderTopWidth: idx === 0 ? 0 : 1,
                borderTopColor: p.border,
                paddingTop: idx === 0 ? 0 : 10,
                gap: 2,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <AdminText variant="subhead" tabular style={{ fontWeight: "700" }}>
                  {formatINR(Number(sp.amount_inr))}
                </AdminText>
                <AdminBadge
                  label={sp.method.replace("_", " ").toUpperCase()}
                  tone="blue"
                  dot={false}
                />
              </View>
              <AdminText variant="caption" muted>
                {formatDateDisplay(sp.payment_date)}
                {sp.reference_no ? ` • Ref ${sp.reference_no}` : ""}
              </AdminText>
              {sp.notes ? (
                <AdminText variant="caption" muted>
                  {sp.notes}
                </AdminText>
              ) : null}
            </View>
          ))
        )}
      </AdminCard>
    </ScrollView>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: 12,
      }}
    >
      <AdminText variant="caption" muted style={{ flexShrink: 0 }}>
        {label}
      </AdminText>
      <AdminText
        variant="caption"
        tabular
        style={{ fontWeight: "600", textAlign: "right", flex: 1 }}
      >
        {value}
      </AdminText>
    </View>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  const p = useAdminPalette();
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: "30%",
        backgroundColor: p.surfaceAlt,
        borderRadius: 12,
        paddingVertical: 10,
        paddingHorizontal: 8,
        alignItems: "center",
        gap: 2,
      }}
    >
      <AdminText variant="headline" tabular>
        {value}
      </AdminText>
      <AdminText variant="caption" muted>
        {label}
      </AdminText>
    </View>
  );
}
