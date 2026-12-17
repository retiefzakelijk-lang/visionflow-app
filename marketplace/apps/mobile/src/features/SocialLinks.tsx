import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { siInstagram, siTiktok, siWhatsapp, siX } from 'simple-icons';
import { Globe } from 'lucide-react-native';
import { useConfig } from '@/api/queries';
import { openLink } from '@/features/LegalLinks';
import { colors, space } from '@/theme';

const ITEMS = [
  { key: 'instagram', label: 'Instagram', path: siInstagram.path },
  { key: 'tiktok', label: 'TikTok', path: siTiktok.path },
  { key: 'whatsapp', label: 'WhatsApp', path: siWhatsapp.path },
  { key: 'x', label: 'X', path: siX.path },
] as const;

/** Icons that open the company's own pages. Only links set in Admin settings are shown. */
export function SocialLinks() {
  const { data } = useConfig();
  const s = data?.brand.social;
  if (!s) return null;
  const shown = ITEMS.filter((i) => !!s[i.key]);
  if (!shown.length && !s.website) return null;
  return (
    <View style={{ flexDirection: 'row', gap: space.lg, alignItems: 'center' }}>
      {shown.map((i) => (
        <Pressable key={i.key} onPress={() => openLink(s[i.key])} accessibilityRole="link" accessibilityLabel={i.label} hitSlop={8}>
          <Svg width={24} height={24} viewBox="0 0 24 24" accessibilityLabel={i.label}>
            <Path d={i.path} fill={colors.navy800} />
          </Svg>
        </Pressable>
      ))}
      {s.website ? (
        <Pressable onPress={() => openLink(s.website)} accessibilityRole="link" accessibilityLabel="Website" hitSlop={8}>
          <Globe size={24} color={colors.navy800} />
        </Pressable>
      ) : null}
    </View>
  );
}
