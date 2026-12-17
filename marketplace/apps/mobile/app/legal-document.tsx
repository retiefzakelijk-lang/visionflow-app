import { View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import type { LegalDocKind } from '@cm/shared';
import { useLegalDocuments } from '@/api/queries';
import { Banner, ErrorState, LoadingState, Screen, Text } from '@/components';
import { space } from '@/theme';

/** Shows one legal document in full. Opened from the sign-up and payment checkboxes. */
export default function LegalDocumentScreen() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const q = useLegalDocuments();
  const doc = q.data?.documents.find((d) => d.kind === (kind as LegalDocKind));
  return (
    <Screen>
      <Stack.Screen options={{ title: doc?.title ?? 'Legal' }} />
      {q.isLoading ? <LoadingState variant="detail" /> : null}
      {q.isError || (q.data && !doc) ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : null}
      {q.data && doc ? (
        <View style={{ gap: space.lg }}>
          {!q.data.reviewedByLawyer ? (
            <Banner tone="warning" title="Draft" body="This text is a draft and has not yet been confirmed by a UAE lawyer. The final version replaces it before launch." />
          ) : null}
          <Text variant="caption" muted>
            Version {q.data.version}
          </Text>
          <Text muted>{doc.summary}</Text>
          {doc.sections.map((s, i) => (
            <View key={i} style={{ gap: space.sm }}>
              <Text variant="bodyStrong">{s.heading}</Text>
              {s.body.map((p, j) => (
                <Text key={j}>{p}</Text>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}
