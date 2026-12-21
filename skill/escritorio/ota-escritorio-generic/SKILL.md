---
name: ota-escritorio-generic
version: 1.1.0
description: Patrón OTA (auto-update) para apps de escritorio con backend propio, instalador silencioso en Windows, publicación local sin funciones pagadas de GitHub y verificación SHA-256. Usar al implementar o mantener actualización automática sin reinstalar a mano, al publicar una versión nueva, o cuando el OTA no detecta, descarga o instala.
---

# SKILL: OTA de escritorio — Plantilla genérica

## Resumen

Patrón estándar para actualizar una app de escritorio (Electron empaquetado con
`electron-builder`, instalador NSIS o portable) sin que el usuario reinstale a
mano: el backend anuncia la versión vigente, la app compara versiones, descarga
el ejecutable publicado en GitHub Releases, verifica tamaño y SHA-256, se cierra
y un asistente estático instala en silencio (o reemplaza el portable) y relanza.

No es OTA móvil: aquí no hay APK, `versionCode` ni FileProvider. Tampoco es
actualización de contenido web ni `electron-updater` conectado a un proveedor
externo. Todo lo específico del proyecto (repositorio, productos, nombres de
archivos, rutas, URLs) vive en el `ADAPTER.md` + configuración del proyecto,
nunca en esta plantilla.

La publicación usa **solo funciones gratuitas de GitHub**: un repositorio
público, sus Releases y el CLI `gh` ejecutado desde el equipo que empaqueta. No
depende de GitHub Actions, minutos de CI, runners de pago, Packages ni Pages
privadas.

## Cuándo usarla

- La app se distribuye fuera de una tienda y debe recibir versiones nuevas sin
  reinstalación manual.
- Hay que publicar una versión del escritorio y actualizar el canal estable.
- El OTA no detecta la versión, falla la descarga, el hash no coincide o el
  instalador no relanza la app.

Para Android usar `skill/movil/ota-android-generic`; no mezclar ambos patrones.

## Variables del proyecto

| Variable | Descripción | Ejemplo |
|----------|-------------|---------|
| `{{repo}}` | Repositorio de GitHub que publica los ejecutables | `usuario/mi-app` |
| `{{release_version}}` | Release inmutable por versión | `escritorio-v1.2.3` |
| `{{release_canal}}` | Release estable con el manifiesto vigente | `canal-ota` |
| `{{manifest_asset}}` | Nombre del manifiesto en el canal | `ota-escritorio.json` |
| `{{manifest_url}}` | URL directa HTTPS del manifiesto | `https://github.com/{{repo}}/releases/download/{{release_canal}}/{{manifest_asset}}` |
| `{{backend_url}}` | Base pública del backend | `https://mi-servidor.com` |
| `{{endpoint_ota}}` | Endpoint público de consulta de versión | `/api/v1/escritorio/actualizacion` |
| `{{productos}}` | Claves de producto que atiende el canal | `miapp`, `otrapp` |
| `{{plataforma}}` | Plataforma soportada | `win32` |
| `{{comando_empaquetar}}` | Script que genera instalador y portable | `npm run empaquetar` |
| `{{ruta_artefactos}}` | Carpeta de salida del empaquetado | `release/` |
| `{{patron_instalador}}` | Ruta plantilla del instalador NSIS | `release/miapp/MiApp-Setup-{{version}}.exe` |
| `{{patron_portable}}` | Ruta plantilla del ejecutable portable | `release/miapp/MiApp-Portable-{{version}}.exe` |
| `{{ruta_ejecutable}}` | Ejecutable instalado que se relanza | `%LOCALAPPDATA%\Programs\MiApp\MiApp.exe` |
| `{{log_ota}}` | Bitácora local del asistente | `%APPDATA%\MiApp\ota\ota-instalacion.log` |
| `{{ttl_cache}}` | Segundos que el backend cachea el manifiesto | `60` |
| `{{max_bytes}}` | Tope de descarga del ejecutable | `536870912` (512 MB) |

## 🔧 MAPEO DEL PROYECTO (llenar en el ADAPTER antes de usar)

