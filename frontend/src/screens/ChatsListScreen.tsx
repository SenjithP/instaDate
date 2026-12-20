import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState, useRef } from 'react';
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
import { useAuth } from '../context/AuthContext';
import { datingApi, type ChatConversation } from '../services/datingApi';
import { getConnectedSocket } from '../services/socketClient';
import { colors, fonts, shadows } from '../theme/tokens';
import { useNetInfo } from '@react-native-community/netinfo';
import { draftStorage } from '../services/draftStorage';

export function ChatsListScreen() {
  const { user } = useAuth();
  const cacheKey = user?.id ? `cachedChatsList_${user.id}` : null;
  return <AccountChats key={cacheKey} cacheKey={cacheKey} />;
}

function AccountChats({ cacheKey }: { cacheKey: string | null }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const netInfo = useNetInfo();
  const isOnline = netInfo.isConnected ?? true;

  const [conversations, setConversations] = useState<ChatConversation[] | null>(null);
  const [cachedConversations, setCachedConversations] = useState<ChatConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'planned'>('all');
  const requestId = useRef(0);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const loadChats = useCallback(async (isRefresh = false) => {
    if (!cacheKey) return;
    const id = ++requestId.current;
    try {
      if (!isRefresh) {
        setLoading(true);
      }
      setError(null);
      const res = await datingApi.getChats();
      if (id !== requestId.current) return;
      setConversations(res.conversations);
      // A cache write failure must not turn a successful refresh into a fetch error.
      await draftStorage.setItem(cacheKey, JSON.stringify(res.conversations)).catch(() => {});
    } catch (err) {
      if (id === requestId.current) {
        setError(err instanceof Error ? err.message : 'Failed to load chats. Check connection and retry.');
      }
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [cacheKey]);

  useFocusEffect(
    useCallback(() => {
      void loadChats(false);
    }, [loadChats])
  );

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;
    void getConnectedSocket().then((sock) => {
      if (!sock || !active) return;
      const onRefresh = () => void loadChats(false);
      sock.on('new_message', onRefresh);
      sock.on('match_created', onRefresh);
      sock.on('match_unmatched', onRefresh);
      cleanup = () => {
        sock.off('new_message', onRefresh);
        sock.off('match_created', onRefresh);
        sock.off('match_unmatched', onRefresh);
      };
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [loadChats]);

  // Also load user-scoped cached data on mount / user switch for offline support
  useEffect(() => {
    let active = true;
    const loadCache = async () => {
      if (!cacheKey) return;
      try {
        const cached = await draftStorage.getItem(cacheKey);
        if (!active) return;
        if (cached) {
          const parsed = JSON.parse(cached) as ChatConversation[];
          setCachedConversations(parsed);
        } else {
          setCachedConversations([]);
        }
      } catch {
        if (active) {
          setCachedConversations([]);
        }
      }
    };
    void loadCache();
    return () => {
      active = false;
      requestId.current += 1;
    };
  }, [cacheKey]);

  // An empty server list is authoritative, including after the last unmatch.
  const displayedConversations = conversations ?? cachedConversations;

  const filteredConversations = activeTab === 'planned'
    ? displayedConversations.filter(c => c.status === 'INVITE_SENT' || c.status === 'CONFIRMED')
    : displayedConversations;

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      {/* Offline banner */}
      {!isOnline && (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineText}>You&apos;re offline — showing cached conversations</Text>
        </View>
      )}

      {/* Error banner with retry */}
      {error && !loading && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText} numberOfLines={2}>{error}</Text>
          <Pressable onPress={() => void loadChats(true)} style={styles.retryBtn}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      )}

      <ScrollView
        style={styles.flex}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadChats(true);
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

        {/* Tab bar for All / Planned Dates */}
        <View style={styles.tabBar}>
          <Pressable
            onPress={() => setActiveTab('all')}
            style={[
              styles.tabBtn,
              activeTab === 'all' && styles.tabBtnActive,
            ]}
          >
            <Text style={[
              styles.tabBtnText,
              activeTab === 'all' && styles.tabBtnTextActive,
            ]}>
              All
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab('planned')}
            style={[
              styles.tabBtn,
              activeTab === 'planned' && styles.tabBtnActive,
            ]}
          >
            <Text style={[
              styles.tabBtnText,
              activeTab === 'planned' && styles.tabBtnTextActive,
            ]}>
              Planned Dates
            </Text>
          </Pressable>
        </View>

        {loading && displayedConversations.length === 0 ? (
          <View style={{ marginTop: 8 }}>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </View>
        ) : displayedConversations.length === 0 ? (
          <SurfaceCard style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No matches yet</Text>
            <Text style={styles.emptySub}>
              Turn Discovery ON on Home or Radar to meet people nearby.
            </Text>
          </SurfaceCard>
        ) : (
          <>
            {activeTab === 'all' && (
              <>
                <Text style={styles.sectionLabel}>New matches</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.avatarsRow}
                >
                  {displayedConversations.map((c) => (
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
              </>
            )}

            <View style={styles.listStack}>
              {filteredConversations.map((conv) => (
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
                            : 'Active'}
                      </Text>
                    </View>
                    {/* Planned date info for INVITE_SENT or CONFIRMED status */}
                    {(conv.scheduledTime || conv.venueName) && (
                      <Text style={styles.plannedDateInfo} numberOfLines={1}>
                        {conv.venueName ? `${conv.venueName} • ` : ''}
                        {conv.scheduledTime
                          ? new Date(conv.scheduledTime).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </Text>
                    )}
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

            {/* Show cached indicator when using cached data offline */}
            {!isOnline && cachedConversations.length > 0 && conversations === null && (
              <SurfaceCard style={styles.cachedCard}>
                <Text style={styles.cachedText}>
                  Showing {cachedConversations.length} cached conversation{cachedConversations.length !== 1 ? 's' : ''}.
                  Pull to refresh when back online.
                </Text>
              </SurfaceCard>
            )}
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
  plannedDateInfo: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.textMuted,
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
  // New styles for Phase 9B
  offlineBanner: {
    backgroundColor: '#FFF3E0',
    borderBottomWidth: 1,
    borderBottomColor: '#FFE0B2',
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  offlineText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#E65100',
  },
  errorBanner: {
    backgroundColor: '#FFEBEE',
    borderBottomWidth: 1,
    borderBottomColor: '#FFCDD2',
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#C62828',
    flex: 1,
    marginRight: 12,
  },
  retryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  retryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2C9F9',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: colors.brandPrimary,
  },
  tabBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  tabBtnTextActive: {
    color: '#FFFFFF',
  },
  cachedCard: {
    marginTop: 16,
    backgroundColor: '#FFF8E1',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FFE082',
    padding: 14,
  },
  cachedText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#F57F17',
    textAlign: 'center',
  },
});
