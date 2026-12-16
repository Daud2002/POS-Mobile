import { Component, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface State {
  failed: boolean;
}

/**
 * The last line of defence: a screen that throws while drawing.
 *
 * Without this a release build closes itself, mid-service, with no message.
 * "Try again" mounts the app afresh; the session is on disk and every order is
 * on the server, so nothing is lost.
 *
 * Plain React Native on purpose — no theme, icons or custom fonts. Whatever
 * broke may well be one of those.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    if (__DEV__) console.error('[app] render failed:', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.page}>
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.body}>
          This screen could not be shown. Your orders are safe. Try again, and if it keeps happening, close the app
          and open it once more.
        </Text>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => this.setState({ failed: false })}>
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: '#FFFFFF' },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  body: { fontSize: 15, lineHeight: 22, color: '#475569', textAlign: 'center', maxWidth: 420 },
  button: { marginTop: 8, backgroundColor: '#10B77F', borderRadius: 12, paddingHorizontal: 24, paddingVertical: 14 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
