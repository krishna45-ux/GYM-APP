import {
  buildWhatsAppUrl,
  calculateInclusiveExpiry,
  formatDateDisplay,
  formatINR,
  normalizePhoneDigits,
  PAYMENT_METHODS,
  registerMemberSchema,
  renderMessageTemplate,
  type GenderOption,
  type PaymentMethod,
} from "@gymkhata/shared";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  Switch,
  View,
} from "react-native";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { FormField } from "@/components/ui/input";
import { ErrorBanner } from "@/components/ui/state-view";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import {
  logDeepLinkMessage,
  registerMemberRpc,
  updateMemberNotesOrPhoto,
} from "@/features/api";
import { useGymWorkspace, useInvalidateWorkspace } from "@/features/hooks";
import { pickAndCompressImage, uploadGymMediaImage } from "@/lib/media";
import { radius, spacing, useAppPalette } from "@/theme";

export function NewMemberScreen() {
  const palette = useAppPalette();
  const { gym, today, membersWithStatus, plans, templates } = useGymWorkspace();
  const invalidate = useInvalidateWorkspace();

  const defaultPlan = plans.find((p) => p.is_default) ?? plans[0] ?? null;

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [joiningDate, setJoiningDate] = useState(today);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(
    defaultPlan?.id ?? null
  );
  const [monthlyFee, setMonthlyFee] = useState(
    String(defaultPlan?.fee_amount ?? gym?.default_fee ?? 1000)
  );
  const [durationDays, setDurationDays] = useState(
    String(defaultPlan?.duration_days ?? gym?.default_duration_days ?? 30)
  );
  const [admissionFee, setAdmissionFee] = useState(
    String(gym?.default_admission_fee ?? 0)
  );
  const [discountAmount, setDiscountAmount] = useState("0");
  const [amountPaid, setAmountPaid] = useState(
    String(defaultPlan?.fee_amount ?? gym?.default_fee ?? 1000)
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [promisedDate, setPromisedDate] = useState("");
  const [gender, setGender] = useState<GenderOption | null>(null);
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(true);
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [notes, setNotes] = useState("");
  const [localPhotoUri, setLocalPhotoUri] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() =>
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const duplicateMatches = useMemo(() => {
    const digits = normalizePhoneDigits(phone).slice(-10);
    if (digits.length < 10) return [];
    return membersWithStatus.filter(
      (m) => normalizePhoneDigits(m.member.phone).slice(-10) === digits
    );
  }, [phone, membersWithStatus]);

  const previewSummary = useMemo(() => {
    const fee = Math.max(0, Number(monthlyFee) || 0);
    const adm = Math.max(0, Number(admissionFee) || 0);
    const disc = Math.max(0, Number(discountAmount) || 0);
    const paid = Math.max(0, Number(amountPaid) || 0);
    const days = Math.max(1, Math.trunc(Number(durationDays) || 30));
    const netTotal = Math.max(0, fee - disc + adm);
    const balance = Math.max(0, netTotal - paid);

    let expiry = "-";
    try {
      expiry = calculateInclusiveExpiry(joiningDate, days);
    } catch {
      expiry = "Invalid date";
    }

    return {
      netTotal,
      balance,
      expiry,
      willBeGreen: balance <= 0,
    };
  }, [monthlyFee, admissionFee, discountAmount, amountPaid, durationDays, joiningDate]);

  const handleSelectPlan = (planId: string) => {
    const plan = plans.find((p) => p.id === planId);
    if (!plan) return;
    setSelectedPlanId(plan.id);
    setMonthlyFee(String(plan.fee_amount));
    setDurationDays(String(plan.duration_days));
    const adm = Math.max(0, Number(admissionFee) || 0);
    const disc = Math.max(0, Number(discountAmount) || 0);
    setAmountPaid(String(Math.max(0, plan.fee_amount - disc + adm)));
  };

  const handlePickPhoto = async () => {
    try {
      const uri = await pickAndCompressImage();
      if (uri) setLocalPhotoUri(uri);
    } catch (err) {
      Alert.alert(
        "Photo Unavailable",
        err instanceof Error ? err.message : "Could not pick photo"
      );
    }
  };

  const handleSubmit = async () => {
    setError(null);
    const parsed = registerMemberSchema.safeParse({
      fullName,
      phone,
      joiningDate,
      monthlyFee,
      durationDays,
      admissionFee,
      discountAmount,
      amountPaid,
      paymentMethod,
      promisedPaymentDate: promisedDate.trim() || null,
      gender,
      dateOfBirth: dateOfBirth.trim() || null,
      whatsappOptIn,
      smsOptIn,
      notes: notes.trim() || null,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check member details.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerMemberRpc({
        ...parsed.data,
        promisedPaymentDate: parsed.data.promisedPaymentDate ?? null,
        gender: parsed.data.gender ?? null,
        dateOfBirth: parsed.data.dateOfBirth ?? null,
        notes: parsed.data.notes ?? null,
        planId: selectedPlanId,
        idempotencyKey,
      });

      if (localPhotoUri && gym) {
        const uploadedPath = await uploadGymMediaImage({
          gymId: gym.id,
          objectPath: `members/${res.member_id}.jpg`,
          localUri: localPhotoUri,
        });
        await updateMemberNotesOrPhoto(res.member_id, {
          photo_url: uploadedPath,
        });
      }

      await invalidate();

      const welcomeTpl = templates.find((t) => t.event_key === "welcome");
      const welcomeBody = renderMessageTemplate(
        welcomeTpl?.body_template ??
          "Welcome to {{gym_name}}, {{member_name}}! ID: {{member_id}}. Valid {{start_date}} to {{expiry_date}}.",
        {
          member_name: parsed.data.fullName,
          member_id: res.member_code,
          gym_name: gym?.name ?? "Our Gym",
          fee_amount: formatINR(previewSummary.netTotal),
          start_date: formatDateDisplay(parsed.data.joiningDate),
          expiry_date: formatDateDisplay(previewSummary.expiry),
        }
      );

      Alert.alert(
        `Member Registered (${res.member_code})`,
        `30-day cycle starts ${formatDateDisplay(parsed.data.joiningDate)} and ends ${formatDateDisplay(previewSummary.expiry)}.`,
        [
          {
            text: "Send Welcome on WhatsApp",
            onPress: () => {
              if (gym) {
                void logDeepLinkMessage({
                  gymId: gym.id,
                  memberId: res.member_id,
                  templateId: welcomeTpl?.id,
                  channel: "whatsapp",
                  category: "utility",
                  renderedBody: welcomeBody,
                });
              }
              void Linking.openURL(
                buildWhatsAppUrl(parsed.data.phone, welcomeBody)
              );
              router.replace({
                pathname: "/member/[id]",
                params: { id: res.member_id },
              });
            },
          },
          {
            text: "View Profile",
            onPress: () =>
              router.replace({
                pathname: "/member/[id]",
                params: { id: res.member_id },
              }),
          },
        ]
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not register member"
      );
    } finally {
      setSubmitting(false);
    }
  };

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

        <SurfaceCard style={{ gap: spacing.md }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <ThemedText variant="headline">Member Details</ThemedText>
            <AppButton
              title={localPhotoUri ? "Change Photo" : "+ Photo"}
              size="sm"
              variant="secondary"
              onPress={() => void handlePickPhoto()}
            />
          </View>

          <FormField
            label="Full Name"
            required
            placeholder="e.g. Amit Verma"
            value={fullName}
            onChangeText={setFullName}
          />
          <FormField
            label="Mobile Number"
            required
            placeholder="9876543210"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />

          {duplicateMatches.length > 0 ? (
            <SurfaceCard
              style={{
                backgroundColor: palette.yellowBg,
                borderColor: palette.yellowBorder,
                padding: spacing.md,
                gap: 2,
              }}
            >
              <ThemedText
                variant="caption"
                style={{ color: palette.yellowText, fontWeight: "700" }}
              >
                Duplicate Phone Warning
              </ThemedText>
              <ThemedText variant="caption" style={{ color: palette.yellowText }}>
                Already used by{" "}
                {duplicateMatches
                  .map((m) => `${m.member.full_name} (${m.member.member_code})`)
                  .join(", ")}
                . You can still continue if sharing a family number.
              </ThemedText>
            </SurfaceCard>
          ) : null}

          <FormField
            label="Joining Date (YYYY-MM-DD)"
            required
            placeholder="2026-01-01"
            value={joiningDate}
            onChangeText={setJoiningDate}
            helper="Backdating allowed when migrating register records."
          />
        </SurfaceCard>

        <SurfaceCard style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Membership Plan & Fees</ThemedText>
          {plans.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing.xs }}
            >
              {plans
                .filter((p) => p.is_active)
                .map((p) => {
                  const selected = selectedPlanId === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => handleSelectPlan(p.id)}
                      style={{
                        backgroundColor: selected
                          ? palette.tint
                          : palette.surfaceSecondary,
                        borderRadius: radius.full,
                        paddingHorizontal: spacing.md,
                        paddingVertical: 7,
                      }}
                    >
                      <ThemedText
                        variant="caption"
                        style={{
                          color: selected ? palette.onTint : palette.text,
                          fontWeight: "600",
                        }}
                      >
                        {p.name} • {formatINR(p.fee_amount)}
                      </ThemedText>
                    </Pressable>
                  );
                })}
            </ScrollView>
          ) : null}

          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <FormField
                label="Cycle Fee (₹)"
                required
                keyboardType="numeric"
                value={monthlyFee}
                onChangeText={setMonthlyFee}
              />
            </View>
            <View style={{ flex: 1 }}>
              <FormField
                label="Duration (Days)"
                required
                keyboardType="number-pad"
                value={durationDays}
                onChangeText={setDurationDays}
              />
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <FormField
                label="Admission Fee (₹)"
                keyboardType="numeric"
                value={admissionFee}
                onChangeText={setAdmissionFee}
              />
            </View>
            <View style={{ flex: 1 }}>
              <FormField
                label="Discount (₹)"
                keyboardType="numeric"
                value={discountAmount}
                onChangeText={setDiscountAmount}
              />
            </View>
          </View>
        </SurfaceCard>

        <SurfaceCard style={{ gap: spacing.md }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <ThemedText variant="headline">Initial Payment</ThemedText>
            <View style={{ flexDirection: "row", gap: spacing.xs }}>
              <AppButton
                title="Full"
                size="sm"
                variant="secondary"
                onPress={() => setAmountPaid(String(previewSummary.netTotal))}
              />
              <AppButton
                title="₹0 Udhaar"
                size="sm"
                variant="secondary"
                onPress={() => setAmountPaid("0")}
              />
            </View>
          </View>

          <FormField
            label="Amount Received Today (₹)"
            keyboardType="numeric"
            value={amountPaid}
            onChangeText={setAmountPaid}
          />

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
            {PAYMENT_METHODS.map((m) => {
              const selected = paymentMethod === m.value;
              return (
                <Pressable
                  key={m.value}
                  onPress={() => setPaymentMethod(m.value)}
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

          {previewSummary.balance > 0 ? (
            <FormField
              label="Promised Payment Due Date (Optional)"
              placeholder="YYYY-MM-DD"
              value={promisedDate}
              onChangeText={setPromisedDate}
              helper={`Udhaar balance: ${formatINR(previewSummary.balance)}`}
            />
          ) : null}

          <View
            style={{
              backgroundColor: previewSummary.willBeGreen
                ? palette.greenBg
                : palette.yellowBg,
              borderColor: previewSummary.willBeGreen
                ? palette.greenBorder
                : palette.yellowBorder,
              borderWidth: 1,
              borderRadius: radius.md,
              padding: spacing.md,
              gap: spacing.xs,
            }}
          >
            <StatusBadge
              label={
                previewSummary.willBeGreen
                  ? "Paid in Full"
                  : `Udhaar • ${formatINR(previewSummary.balance)} Due`
              }
              tone={previewSummary.willBeGreen ? "green" : "yellow"}
            />
            <ThemedText variant="caption" tabularNums>
              Cycle: {joiningDate} → {previewSummary.expiry} • Net Total:{" "}
              {formatINR(previewSummary.netTotal)}
            </ThemedText>
          </View>
        </SurfaceCard>

        <SurfaceCard style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Optional Profile & Consent</ThemedText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
            {(["male", "female", "other"] as const).map((g) => (
              <Pressable
                key={g}
                onPress={() => setGender((prev) => (prev === g ? null : g))}
                style={{
                  backgroundColor:
                    gender === g ? palette.tint : palette.surfaceSecondary,
                  borderRadius: radius.sm,
                  paddingHorizontal: spacing.md,
                  paddingVertical: 6,
                }}
              >
                <ThemedText
                  variant="caption"
                  style={{
                    color: gender === g ? palette.onTint : palette.text,
                    textTransform: "capitalize",
                    fontWeight: "600",
                  }}
                >
                  {g}
                </ThemedText>
              </Pressable>
            ))}
          </View>

          <FormField
            label="Date of Birth (Optional)"
            placeholder="YYYY-MM-DD"
            value={dateOfBirth}
            onChangeText={setDateOfBirth}
          />
          <FormField
            label="Notes (Optional)"
            placeholder="Batch timing, fitness goal, reference..."
            multiline
            value={notes}
            onChangeText={setNotes}
          />

          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <ThemedText variant="subhead">WhatsApp Updates Opt-In</ThemedText>
            <Switch value={whatsappOptIn} onValueChange={setWhatsappOptIn} />
          </View>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <ThemedText variant="subhead">SMS Reminders Opt-In</ThemedText>
            <Switch value={smsOptIn} onValueChange={setSmsOptIn} />
          </View>
        </SurfaceCard>

        <AppButton
          title="Save & Register Member"
          size="lg"
          loading={submitting}
          onPress={() => void handleSubmit()}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
