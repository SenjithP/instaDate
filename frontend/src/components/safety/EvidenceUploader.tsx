import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { datingApi } from '../../services/datingApi';
import { colors, fonts } from '../../theme/tokens';

interface EvidenceUploaderProps {
  category: 'safety-evidence' | 'moderation-appeals';
  evidenceUrls: string[];
  onChange: (urls: string[]) => void;
  onUploadingChange?: (uploading: boolean) => void;
  onFailedUploadChange?: (hasFailed: boolean) => void;
  contextKey?: string;
  maxFiles?: number;
  testIDPrefix?: string;
}

export function EvidenceUploader({
  category,
  evidenceUrls,
  onChange,
  onUploadingChange,
  onFailedUploadChange,
  contextKey = 'default',
  maxFiles = 5,
  testIDPrefix = 'evidence',
}: EvidenceUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const [failedAsset, setFailedAsset] = useState<{
    uri: string;
    mimeType: string;
    fileName: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeContextRef = useRef(contextKey);
  const prevContextRef = useRef(contextKey);
  const onUploadingChangeRef = useRef(onUploadingChange);
  const onFailedUploadChangeRef = useRef(onFailedUploadChange);

  useEffect(() => {
    onUploadingChangeRef.current = onUploadingChange;
    onFailedUploadChangeRef.current = onFailedUploadChange;
  }, [onUploadingChange, onFailedUploadChange]);

  useEffect(() => {
    activeContextRef.current = contextKey;
    if (prevContextRef.current === contextKey) return;
    prevContextRef.current = contextKey;
    const t = setTimeout(() => {
      setUploading(false);
      setFailedAsset(null);
      setErrorMsg(null);
      onUploadingChangeRef.current?.(false);
      onFailedUploadChangeRef.current?.(false);
    }, 0);
    return () => clearTimeout(t);
  }, [contextKey]);

  const uploadAsset = async (asset: {
    uri: string;
    mimeType: string;
    fileName: string;
  }) => {
    const uploadContext = contextKey;
    setUploading(true);
    onUploadingChangeRef.current?.(true);
    onFailedUploadChangeRef.current?.(false);
    setErrorMsg(null);
    setFailedAsset(null);
    try {
      const sig = await datingApi.getEvidenceUploadSignature(category);
      if (activeContextRef.current !== uploadContext) return;
      const formData = new FormData();
      if (Platform.OS === 'web') {
        const blob = await (await fetch(asset.uri)).blob();
        formData.append('file', blob, asset.fileName);
      } else {
        formData.append('file', {
          uri: asset.uri,
          type: asset.mimeType,
          name: asset.fileName,
        } as unknown as Blob);
      }
      formData.append('api_key', sig.apiKey);
      formData.append('timestamp', String(sig.timestamp));
      formData.append('signature', sig.signature);
      formData.append('folder', sig.folder);
      formData.append('type', 'authenticated');

      const res = await fetch(sig.uploadUrl, {
        method: 'POST',
        body: formData,
      });
      if (activeContextRef.current !== uploadContext) return;
      if (!res.ok) {
        throw new Error('Upload failed. Please retry.');
      }
      const data = (await res.json()) as { secure_url?: string };
      if (activeContextRef.current !== uploadContext) return;
      if (!data.secure_url) {
        throw new Error('Upload did not return a secure file URL.');
      }
      onChange([...evidenceUrls, data.secure_url]);
    } catch (err) {
      if (activeContextRef.current !== uploadContext) return;
      setFailedAsset(asset);
      onFailedUploadChangeRef.current?.(true);
      setErrorMsg(
        err instanceof Error ? err.message : 'Evidence upload failed.'
      );
    } finally {
      if (activeContextRef.current === uploadContext) {
        setUploading(false);
        onUploadingChangeRef.current?.(false);
      }
    }
  };

  const handlePick = async () => {
    if (uploading || evidenceUrls.length >= maxFiles) return;
    const pickContext = contextKey;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (activeContextRef.current !== pickContext) return;
    if (!perm.granted) {
      setErrorMsg('Photo library permission is required to attach evidence.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (activeContextRef.current !== pickContext) return;
    if (result.canceled || !result.assets?.[0]) return;
    const picked = result.assets[0];
    await uploadAsset({
      uri: picked.uri,
      mimeType: picked.mimeType ?? 'image/jpeg',
      fileName: picked.fileName ?? `evidence_${Date.now()}.jpg`,
    });
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Optional Evidence ({evidenceUrls.length}/{maxFiles})</Text>
      <Pressable
        onPress={() => void handlePick()}
        disabled={uploading || evidenceUrls.length >= maxFiles}
        style={styles.attachBtn}
        testID={`${testIDPrefix}-attach-btn`}
      >
        <Text style={styles.attachBtnText}>
          {uploading ? 'Uploading evidence...' : 'Attach Screenshot / Photo'}
        </Text>
      </Pressable>

      {errorMsg ? (
        <View style={styles.errorBox} testID={`${testIDPrefix}-error-box`}>
          <Text style={styles.errorText}>{errorMsg}</Text>
          {failedAsset ? (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable
                onPress={() => void uploadAsset(failedAsset)}
                style={styles.retryBtn}
                testID={`${testIDPrefix}-retry-btn`}
              >
                <Text style={styles.retryText}>Retry Upload</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setFailedAsset(null);
                  setErrorMsg(null);
                  onFailedUploadChange?.(false);
                }}
                style={styles.retryBtn}
                testID={`${testIDPrefix}-discard-failed-btn`}
              >
                <Text style={styles.removeText}>Discard Failed File</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {evidenceUrls.map((url, idx) => (
        <View key={url} style={styles.fileRow} testID={`${testIDPrefix}-file-${idx}`}>
          <Text style={styles.fileName} numberOfLines={1}>
            Evidence #{idx + 1} attached
          </Text>
          <Pressable
            onPress={() => onChange(evidenceUrls.filter((u) => u !== url))}
            testID={`${testIDPrefix}-remove-${idx}`}
          >
            <Text style={styles.removeText}>Remove</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  label: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  attachBtn: {
    borderWidth: 1,
    borderColor: '#D8B4FE',
    backgroundColor: '#FAF5FF',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  attachBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    padding: 10,
    gap: 6,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#B91C1C',
  },
  retryBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#DC2626',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  retryText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  fileRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F3E8FF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  fileName: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textPrimary,
    flex: 1,
  },
  removeText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#DC2626',
  },
});
