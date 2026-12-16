import { useEffect, useRef } from 'react';
import { Animated, Platform, type DimensionValue } from 'react-native';
import { colors } from '@/theme';

export function Skeleton({ height, width = '100%', radius = 6 }: { height: number; width?: DimensionValue; radius?: number }) {
  const opacity = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(opacity, { toValue: 0.55, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={{ height, width, borderRadius: radius, backgroundColor: colors.surfaceMuted, opacity }} />;
}
