import { StyleSheet, Text, View } from 'react-native';
import { CheckCircle } from 'phosphor-react-native';
import { colors, radius, spacing } from './theme';
import { isWalkVerified } from './walkVerification';

export function WalkVerificationTag({ walk }: { walk: { rating_count?: number; verification_demo?: boolean } }) {
  const verified = isWalkVerified(walk);
  return <View testID="walk-verification" style={[styles.tag, verified && styles.verified]}>
    {verified && <CheckCircle size={14} weight="fill" color={colors.brandPrimary} />}
    <Text style={[styles.label, verified && styles.green]}>{verified ? 'Vérifiée' : 'Non vérifiée'}{walk.verification_demo ? ' · Démo' : ''}</Text>
  </View>;
}

const styles = StyleSheet.create({
  tag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs,
    paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.surfaceTertiary },
  verified: { backgroundColor: colors.brandTertiary },
  label: { color: colors.muted, fontWeight: '700', fontSize: 11 },
  green: { color: colors.brandPrimary },
});
