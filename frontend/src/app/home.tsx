import { Redirect } from 'expo-router';
import React from 'react';

export default function HomeRedirectRoute() {
  return <Redirect href="/(tabs)" />;
}
