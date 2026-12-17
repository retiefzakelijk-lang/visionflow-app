import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Building2, Camera, Handshake, ShieldCheck, type LucideIcon } from 'lucide-react-native';
import { Button, Text } from '@/components';
import { BrandMark } from '@/features/BrandMark';
import { colors, radius, screenPadding, space } from '@/theme';
import { SocialLinks } from '@/features/SocialLinks';

function Point({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <View style={styles.point}>
      <View style={styles.pointIcon}>
        <Icon size={18} color={colors.coral500} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallStrong" color={colors.textInverse}>
          {title}
        </Text>
        <Text variant="small" color="#B9C6D3">
          {body}
        </Text>
      </View>
    </View>
  );
}

export default function Welcome() {
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <View style={styles.hero}>
        <SafeAreaView edges={['top']} style={{ gap: space.xxl }}>
          <BrandMark inverse />
          <View style={{ gap: space.md }}>
            <Text variant="display" color={colors.textInverse} accessibilityRole="header">
              Find the right creators for your business.
            </Text>
            <Text variant="body" color="#C9D3DD">
              Discover local creators, agree on clear deliverables and manage collaborations in one place.
            </Text>
          </View>
          <View style={{ gap: space.md }}>
            <Point icon={Handshake} title="Clear terms, versioned" body="Every offer and counter-offer is recorded before anyone pays." />
            <Point icon={ShieldCheck} title="Payments through a provider" body="Checkout runs on our payment partner. Creators are paid after approval." />
          </View>
        </SafeAreaView>
      </View>
      <SafeAreaView edges={['bottom']} style={styles.actions}>
        <Button label="Continue as a business" icon={Building2} onPress={() => router.push({ pathname: '/register', params: { role: 'business' } })} />
        <Button label="Continue as a creator" icon={Camera} variant="secondary" onPress={() => router.push({ pathname: '/register', params: { role: 'creator' } })} />
        <Button label="Log in" variant="ghost" onPress={() => router.push('/sign-in')} />
        <View style={{ alignItems: 'center' }}>
          <SocialLinks />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    flex: 1,
    backgroundColor: colors.navy900,
    paddingHorizontal: screenPadding,
    paddingTop: space.xl,
    paddingBottom: space.xxl,
    borderBottomStartRadius: radius.xl + 6,
    borderBottomEndRadius: radius.xl + 6,
  },
  point: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  pointIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,107,82,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { paddingHorizontal: screenPadding, paddingTop: space.xl, paddingBottom: space.lg, gap: space.sm },
});
