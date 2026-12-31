import { formatINR, type SubscriptionPlan } from "@gymkhata/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  Switch,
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
  fetchSubscriptionPlans,
  upsertSubscriptionPlan,
} from "@/features/admin-api";
import { useAdminPalette } from "@/theme/palette";

export function PlansAdminScreen() {
  const p = useAdminPalette();
  const queryClient = useQueryClient();
  const plansQuery = useQuery({
    queryKey: ["admin-plans"],
    queryFn: fetchSubscriptionPlans,
  });

  const [editing, setEditing] = useState<SubscriptionPlan | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [maxMembers, setMaxMembers] = useState("");
  const [waCredits, setWaCredits] = useState("");
  const [smsCredits, setSmsCredits] = useState("");
  const [csvExport, setCsvExport] = useState(true);
  const [advReports, setAdvReports] = useState(false);
  const [campaigns, setCampaigns] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const openEdit = (plan: SubscriptionPlan) => {
    setEditing(plan);
    setName(plan.name);
    setPrice(String(plan.monthly_price_inr));
    setMaxMembers(
      plan.limits_json.max_active_members === null
        ? ""
        : String(plan.limits_json.max_active_members)
    );
    setWaCredits(String(plan.limits_json.wa_credits_monthly ?? 0));
    setSmsCredits(String(plan.limits_json.sms_credits_monthly ?? 0));
    setCsvExport(Boolean(plan.limits_json.csv_export));
    setAdvReports(Boolean(plan.limits_json.advanced_reports));
    setCampaigns(Boolean(plan.limits_json.campaigns));
    setIsActive(Boolean(plan.is_active));
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await upsertSubscriptionPlan({
        code: editing.code,
        name,
        monthlyPriceInr: Math.max(0, Number(price) || 0),
        maxActiveMembers: maxMembers.trim()
          ? Math.max(1, Math.trunc(Number(maxMembers)))
          : null,
        waCreditsMonthly: Math.max(0, Math.trunc(Number(waCredits) || 0)),
        smsCreditsMonthly: Math.max(0, Math.trunc(Number(smsCredits) || 0)),
        csvExport,
        advancedReports: advReports,
        campaigns,
        isActive,
      });
      await queryClient.invalidateQueries({ queryKey: ["admin-plans"] });
      setEditing(null);
      Alert.alert("Saved", `${name} plan updated.`);
    } catch (err) {
      Alert.alert(
        "Update Failed",
        err instanceof Error ? err.message : "Could not save plan"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: p.bg }}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 36 }}
      refreshControl={
        <RefreshControl
          refreshing={plansQuery.isRefetching}
          onRefresh={() => void plansQuery.refetch()}
        />
      }
    >
      <AdminSectionHeader title="Subscription Plan" right="Single plan" />

      {plansQuery.isLoading && !plansQuery.data ? (
        <ActivityIndicator color={p.accent} style={{ paddingVertical: 24 }} />
      ) : null}

      {plansQuery.error ? (
        <AdminCard style={{ backgroundColor: p.redBg, borderColor: p.redBorder, gap: 8 }}>
          <AdminText variant="subhead" style={{ color: p.redText }}>
            {plansQuery.error.message}
          </AdminText>
          <AdminButton
            title="Retry"
            size="sm"
            variant="secondary"
            onPress={() => void plansQuery.refetch()}
          />
        </AdminCard>
      ) : null}

      {(plansQuery.data ?? []).slice(0, 1).map((plan) => (
        <AdminCard key={plan.id} style={{ gap: 10 }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 8,
            }}
          >
            <View style={{ flex: 1, gap: 4 }}>
              <AdminText variant="headline">{plan.name}</AdminText>
              <AdminBadge
                label={plan.is_active ? "ACTIVE" : "HIDDEN"}
                tone={plan.is_active ? "green" : "neutral"}
              />
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <AdminText variant="kpi" tabular style={{ color: p.accent }}>
                {formatINR(plan.monthly_price_inr)}
              </AdminText>
              <AdminText variant="caption" muted>
                per month
              </AdminText>
            </View>
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <AdminBadge
              label={
                plan.limits_json.max_active_members === null
                  ? "Unlimited Members"
                  : `Up to ${plan.limits_json.max_active_members} active`
              }
              tone="blue"
              dot={false}
            />
            <AdminBadge
              label={`WA ${plan.limits_json.wa_credits_monthly}/mo`}
              tone="neutral"
              dot={false}
            />
            <AdminBadge
              label={`SMS ${plan.limits_json.sms_credits_monthly}/mo`}
              tone="neutral"
              dot={false}
            />
            {plan.limits_json.csv_export ? (
              <AdminBadge label="CSV Export" tone="green" dot={false} />
            ) : null}
            {plan.limits_json.advanced_reports ? (
              <AdminBadge label="Adv Reports" tone="green" dot={false} />
            ) : null}
            {plan.limits_json.campaigns ? (
              <AdminBadge label="Campaigns" tone="green" dot={false} />
            ) : null}
          </View>

          <AdminButton
            title="Edit Plan"
            variant="secondary"
            size="sm"
            sf="slider.horizontal.3"
            md="tune"
            onPress={() => openEdit(plan)}
          />
        </AdminCard>
      ))}

      {!plansQuery.isLoading && !plansQuery.error && (plansQuery.data ?? []).length === 0 ? (
        <AdminCard style={{ gap: 8 }}>
          <AdminText variant="headline">No Plan Configured</AdminText>
          <AdminText variant="subhead" muted>
            Seed the default plan in Supabase to manage pricing and limits here.
          </AdminText>
        </AdminCard>
      ) : null}

      {editing ? (
        <AdminCard style={{ gap: 12, borderColor: p.accent, borderWidth: 1.5 }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <AdminText variant="headline">Edit {editing.name}</AdminText>
            <AdminBadge label={editing.code.toUpperCase()} tone="blue" dot={false} />
          </View>
          <AdminInput label="Display Name" value={name} onChangeText={setName} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <AdminInput
                label="Monthly Price (₹)"
                keyboardType="numeric"
                value={price}
                onChangeText={setPrice}
              />
            </View>
            <View style={{ flex: 1 }}>
              <AdminInput
                label="Max Members (blank=∞)"
                keyboardType="number-pad"
                value={maxMembers}
                onChangeText={setMaxMembers}
              />
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <AdminInput
                label="WA Credits/mo"
                keyboardType="number-pad"
                value={waCredits}
                onChangeText={setWaCredits}
              />
            </View>
            <View style={{ flex: 1 }}>
              <AdminInput
                label="SMS Credits/mo"
                keyboardType="number-pad"
                value={smsCredits}
                onChangeText={setSmsCredits}
              />
            </View>
          </View>
          <ToggleRow label="Plan Active" value={isActive} onValueChange={setIsActive} />
          <ToggleRow label="CSV Export" value={csvExport} onValueChange={setCsvExport} />
          <ToggleRow
            label="Advanced Reports"
            value={advReports}
            onValueChange={setAdvReports}
          />
          <ToggleRow
            label="Campaign Messaging"
            value={campaigns}
            onValueChange={setCampaigns}
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <AdminButton
                title="Cancel"
                variant="secondary"
                onPress={() => setEditing(null)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <AdminButton
                title="Save Plan"
                loading={saving}
                onPress={() => void handleSave()}
              />
            </View>
          </View>
        </AdminCard>
      ) : null}
    </ScrollView>
  );
}

function ToggleRow({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingVertical: 2,
      }}
    >
      <AdminText variant="subhead">{label}</AdminText>
      <Switch value={value} onValueChange={onValueChange} />
    </View>
  );
}
