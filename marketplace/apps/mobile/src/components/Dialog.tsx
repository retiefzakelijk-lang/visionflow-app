import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, screenPadding, shadow, space } from '@/theme';
import { Button } from './Button';
import { Text } from './Text';

interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
}

type Confirm = (o: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<Confirm | null>(null);

/**
 * Cross-platform confirmation dialog (Alert.alert is a no-op on web).
 * Used for irreversible actions (spec §5.4).
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const confirm = useCallback<Confirm>((o) => {
    setOpts(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal visible={!!opts} transparent animationType="fade" onRequestClose={() => close(false)}>
        <Pressable style={styles.backdrop} onPress={() => close(false)} accessibilityLabel="Dismiss">
          <Pressable style={styles.card} onPress={() => undefined} accessibilityViewIsModal>
            <Text variant="heading" accessibilityRole="header">
              {opts?.title}
            </Text>
            {opts?.body ? (
              <Text variant="body" muted>
                {opts.body}
              </Text>
            ) : null}
            <View style={{ gap: space.sm, marginTop: space.sm }}>
              <Button label={opts?.confirmLabel ?? 'Confirm'} variant={opts?.destructive ? 'destructive' : 'primary'} onPress={() => close(true)} />
              <Button label={opts?.cancelLabel ?? 'Cancel'} variant="ghost" onPress={() => close(false)} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): Confirm {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx;
}

/** Bottom sheet for quick filters and small contextual actions (spec §5.3). */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.grabber} />
          <Text variant="heading" accessibilityRole="header" style={{ paddingHorizontal: screenPadding }}>
            {title}
          </Text>
          <View style={{ flexShrink: 1 }}>{children}</View>
          {footer ? <View style={styles.sheetFooter}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: screenPadding },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.xxl, gap: space.sm, ...shadow.overlay, maxWidth: 480, width: '100%', alignSelf: 'center' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.cream50,
    borderTopStartRadius: radius.xl,
    borderTopEndRadius: radius.xl,
    paddingTop: space.sm,
    gap: space.md,
    maxHeight: '88%',
    ...shadow.overlay,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, marginBottom: space.xs },
  sheetFooter: { padding: screenPadding, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', gap: space.sm },
});
