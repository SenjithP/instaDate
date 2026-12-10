import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../components/ui/ResponsiveContainer';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { SurfaceCard } from '../components/ui/SurfaceCard';
import { datingApi, type ChatConversation } from '../services/datingApi';
import { getConnectedSocket } from '../services/socketClient';
import { colors, fonts, shadows } from '../theme/tokens';

function formatShortTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')} left`;
}

export function ChatsListScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const loadChats = useCallback(async () => {
    try {
      const res = await datingApi.getChats();
      setConversations(res.conversations);
    } catch {
      // Non-blocking chat list fetch
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadChats();
    }, [loadChats])
  );

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;
    void getConnectedSocket().then((sock) => {
      if (!sock || !active) return;
      const onRefresh = () => void loadChats();
      sock.on('new_message', onRefresh);
      sock.on('match_created', onRefresh);
      cleanup = () => {
        sock.off('new_message', onRefresh);
        sock.off('match_created', onRefresh);
      };
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [loadChats]);

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <ScrollView
        style={styles.flex}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadChats();
            }}
            tintColor={colors.brandPrimary}
          />
        }
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 20,
            paddingHorizontal: horizontalPadding,
            paddingBottom: 30,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer>
        <Text style={styles.title}>Chats</Text>

        {loading ? (
          <View style={{ marginTop: 8 }}>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </View>
        ) : conversations.length === 0 ? (
          <SurfaceCard style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No matches yet</Text>
            <Text style={styles.emptySub}>
              Turn Discovery ON on Home or Radar to meet people nearby.
            </Text>
          </SurfaceCard>
        ) : (
          <>
            <Text style={styles.sectionLabel}>New matches</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.avatarsRow}
            >
              {conversations.map((c) => (
                <Pressable
                  key={`av-${c.matchId}`}
                  onPress={() =>
                    router.push(
                      `/chat/${encodeURIComponent(c.matchId)}?peerId=${encodeURIComponent(c.peer.id)}&peerName=${encodeURIComponent(c.peer.name)}&verified=${String(c.peer.isPhotoVerified)}`
                    )
                  }
                  style={styles.avatarItem}
                >
                  <View style={styles.avatarCircle}>
                    {c.peer.primaryPhotoUrl ? (
                      <Image
                        source={{ uri: c.peer.primaryPhotoUrl }}
                        style={styles.avatarImg}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.avatarName} numberOfLines={1}>
                    {c.peer.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.listStack}>
              {conversations.map((conv) => (
                <AnimatedPressable
                  key={conv.matchId}
                  onPress={() =>
                    router.push(
                      `/chat/${encodeURIComponent(conv.matchId)}?peerId=${encodeURIComponent(conv.peer.id)}&peerName=${encodeURIComponent(conv.peer.name)}&verified=${String(conv.peer.isPhotoVerified)}`
                    )
                  }
                  style={[styles.chatRow, shadows.card]}
                >
                  <View style={styles.rowAvatar}>
                    {conv.peer.primaryPhotoUrl ? (
                      <Image
                        source={{ uri: conv.peer.primaryPhotoUrl }}
                        style={styles.avatarImg}
                      />
                    ) : null}
                  </View>

                  <View style={styles.rowBody}>
                    <View style={styles.rowHeader}>
                      <Text style={styles.rowName}>{conv.peer.name}</Text>
                      <Text style={styles.rowStatus}>
                        {conv.status === 'CONFIRMED'
                          ? 'Date confirmed'
                          : conv.status === 'INVITE_SENT'
                            ? 'Invite sent'
                            : formatShortTimer(conv.remainingSeconds)}
                      </Text>
                    </View>
                    <Text style={styles.rowPreview} numberOfLines={1}>
                      {conv.lastMessage?.text ?? 'Say hi or plan an instant date'}
                    </Text>
                  </View>

                  {conv.unreadCount > 0 && (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadText}>{conv.unreadCount}</Text>
                    </View>
                  )}
                </AnimatedPressable>
              ))}
            </View>
          </>
        )}
        </ResponsiveContainer>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: { flexGrow: 1 },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 18,
  },
  center: {
    marginTop: 60,
    alignItems: 'center',
  },
  emptyCard: {
    marginTop: 40,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 22,
    alignItems: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.brandPrimary,
  },
  emptySub: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
    marginBottom: 10,
  },
  avatarsRow: {
    gap: 14,
    paddingBottom: 16,
  },
  avatarItem: {
    alignItems: 'center',
    width: 64,
  },
  avatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#E2C8FD',
    borderWidth: 2,
    borderColor: colors.brandSecondary,
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarName: {
    marginTop: 4,
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  listStack: {
    gap: 10,
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 12,
    gap: 12,
  },
  rowAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E2C8FD',
    overflow: 'hidden',
  },
  rowBody: { flex: 1 },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  rowStatus: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
    color: colors.brandSecondary,
  },
  rowPreview: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.brandSecondary,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  unreadText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
});