```yaml
# ─── Publicación ─────────────────────────────────────────
repo:                    # owner/repo de GitHub (debe ser público)
repo_publico:            # true: Releases descargables sin token y gratis
publicacion:             # local con gh CLI desde el equipo; sin GitHub Actions
release_version:         # escritorio-v<version>
release_canal:           # canal estable, p.ej. canal-ota
manifest_asset:          # ota-escritorio.json
manifest_url:            # URL HTTPS directa del manifiesto
hosts_permitidos:        # [github.com, objects.githubusercontent.com, release-assets.githubusercontent.com]

# ─── Backend ─────────────────────────────────────────────
backend_file:            # archivo donde se registra el endpoint
endpoint_ota:            # ruta pública de solo lectura
productos:               # claves válidas de producto
plataformas:             # plataformas válidas (win32)
ttl_cache:               # segundos de caché del manifiesto

# ─── Escritorio ──────────────────────────────────────────
app_dir:                 # carpeta del proyecto Electron
version_source:          # package.json + package-lock.json (app.getVersion())
main_file:               # proceso principal (OTA fuera del renderer)
preload_file:            # puente IPC mínimo
helper_file:             # copia de scripts/ota-ayudante.ps1
log_ota:                 # ruta de la bitácora local
intervalo_chequeo:       # 60000 ms (más al arrancar y al enfocar)
install_mode:            # nsis por usuario o portable
```

---

## Arquitectura general

```
┌────────────────────┐   GET {{endpoint_ota}}?...     ┌──────────────────┐
│ App de escritorio  │ ─────────────────────────────► │ Backend          │
│ (proceso principal)│ ◄───────────────────────────── │ valida y cachea  │
└─────────┬──────────┘   ¿hay_actualizacion?, URLs    └────────┬─────────┘
          │                                                     │ lee HTTPS
          │ versión nueva                                      ▼
          │                                          ┌──────────────────────┐
          ▼                                          │ GitHub Releases      │
┌────────────────────┐   HTTPS (solo hosts oficiales)│ canal-ota: manifiesto│
│ Descarga a temporal│ ─────────────────────────────►│ versión: 4 .exe      │
└─────────┬──────────┘                                └──────────────────────┘
          │ verifica tamaño + SHA-256
          ▼
┌────────────────────┐   cierra app y pasa rutas por variables de entorno
│ Asistente estático │ ─────────────────────────────► instala NSIS /S o
│ ota-ayudante.ps1   │ ◄───────────────────────────── reemplaza portable y relanza
└────────────────────┘
```

Regla de oro: la versión publicada y el manifiesto se suben **antes** de
actualizar el canal estable; el escritorio nunca debe ver una versión a medias.

---

## 1. Backend: endpoint público de versión

- Expón `GET {{endpoint_ota}}?producto=<clave>&version=<actual>&plataforma=win32`.
  Es público, de solo lectura y no requiere sesión.
- Valida producto, versión (formato semver) y plataforma **antes** de consultar
  GitHub. Entrada inválida devuelve `400`; producto o plataforma desconocidos,
  `404`; fallo del canal, `503` con mensaje claro.
- Lee `{{manifest_url}}` por HTTPS con timeout, tope de bytes de respuesta y
  lista exacta de hosts permitidos también en redirecciones. No aceptes
  credenciales en la URL ni esquemas distintos de HTTPS (salvo `localhost` en
  pruebas de desarrollo).
- Valida el manifiesto antes de usarlo: `version` válida, `productos[clave]`
  con `instalador` y/o `portable`, cada artefacto con `nombre`, `url` HTTPS
  dentro de `https://github.com/{{repo}}/releases/download/{{release_version}}/`,
  `tamano` entero positivo dentro del tope y `sha256` de 64 hexadecimales.
- Cachea el manifiesto `{{ttl_cache}}` segundos y usa *single-flight* para que
  varias consultas simultáneas no golpeen GitHub a la vez. El caché debe
  guardar la URL consultada para no mezclar canales en pruebas.
- Compara versiones numéricamente (`1.10.0 > 1.9.0`), tratando prelanzamientos
  (`-beta.1`) como menores que la versión estable e ignorando metadatos `+build`.
  Si la publicada es igual o menor que la instalada, responde
  `hay_actualizacion: false` y no devuelve instaladores.
- Respuesta mínima:

