import { View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { Text } from '@/components';
import { useConfig } from '@/api/queries';
import { colors, space } from '@/theme';

export function openLink(url: string) {
  void WebBrowser.openBrowserAsync(url).catch(() => undefined);
}

export function LegalLinks({ refund }: { refund?: boolean }) {
  const { data } = useConfig();
  const legal = data?.legal;
  if (!legal) return null;
  const links = [
    { label: 'Terms', url: legal.termsUrl },
    ...(refund ? [{ label: 'Refund Policy', url: legal.refundPolicyUrl }] : []),
    { label: 'Privacy Policy', url: legal.privacyUrl },
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }}>
      {links.map((l) => (
        <Text
          key={l.label}
          variant="smallStrong"
          color={colors.navy800}
          accessibilityRole="link"
          onPress={() => openLink(l.url)}
          style={{ textDecorationLine: 'underline', paddingVertical: space.sm }}
        >
          {l.label}
        </Text>
      ))}
    </View>
  );
}
