# RastreaPisos — Referencia de base de datos fija

Este archivo guarda las referencias públicas (sin secretos ni claves privadas) de la base de datos fija de Cloud Firestore para poder recuperarla fácilmente al sincronizar con GitHub o abrir una sesión nueva.

## Coordenadas actuales

- **Firebase Project ID:** `mystic-setting-x3zd3`
- **Firestore Database ID:** `ai-studio-4371719c-be5d-422a-8920-175dcb0db433`
- **Archivos de sincronización clave:**
  - `firebase-applet-config.json` (configuración cliente del proyecto actual)
  - `firestore.rules` (reglas de seguridad desplegadas)
  - `firebase-blueprint.json` (esquema de colecciones y campos)

## Checklist al guardar en GitHub

1. Subir el código actualizado junto con `firestore.rules`, `firebase-blueprint.json` y este archivo `BASE_DE_DATOS_FIJA.md`.
2. Verificar que `firebase-applet-config.json` sigue apuntando a `mystic-setting-x3zd3` y `ai-studio-4371719c-be5d-422a-8920-175dcb0db433`.
3. Al abrir un proyecto nuevo y pegar la URL de GitHub, pedir primero comprobar si es posible reutilizar esta base de datos antigua antes de crear una nueva.
4. Tras desplegar cambios en filtros o verificaciones, validar las reglas (`npx eslint firestore.rules`) y desplegarlas en Firestore.
5. Hacer una prueba rápida de guardado (datos, imágenes, filtros, observaciones y créditos) y recargar para confirmar la persistencia.