```json
{
  "producto": "miapp",
  "version_actual": "1.2.2",
  "version_disponible": "1.2.3",
  "hay_actualizacion": true,
  "notas": "Corrige ...",
  "publicado_en": "2026-01-15T12:00:00Z",
  "instalador": {
    "nombre": "MiApp-Setup-1.2.3.exe",
    "url": "https://github.com/usuario/mi-app/releases/download/escritorio-v1.2.3/MiApp-Setup-1.2.3.exe",
    "tamano": 88000000,
    "sha256": "<64 hexadecimales>"
  },
  "portable": {
    "nombre": "MiApp-Portable-1.2.3.exe",
    "url": "https://github.com/usuario/mi-app/releases/download/escritorio-v1.2.3/MiApp-Portable-1.2.3.exe",
    "tamano": 80000000,
    "sha256": "<64 hexadecimales>"
  }
}
```

- No confíes en el renderer ni en cabeceras del cliente para decidir la versión:
  la comparación y la validación de URLs son del backend y se repiten en el
  cliente.

## 2. Manifiesto y publicación

- El repositorio que hospeda los Releases debe ser **público**: la app y el
  backend descargan sin credenciales y las Releases de repos públicos no tienen
  costo. El script de publicación se niega a usar un repositorio privado; si el
  proyecto debe seguir privado, publica los artefactos en un hosting HTTPS
  propio y ajusta `{{manifest_url}}`, `hosts_permitidos` y la URL base del
  cliente. No pongas tokens de GitHub dentro de la app.
- Cada versión se publica en una release inmutable `{{release_version}}` con
  los ejecutables y una copia del manifiesto. Si la release ya existe, no la
  reemplaces: sube la versión.
- El canal estable `{{release_canal}}` contiene solo `{{manifest_asset}}`; el
  backend lee siempre ese archivo. Así la URL del canal no cambia entre
  versiones.
- Genera el manifiesto con `scripts/generar_ota_manifest.cjs` a partir de los
  artefactos reales ya empaquetados (ver más abajo). Nunca escribas tamaños o
  hashes a mano.
- **Publica desde tu equipo, sin GitHub Actions.** El script
  `scripts/publicar_ota_escritorio.ps1` usa el CLI gratuito `gh` con la sesión
  local (`gh auth login`) y no consume minutos ni requiere plan de pago. No
  agregues workflows de Actions para publicar: en repos privados se facturan y
  en cuentas con bloqueo de facturación ni siquiera corren.
- Orden de publicación:
  1. Empaqueta y ejecuta pruebas.
  2. Genera el manifiesto con `OTA_BASE_URL` apuntando a la release nueva.
  3. Revisa el plan con `-Simular` y después publica la release versionada con
     los ejecutables y el manifiesto.
  4. Comprueba que todos los activos están descargables y que su tamaño y
     SHA-256 coinciden con el manifiesto.
  5. Sube el manifiesto al canal estable al final y verifica su SHA-256.
  6. Si cambió el backend, despliega (aparte, con tu proveedor de hosting) y
     verifica `/salud` y el endpoint OTA.
- El script hace los pasos 3 a 5 en ese orden: valida que el manifiesto coincida
  con los archivos reales (nombre, URL, tamaño y SHA-256), aborta si la release
  ya existe, crea la release con todos los archivos, compara los tamaños de los
  activos publicados, actualiza el canal con `--clobber` y descarga el
  manifiesto del canal para comparar su SHA-256. Si falla la verificación de la
  release recién creada, intenta borrarla y no toca el canal.

```powershell
# Desde la raíz del escritorio, con el manifiesto ya generado
pwsh -File scripts/publicar_ota_escritorio.ps1 -Config ota.config.json -Simular
pwsh -File scripts/publicar_ota_escritorio.ps1 -Config ota.config.json
```

## 3. Cliente de escritorio (Electron)

- Mantén toda la lógica OTA en el **proceso principal**. El renderer solo pide
  estado, búsqueda, inicio de descarga/instalación y cancelación por IPC con
  canales acotados; valida el remitente (`event.senderFrame`) y no expongas
  `ipcRenderer` completo desde el preload.
- La versión instalada sale de `app.getVersion()` (empaquetado) o de
  `package.json` en desarrollo. No la escribas a mano en otro archivo.
