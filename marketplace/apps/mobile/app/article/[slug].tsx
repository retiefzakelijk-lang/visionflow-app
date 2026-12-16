import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useHelpArticle } from '@/api/queries';
import { Button, Card, ErrorState, LoadingState, Screen, Text } from '@/components';
import { articleBlocks, categoryLabel } from '@/lib/help';
import { formatDate } from '@/lib/format';
import { space } from '@/theme';

export default function Article() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const q = useHelpArticle(slug);
  const a = q.data;
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Help' }} />
      {q.isLoading ? (
        <LoadingState variant="detail" />
      ) : q.isError || !a ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <View style={{ gap: space.lg }}>
          <View style={{ gap: space.xs }}>
            <Text variant="caption" muted>
              {categoryLabel(a.category)} · Updated {formatDate(a.updatedAt)}
            </Text>
            <Text variant="title" accessibilityRole="header">
              {a.title}
            </Text>
          </View>
          {articleBlocks(a.body).map((b, i) =>
            b.kind === 'h' ? (
              <Text key={i} variant="heading" accessibilityRole="header">
                {b.text}
              </Text>
            ) : b.kind === 'list' ? (
              <View key={i} style={{ gap: space.xs }}>
                {b.items.map((it, j) => (
                  <View key={j} style={{ flexDirection: 'row', gap: space.sm }}>
                    <Text>{'•'}</Text>
                    <Text style={{ flex: 1 }}>{it}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text key={i} style={{ lineHeight: 23 }}>
                {b.text}
              </Text>
            ),
          )}
          <Card tone="muted">
            <View style={{ gap: space.sm }}>
              <Text variant="bodyStrong">Didn't answer your question?</Text>
              <Button label="Contact support" variant="secondary" onPress={() => router.push(`/support/new?category=${encodeURIComponent(a.category)}`)} />
            </View>
          </Card>
        </View>
      )}
    </Screen>
  );
}
