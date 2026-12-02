import { useEffect, useRef, useState } from "react";
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
  type CameraMode,
  type CameraType,
} from "expo-camera";
import { File } from "expo-file-system";
import { Asset, requestPermissionsAsync } from "expo-media-library";
import { StatusBar } from "expo-status-bar";
import { Alert, AppState, Button, Image, Linking, Platform, StyleSheet, Text, View } from "react-native";
import { VistaVideo } from "./components/VistaVideo";

type Captura = { uri: string; tipo: "foto" | "video" };
type Grabacion = "inactiva" | "iniciando" | "grabando" | "finalizando";
const textosVideo: Record<Grabacion, string> = {
  inactiva: "Grabar video",
  iniciando: "Iniciando video...",
  grabando: "Detener video",
  finalizando: "Finalizando video...",
};

export default function App() {
  const cameraRef = useRef<CameraView | null>(null);
  const camaraGrabando = useRef<CameraView | null>(null);
  const grabarAlMontar = useRef(false);
  const [permisoCamara, pedirCamara, consultarCamara] = useCameraPermissions();
  const [, pedirMicrofono, consultarMicrofono] = useMicrophonePermissions({ get: false });
  const [facing, setFacing] = useState<CameraType>("back");
  const [modo, setModo] = useState<CameraMode>("picture");
  const [ready, setReady] = useState(false);
  const [captura, setCaptura] = useState<Captura | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [grabacion, setGrabacion] = useState<Grabacion>("inactiva");
  const [audioHabilitado, setAudioHabilitado] = useState(false);
  const controlesBloqueados = grabacion !== "inactiva" || ocupado;

  useEffect(() => {
    const suscripcion = AppState.addEventListener("change", (estado) => {
      if (estado === "active") {
        void consultarCamara()
          .then((permiso) => {
            if (!permiso.granted) setReady(false);
          })
          .catch(() => {
            Alert.alert("Error", "No se pudo consultar el permiso de cámara");
          });
      }
    });
    return () => suscripcion.remove();
  }, [consultarCamara]);

  function cambiarLente() {
    if (controlesBloqueados) return;
    setReady(false);
    setFacing((actual) => (actual === "back" ? "front" : "back"));
  }

  function cambiarModo() {
    if (controlesBloqueados) return;
    setReady(false);
    setModo((actual) => (actual === "picture" ? "video" : "picture"));
  }

  async function tomarFoto() {
    const camara = cameraRef.current;
    if (!camara || !ready || ocupado) return;

    setOcupado(true);
    try {
      const foto = await camara.takePictureAsync();
      if (!foto?.uri) throw new Error("La cámara no devolvió una foto");
      setCaptura({ uri: foto.uri, tipo: "foto" });
    } catch {
      Alert.alert("Error", "No se pudo tomar la foto");
    } finally {
      setOcupado(false);
    }
  }

  async function iniciarVideo() {
    const camara = cameraRef.current;
    if (!camara || !ready || controlesBloqueados) return;

    setGrabacion("iniciando");
    try {
      let permiso = await consultarMicrofono();
      if (!permiso.granted && permiso.canAskAgain) permiso = await pedirMicrofono();
      if (!permiso.granted) {
        setGrabacion("inactiva");
        if (Platform.OS === "ios" && audioHabilitado) {
          setReady(false);
          setAudioHabilitado(false);
        }
        Alert.alert("Permiso", "El video con sonido requiere micrófono");
        return;
      }

      if (cameraRef.current !== camara) {
        throw new Error("La cámara dejó de estar disponible");
      }

      if (Platform.OS === "ios" && !audioHabilitado) {
        // iOS conecta el micrófono al configurar la sesión de video.
        grabarAlMontar.current = true;
        setReady(false);
        setAudioHabilitado(true);
        return;
      }

      await grabarVideo(camara);
    } catch {
      Alert.alert("Error", "No se pudo grabar el video");
      setGrabacion("inactiva");
    }
  }

  async function grabarVideo(camara: CameraView) {
    camaraGrabando.current = camara;
    try {
      const video = await camara.recordAsync({ maxDuration: 30, progressUpdateInterval: 0.1 });
      if (!video?.uri) throw new Error("La cámara no devolvió un video");
      setCaptura({ uri: video.uri, tipo: "video" });
    } catch {
      Alert.alert("Error", "No se pudo grabar el video");
    } finally {
      camaraGrabando.current = null;
      if (Platform.OS === "ios") {
        setReady(false);
        setAudioHabilitado(false);
      }
      setGrabacion("inactiva");
    }
  }

  function camaraLista() {
    if (grabarAlMontar.current && !audioHabilitado) return;
    setReady(true);
    const camara = cameraRef.current;
    if (grabarAlMontar.current && grabacion === "iniciando" && camara) {
      grabarAlMontar.current = false;
      void grabarVideo(camara);
    }
  }

  function errorDeCamara({ message }: { message: string }) {
    if (grabarAlMontar.current && !audioHabilitado) return;
    setReady(false);
    if (grabarAlMontar.current) {
      grabarAlMontar.current = false;
      setAudioHabilitado(false);
      setGrabacion("inactiva");
    }
    Alert.alert("No se pudo iniciar la cámara", message);
  }

  function detenerVideo() {
    const camara = camaraGrabando.current;
    if (grabacion !== "grabando" || !camara || camara !== cameraRef.current) return;
    camaraGrabando.current = null;
    setGrabacion("finalizando");
    camara.stopRecording();
  }

  async function guardarCaptura() {
    if (!captura || ocupado) return;

    setOcupado(true);
    try {
      const permiso = await requestPermissionsAsync(true);
      if (!permiso.granted) {
        Alert.alert("Permiso", "Autoriza guardar en la galería");
        return;
      }

      await Asset.create(captura.uri);
      setReady(false);
      setCaptura(null);
      Alert.alert("Guardado", "Busca el archivo en Fotos o Galería");
    } catch {
      Alert.alert("Error", "No se pudo guardar");
    } finally {
      setOcupado(false);
    }
  }

  function descartarCaptura() {
    if (!captura || ocupado) return;

    try {
      const archivo = new File(captura.uri);
      if (archivo.exists) archivo.delete();
      setReady(false);
      setCaptura(null);
    } catch {
      Alert.alert("Error", "No se pudo descartar el archivo");
    }
  }

  if (!permisoCamara) {
    return (
      <View style={styles.center}>
        <Text>Consultando permiso...</Text>
      </View>
    );
  }

  if (!permisoCamara.granted) {
    return (
      <View style={styles.center}>
        <Text>Se necesita permiso para usar la cámara.</Text>
        {permisoCamara.canAskAgain ? (
          <Button title="Permitir cámara" onPress={() => pedirCamara()} />
        ) : (
          <Button title="Abrir ajustes" onPress={() => Linking.openSettings()} />
        )}
      </View>
    );
  }

  if (captura) {
    return (
      <View style={styles.center}>
        <StatusBar style="dark" />
        <Text>{captura.tipo === "foto" ? "Revisar foto" : "Revisar video"}</Text>
        {captura.tipo === "foto" ? (
          <Image source={{ uri: captura.uri }} style={styles.image} resizeMode="contain" />
        ) : (
          <VistaVideo key={captura.uri} uri={captura.uri} />
        )}
        <Button title="Guardar en galería" onPress={guardarCaptura} disabled={ocupado} />
        <Button title="Descartar" onPress={descartarCaptura} disabled={ocupado} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <CameraView
        key={Platform.OS === "ios" ? `${facing}-${modo}-${audioHabilitado}` : undefined}
        ref={cameraRef}
        style={styles.camera}
        facing={facing}
        mode={modo}
        mute={Platform.OS === "ios" && !audioHabilitado}
        onCameraReady={camaraLista}
        onMountError={errorDeCamara}
        onRecordingProgress={() => {
          if (camaraGrabando.current) {
            setGrabacion((actual) => (actual === "iniciando" ? "grabando" : actual));
          }
        }}
      />
      <View style={styles.controls}>
        <Text style={styles.label}>{ready ? "Cámara lista" : "Iniciando..."}</Text>
        <Button
          title="Cambiar frontal/posterior"
          onPress={cambiarLente}
          disabled={controlesBloqueados}
        />
        <Button
          title={modo === "picture" ? "Pasar a video" : "Pasar a foto"}
          onPress={cambiarModo}
          disabled={controlesBloqueados}
        />
        {modo === "picture" ? (
          <Button title="Tomar foto" onPress={tomarFoto} disabled={!ready || ocupado} />
        ) : (
          <Button
            title={textosVideo[grabacion]}
            onPress={grabacion === "grabando" ? detenerVideo : iniciarVideo}
            disabled={grabacion !== "grabando" && (!ready || controlesBloqueados)}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#101820" },
  center: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "white" },
  camera: { flex: 1 },
  controls: { paddingBottom: 32 },
  label: { color: "white", textAlign: "center", padding: 18 },
  image: { height: 380, flexShrink: 1 },
});