- Bloquea una segunda instancia (`app.requestSingleInstanceLock()`) para que dos
  ventanas no descarguen o instalen a la vez.
- Consulta al arrancar, al recuperar foco/visibilidad y cada 60 segundos. Usa
  un contador de generación para descartar respuestas viejas si el usuario
  vuelve a buscar; una consulta en curso no debe pisar un estado más nuevo.
- En producción empaquetada usa solo `{{backend_url}}`. No permitas cambiar el
  servidor desde el renderer ni banderas de pruebas: una app empaquetada debe
  ignorar `E2E`/simuladores y usar siempre HTTPS oficial.
- Descarga el artefacto elegido (instalador si está instalada; portable si la
  app corre como portable) con timeout de conexión, de inactividad y total,
  tope `{{max_bytes}}`, máximo de redirecciones y validación de cada salto
  contra `hosts_permitidos` y el patrón exacto de la release. No sigas
  redirecciones a dominios arbitrarios.
- Escribe en una carpeta temporal única por intento, con nombre de archivo
  saneado. Verifica primero el tamaño y después el SHA-256 en streaming. Un
  archivo parcial o alterado se borra y nunca se ejecuta; muestra el motivo y
  permite **Reintentar**.
- La descarga es asíncrona y reporta progreso; no bloquees el hilo principal.
  Si la app se cierra a mitad de descarga, limpia los temporales al siguiente
  arranque.

## 4. Aplicar la actualización

- La app no se cierra hasta que la descarga y la verificación terminan bien y
  el usuario pulsa **Instalar y reiniciar** (o el botón equivalente). No fuerces
  el cierre mientras haya una carga o edición en curso.
- Lanza un asistente estático de PowerShell (`scripts/ota-ayudante.ps1`) con
  `spawn` desacoplado y `windowsHide`. Pasa todas las rutas y el hash por
  variables de entorno (`OTA_LOG`, `OTA_LISTO`, `OTA_PID`, `OTA_DESTINO_EXE`,
  `OTA_SHA256`, `OTA_RELANZAR_EXE`, `OTA_PARA_PORTABLE`,
  `OTA_PORTABLE_DESTINO`); no interpolares nombres de archivo ni rutas dentro
  del código del script.
- El asistente debe:
  1. Escribir en la bitácora `{{log_ota}}` y marcar un archivo `listo` para que
     la app sepa que el asistente arrancó antes de cerrarse.
  2. Esperar a que termine el proceso de la app (con timeout).
  3. Recalcular el SHA-256 del archivo descargado justo antes de instalar o
     copiar; si cambió, abortar.
  4. En instalación NSIS por usuario: ejecutar el instalador con `/S` y
     `/D=<carpeta actual>` (en NSIS `/D=` va al final), esperar el código de
     salida, comprobar que existe el ejecutable actualizado y relanzarlo.
  5. En portable: reemplazar el `.exe` original con reintentos mientras se
     libera el archivo y relanzarlo.
  6. Si algo falla, registrar el error, relanzar la versión anterior si existe
     y salir con código distinto de cero.
- Guarda el script como archivo real en `electron/` y léelo desde disco; no lo
  incrustes como plantilla con concatenación de rutas. Debe estar en ASCII puro
  (sin acentos ni emojis) y con BOM UTF-8 al copiarlo a temporal si lo generas
  desde Node, porque PowerShell 5.1 interpreta UTF-8 sin BOM como ANSI.
- Incluye el `.ps1` en los archivos empaquetados (`files` de electron-builder) y
  verifica el binario empaquetado, no solo `npm run dev`.

## 5. Interfaz y estados

- Muestra **Actualización OTA** en el login y en la barra lateral (también con
  el menú contraído) con estado legible: buscando, al día, versión nueva
  disponible, descargando, lista para instalar, aplicando, error con
  **Reintentar**.
- Al pulsar, abre un modal con versión instalada, versión nueva, notas,
  tamaño y botón **Instalar y reiniciar**. Informa que la app se cerrará y que
  habrá que iniciar sesión de nuevo; los datos locales no se borran.
- Marca visualmente la novedad (punto/aviso) sin tapar el flujo normal. Anuncia
  cambios de estado con `aria-live` y no dependas solo del color.
