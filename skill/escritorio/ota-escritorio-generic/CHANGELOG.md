# Changelog - ota-escritorio-generic

## [Unreleased]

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
