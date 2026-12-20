import * as Native from 'react-native';

// React Native exports these components through lazy getters. Resolve them during
// suite setup so a cold transform is not charged to the first user interaction.
for (const name of [
  'ActivityIndicator', 'Animated', 'KeyboardAvoidingView', 'Modal', 'Pressable',
  'RefreshControl', 'ScrollView', 'Text', 'TextInput', 'View',
] as const) {
  void Native[name];
}
