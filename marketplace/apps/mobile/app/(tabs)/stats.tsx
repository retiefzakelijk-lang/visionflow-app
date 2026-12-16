import { ScrollView, View } from 'react-native';
import { StatsView } from '@/features/StatsView';
import { TabHeader } from '@/features/TabHeader';
import { colors, screenPadding, space } from '@/theme';

export default function Stats() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <TabHeader title="Stats" subtitle="Results across your collaborations" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: screenPadding, paddingBottom: space.xxxl }}>
        <StatsView role="business" />
      </ScrollView>
    </View>
  );
}
