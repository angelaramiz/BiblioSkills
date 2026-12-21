# Changelog - ota-escritorio-generic

## [Unreleased]

## [1.1.0] - 2026-12-20

- Publicación local sin funciones pagadas de GitHub: se quita la dependencia de
  GitHub Actions y se agrega `scripts/publicar_ota_escritorio.ps1`, que publica
  desde el equipo con `gh` CLI sobre un repositorio público (Releases gratis).
  Valida el manifiesto contra los artefactos reales (nombre, URL, tamaño y
  SHA-256), respeta releases inmutables, verifica los tamaños de los activos,
  actualiza el canal estable al final y compara el SHA-256 del manifiesto
  descargado. `-Simular` muestra el plan sin crear ni subir nada; se rechaza un
  repositorio privado para no depender de planes ni credenciales dentro de la
  app.
- Origen: adaptación de `angelaramiz/auditoria-cfdi`; corrección pedida al
  estándar para no usar minutos de Actions ni funciones de pago de GitHub.
- `scripts/ota.config.example.json` incluye ahora `repo`.

## [1.0.0] - 2026-12-20

- Primera versión estándar, adaptada a escritorio desde el patrón OTA de
  `ota-android-generic` sin reutilizar nada móvil (APK, versionCode, FileProvider).
- Consolida la experiencia real de Auditoría CFDI / Contabilidad CFDI
  (`angelaramiz/auditoria-cfdi`, escritorio 0.5.2): endpoint público de versión,
  manifiesto en release estable `canal-ota`, descarga desde GitHub Releases con
  verificación de tamaño y SHA-256, asistente PowerShell estático para NSIS
  silencioso o reemplazo de portable, bloqueo de instancia única y pruebas E2E.
- Incluye scripts reales: `scripts/ota-ayudante.ps1`,
  `scripts/generar_ota_manifest.cjs` y `scripts/ota.config.example.json`.
- Reglas de publicación, seguridad, pruebas y errores comunes documentadas para
  que cualquier proyecto de escritorio las adapte con su `ADAPTER.md`.
