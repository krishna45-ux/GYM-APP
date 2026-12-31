import {
  calculateMonthlyReport,
  formatCompactINR,
  formatINR,
  formatMonthDisplay,
  getYearMonth,
  shiftYearMonth,
  toCsvString,
} from "@gymkhata/shared";
import { useMemo, useState } from "react";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import { SimpleBarChart } from "@/components/simple-bar-chart";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { ErrorBanner, LoadingState } from "@/components/ui/state-view";
import { ThemedText } from "@/components/ui/themed-text";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace } from "@/features/hooks";
import { shareCsvFile, shareHtmlAsPdf } from "@/lib/export";
import { radius, spacing, useAppPalette } from "@/theme";

function escapeHtml(raw: string | number): string {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function ReportsScreen() {
  const palette = useAppPalette();
  const { gymContext } = useAuth();
  const {
    gym,
    today,
    membersWithStatus,
    payments,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useGymWorkspace();

  const currentMonth = getYearMonth(today);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [exporting, setExporting] = useState(false);

  const report = useMemo(
    () => calculateMonthlyReport(selectedMonth, membersWithStatus, payments),
    [selectedMonth, membersWithStatus, payments]
  );

  const sixMonthSeries = useMemo(() => {
    const months: string[] = [];
    for (let i = -5; i <= 0; i++) {
      months.push(shiftYearMonth(selectedMonth, i));
    }
    return months.map((ym) => {
      const r = calculateMonthlyReport(ym, membersWithStatus, payments);
      const shortLabel = formatMonthDisplay(ym).split(" ")[0] ?? ym;
      return {
        ym,
        label: shortLabel,
        revenue: r.totalFeeCollection,
        joinings: r.totalNewJoinings,
        left: r.totalMembersLeftInMonth,
        active: ym === selectedMonth,
      };
    });
  }, [selectedMonth, membersWithStatus, payments]);

  if (isLoading && !gym) {
    return <LoadingState message="Preparing reports..." />;
  }

  const csvAllowed = gymContext?.subscription?.limits_json?.csv_export ?? true;

  const handleExportCsv = async () => {
    if (!csvAllowed) {
      Alert.alert("Upgrade Plan", "CSV export is not included in your current plan.");
      return;
    }
    setExporting(true);
    try {
      const headers = [
        "Member ID",
        "Name",
        "Phone",
        "Status",
        "Payment Status",
        "Joining Date",
        "Current Expiry",
        "Pending / Udhaar (INR)",
        "Total Paid (INR)",
      ];
      const rows = membersWithStatus.map(({ member, status }) => [
        member.member_code,
        member.full_name,
        member.phone,
        member.lifecycle_status,
        status.cardStatus === "green"
          ? "Paid"
          : status.cardStatus === "yellow"
            ? "Udhaar"
            : "Expired",
        member.joining_date,
        status.latestCycle?.expiry_date ?? "",
        status.cardStatus === "red"
          ? status.pendingFeesTotal
          : status.totalOpenBalance,
        status.totalPaidAllTime,
      ]);
      const csv = toCsvString(headers, rows);
      await shareCsvFile(`gymkhata-${selectedMonth}-members.csv`, csv);
    } catch (err) {
      Alert.alert(
        "Export Failed",
        err instanceof Error ? err.message : "Could not export CSV"
      );
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!gym) return;
    setExporting(true);
    try {
      const safeGymName = escapeHtml(gym.name);
      const safeMonth = escapeHtml(formatMonthDisplay(selectedMonth));
      const html = `
        <html>
          <body style="font-family: Georgia, serif; padding: 28px; color: #221d18; background: #fdfbf6;">
            <div style="border-bottom: 2px solid #641b1e; padding-bottom: 10px;">
              <h1 style="margin:0;color:#641b1e;">${safeGymName}</h1>
              <p style="margin:4px 0 0;color:#544b40;font-family:-apple-system,sans-serif;font-size:13px;">MONTHLY LEDGER REPORT — ${safeMonth}</p>
            </div>
            <table style="width:100%;border-collapse:collapse;margin-top:18px;font-family:-apple-system,sans-serif;font-size:14px;">
              <tr><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);">Total Fee Collection (Cash Basis)</td><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);text-align:right;font-weight:bold;color:#165c32;">${escapeHtml(formatINR(report.totalFeeCollection))}</td></tr>
              <tr><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);">Total Active Members</td><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);text-align:right;">${report.totalActiveMembersSnapshot}</td></tr>
              <tr><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);">New Joinings</td><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);text-align:right;">${report.totalNewJoinings}</td></tr>
              <tr><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);">Renewals Started</td><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);text-align:right;">${report.totalRenewalsStarted}</td></tr>
              <tr><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);">Members Left</td><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);text-align:right;">${report.totalMembersLeftInMonth}</td></tr>
              <tr><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);">Current Udhaar (Active Dues)</td><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);text-align:right;color:#8a4a06;">${escapeHtml(formatINR(report.totalUdhaarCurrent))}</td></tr>
              <tr><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);">Current Pending (Expired Renewals)</td><td style="padding:10px 4px;border-bottom:1px solid rgba(92,128,178,0.28);text-align:right;color:#8e1b1e;">${escapeHtml(formatINR(report.totalPendingFeesCurrent))}</td></tr>
            </table>
            <p style="margin-top:24px;color:#73685a;font-size:12px;font-family:-apple-system,sans-serif;">Generated by GymKhata Digital Register • Figures reflect payments manually recorded by gym owner.</p>
          </body>
        </html>
      `;
      await shareHtmlAsPdf(`GymKhata Report ${selectedMonth}`, html);
    } catch (err) {
      Alert.alert(
        "Export Failed",
        err instanceof Error ? err.message : "Could not generate PDF"
      );
    } finally {
      setExporting(false);
    }
  };

  const totalMethodSum = Math.max(1, report.totalFeeCollection);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        padding: spacing.lg,
        gap: spacing.xl,
        paddingBottom: spacing.xxl,
      }}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
      }
    >
      {error ? (
        <ErrorBanner message={error.message} onRetry={() => void refetch()} />
      ) : null}

      {/* Month Navigator */}
      <SurfaceCard
        marginLine
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: spacing.md,
        }}
      >
        <AppButton
          title="‹ Prev"
          size="sm"
          variant="secondary"
          onPress={() => setSelectedMonth((m) => shiftYearMonth(m, -1))}
        />
        <ThemedText variant="title">{formatMonthDisplay(selectedMonth)}</ThemedText>
        <AppButton
          title="Next ›"
          size="sm"
          variant="secondary"
          disabled={selectedMonth >= currentMonth}
          onPress={() => setSelectedMonth((m) => shiftYearMonth(m, 1))}
        />
      </SurfaceCard>

      {/* Revenue Hero */}
      <SurfaceCard variant="hero" style={{ gap: spacing.md }}>
        <View style={{ gap: 2 }}>
          <ThemedText
            variant="caption"
            style={{
              color: palette.goldAccent,
              fontWeight: "800",
              letterSpacing: 1,
            }}
          >
            TOTAL FEE COLLECTION ({report.paymentCount} ENTRIES)
          </ThemedText>
          <ThemedText
            variant="largeTitle"
            tabularNums
            style={{ color: palette.heroText, fontSize: 32, lineHeight: 38 }}
          >
            {formatINR(report.totalFeeCollection)}
          </ThemedText>
        </View>

        {/* Proportional Payment Method Bar */}
        <View
          style={{
            height: 8,
            borderRadius: 4,
            backgroundColor: "rgba(253, 248, 238, 0.16)",
            overflow: "hidden",
            flexDirection: "row",
          }}
        >
          <View
            style={{
              width: `${Math.round((report.collectionByMethod.upi / totalMethodSum) * 100)}%`,
              backgroundColor: palette.goldAccent,
            }}
          />
          <View
            style={{
              width: `${Math.round((report.collectionByMethod.cash / totalMethodSum) * 100)}%`,
              backgroundColor: "#78C291",
            }}
          />
          <View
            style={{
              width: `${Math.round((report.collectionByMethod.bank_transfer / totalMethodSum) * 100)}%`,
              backgroundColor: "#89B4D8",
            }}
          />
          <View
            style={{
              width: `${Math.round((report.collectionByMethod.other / totalMethodSum) * 100)}%`,
              backgroundColor: "#DFD3C0",
            }}
          />
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
          <MethodLegend
            label="UPI"
            color={palette.goldAccent}
            amount={report.collectionByMethod.upi}
          />
          <MethodLegend label="Cash" color="#78C291" amount={report.collectionByMethod.cash} />
          <MethodLegend
            label="Bank"
            color="#89B4D8"
            amount={report.collectionByMethod.bank_transfer}
          />
          <MethodLegend
            label="Other"
            color="#DFD3C0"
            amount={report.collectionByMethod.other}
          />
        </View>
      </SurfaceCard>

      {/* Membership Movement */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        <MetricCard label="New Joinings" value={String(report.totalNewJoinings)} />
        <MetricCard label="Renewals" value={String(report.totalRenewalsStarted)} />
        <MetricCard
          label="Active Members"
          value={String(report.totalActiveMembersSnapshot)}
        />
        <MetricCard label="Left" value={String(report.totalMembersLeftInMonth)} />
        <MetricCard
          label="Net Growth"
          value={
            report.netMemberGrowth >= 0
              ? `+${report.netMemberGrowth}`
              : String(report.netMemberGrowth)
          }
        />
        <MetricCard label="Udhaar Now" value={formatINR(report.totalUdhaarCurrent)} />
      </View>

      {/* Charts */}
      <SurfaceCard style={{ gap: spacing.xl }}>
        <SimpleBarChart
          title="Monthly Revenue (₹)"
          barColor={palette.tint}
          data={sixMonthSeries.map((d) => ({
            label: d.label,
            value: d.revenue,
            displayValue: formatCompactINR(d.revenue),
            active: d.active,
          }))}
        />
        <SimpleBarChart
          title="New Joinings (6 Months)"
          barColor={palette.greenSolid}
          data={sixMonthSeries.map((d) => ({
            label: d.label,
            value: d.joinings,
            displayValue: String(d.joinings),
            active: d.active,
          }))}
        />
        <SimpleBarChart
          title="Members Left (6 Months)"
          barColor={palette.redSolid}
          data={sixMonthSeries.map((d) => ({
            label: d.label,
            value: d.left,
            displayValue: String(d.left),
            active: d.active,
          }))}
        />
      </SurfaceCard>

      <View style={{ flexDirection: "row", gap: spacing.md }}>
        <AppButton
          title="Export CSV"
          variant="secondary"
          style={{ flex: 1 }}
          loading={exporting}
          onPress={() => void handleExportCsv()}
        />
        <AppButton
          title="Export PDF Report"
          style={{ flex: 1 }}
          loading={exporting}
          onPress={() => void handleExportPdf()}
        />
      </View>
    </ScrollView>
  );
}

function MethodLegend({
  label,
  color,
  amount,
}: {
  label: string;
  color: string;
  amount: number;
}) {
  const palette = useAppPalette();
  return (
    <View style={{ minWidth: "42%", gap: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View
          style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }}
        />
        <ThemedText variant="caption" style={{ color: palette.heroMuted }}>
          {label}
        </ThemedText>
      </View>
      <ThemedText
        variant="subhead"
        tabularNums
        style={{ color: palette.heroText, fontWeight: "700" }}
      >
        {formatINR(amount)}
      </ThemedText>
    </View>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <SurfaceCard style={{ width: "48.6%", padding: spacing.md + 2, gap: 2 }}>
      <ThemedText variant="kpi" tabularNums>
        {value}
      </ThemedText>
      <ThemedText variant="caption" muted>
        {label}
      </ThemedText>
    </SurfaceCard>
  );
}
