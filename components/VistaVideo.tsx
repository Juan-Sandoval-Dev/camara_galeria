import { StyleSheet, View } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";

export function VistaVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);

  return (
    <View style={styles.container}>
      <VideoView player={player} nativeControls style={styles.video} contentFit="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { height: 380, flexShrink: 1 },
  video: { flex: 1 },
});
