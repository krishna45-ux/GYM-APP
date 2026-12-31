import {
  buildSmsUrl,
  buildWhatsAppUrl,
  formatDateDisplay,
  formatINR,
  renderMessageTemplate,
  type MemberWithStatus,
  type MessageTemplate,
} from "@gymkhata/shared";
import { useState } from "react";
import { Alert, Linking, Pressable, ScrollView, TextInput, View } from "react-native";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { FormField } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import { logDeepLinkMessage, saveMessageTemplate } from "@/features/api";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace, useInvalidateWorkspace } from "@/features/hooks";
import { radius, spacing, useAppPalette } from "@/theme";

type AudienceKey = "expiring" | "udhaar" | "expired" | "inactive_left";

export function MessagesScreen() {
  const palette = useAppPalette();
  const { gymContext } = useAuth();
  const { gym, membersWithStatus, templates } = useGymWorkspace();
  const invalidate = useInvalidateWorkspace();

  const [audience, setAudience] = useState<AudienceKey>("udhaar");
  const [offerText, setOfferText] = useState("10% off on renewal this week");
  const [editingTpl, setEditingTpl] = useState<MessageTemplate | null>(null);
  const [tplTitle, setTplTitle] = useState("");
  const [tplBody, setTplBody] = useState("");
  const [saving, setSaving] = useState(false);

  const canWrite = gymContext?.subscription?.can_write ?? true;

  const recipients = membersWithStatus.filter(({ member, status }) => {
    if (member.is_anonymized) return false;
    if (audience === "expiring") {
      return member.lifecycle_status === "active" && status.isExpiringSoon;
    }
    if (audience === "udhaar") {
      return (
        member.lifecycle_status === "active" && status.cardStatus === "yellow"
      );
    }
    if (audience === "expired") {
      return (
        member.lifecycle_status === "active" && status.cardStatus === "red"
      );
    }
    return (
      member.lifecycle_status === "inactive" ||
      member.lifecycle_status === "left"
    );
  });

  const activeTemplateKey =
    audience === "expiring"
      ? "upcoming_due"
      : audience === "udhaar"
        ? "udhaar_reminder"
        : audience === "expired"
          ? "expired_renewal"
          : "comeback_offer";

  const activeTemplate =
    templates.find((t) => t.event_key === activeTemplateKey) ?? templates[0];

  const handleSend = async (
    item: MemberWithStatus,
    channel: "whatsapp" | "sms"
  ) => {
    if (!gym) return;
    if (
      audience === "inactive_left" &&
      channel === "whatsapp" &&
      !item.member.whatsapp_opt_in
    ) {
      Alert.alert(
        "Opt-Out Respected",
        `${item.member.full_name} opted out of WhatsApp promotional messages.`
      );
      return;
    }
    const body = renderMessageTemplate(
      activeTemplate?.body_template ??
        "Hi {{member_name}}, update from {{gym_name}}.",
      {
        member_name: item.member.full_name,
        member_id: item.member.member_code,
        gym_name: gym.name,
        fee_amount: formatINR(item.member.default_fee),
        due_amount: formatINR(
          item.status.cardStatus === "red"
            ? item.status.pendingFeesTotal
            : item.status.totalOpenBalance
        ),
        due_date: item.status.activeCycle?.promised_payment_date
          ? formatDateDisplay(item.status.activeCycle.promised_payment_date)
          : "-",
        expiry_date: item.status.latestCycle
          ? formatDateDisplay(item.status.latestCycle.expiry_date)
          : "-",
        offer: offerText,
      }
    );

    if (canWrite) {
      void logDeepLinkMessage({
        gymId: gym.id,
        memberId: item.member.id,
        templateId: activeTemplate?.id,
        channel,
        category: activeTemplate?.category ?? "utility",
        renderedBody: body,
      });
    }

    const url =
      channel === "whatsapp"
        ? buildWhatsAppUrl(item.member.phone, body)
        : buildSmsUrl(item.member.phone, body);
    await Linking.openURL(url);
  };

  const handleSaveTemplate = async () => {
    if (!editingTpl) return;
    setSaving(true);
    try {
      await saveMessageTemplate(editingTpl.id, tplBody, tplTitle);
      await invalidate();
      setEditingTpl(null);
    } catch (err) {
      Alert.alert(
        "Save Error",
        err instanceof Error ? err.message : "Could not save template"
      );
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
          Phase 1: Free 1-Tap WhatsApp & SMS
        </ThemedText>
        <ThemedText variant="caption" style={{ color: palette.infoText }}>
          Sends personalized reminders directly from your phone with zero per-message fees. Automated Cloud API campaigns arrive in Phase 2.
        </ThemedText>
      </SurfaceCard>

      {/* Audience Picker */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
        {(
          [
            { key: "udhaar", label: "Udhaar Due" },
            { key: "expiring", label: "Expiring 5d" },
            { key: "expired", label: "Expired" },
            { key: "inactive_left", label: "Comeback (Inactive/Left)" },
          ] as const
        ).map((a) => (
          <Pressable
            key={a.key}
            onPress={() => setAudience(a.key)}
            style={{
              backgroundColor:
                audience === a.key ? palette.tint : palette.surface,
              borderColor: palette.border,
              borderWidth: 1,
              borderRadius: radius.full,
              paddingHorizontal: spacing.md,
              paddingVertical: 7,
            }}
          >
            <ThemedText
              variant="caption"
              style={{
                color: audience === a.key ? palette.onTint : palette.text,
                fontWeight: "600",
              }}
            >
              {a.label}
            </ThemedText>
          </Pressable>
        ))}
      </View>

      {audience === "inactive_left" ? (
        <FormField
          label="Special Offer Merge Tag ({{offer}})"
          value={offerText}
          onChangeText={setOfferText}
        />
      ) : null}

      {/* Recipients List */}
      <SurfaceCard style={{ gap: spacing.md }}>
        <ThemedText variant="headline">
          Ready to Message ({recipients.length})
        </ThemedText>
        {recipients.length === 0 ? (
          <ThemedText variant="subhead" muted>
            No members match this reminder group today.
          </ThemedText>
        ) : (
          recipients.map((item) => (
            <View
              key={item.member.id}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                borderTopWidth: 1,
                borderTopColor: palette.border,
                paddingTop: spacing.sm,
                gap: spacing.sm,
              }}
            >
              <View style={{ flex: 1 }}>
                <ThemedText variant="subhead" style={{ fontWeight: "600" }}>
                  {item.member.full_name}
                </ThemedText>
                <ThemedText variant="caption" muted>
                  {item.member.phone} •{" "}
                  {item.status.cardStatus === "red"
                    ? formatINR(item.status.pendingFeesTotal)
                    : formatINR(item.status.totalOpenBalance)}
                </ThemedText>
              </View>
              <View style={{ flexDirection: "row", gap: spacing.xs }}>
                <AppButton
                  title="WA"
                  size="sm"
                  onPress={() => void handleSend(item, "whatsapp")}
                />
                <AppButton
                  title="SMS"
                  size="sm"
                  variant="secondary"
                  onPress={() => void handleSend(item, "sms")}
                />
              </View>
            </View>
          ))
        )}
      </SurfaceCard>

      {/* Customizable Templates */}
      <SurfaceCard style={{ gap: spacing.md }}>
        <ThemedText variant="headline">Custom Message Templates</ThemedText>
        <ThemedText variant="caption" muted>
          Supported tags: {"{{member_name}}, {{gym_name}}, {{fee_amount}}, {{due_amount}}, {{due_date}}, {{expiry_date}}, {{offer}}"}
        </ThemedText>

        {editingTpl ? (
          <View style={{ gap: spacing.sm }}>
            <FormField
              label="Template Title"
              value={tplTitle}
              onChangeText={setTplTitle}
            />
            <TextInput
              multiline
              value={tplBody}
              onChangeText={setTplBody}
              style={{
                backgroundColor: palette.surfaceSecondary,
                color: palette.text,
                borderRadius: radius.md,
                padding: spacing.md,
                minHeight: 100,
                textAlignVertical: "top",
              }}
            />
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <AppButton
                title="Cancel"
                variant="secondary"
                style={{ flex: 1 }}
                onPress={() => setEditingTpl(null)}
              />
              <AppButton
                title="Save Template"
                loading={saving}
                style={{ flex: 1 }}
                onPress={() => void handleSaveTemplate()}
              />
            </View>
          </View>
        ) : (
          templates.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => {
                if (!canWrite) return;
                setEditingTpl(t);
                setTplTitle(t.title);
                setTplBody(t.body_template);
              }}
              style={{
                borderTopWidth: 1,
                borderTopColor: palette.border,
                paddingTop: spacing.sm,
                gap: 4,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <ThemedText variant="subhead" style={{ fontWeight: "700" }}>
                  {t.title}
                </ThemedText>
                <StatusBadge
                  label={t.category === "marketing" ? "Marketing" : "Utility"}
                  tone={t.category === "marketing" ? "yellow" : "info"}
                />
              </View>
              <ThemedText variant="caption" muted>
                {t.body_template}
              </ThemedText>
            </Pressable>
          ))
        )}
      </SurfaceCard>
    </ScrollView>
  );
}
