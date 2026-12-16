import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Building2, Camera, type LucideIcon } from 'lucide-react-native';
import { Card, ChevronForward, Screen, Text } from '@/components';
import { colors, space } from '@/theme';

function RoleCard({ icon: Icon, title, body, onPress }: { icon: LucideIcon; title: string; body: string; onPress: () => void }) {
  return (
    <Card onPress={onPress} accessibilityLabel={title} accessibilityHint={body}>
      <View style={{ flexDirection: 'row', gap: space.lg, alignItems: 'center' }}>
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.navy50, alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={22} color={colors.navy900} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading">{title}</Text>
          <Text variant="small" muted>
            {body}
          </Text>
        </View>
        <ChevronForward />
      </View>
    </Card>
  );
}

export default function ChooseRole() {
  const router = useRouter();
  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        <Text variant="display" accessibilityRole="header">
          Create your account
        </Text>
        <Text muted>Choose how you will use the marketplace. This can't be changed later.</Text>
      </View>
      <RoleCard
        icon={Building2}
        title="I'm a business"
        body="Find UAE creators, send offers and manage paid collaborations."
        onPress={() => router.push({ pathname: '/register', params: { role: 'business' } })}
      />
      <RoleCard
        icon={Camera}
        title="I'm a creator"
        body="Set your own rates and receive offers from UAE businesses."
        onPress={() => router.push({ pathname: '/register', params: { role: 'creator' } })}
      />
    </Screen>
  );
}
