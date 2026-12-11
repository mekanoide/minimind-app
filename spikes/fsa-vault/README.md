# Spike: carpeta local con File System Access API

Prototipo desechable. No forma parte de la app, no toca `app/` y no modifica
la base de datos real de Minimind. Responde a una sola pregunta:

> ¿Puede Minimind mantener una carpeta `.md` como espejo de la base de datos
> en una PWA de navegador, y a qué coste de permisos y rendimiento?

La página simula la "BD" con IndexedDB (`minimind-fsa-spike`) y escribe en una
subcarpeta `_minimind-spike/` dentro de la carpeta que elijas. Así el spike
nunca mezcla sus archivos con notas reales, pero las llamadas al sistema de
archivos son las mismas que usaría la app.

## Requisitos

- Chrome o Edge de escritorio. Safari/iOS y Firefox no implementan
  `showDirectoryPicker`.
- Servir por `localhost` (contexto seguro). No abras el archivo con `file://`.

## Arrancar

```bash
node spikes/fsa-vault/serve.mjs
```

Abre `http://localhost:4173`.

## Qué probar

1. **Capacidades.** Comprueba que `showDirectoryPicker` dice "sí".
2. **Elegir carpeta.** Usa una carpeta vacía. El navegador pedirá permiso de
   lectura y escritura.
3. **Escritura.** Pulsa "Escribir documento de prueba" y luego "Leer documento
   y hash". Debe crear `_minimind-spike/Personal/Prueba de archivo.md` y
   `_minimind-spike/.minimind/manifest.json`.
4. **Persistencia del permiso.** **Cierra la pestaña y abre una nueva** (una
   recarga normal también vale, pero cerrar evita dudas) **sin volver a elegir
   la carpeta**. Arriba debe decir `Build 2026-12-09.1`; si no lo dice, sigues
   en la pestaña vieja. **Copia el informe antes de pulsar "Recuperar
   permiso"**: el campo `permission` dirá si el navegador conservó el acceso
   (`granted`) o lo volvió a pedir (`prompt`). El informe debe traer
   `boot.restored: true`; si trae `false`, no hubo recarga o el handle no llegó
   a guardarse.
5. **Reinicio del navegador (opcional pero recomendable).** Cierra Chrome por
   completo, vuelve a abrir la página y repite la lectura del informe. Es el
   caso real de "abrir la app otro día", más exigente que una recarga.
6. **Cambio externo.** Si hace falta, pulsa "Recuperar permiso". Luego
   "Simular edición externa" y "Comprobar cambios". El veredicto debe ser
   `importar archivo`.
7. **Conflicto.** Pulsa "Simular cambio en la BD" y "Comprobar cambios". El
   veredicto debe ser `conflicto`. Prueba "Crear copia de conflicto".
8. **Renombrar y papelera.** Comprueba que el manifiesto sigue apuntando al
   archivo correcto y que la papelera vive en `.minimind/trash/`.
9. **Rendimiento.** "Escribir y leer 50 documentos". Anota `writeMs` y
   `readAndHashMs`.
10. **Observador (opcional).** Si `FileSystemObserver` existe, actívalo y edita
    un archivo con tu editor para ver si llegan eventos.
11. **Limpieza.** "Limpiar sandbox" borra solo `_minimind-spike/`.

## Qué enviar de vuelta

Pulsa "Copiar informe" o descarga `minimind-fsa-spike-report.json` y pásalo
tal cual. Interesa sobre todo:

- `build` (debe ser `2026-12-09.1`; un build distinto es una pestaña vieja).
- `permission` después de recargar, sin haber pulsado "Recuperar permiso".
- `boot` (`restored` debe ser `true` para que la prueba de persistencia cuente).
- `timings.perf50`.
- Cualquier `events` con nivel `error`.
- Si el veredicto de los pasos 6 y 7 fue el esperado.

## Cómo leer el resultado

| Observación | Consecuencia para el diseño |
| --- | --- |
| `showDirectoryPicker: no` | Ese navegador no puede usar el modo carpeta; haría falta ZIP manual o app de escritorio. |
| Permiso `granted` tras recargar | Fricción baja: el espejo puede reanudarse solo. |
| Permiso `prompt` tras recargar | Habrá que pedir un clic al abrir la app; el espejo no puede ser transparente. |
| `importar archivo` / `conflicto` correctos | El modelo de manifiesto + hashes es suficiente para dos vías. |
| `writeMs` bajo (< ~200 ms para 50) | El espejo incremental es viable sin agrupar. |
| `writeMs` alto | Habrá que agrupar escrituras y evitar reescribir todo en cada edición. |

## Límites conocidos

- No prueba el layout real de la app (los Spaces van un nivel por encima); la
  diferencia es solo una carpeta.
- No hay watcher en segundo plano: una PWA no escribe con la app cerrada.
- El front-matter del spike incluye `id`, algo que la exportación actual de
  Minimind todavía no escribe.
- La "BD" es un único documento en IndexedDB, suficiente para la lógica de
  conflicto pero no para medir el coste de leer toda la base.
