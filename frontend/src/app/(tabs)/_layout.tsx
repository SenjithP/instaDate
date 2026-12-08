import { Redirect, Tabs } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import {
  ChatsBubbleIcon,
  DiscoverFlameIcon,
  LikesHeartIcon,
  ProfileUserIcon,
} from '../../components/AppIcons';
import { useAuth } from '../../context/AuthContext';
import { datingApi } from '../../services/datingApi';
import { colors, fonts } from '../../theme/tokens';

export default function TabsLayout() {
  const {
    isAuthenticated,
    isOnboardingComplete,
    isPhotoVerified,
    onboardingStep,
    isLoading,
  } = useAuth();
  const [likesCount, setLikesCount] = useState(0);
  const [unreadChats, setUnreadChats] = useState(0);

  useEffect(() => {
    if (!isAuthenticated || (!isOnboardingComplete && onboardingStep !== 'ONBOARDING_COMPLETED')) {
      return;
    }
    let active = true;
    async function loadBadges() {
      try {
        const [likesRes, chatsRes] = await Promise.all([
          datingApi.getLikes(),
          datingApi.getChats(),
        ]);
        if (!active) return;
        setLikesCount(likesRes.totalCount);
        setUnreadChats(
          chatsRes.conversations.reduce((sum, c) => sum + c.unreadCount, 0)
        );
      } catch {
        // Non-blocking badge fetch
      }
    }
    void loadBadges();
    const timer = setInterval(() => void loadBadges(), 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isAuthenticated, isOnboardingComplete, onboardingStep]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/" />;
  }

  if (!isOnboardingComplete && onboardingStep !== 'ONBOARDING_COMPLETED') {
    if (isPhotoVerified || onboardingStep === 'VERIFIED_COMPLETED') {
      return <Redirect href="/profile-preview" />;
    }
    if (onboardingStep === 'MEDIA_PROMPTS_COMPLETED') {
      return <Redirect href="/photo-verification" />;
    }
    return <Redirect href="/" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: '#8D6BB8',
        tabBarLabelStyle: {
          fontFamily: fonts.bold,
          fontSize: 11,
        },
        tabBarStyle: {
          backgroundColor: 'rgba(255, 255, 255, 0.96)',
          borderTopColor: '#E8D5FD',
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 84 : 64,
          paddingTop: 6,
          paddingBottom: Platform.OS === 'ios' ? 24 : 8,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <DiscoverFlameIcon size={22} color={String(color)} filled={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="radar"
        options={{
          title: 'Radar',
          tabBarIcon: ({ color, focused }) => (
            <LikesHeartIcon size={22} color={String(color)} filled={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="likes"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="chats"
        options={{
          title: 'Chats',
          tabBarBadge: unreadChats > 0 ? unreadChats : undefined,
          tabBarBadgeStyle: styles.badge,
          tabBarIcon: ({ color, focused }) => (
            <ChatsBubbleIcon size={22} color={String(color)} filled={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Me',
          tabBarIcon: ({ color, focused }) => (
            <ProfileUserIcon size={22} color={String(color)} filled={focused} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
  badge: {
    backgroundColor: colors.brandSecondary,
    color: '#FFFFFF',
    fontSize: 10,
    fontFamily: fonts.bold,
  },
});
