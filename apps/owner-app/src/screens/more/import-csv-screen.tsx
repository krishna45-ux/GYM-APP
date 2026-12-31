import {
  formatINR,
  parseMembersImportCsv,
  toCsvString,
  type ParsedCsvMemberRow,
} from "@gymkhata/shared";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { ErrorBanner } from "@/components/ui/state-view";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import { importMembersBatchRpc } from "@/features/api";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace, useInvalidateWorkspace } from "@/features/hooks";
import { readTextFromFileUri, shareCsvFile } from "@/lib/export";
import { spacing, useAppPalette } from "@/theme";

export function ImportCsvScreen() {
  const palette = useAppPalette();
  const { gymContext } = useAuth();
  const { gym, today } = useGymWorkspace();
  const invalidate = useInvalidateWorkspace();

  const [parsedRows, setParsedRows] = useState<ParsedCsvMemberRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canWrite = gymContext?.subscription?.can_write ?? true;
  const validRows = parsedRows.filter((r) => r.errors.length === 0);
  const invalidRows = parsedRows.filter((r) => r.errors.length > 0);

  const handleDownloadSample = async () => {
    const csv = toCsvString(
      [
        "full_name",
        "phone",
        "joining_date",
        "monthly_fee",
        "amount_paid",
        "payment_method",
        "due_date",
        "duration_days",
        "admission_fee",
        "notes",
      ],
      [
        [
          "Rahul Sharma",
          "9876543210",
          today,
          String(gym?.default_fee ?? 1000),
          String(gym?.default_fee ?? 1000),
          "upi",
          "",
          String(gym?.default_duration_days ?? 30),
          "0",
          "Morning batch",
        ],
        [
          "Suresh Patel",
          "9898989898",
          today,
          "1000",
          "400",
          "cash",
          today,
          "30",
          "0",
          "Remaining ₹600 udhaar",
        ],
      ]
    );
    await shareCsvFile("gymkhata-import-template.csv", csv);
  };

  const handlePickCsv = async () => {
    setError(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ["text/csv", "text/comma-separated-values", "application/csv", "*/*"],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      setFileName(asset.name);
      const text = await readTextFromFileUri(asset.uri);
      const rows = parseMembersImportCsv(text, {
        fee: gym?.default_fee ?? 1000,
        durationDays: gym?.default_duration_days ?? 30,
        today,
      });
      if (rows.length === 0) {
        setError("No member rows found in the selected CSV file.");
      }
      setParsedRows(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read CSV file");
    }
  };

  const handleImport = async () => {
    if (validRows.length === 0) return;
    setError(null);
    setImporting(true);
    try {
      const res = await importMembersBatchRpc(validRows);
      await invalidate();
      Alert.alert(
        "Import Complete",
        `Successfully imported ${res.imported_count} member(s) into your gym register.`,
        [{ text: "View Members", onPress: () => router.replace("/members") }]
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setImporting(false);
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

      <SurfaceCard style={{ gap: spacing.md }}>
        <ThemedText variant="headline">Migrate From Spreadsheet / Register</ThemedText>
        <ThemedText variant="subhead" muted>
          Required columns: full_name, phone, joining_date (YYYY-MM-DD), monthly_fee, amount_paid. Optional: payment_method, due_date, duration_days, admission_fee, notes.
        </ThemedText>
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <AppButton
            title="Share Sample CSV"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => void handleDownloadSample()}
          />
          <AppButton
            title="Pick CSV File"
            style={{ flex: 1 }}
            disabled={!canWrite}
            onPress={() => void handlePickCsv()}
          />
        </View>
      </SurfaceCard>

      {parsedRows.length > 0 ? (
        <SurfaceCard style={{ gap: spacing.md }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <ThemedText variant="headline">{fileName ?? "Preview"}</ThemedText>
            <View style={{ flexDirection: "row", gap: spacing.xs }}>
              <StatusBadge label={`${validRows.length} Valid`} tone="green" />
              {invalidRows.length > 0 ? (
                <StatusBadge label={`${invalidRows.length} Errors`} tone="red" />
              ) : null}
            </View>
          </View>

          {parsedRows.slice(0, 25).map((r) => (
            <View
              key={r.rowNumber}
              style={{
                borderTopWidth: 1,
                borderTopColor: palette.border,
                paddingTop: spacing.sm,
                gap: 2,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                <ThemedText variant="subhead" style={{ fontWeight: "600" }}>
                  Row {r.rowNumber}: {r.fullName || "(No Name)"}
                </ThemedText>
                <StatusBadge
                  label={r.errors.length === 0 ? "Ready" : "Invalid"}
                  tone={r.errors.length === 0 ? "green" : "red"}
                />
              </View>
              {r.errors.length === 0 ? (
                <ThemedText variant="caption" muted tabularNums>
                  {r.phone} • Joined {r.joiningDate} • Fee {formatINR(r.monthlyFee)} • Paid {formatINR(r.amountPaid)}
                </ThemedText>
              ) : (
                <ThemedText variant="caption" style={{ color: palette.redText }}>
                  {r.errors.join(" ")}
                </ThemedText>
              )}
            </View>
          ))}

          {validRows.length > 0 ? (
            <AppButton
              title={`Import ${validRows.length} Valid Member(s)`}
              loading={importing}
              disabled={!canWrite}
              onPress={() => void handleImport()}
            />
          ) : null}
        </SurfaceCard>
      ) : null}
    </ScrollView>
  );
}
