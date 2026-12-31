import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "./supabase";

export async function pickAndCompressImage(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error("Photo library permission is required to select an image.");
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.9,
  });

  if (picked.canceled || !picked.assets[0]?.uri) return null;

  const manipulated = await ImageManipulator.manipulateAsync(
    picked.assets[0].uri,
    [{ resize: { width: 480 } }],
    { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG }
  );
  return manipulated.uri;
}

export async function uploadGymMediaImage(options: {
  gymId: string;
  objectPath: string;
  localUri: string;
}): Promise<string> {
  const response = await fetch(options.localUri);
  const arrayBuffer = await response.arrayBuffer();
  const fullPath = `${options.gymId}/${options.objectPath}`;

  const { error } = await supabase.storage
    .from("gym-media")
    .upload(fullPath, arrayBuffer, {
      contentType: "image/jpeg",
      upsert: true,
    });

  if (error) throw new Error(error.message);
  return fullPath;
}

export async function getSignedGymMediaUrl(
  objectPath: string | null
): Promise<string | null> {
  if (!objectPath) return null;
  if (
    objectPath.startsWith("http") ||
    objectPath.startsWith("file://") ||
    objectPath.startsWith("data:")
  ) {
    return objectPath;
  }
  const { data, error } = await supabase.storage
    .from("gym-media")
    .createSignedUrl(objectPath, 3600);
  if (error) return null;
  return data.signedUrl;
}
