import { ScrollView, View } from 'react-native';
import { AccountScreen } from '@/features/AccountScreen';
import { CreatorStatusBanners } from '@/features/creatorStatus';
import { TabHeader } from '@/features/TabHeader';
import { colors, screenPadding, space } from '@/theme';

export default function Profile() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <TabHeader title="Profile" subtitle="Your creator account" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: screenPadding, paddingBottom: space.xxxl, gap: space.lg }}>
        <CreatorStatusBanners />
        <AccountScreen />
      </ScrollView>
    </View>
  );
}