- Si el backend no responde o no hay actualización, informa el motivo sin
  bloquear el uso de la app ni mostrar ventanas de error del sistema.

## 6. Scripts incluidos (archivos reales, no snippets)

| Script | Qué hace |
|--------|----------|
| `scripts/ota-ayudante.ps1` | Asistente estático: espera cierre, revalida SHA-256, instala NSIS en silencio con `/D=<carpeta actual>` o reemplaza el portable, relanza y registra en bitácora. |
| `scripts/generar_ota_manifest.cjs` | Lee `ota.config.json` (o `OTA_CONFIG`), calcula tamaño y SHA-256 de cada artefacto y escribe el manifiesto JSON. |
| `scripts/publicar_ota_escritorio.ps1` | Publica con `gh` sobre un repo público: valida manifiesto y artefactos, crea la release inmutable, verifica activos, actualiza el canal al final y confirma su SHA-256. Rechaza repos privados; `-Simular` muestra el plan sin subir nada. |
| `scripts/ota.config.example.json` | Ejemplo de configuración para el generador y el publicador, con repo, productos y rutas por versión. |

```powershell
# Desde la raíz del escritorio, con los ejecutables ya empaquetados
$env:OTA_CONFIG = "ota.config.json"
$env:OTA_BASE_URL = "https://github.com/usuario/mi-app/releases/download/escritorio-v1.2.3"
$env:OTA_NOTAS = "Resumen de la actualizacion"
node scripts/generar_ota_manifest.cjs
```

El generador exige HTTPS, versión válida, artefactos existentes y no vacíos,
y falla si falta un producto o un archivo. Variables opcionales:
`OTA_PUBLICADO_EN`, `OTA_SALIDA`. El script no publica nada en GitHub: solo
escribe el manifiesto local; después lo suben el publicador o el runbook.

## 7. Publicar una versión nueva (checklist)

1. Sube la versión en `package.json` y `package-lock.json` (por ejemplo,
   `npm version 1.2.3 --no-git-tag-version`); haz commit y push.
2. Ejecuta pruebas unitarias, de backend y E2E; empaqueta con
   `{{comando_empaquetar}}`.
3. Genera el manifiesto con `OTA_BASE_URL` apuntando a la release nueva;
   confirma que aparecen todos los productos y ambos artefactos.
4. Revisa el plan sin efectos con
   `pwsh -File scripts/publicar_ota_escritorio.ps1 -Config ota.config.json -Simular`.
5. Publica con `pwsh -File scripts/publicar_ota_escritorio.ps1 -Config ota.config.json`.
   Crea `{{release_version}}`, sube ejecutables + manifiesto, verifica activos,
   actualiza `{{release_canal}}` al final y comprueba el SHA-256 del manifiesto
   descargado. No requiere Actions ni un plan de pago de GitHub.
6. Si cambió el backend, despliega con tu proveedor de hosting y confirma
   `/salud` y que el endpoint devuelve `hay_actualizacion: true` para la versión
   anterior y `false` para la nueva.
7. Prueba real: instala la versión anterior en una carpeta temporal, ábrela
   contra producción, pulsa **Instalar y reiniciar** y confirma que vuelve a
   abrir con `app.getVersion()` igual a la nueva.

Si la release de esa versión ya existe, el script aborta: no la reemplaces ni
reutilices el tag; sube la versión y publica de nuevo.

## Errores comunes y cómo evitarlos

