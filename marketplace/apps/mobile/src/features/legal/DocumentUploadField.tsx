import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { CheckCircle2, FileUp } from 'lucide-react-native';
import { errorMessage } from '@/api';
import { Text } from '@/components';
import { pickMedia } from '@/lib/pickers';
import { uploadFile, validateLocalFile } from '@/lib/upload';
import { colors, radius, space, touchTarget } from '@/theme';

/**
 * Picks a photo or scan of a legal document and uploads it as a private file.
 * Private files are only ever shown to their owner and to authorised staff.
 */
export function DocumentUploadField({
  label,
  hint,
  optional,
  onFile,
  uploadedUploadId,
  onUploaded,
  error,
  purpose = 'verification_document',
}: {
  label: string;
  hint?: string;
  optional?: boolean;
  /** True when a document of this kind is already on file from an earlier submission. */
  onFile?: boolean;
  uploadedUploadId: string | null;
  onUploaded: (uploadId: string | null) => void;
  error?: string;
  purpose?: 'verification_document' | 'permit_document';
}) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const choose = async () => {
    setLocalError(null);
    const files = await pickMedia('images');
    if (files === 'denied') {
      setLocalError('Allow photo library access in your device settings to choose a file.');
      return;
    }
    const file = files[0];
    if (!file) return;
    const problem = validateLocalFile(file);
    if (problem) {
      setLocalError(problem);
      return;
    }
    setBusy(true);
    try {
      const { uploadId } = await uploadFile(file, purpose);
      setName(file.name);
      onUploaded(uploadId);
    } catch (e) {
      setLocalError(errorMessage(e));
      onUploaded(null);
    } finally {
      setBusy(false);
    }
  };

  const done = !!uploadedUploadId || !!onFile;
  const status = busy ? 'Uploading…' : uploadedUploadId ? `Added${name ? `: ${name}` : ''}. Tap to replace.` : onFile ? 'On file. Tap to replace.' : 'Tap to add a clear photo or scan.';
  const shownError = localError ?? error;
  return (
    <View style={{ gap: space.xs }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}${optional ? ', optional' : ''}. ${status}`}
        onPress={choose}
        disabled={busy}
        style={({ pressed }) => [styles.box, shownError ? { borderColor: colors.danger } : null, pressed && { backgroundColor: colors.navy50 }]}
      >
        {busy ? <ActivityIndicator size="small" color={colors.navy800} /> : done ? <CheckCircle2 size={22} color={colors.success} /> : <FileUp size={22} color={colors.navy800} />}
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">
            {label}
            {optional ? (
              <Text variant="small" muted>
                {'  '}Optional
              </Text>
            ) : null}
          </Text>
          <Text variant="small" muted>
            {status}
          </Text>
        </View>
      </Pressable>
      {hint && !shownError ? (
        <Text variant="small" muted>
          {hint}
        </Text>
      ) : null}
      {shownError ? (
        <Text variant="small" color={colors.danger}>
          {shownError}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: touchTarget + 12,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderStyle: 'dashed',
  },
});
