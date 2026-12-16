import { Pressable, View } from 'react-native';
import { Star } from 'lucide-react-native';
import { colors, space, touchTarget } from '@/theme';

export function Stars({ value, onChange, size = 18 }: { value: number; onChange?: (v: number) => void; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: onChange ? space.xs : 2 }} accessibilityLabel={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = <Star size={size} color={colors.warning} fill={n <= value ? colors.warning : 'transparent'} strokeWidth={1.8} />;
        return onChange ? (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
            accessibilityState={{ selected: n === value }}
            onPress={() => onChange(n)}
            style={{ width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' }}
          >
            {icon}
          </Pressable>
        ) : (
          <View key={n}>{icon}</View>
        );
      })}
    </View>
  );
}
