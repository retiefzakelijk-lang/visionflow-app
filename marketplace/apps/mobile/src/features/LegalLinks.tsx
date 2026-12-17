import { View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import type { LegalDocKind } from '@cm/shared';
import { Text } from '@/components';
import { colors, space } from '@/theme';

export function openLink(url: string) {
  void WebBrowser.openBrowserAsync(url).catch(() => undefined);
}

const LABELS: Record<LegalDocKind, string> = {
  terms: 'Terms of Service',
  privacy: 'Privacy Policy',
  creator_rules: 'Creator Rules',
  business_rules: 'Business Rules',
  payment_terms: 'Payment Terms',
};

/** Links that open the full legal documents inside the app. */
export function LegalLinks({ kinds }: { kinds: LegalDocKind[] }) {
  const router = useRouter();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }}>
      {kinds.map((k) => (
        <Text
          key={k}
          variant="smallStrong"
          color={colors.navy800}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/legal-document', params: { kind: k } } as never)}
          style={{ textDecorationLine: 'underline', paddingVertical: space.sm }}
        >
          {LABELS[k]}
        </Text>
      ))}
    </View>
  );
}
