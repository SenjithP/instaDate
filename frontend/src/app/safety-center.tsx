import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import {
  datingApi,
  type BlockedUserItem,
  type TrustedContact,
} from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

export default function SafetyCenterRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [blocked, setBlocked] = useState<BlockedUserItem[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('Friend');

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  useEffect(() => {
    let active = true;
    void Promise.all([
      datingApi.getTrustedContacts(),
      datingApi.getBlockedUsers(),
    ])
      .then(([cRes, bRes]) => {
        if (!active) return;
        setContacts(cRes.contacts);
        setBlocked(bRes.blocked);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleAddContact = async () => {
    if (!name.trim() || !phone.trim()) return;
    try {
      const res = await datingApi.addTrustedContact({
        name: name.trim(),
        phone: phone.trim(),
        relation: relation.trim() || 'Friend',
      });
      setContacts((prev) => [...prev, res.contact]);
      setName('');
      setPhone('');
    } catch (err) {
      Alert.alert(
        'Cannot add contact',
        err instanceof Error ? err.message : 'Maximum 3 contacts allowed'
      );
    }
  };

  const handleDeleteContact = async (id: string) => {
    try {
      await datingApi.deleteTrustedContact(id);
      setContacts((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      Alert.alert(
        'Cannot remove contact',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const handleUnblock = async (targetUserId: string) => {
    try {
      await datingApi.unblockUser(targetUserId);
      setBlocked((prev) => prev.filter((b) => b.targetUserId !== targetUserId));
    } catch (err) {
      Alert.alert(
        'Cannot unblock user',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const handleSos = () => {
    Alert.alert(
      'Trigger Emergency SOS?',
      'This will log an emergency alert and notify your trusted contacts.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send SOS',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                const res = await datingApi.triggerSos({});
                Alert.alert(
                  'SOS Sent',
                  `Notified ${res.trustedContactsAlerted.length} trusted contact(s).`
                );
              } catch (err) {
                Alert.alert(
                  'SOS Failed',
                  err instanceof Error ? err.message : 'Unable to send SOS.'
                );
              }
            })();
          },
        },
      ]
    );
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + 10, paddingHorizontal: horizontalPadding },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={10}
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 28,
          },
        ]}
      >
        <Text style={styles.title}>Safety center</Text>

        {/* Trusted Contacts */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Trusted contacts ({contacts.length}/3)
          </Text>
          {contacts.map((c) => (
            <View key={c.id} style={styles.itemRow}>
              <View>
                <Text style={styles.itemTitle}>
                  {c.name} · {c.relation}
                </Text>
                <Text style={styles.itemSub}>{c.phone}</Text>
              </View>
              <Pressable onPress={() => void handleDeleteContact(c.id)}>
                <Text style={styles.removeText}>Remove</Text>
              </Pressable>
            </View>
          ))}

          {contacts.length < 3 && (
            <View style={styles.addForm}>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Name"
                placeholderTextColor="#9A71C4"
                style={styles.input}
              />
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="Phone number"
                placeholderTextColor="#9A71C4"
                keyboardType="phone-pad"
                style={styles.input}
              />
              <TextInput
                value={relation}
                onChangeText={setRelation}
                placeholder="Relation (e.g. Friend)"
                placeholderTextColor="#9A71C4"
                style={styles.input}
              />
              <Pressable
                onPress={() => void handleAddContact()}
                style={styles.addBtn}
              >
                <Text style={styles.addBtnText}>Add trusted contact</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Blocked List */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Blocked list ({blocked.length})</Text>
          {blocked.length === 0 ? (
            <Text style={styles.itemSub}>No blocked users.</Text>
          ) : (
            blocked.map((b) => (
              <View key={b.targetUserId} style={styles.itemRow}>
                <View>
                  <Text style={styles.itemTitle}>{b.name}</Text>
                  {b.reason && <Text style={styles.itemSub}>{b.reason}</Text>}
                </View>
                <Pressable onPress={() => void handleUnblock(b.targetUserId)}>
                  <Text style={styles.unblockText}>Unblock</Text>
                </Pressable>
              </View>
            ))
          )}
        </View>

        {/* Emergency SOS */}
        <Pressable onPress={handleSos} style={styles.sosBtn}>
          <Text style={styles.sosBtnText}>Emergency SOS</Text>
          <Text style={styles.sosSubText}>
            Alert trusted contacts immediately
          </Text>
        </Pressable>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholder: { width: 36, height: 36 },
  content: {
    paddingTop: 8,
    gap: 14,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 16,
    gap: 10,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    color: colors.brandPrimary,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F3E7FE',
  },
  itemTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  itemSub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  removeText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: '#BE123C',
  },
  unblockText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.brandSecondary,
  },
  addForm: {
    marginTop: 6,
    gap: 8,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    backgroundColor: '#FAF5FF',
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textPrimary,
  },
  addBtn: {
    marginTop: 4,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
    paddingVertical: 11,
    alignItems: 'center',
  },
  addBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  sosBtn: {
    marginTop: 8,
    borderRadius: 20,
    backgroundColor: '#BE123C',
    paddingVertical: 16,
    alignItems: 'center',
  },
  sosBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  sosSubText: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#FFE4E6',
  },
});
