# Game-shelf

App móvil híbrida (web empaquetada con **Capacitor**) para llevar el control de tu colección de videojuegos.
Funciona **100 % sin conexión** en Android y se distribuye como **APK**.

## Qué hace

- **Colección física (principal) y digital** en la misma app. Cada juego tiene plataforma, medio (físico/digital), estado y región (físicos) o tienda (digitales), precio, fecha de compra y notas.
- **Filtros**: medio (Todos / Físicos / Digitales), plataforma (chips con conteo), búsqueda por título, estudio o género, y orden (plataforma, título, año, recientes).
- **Tres vistas**: *Estante con lomos* (cada caja de pie sobre una repisa, coloreada por plataforma), *Estante con portadas* y *Mosaico*. La parte digital se muestra aparte, en una “biblioteca digital”.
- **Ficha del juego** con portada, datos básicos y sinopsis. Los datos pueden **escribirse a mano** o **traerse de TheGamesDB** (portada, fecha, desarrollador, editor, género, jugadores, sinopsis).
- **SQLite local**: toda la información vive en una base SQLite dentro del teléfono (`@capacitor-community/sqlite`).
- **Respaldo en tu Google Drive** (carpeta “Game-shelf”, últimos 10 respaldos) y **restauración** desde la app. Además, exportar/importar un archivo `.json` como alternativa.
- **Importación desde CSV** de inventarios existentes (Ajustes ▸ Importar desde CSV): mapea plataforma, región, estado (sellado/completo/solo disco), fechas, géneros, desarrolladores, editores, precio y sinopsis; crea las plataformas nuevas, omite duplicados y descarga las portadas desde `image_url_medium` (las que fallen quedan pendientes).
- Alta rápida con “Guardar y agregar otro”, plataformas personalizables y botón “atrás” de Android integrado.

## 1. Obtener el APK

### Opción A — GitHub Actions (la más simple, sin instalar nada)

1. Crea un repositorio **privado** en GitHub y sube esta carpeta completa.
2. En la pestaña **Actions** ejecuta **Build APK** (o haz push a `main`).
3. Al terminar, descarga el artefacto **Game-shelf-apk** → `Game-shelf.apk`.

También puedes crear una *tag* (`git tag v1.0.0 && git push --tags`) y el APK quedará en **Releases**.

### Opción B — Android Studio

1. `npm ci && npm run build && npx cap sync android`
2. Abre la carpeta `android/` con Android Studio → **Build ▸ Build APK(s)** (tipo *release*).
3. El APK queda en `android/app/build/outputs/apk/release/app-release.apk`.

### Opción C — Línea de comandos

Requisitos: Node 20+, JDK 21 y Android SDK (plataforma 36 y build-tools) con `ANDROID_HOME` definido.

```bash
npm ci
npm run apk:release     # build web + cap sync + gradlew assembleRelease
```

### Firma y actualizaciones

El APK se firma con `android/app/gameshelf.keystore` (alias `gameshelf`, contraseña `gameshelf`), incluido para que funcione de inmediato. Mientras uses **siempre la misma firma**, cada APK nuevo se instala **encima** del anterior y **conserva tus datos**.
Si el repositorio va a ser público o quieres tu propia llave, genera otra y pásala por variables de entorno / secretos de GitHub:

```bash
keytool -genkeypair -keystore mi.keystore -alias miapp -keyalg RSA -keysize 2048 -validity 12000
# KEYSTORE_PATH, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD
```

> Guarda bien tu keystore: si la pierdes, tendrás que desinstalar la app para instalar versiones nuevas (**respalda antes**).

## 2. Instalar en el teléfono

Copia el APK al teléfono, ábrelo y permite “instalar apps de origen desconocido” cuando Android lo pida.

## 3. Configuración inicial (opcional pero recomendada)

Todo en **Ajustes** (ícono de engranaje).

### TheGamesDB (portadas y datos)
1. Pide una API key gratuita en <https://forums.thegamesdb.net> (sección de API access).
2. Pégala en **Ajustes ▸ TheGamesDB** y guarda. Solo se usa cuando pulsas “Buscar datos en TheGamesDB” al agregar/editar un juego. La cuota gratuita es mensual.

### Respaldo en Google Drive
La app usa el flujo OAuth de “dispositivos de entrada limitada”: no necesita SHA-1, redirecciones ni servicios de Google en el APK. Es una configuración de una sola vez:

1. En <https://console.cloud.google.com> crea un proyecto.
2. **APIs y servicios ▸ Biblioteca**: habilita **Google Drive API**.
3. **Pantalla de consentimiento OAuth**: tipo *Externo*; agrega tu correo. Añade el alcance `.../auth/drive.file` y **publica la app** (estado “En producción”; es un alcance no sensible, no requiere verificación). Si la dejas en “Pruebas”, la sesión caduca a los 7 días.
4. **Credenciales ▸ Crear credenciales ▸ ID de cliente de OAuth** ▸ tipo **“Televisores y dispositivos de entrada limitada”**.
5. En la app: **Ajustes ▸ Respaldo en Google Drive**, pega *Client ID* y *Client secret* y pulsa **Conectar con Google**. Se muestra un código; ábrelo en `google.com/device`, inicia sesión y escribe el código.
6. Usa **Respaldar ahora** y **Restaurar…**. Los respaldos (`game-shelf-backup-AAAA-MM-DD_HHMM.json`, con portadas) quedan en la carpeta **Game-shelf** de tu Drive.

El permiso solicitado es `drive.file`: la app solo ve los archivos que ella misma crea.

## 4. Cómo está hecho

```
src/
  main.js            pantalla principal, filtros, vistas
  lib/db.js          SQLite (nativo en Android, sql.js en navegador para desarrollo)
  lib/backup.js      exportar / validar / restaurar (JSON)
  lib/tgdb.js        cliente de TheGamesDB
  lib/gdrive.js      OAuth device flow + Drive (subir, listar, descargar)
  lib/net.js         HTTP nativo (CapacitorHttp) con fallback a fetch
  ui/                estante, mosaico, ficha, formulario, ajustes
android/             proyecto nativo generado por Capacitor (ya configurado)
scripts/make-icons.mjs   regenera ícono y splash
```

**Tablas SQLite**: `platforms`, `games`, `covers` (portada JPEG en base64, cargada de forma perezosa solo para lo visible), `settings`, `meta`.
Las credenciales de Google y la API key viven en `settings` y **no se incluyen en los respaldos**.

### Desarrollo

```bash
npm run dev        # http://localhost:5173 — usa sql.js (SQLite en WebAssembly) en el navegador
npm run build      # genera dist/
npx cap sync android
```

## Notas

- Restaurar un respaldo **reemplaza** toda la colección actual (la app lo confirma antes).
- Portadas: se guardan redimensionadas (~420 px) para que la base y los respaldos sean ligeros.
- Android 7.0 (API 24) o superior.
