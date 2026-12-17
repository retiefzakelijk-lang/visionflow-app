import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/api';
import { Banner, Card, Checkbox, ErrorState, LoadingState, Screen, Text, useToast } from '@/components';
import { space } from '@/theme';
import { useAuth } from '@/auth/AuthProvider';

interface Prefs {
  push: Record<string, boolean>;
  email: Record<string, boolean>;
  marketing: boolean;
}

/** What we may send beyond messages about your own deals and account. Those always arrive. */
export default function NotificationSettings() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['notification-preferences'] as const, queryFn: () => api.get<Prefs>('/v1/me/notification-preferences') });
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (q.data) setPrefs(q.data);
  }, [q.data]);

  const save = async (next: Prefs) => {
    const before = prefs;
    setPrefs(next);
    setError(null);
    try {
      await api.put('/v1/me/notification-preferences', next);
      await qc.invalidateQueries({ queryKey: ['notification-preferences'] });
      toast('Saved');
    } catch (e) {
      setPrefs(before);
      setError(errorMessage(e));
    }
  };

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Stack.Screen options={{ title: 'Notifications' }} />
      {q.isLoading ? (
        <LoadingState rows={3} />
      ) : q.isError || !prefs ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <Card>
          <Text variant="bodyStrong">Messages you can switch off</Text>
          {error ? <Banner tone="danger" body={error} /> : null}
          {user?.role === 'creator' ? (
            <Checkbox
              checked={prefs.push.perfect_match !== false}
              onChange={(on) => void save({ ...prefs, push: { ...prefs.push, perfect_match: on } })}
              label="Good match suggestions"
              description="A push message when a business fits what you post. A few times a week at most."
            />
          ) : null}
          <Checkbox
            checked={prefs.marketing}
            onChange={(on) => void save({ ...prefs, marketing: on })}
            label="Product news and offers by email"
            description="A short email a few times a week at most, with an unsubscribe link."
          />
          <Text variant="small" muted style={{ marginTop: space.md }}>
            Messages about your offers, payments, deliveries and verification always arrive, because you need them to use the app.
          </Text>
        </Card>
      )}
    </Screen>
  );
}
