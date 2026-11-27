import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Crosshair, PawPrint } from 'phosphor-react-native';
import { api, ApiError } from '../../src/api';
import { formatDogAge } from '../../src/DogProfile';
import { colors, radius, spacing } from '../../src/theme';
import { approximateZone, requestUserLocation, type UserLoc } from '../../src/useUserLocation';
import type { Friend } from '../../src/social';

type Criteria = { q: string; area: string; zone?: UserLoc };
type Dog = { id: string; name: string; age_months: number; owner_name: string; area: string; demo: boolean; friendship: Friend['status'] | null };
type Result = { profiles: Dog[]; area: string; can_seed_demo: boolean };
type DemoSettings = { enabled: boolean; area: string };

export default function DogsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [town, setTown] = useState('');
  const [criteria, setCriteria] = useState<Criteria>({ q: '', area: '' });
  const [result, setResult] = useState<Result>();
  const [demo, setDemo] = useState<DemoSettings>();
  const [demoError, setDemoError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const action = useRef(false);

  useFocusEffect(useCallback(() => {
    const request = new AbortController();
    setDemoError('');
    void api('/dogs/discover/demo', { signal: request.signal }).then(settings => {
      if (!request.signal.aborted) setDemo(settings);
    }).catch(e => {
      if (!request.signal.aborted && e instanceof ApiError && e.status === 404) {
        setDemoError('Pour accéder aux profils de test, relance le serveur Doggo avec start-dev.bat après la mise à jour.');
      }
    });
    return () => request.abort();
  }, []));

  useFocusEffect(useCallback(() => {
    const request = new AbortController();
    const { q, area, zone } = criteria;
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (zone) {
      params.set('lat', String(zone.lat));
      params.set('lng', String(zone.lng));
    } else if (area) params.set('area', area);
    setLoading(true);
    setError('');
    void api(`/dogs/discover?${params}`, { signal: request.signal }).then((data: Result) => {
      if (!request.signal.aborted) setResult(data);
    }).catch(e => {
      if (request.signal.aborted) return;
      setResult(undefined);
      setError(e instanceof ApiError && e.status === 404 ? 'Le serveur Doggo doit être mis à jour puis redémarré.'
        : e instanceof Error ? e.message : 'Recherche indisponible. Réessaie.');
    }).finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [criteria]));

  const run = async (work: () => Promise<void>) => {
    if (action.current) return;
    action.current = true;
    setBusy(true);
    setError('');
    try { await work(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Une erreur est survenue. Réessaie.'); }
    finally { action.current = false; setBusy(false); }
  };

  const locate = () => run(async () => {
    const location = await requestUserLocation();
    if (!location) { setError('Position indisponible. Tu peux chercher par commune.'); return; }
    setCriteria({ q: name.trim(), area: '', zone: approximateZone(location) });
  });

  const seed = () => run(async () => {
    const area = criteria.zone ? '' : town.trim() || result?.area || demo?.area || '';
    let zone = criteria.zone;
    if (!zone && !area) {
      const location = await requestUserLocation();
      if (!location) { setError('Position indisponible. Saisis une commune pour créer les profils de test.'); return; }
      zone = approximateZone(location);
    }
    const data = await api('/dogs/discover/demo', {
      method: 'POST', body: JSON.stringify({ zone, area }),
    });
    setTestEmail(data.login_email);
    setName('');
    setCriteria({ q: '', area, zone });
  });

  const friendAction = (dog: Dog) => run(async () => {
    const accept = dog.friendship === 'incoming';
    await api(`/me/friends/${encodeURIComponent(dog.id)}${accept ? '/accept' : ''}`, { method: 'POST' });
    setCriteria(current => ({ ...current }));
  });

  const search = () => { if (!action.current) setCriteria({ ...criteria, q: name.trim() }); };
  const byTown = () => { if (!action.current) setCriteria({ q: name.trim(), area: town.trim() || result?.area || '' }); };

  return <ScrollView keyboardShouldPersistTaps="handled" style={styles.screen}
    contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md, paddingBottom: spacing.lg }]}>
    <Text style={styles.title}>Chiens</Text>
    <View style={styles.row}>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Nom du chien ou du maître"
        placeholderTextColor={colors.muted} accessibilityLabel="Nom du chien ou du maître" maxLength={60}
        returnKeyType="search" onSubmitEditing={search} />
      <Button label="Chercher" onPress={search} disabled={busy} />
    </View>
    <View style={styles.row}>
      <TextInput style={styles.input} value={town} onChangeText={setTown} placeholder={result?.area || 'Ville ou commune'}
        placeholderTextColor={colors.muted} accessibilityLabel="Ville ou commune" maxLength={80}
        returnKeyType="search" onSubmitEditing={byTown} />
      <Button label="Par commune" onPress={byTown} disabled={busy} />
    </View>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" style={styles.button} onPress={locate} disabled={busy}>
        <Crosshair size={18} color={colors.brandPrimary} /><Text style={styles.link}>Autour de moi</Text>
      </Pressable>
      {!!criteria.zone && <Text style={styles.hint}>Environ 25 km</Text>}
      {!criteria.zone && !!result?.area && <Text style={styles.hint}>{result.area}</Text>}
    </View>
    {!!error && <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text>}
    {!!error && !busy && <Button label="Relancer la recherche" onPress={() => setCriteria(current => ({ ...current }))} />}
    {(demo?.enabled ?? result?.can_seed_demo) && (
      <Button label="Ajouter six profils de test ici" onPress={seed} disabled={busy} />
    )}
    {demoError && <Text style={styles.hint}>{demoError}</Text>}
    {__DEV__ && demo?.enabled === false && <Text style={styles.hint}>Pour créer les profils de test, lance Doggo avec le lanceur de développement et MongoDB en local.</Text>}
    {!!testEmail && <View>
      <Text style={styles.hint}>Compte de test de Camille et Rio pour accepter une invitation</Text>
      <Text style={styles.hint} selectable>{testEmail}</Text>
      <Text style={styles.hint} selectable>Mot de passe · BaladeDemo26!</Text>
    </View>}
    {busy || loading ? <ActivityIndicator color={colors.brandPrimary} />
      : result?.profiles.length === 0 && !error && <Text style={styles.hint}>Aucun profil de chien public trouvé.</Text>}
    {!loading && result?.profiles.map(dog => <View style={styles.card} key={dog.id} testID={`discover-dog-${dog.id}`}>
      <Pressable accessibilityRole="link" accessibilityLabel={`Voir la fiche de ${dog.name}`} style={styles.row}
        onPress={() => router.push({ pathname: '/member-dog/[id]', params: { id: dog.id } })}>
        <View style={styles.icon}><PawPrint size={24} color={colors.brandPrimary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.dogName}>{dog.name}{dog.demo ? ' · Profil de test' : ''}</Text>
          <Text style={styles.hint}>{formatDogAge(dog.age_months)} · Avec {dog.owner_name}</Text>
          {!!dog.area && <Text style={styles.hint}>{dog.area}</Text>}
        </View>
        <Text style={styles.link}>Voir ›</Text>
      </Pressable>
      {dog.friendship === 'friend' || dog.friendship === 'outgoing'
        ? <Text style={styles.link}>{dog.friendship === 'friend' ? 'Ami' : 'Invitation envoyée'}</Text>
        : <Button disabled={busy} onPress={() => friendAction(dog)}
            label={dog.friendship === 'incoming' ? 'Accepter l’invitation' : 'Ajouter en ami'} />}
    </View>)}
  </ScrollView>;
}

function Button({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" style={[styles.button, disabled && { opacity: 0.65 }]} disabled={disabled} onPress={onPress}>
    <Text style={styles.link}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  content: { paddingHorizontal: spacing.lg, gap: spacing.md },
  title: { fontSize: 28, fontWeight: '800', color: colors.onSurface },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: { flex: 1, minWidth: 0, minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong,
    borderRadius: radius.md, color: colors.onSurface, paddingHorizontal: spacing.md },
  button: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceTertiary },
  link: { fontWeight: '700', color: colors.brandPrimary },
  hint: { fontSize: 13, lineHeight: 18, color: colors.muted },
  card: { padding: spacing.md, gap: spacing.sm, backgroundColor: colors.surfaceSecondary,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceTertiary },
  dogName: { fontSize: 16, fontWeight: '800', color: colors.onSurface },
});
