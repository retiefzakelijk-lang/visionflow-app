import { View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Card, Row, Text } from '@/components';
import { colors, space } from '@/theme';

const TIPS = ['The whole document is in the picture, all four corners visible', 'Good light, no glare or shadows, text sharp enough to read', 'An original document, not a photo of a screen or a copy of a copy', 'Not expired, and the details match what you enter here'];

/** Short checklist shown above document uploads, so photos pass the automatic check the first time. */
export function CaptureTips() {
  return (
    <Card tone="muted">
      <Text variant="smallStrong" style={{ marginBottom: space.sm }}>
        For a photo that passes the first time
      </Text>
      <View style={{ gap: space.xs }}>
        {TIPS.map((t) => (
          <Row key={t} gap={space.sm} style={{ alignItems: 'flex-start' }}>
            <Check size={16} color={colors.success} style={{ marginTop: 2 }} />
            <Text variant="small" muted style={{ flex: 1 }}>
              {t}
            </Text>
          </Row>
        ))}
      </View>
    </Card>
  );
}
