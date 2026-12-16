import * as ImagePicker from 'expo-image-picker';
import { guessMime, type LocalFile } from './upload';

export type MediaKind = 'images' | 'videos' | 'both';

/** Opens the photo library. Returns [] when the user cancels or denies access. */
export async function pickMedia(kind: MediaKind, opts: { multiple?: boolean; limit?: number } = {}): Promise<LocalFile[] | 'denied'> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted && perm.accessPrivileges !== 'limited') return 'denied';
  const mediaTypes: ImagePicker.MediaType[] = kind === 'images' ? ['images'] : kind === 'videos' ? ['videos'] : ['images', 'videos'];
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes,
    allowsMultipleSelection: !!opts.multiple,
    selectionLimit: opts.limit ?? (opts.multiple ? 10 : 1),
    quality: 0.85,
    videoMaxDuration: 600,
  });
  if (res.canceled) return [];
  return res.assets.map(assetToFile);
}

export function assetToFile(a: ImagePicker.ImagePickerAsset, index = 0): LocalFile {
  const isVideo = a.type === 'video' || (a.mimeType ?? '').startsWith('video/');
  const fallbackName = `${isVideo ? 'video' : 'image'}-${Date.now()}-${index}.${isVideo ? 'mp4' : 'jpg'}`;
  const name = a.fileName ?? fallbackName;
  const mimeType = a.mimeType ?? guessMime(name, isVideo ? 'video/mp4' : 'image/jpeg');
  return {
    uri: a.uri,
    name,
    mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
    size: a.fileSize ?? null,
    kind: isVideo ? 'video' : 'image',
    durationSeconds: a.duration ? Math.round(a.duration / 1000) : null,
    width: a.width,
    height: a.height,
  };
}
