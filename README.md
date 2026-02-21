# NEXUS FORGE

Command center personal para ejecutar con foco extremo:
- Priorizador inteligente multi-factor (impacto, urgencia, confianza, complejidad y energía).
- Quantum Sprint Planner: optimiza automáticamente el lineup del sprint según capacidad, WIP, riesgo y throughput real.
- Tablero drag & drop para mover misiones entre backlog, ejecución y completado.
- Simulador what-if para recalibrar el motor de decisiones en tiempo real.
- Focus Reactor (25/50/90) con historial y racha de sesiones.
- Insights semanales con gráfica de foco + entrega.
- Command palette (`Ctrl/Cmd + K`) y atajos (`N`, `A`, `P`).
- Persistencia local automática (no pierdes estado al recargar).

## Ejecutar

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`.

## Build producción

```bash
npm run build
npm run preview
```

Abre `http://localhost:4173`.

## Versión móvil (Android)

Este proyecto ya está preparado con Capacitor (`android/` creado).

### Instalar APK por ADB inalámbrico

Script incluido:

```bash
./scripts/install-adb-wireless.sh 192.198.20.45:46539
```

Notas:
- Si `npx cap sync` falla por versión de Node, el script aplica sync manual de `dist/` a `android/app/src/main/assets/public`.
- Detecta `adb` en `PATH` o en `~/Android/Sdk/platform-tools/adb`.

### Generar APK debug (instalable para pruebas)

```bash
npm run mobile:apk:debug
```

APK generado en:
- `android/app/build/outputs/apk/debug/app-debug.apk`

### Generar APK release

```bash
npm run mobile:apk:release
```

APK generado en:
- `android/app/build/outputs/apk/release/app-release-unsigned.apk`

Nota: ese APK release es **unsigned**, debes firmarlo con tu keystore para distribución.

### Generar AAB para Play Store

```bash
npm run mobile:aab:release
```

Archivo generado en:
- `android/app/build/outputs/bundle/release/app-release.aab`

## Publicación con pago único

- En Google Play Console, configura la app como **de pago** y define un precio por país.
- Para apps nuevas, Play usa flujo de publicación con **Android App Bundle (AAB)**.

Referencias oficiales:
- https://support.google.com/googleplay/android-developer/answer/6334373
- https://developer.android.com/guide/app-bundle
