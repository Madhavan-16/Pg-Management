import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';

export const MAX_UPLOAD_MB = 5;
const MAX_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

function normalize(asset, fallbackName) {
  const mimeType = asset.mimeType || (asset.uri.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
  const extension = mimeType === 'application/pdf' ? 'pdf' : mimeType.split('/')[1] || 'jpg';
  return {
    uri: asset.uri,
    name: asset.fileName || asset.name || `${fallbackName}.${extension}`,
    type: mimeType,
    size: asset.fileSize ?? asset.size ?? null,
  };
}

/**
 * Lets the user capture or choose an ID document.
 * source: 'camera' | 'library' | 'files'. Resolves to { uri, name, type, size } or null if cancelled.
 */
export async function pickDocument(source) {
  let result;
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Camera permission needed', 'Allow camera access to photograph your ID.');
      return null;
    }
    result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8, exif: false });
  } else if (source === 'library') {
    result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, exif: false });
  } else {
    result = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true, multiple: false });
  }
  if (result.canceled || !result.assets?.length) return null;
  const file = normalize(result.assets[0], `id-${Date.now()}`);
  if (file.size && file.size > MAX_BYTES) {
    Alert.alert('File too large', `Choose a file smaller than ${MAX_UPLOAD_MB} MB.`);
    return null;
  }
  return file;
}

/** React Native's FormData accepts { uri, name, type } objects for file parts. */
export function appendFile(form, field, file) {
  form.append(field, { uri: file.uri, name: file.name, type: file.type });
}

export const multipartConfig = { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 };
