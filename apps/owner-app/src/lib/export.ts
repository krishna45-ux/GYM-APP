import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

export async function shareCsvFile(
  filename: string,
  csvContent: string
): Promise<void> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_") || "export.csv";
  const file = new File(Paths.cache, safeName);
  if (file.exists) {
    file.delete();
  }
  file.create({ intermediates: true, overwrite: true });
  file.write(csvContent);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error("Sharing is unavailable on this device.");
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: "text/csv",
    dialogTitle: `Share ${filename}`,
    UTI: "public.comma-separated-values-text",
  });
}

export async function shareHtmlAsPdf(
  title: string,
  html: string
): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error("Sharing is unavailable on this device.");
  }
  await Sharing.shareAsync(uri, {
    mimeType: "application/pdf",
    dialogTitle: title,
    UTI: "com.adobe.pdf",
  });
}

export async function readTextFromFileUri(uri: string): Promise<string> {
  const file = new File(uri);
  return file.text();
}
