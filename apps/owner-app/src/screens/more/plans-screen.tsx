import { formatINR, membershipPlanSchema } from "@gymkhata/shared";
import { useState } from "react";
import { ScrollView, Switch, View } from "react-native";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { FormField } from "@/components/ui/input";
import { ErrorBanner } from "@/components/ui/state-view";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import { upsertMembershipPlan } from "@/features/api";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace, useInvalidateWorkspace } from "@/features/hooks";
import { spacing, useAppPalette } from "@/theme";

export function PlansScreen() {
  const palette = useAppPalette();
  const { gymContext } = useAuth();
  const { gym, plans } = useGymWorkspace();
  const invalidate = useInvalidateWorkspace();

  const [name, setName] = useState("");
  const [durationDays, setDurationDays] = useState("30");
  const [feeAmount, setFeeAmount] = useState("1000");
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canWrite = gymContext?.subscription?.can_write ?? true;

  const handleAdd = async () => {
    if (!gym) return;
    setError(null);
    const parsed = membershipPlanSchema.safeParse({
      name,
      durationDays,
      feeAmount,
      isDefault,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check plan fields.");
      return;
    }

    setSaving(true);
    try {
      await upsertMembershipPlan({
        gymId: gym.id,
        ...parsed.data,
      });
      await invalidate();
      setName("");
      setIsDefault(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save plan");
    } finally {
      setSaving(false);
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

      <View style={{ gap: spacing.sm }}>
        {plans.map((p) => (
          <SurfaceCard
            key={p.id}
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <View style={{ gap: 2 }}>
              <ThemedText variant="headline">{p.name}</ThemedText>
              <ThemedText variant="caption" muted tabularNums>
                {p.duration_days} days • {formatINR(p.fee_amount)}
              </ThemedText>
            </View>
            {p.is_default ? <StatusBadge label="Default" tone="green" /> : null}
          </SurfaceCard>
        ))}
      </View>

      {canWrite ? (
        <SurfaceCard style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Add Custom Package / Plan</ThemedText>
          <FormField
            label="Plan Name"
            required
            placeholder="e.g. Summer 90-Day Offer"
            value={name}
            onChangeText={setName}
          />
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <FormField
                label="Duration (Days)"
                required
                keyboardType="number-pad"
                value={durationDays}
                onChangeText={setDurationDays}
              />
            </View>
            <View style={{ flex: 1 }}>
              <FormField
                label="Fee (₹)"
                required
                keyboardType="numeric"
                value={feeAmount}
                onChangeText={setFeeAmount}
              />
            </View>
          </View>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <ThemedText variant="subhead">Set as Default Plan</ThemedText>
            <Switch value={isDefault} onValueChange={setIsDefault} />
          </View>
          <AppButton
            title="Create Plan"
            loading={saving}
            onPress={() => void handleAdd()}
          />
        </SurfaceCard>
      ) : null}
    </ScrollView>
  );
}