| Síntoma | Causa probable | Solución |
|---------|----------------|----------|
| La app no detecta la versión nueva | Caché larga, canal sin actualizar o reloj/versión mal comparada | TTL corto (60 s), actualizar canal al final, comparar semver numérico |
| Se ofrece una versión más vieja | Comparación de texto o canal con versión anterior | Comparar con semver; no actualizar si publicada <= instalada |
| Error 503 al consultar | GitHub caído, manifiesto ausente o URL inválida | Revisar activos del canal, validar esquema y mostrar mensaje claro |
| El archivo descargado no coincide | Release reemplazada o descarga parcial | Release inmutable por versión, verificar tamaño y SHA-256, borrar parciales |
| Se ejecuta un archivo alterado | Solo se comprobó el hash antes de cerrar la app | Revalidar SHA-256 dentro del asistente justo antes de instalar |
| El instalador ignora la carpeta | `/D=` no va al final o se pasó como argumento interpolado | Pasar `/S` y `/D=<carpeta>` con el asistente estático |
| La app no vuelve a abrir tras actualizar | El asistente cerró antes de tiempo o la ruta de relanzamiento es incorrecta | Esperar el PID, comprobar el ejecutable y relanzar; dejar bitácora |
| Caracteres raros en rutas con acentos | Script PowerShell sin BOM o rutas interpoladas | Script ASCII puro, rutas por variables de entorno y BOM al copiar |
| Se abre más de una instancia | Falta bloqueo de instancia única | `app.requestSingleInstanceLock()` y enfocar la ventana existente |
| La app empaquetada usa el servidor de pruebas | Se confió en variable de entorno o bandera E2E | En paquete usar URL fija y prohibir banderas de prueba |
| Windows muestra editor desconocido | Binarios sin firma de código | Firmar instalador y ejecutable; documentar el aviso mientras no haya firma |
| El script de publicación rechaza el repo | El repositorio es privado | Los Releases sin token y gratis requieren repo público; hazlo público o publica los artefactos en tu propio hosting HTTPS |
| El script rechaza la versión | La release de esa versión ya existe | Las releases son inmutables: sube la versión en `package.json`, empaqueta, regenera el manifiesto y publica |
| El script rechaza el manifiesto | Tamaño, SHA-256, nombre o URL no coinciden con los artefactos | Vuelve a empaquetar o regenera el manifiesto; no edites binarios ni el JSON a mano después de generarlo |

## Pruebas mínimas

- **Backend:** comparación de versiones, manifiesto inválido (HTTP, hash, tamaño,
  nombre, URL fuera del repo), caché y single-flight, 400/404/503 y consulta
  real tras un rechazo.
- **Cliente:** URLs oficiales exactas, redirecciones permitidas y rechazadas,
  selección instalador/portable, descarga con tope y timeout, verificación de
  tamaño/hash, rechazo de archivo alterado y reintento.
- **E2E con Electron real:** servidor OTA simulado, detección automática, modal,
  descarga, error y reintento. Añade una prueba manual con instalación real de
  la versión anterior en carpeta temporal antes de anunciar la release.
- **Empaquetado:** repetir las pruebas contra el `.exe` generado, no solo contra
  el árbol de desarrollo.

## Límites conocidos

- La plantilla asume Windows (NSIS + portable); para macOS/Linux cambia el
  instalador, el asistente y la plataforma que acepta el backend.
- La app solo busca y aplica cuando está abierta; si está cerrada, actualiza en
  el siguiente arranque.
- No se instala sin confirmación del usuario para no cerrar trabajo a medias.
- Sin firma de código, Windows puede advertir al usuario; la firma es un paso
  aparte del canal OTA.
- La publicación es local con `gh`: no hay Actions que empaqueten ni publiquen
  solos. Requiere `gh` instalado y autenticado en el equipo que publica, y un
  repositorio público; si el proyecto es privado, hay que usar un hosting HTTPS
  propio para los artefactos. Nada de esto usa funciones pagadas de GitHub.

## Adaptadores conocidos

- **Auditoría CFDI / Contabilidad CFDI** (`angelaramiz/auditoria-cfdi`,
  escritorio `0.5.2`, backend `0.23.2`): origen de este patrón. Dos productos,
  cuatro ejecutables por versión, canal `canal-ota`, asistente estático y guía
  en `docs/ota-escritorio.md` del proyecto. Instalado el 2026-12-20.

## Referencias

| Recurso | Ruta |
|---------|------|
| Changelog | `CHANGELOG.md` (junto a este archivo) |
| Ciclo de vida | `.agents/rules/ciclo-vida-skills.md` en BiblioSkills |
| Plantilla de formato | `skill/plantilla-skill/SKILL.md` |
| Skill móvil (no usar en escritorio) | `skill/movil/ota-android-generic/SKILL.md` |
| NSIS command line | https://nsis.sourceforge.io/Docs/Chapter3.html#installerusage |
| GitHub Releases | https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases |
| GitHub CLI (`gh`) | https://cli.github.com/ |
