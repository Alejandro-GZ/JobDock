# JobDock UI Modernization Backlog

## Escala de esfuerzo

- **XS**: menos de medio día
- **S**: ~0.5–1.5 días
- **M**: ~2–4 días
- **L**: ~5–8 días
- **XL**: más de 8 días o requiere migración progresiva

---

# Fase 0 — Baseline y protección frente a regresiones

## 1. Crear baseline visual y funcional de la UI actual

**Esfuerzo:** S

**Descripción:**

Antes de modificar componentes estructurales, documentar el comportamiento actual de las pantallas principales para poder detectar regresiones.

Crear una batería mínima de capturas y tests E2E de:

- Overview
- Jobs
- Job Detail
- New Job
- Builds
- Build Detail
- Nodes
- Node Detail
- Secrets
- Tokens
- Users
- Audit
- Dashboard editor
- Dashboard template picker

Los tests deben validar al menos:

- carga correcta de cada vista;
- navegación;
- light/dark mode;
- ausencia de errores de runtime;
- apertura/cierre de dialogs;
- principales acciones de usuario;
- layout desktop;
- layout responsive.

Guardar capturas Playwright de referencia para las vistas más sensibles:

- Overview topology;
- Job Detail;
- Dashboard editor;
- New Job;
- DataGridWidget.

**Criterio de finalización:**

Existe una suite ejecutable desde CI que permita detectar cambios visuales y funcionales relevantes antes de comenzar las migraciones.

---

# Fase 1 — Tooling de componentes

## 2. Añadir Storybook al frontend

**Esfuerzo:** M

**Descripción:**

Integrar Storybook en `web/` usando React + Vite.

Añadir scripts:

```json
"storybook": "storybook dev",
"build-storybook": "storybook build"
```

Configurar Storybook para usar:

- Tailwind CSS 4;
- variables CSS existentes;
- ThemeProvider de JobDock;
- modo light;
- modo dark;
- fuentes y estilos globales actuales.

Crear stories iniciales para:

- Button;
- Badge;
- Dialog;
- Sheet;
- Tooltip;
- ResourceGauge;
- HeartbeatIndicator;
- JobTable;
- DataGridWidget;
- ConfusionMatrixWidget;
- DistributionWidget;
- EvaluationCurveWidget;
- FeatureImportanceWidget;
- HeatmapWidget;
- ProgressWidget;
- ProjectionScatterWidget;
- RegressionDiagnosticsWidget;
- SHAP Summary Widget;
- TabularChartWidget.

**Criterio de finalización:**

Todos los widgets principales pueden visualizarse sin levantar el backend completo de JobDock.

---

## 3. Crear fixtures de datos para Storybook

**Esfuerzo:** M

**Descripción:**

Crear una carpeta de fixtures reutilizables, por ejemplo:

```text
web/src/test/fixtures/
```

Añadir datasets para:

- loading;
- empty;
- error;
- single point;
- small dataset;
- medium dataset;
- large dataset;
- long labels;
- negative values;
- missing values;
- extreme values;
- high-cardinality categories;
- light mode;
- dark mode.

Añadir fixtures específicos para ML:

- ROC curve;
- PR curve;
- calibration curve;
- confusion matrix;
- feature importance;
- SHAP values;
- regression residuals;
- embeddings/projections;
- distributions;
- time-series;
- anomaly points.

**Criterio de finalización:**

Los widgets pueden desarrollarse y probarse con datos deterministas sin depender de API real.

---

## 4. Añadir accessibility testing a Storybook

**Esfuerzo:** S

**Descripción:**

Integrar `@storybook/addon-a11y`.

Configurar tests automáticos para detectar:

- contraste insuficiente;
- labels ausentes;
- botones sin nombre accesible;
- problemas de focus;
- uso incorrecto de roles;
- elementos interactivos anidados incorrectamente.

No ignorar errores globalmente. Si un componente necesita una excepción, documentarla individualmente.

**Criterio de finalización:**

Las stories principales no presentan violaciones de accesibilidad de impacto crítico o serious.

---

# Fase 2 — Code splitting y carga inicial

## 5. Convertir las vistas principales a route-level lazy loading

**Esfuerzo:** S

**Descripción:**

Sustituir imports directos de views en `App.tsx` por `React.lazy`.

Aplicar inicialmente a:

- Jobs;
- JobDetail;
- NewJob;
- Builds;
- BuildDetail;
- Nodes;
- NodeDetail;
- Secrets;
- Tokens;
- Users;
- Audit.

Mantener Dashboard cargado de forma inmediata si continúa siendo la ruta principal.

Añadir un `Suspense` común para rutas.

Crear un fallback consistente con JobDock:

- skeleton ligero;
- sin spinner grande centrado;
- respetando el theme.

**Criterio de finalización:**

El bundle inicial ya no incluye el código completo de todas las vistas.

---

## 6. Lazy-load de componentes pesados dentro de Job Detail

**Esfuerzo:** M

**Descripción:**

Analizar imports de `job-detail.tsx` y cargar de forma diferida los componentes que no sean necesarios durante el primer render.

Candidatos:

- dashboard editor;
- dashboard template picker;
- widgets ML especializados;
- logs;
- charts avanzados;
- report preview.

No lazy-loadear controles pequeños o componentes usados en el first paint.

**Criterio de finalización:**

Abrir Job Detail no obliga a descargar inmediatamente todo el catálogo de widgets.

---

# Fase 3 — Sistema de animación

## 7. Introducir Motion como motor estándar de animaciones

**Esfuerzo:** S

**Descripción:**

Añadir `motion`.

Definir convenciones de animación para JobDock:

- duración rápida: ~120–180 ms;
- duración normal: ~180–260 ms;
- spring para layout/reordenaciones;
- evitar animaciones decorativas;
- respetar `prefers-reduced-motion`.

Crear helpers reutilizables para:

- fade;
- slide;
- scale;
- layout;
- enter/exit;
- panel expand/collapse.

**Criterio de finalización:**

Existe una única estrategia documentada para nuevas animaciones.

---

## 8. Animar apertura y cierre de paneles del Overview

**Esfuerzo:** S

**Descripción:**

Aplicar Motion a:

- panel Pool Usage superior;
- panel Jobs inferior;
- panel de telemetría del nodo/job seleccionado.

Sustituir aparición instantánea por:

- `AnimatePresence`;
- slide vertical;
- fade;
- spring suave.

Mantener interacción inmediata y evitar bloquear clicks durante la animación.

**Criterio de finalización:**

Los tres paneles entran y salen suavemente sin modificar su funcionalidad.

---

## 9. Animar transiciones de New Job

**Esfuerzo:** S

**Descripción:**

Animar cambios entre los pasos:

1. Execution
2. Resources
3. Environment & placement

Usar:

- fade;
- desplazamiento horizontal corto;
- animación de indicador de progreso.

No desmontar campos innecesariamente si esto causa pérdida de estado.

**Criterio de finalización:**

El wizard mantiene estado y las transiciones no producen saltos de layout.

---

## 10. Animar cambios de layout del Dashboard editor

**Esfuerzo:** M

**Descripción:**

Antes de migrar el grid completo, añadir Motion al contenedor de widgets para mejorar:

- inserción;
- eliminación;
- resize;
- reorder;
- cambio de template.

Usar layout animations solo donde no interfieran con drag activo.

Desactivar animación durante el movimiento directo del usuario.

**Criterio de finalización:**

Los widgets se recolocan suavemente al finalizar una operación.

---

## 11. Integrar Motion Primitives

**Esfuerzo:** M

**Descripción:**

Evaluar e incorporar únicamente componentes que mejoren superficies reales de JobDock.

Priorizar:

- Animated Dialog;
- Animated Popover;
- Animated Tabs;
- Transition Panel;
- Morphing Dialog.

Aplicarlos inicialmente en:

- widget configuration;
- dashboard template picker;
- node/job quick detail;
- settings secundarios.

No adoptar componentes que cambien radicalmente la estética actual.

**Criterio de finalización:**

Al menos dos superficies reales usan primitives animadas sin romper accesibilidad ni Radix semantics.

---

## 12. Integrar componentes seleccionados de Magic UI

**Esfuerzo:** M

**Descripción:**

Reutilizar únicamente componentes compatibles con la estética de control plane.

Candidatos:

- Number Ticker;
- Animated List;
- Blur Fade;
- Animated Circular Progress;
- Terminal.

Usos previstos:

- CPU usage;
- memory usage;
- GPU usage;
- contadores de jobs;
- eventos recientes;
- audit;
- comandos de instalación;
- previews de terminal.

Excluir explícitamente:

- partículas;
- meteors;
- globes;
- shiny text;
- fondos decorativos;
- efectos propios de landing pages.

**Criterio de finalización:**

Los componentes seleccionados se integran visualmente con las variables de JobDock.

---

# Fase 4 — Formularios

## 13. Introducir React Hook Form y Zod

**Esfuerzo:** M

**Descripción:**

Añadir:

- `react-hook-form`;
- `zod`;
- `@hookform/resolvers`.

Crear patrón común para formularios:

```text
schema
→ useForm
→ shadcn Form/Field
→ mutation
```

Documentar:

- validación síncrona;
- errores de servidor;
- fields condicionales;
- arrays dinámicos;
- valores por defecto.

**Criterio de finalización:**

Existe un formulario pequeño migrado y un patrón reutilizable validado.

---

## 14. Migrar Login a React Hook Form + Zod

**Esfuerzo:** S

**Descripción:**

Usar Login como primera migración.

Definir schema para:

- username;
- password.

Gestionar:

- required fields;
- error del backend;
- estado submitting;
- autofocus;
- Enter submit.

**Criterio de finalización:**

Login deja de usar gestión manual de estado de formulario.

---

## 15. Migrar New Build a React Hook Form + Zod

**Esfuerzo:** M

**Descripción:**

Migrar:

- name;
- source;
- build mode;
- Dockerfile path;
- context path;
- OCI fields.

Mantener el flujo actual de detección/confirmación.

Separar:

- valores de formulario;
- estado del build;
- estado de requests.

**Criterio de finalización:**

El estado del formulario deja de estar mezclado con el estado remoto.

---

## 16. Crear schema completo de New Job

**Esfuerzo:** L

**Descripción:**

Crear un schema Zod para toda la especificación del job.

Debe representar:

- name;
- execution mode;
- image;
- command;
- working directory;
- CPU;
- memory;
- GPUs;
- CPU package;
- environment;
- labels;
- selectors;
- node affinity;
- secrets;
- registry secret;
- input files.

Crear refinements para reglas como:

- OCI requiere image;
- GPU UUID fija node;
- CPU package fija node;
- selector debe ser compatible con target node;
- recursos deben ser positivos;
- keys environment/labels/selectors no pueden duplicarse.

**Criterio de finalización:**

Las reglas principales del wizard existen en el schema y no como `if` dispersos.

---

## 17. Migrar New Job al nuevo formulario

**Esfuerzo:** XL

**Descripción:**

Reemplazar los múltiples `useState` de campos por React Hook Form.

Mantener como state separado únicamente datos remotos/proceso:

- nodes;
- capabilities;
- build;
- build plan;
- preparing;
- request status.

Usar `useFieldArray` para:

- env;
- labels;
- selectors;
- secret refs;
- input files si procede.

No modificar el contrato de API en esta tarea.

**Criterio de finalización:**

New Job conserva toda su funcionalidad con una única fuente de verdad para datos de formulario.

---

# Fase 5 — Tabla de datos

## 18. Introducir TanStack Table

**Esfuerzo:** M

**Descripción:**

Añadir `@tanstack/react-table`.

Crear un wrapper JobDock para tablas avanzadas que soporte:

- column definitions;
- sorting;
- filtering;
- column visibility;
- pagination;
- custom cell renderers;
- server-side mode;
- empty state;
- loading state.

No acoplar el wrapper al backend específico de `DataGridWidget`.

**Criterio de finalización:**

Existe un componente base reutilizable para tablas server-side.

---

## 19. Introducir TanStack Virtual

**Esfuerzo:** M

**Descripción:**

Añadir `@tanstack/react-virtual`.

Crear un renderizador virtualizado de rows para tablas grandes.

Debe soportar:

- scrolling vertical;
- sticky header;
- filas dinámicas o altura fija;
- overscan configurable;
- resize del contenedor.

Definir umbral:

- datasets pequeños pueden renderizarse normalmente;
- datasets grandes usan virtualización.

**Criterio de finalización:**

Una tabla de varios miles de filas mantiene render fluido.

---

## 20. Migrar DataGridWidget a TanStack Table

**Esfuerzo:** L

**Descripción:**

Eliminar del widget la implementación manual de:

- sorting;
- selected columns;
- column visibility;
- filter state;
- pagination UI.

Mapear respuesta de API actual a TanStack Table.

Mantener server-side:

- filtering;
- sorting;
- pagination.

Preservar:

- units;
- density;
- striped rows;
- formatting;
- column selector.

**Criterio de finalización:**

`DataGridWidget` conserva la misma API externa pero delega comportamiento de tabla a TanStack Table.

---

## 21. Añadir virtualización al DataGridWidget

**Esfuerzo:** M

**Descripción:**

Aplicar TanStack Virtual al cuerpo de tabla.

Evitar virtualización horizontal inicialmente salvo necesidad demostrada.

Mantener:

- sticky header;
- horizontal scrolling;
- filtros;
- column selector;
- keyboard interaction.

Eliminar `contentVisibility:auto` cuando TanStack Virtual pase a gestionar la optimización.

**Criterio de finalización:**

No se renderizan en DOM todas las filas de la página si exceden el umbral definido.

---

## 22. Crear toolbar avanzada de DataGrid

**Esfuerzo:** M

**Descripción:**

Añadir toolbar reutilizable con:

- search;
- active filters indicator;
- clear filters;
- column visibility;
- density;
- row count;
- reset view.

Usar shadcn components.

No añadir export CSV en esta tarea salvo que ya exista endpoint/API apropiada.

**Criterio de finalización:**

DataGrid tiene controles coherentes y no dispersos entre headers y footer.

---

# Fase 6 — Nueva capa de visualización

## 23. Definir arquitectura común de charts

**Esfuerzo:** M

**Descripción:**

Crear una capa que separe:

```text
JobDock domain data
→ chart adapter
→ chart component
```

Definir interfaces comunes para:

- title;
- unit;
- series;
- colors;
- tooltip;
- legend;
- loading;
- empty;
- error;
- axis formatting;
- theme.

Evitar que widgets importen directamente lógica de API y lógica gráfica en el mismo bloque cuando pueda separarse.

**Criterio de finalización:**

Existe una abstracción usada por al menos dos widgets.

---

## 24. Añadir shadcn Charts / Recharts para gráficos simples

**Esfuerzo:** M

**Descripción:**

Añadir Recharts mediante la integración recomendada por shadcn.

Crear wrappers para:

- LineChart;
- AreaChart;
- BarChart;
- simple ScatterChart.

Configurar:

- CSS variables de JobDock;
- light/dark;
- tooltip estándar;
- legend estándar;
- responsive containers;
- unidades.

**Criterio de finalización:**

Los charts simples respetan automáticamente el design system.

---

## 25. Añadir Apache ECharts

**Esfuerzo:** M

**Descripción:**

Añadir `echarts`.

Crear un wrapper React interno para:

- init;
- resize;
- disposal;
- theme;
- option updates;
- loading;
- reduced motion.

No introducir otro wrapper externo si no es necesario.

**Criterio de finalización:**

Existe un `<EChart />` estable que puede ser usado por widgets.

---

## 26. Crear theme ECharts de JobDock

**Esfuerzo:** S

**Descripción:**

Mapear variables de theme JobDock a:

- background;
- text;
- axis;
- grid;
- tooltip;
- legend;
- palette;
- emphasis;
- split lines.

Debe reaccionar correctamente a light/dark mode.

**Criterio de finalización:**

Un mismo chart cambia de theme sin valores hardcoded dispersos.

---

## 27. Migrar EvaluationCurveWidget a ECharts

**Esfuerzo:** M

**Descripción:**

Sustituir el SVG manual de:

- ROC;
- Precision-Recall;
- Calibration.

Usar series line/scatter.

Añadir:

- tooltip;
- legend;
- baseline diagonal;
- responsive resize;
- múltiples modelos;
- highlight on hover.

Preservar metadata de summary.

**Criterio de finalización:**

No queda lógica manual de paths/ticks/circles en este widget.

---

## 28. Migrar FeatureImportanceWidget

**Esfuerzo:** M

**Descripción:**

Usar horizontal bar chart.

Soportar:

- sorting;
- long labels;
- positive/negative values;
- tooltips;
- top-N;
- responsive labels.

**Criterio de finalización:**

Se elimina geometría SVG específica que pueda ser resuelta por ECharts/Recharts.

---

## 29. Migrar DistributionWidget

**Esfuerzo:** L

**Descripción:**

Evaluar si usar:

- histogram;
- boxplot;
- violin aproximado;
- density line.

Elegir ECharts para casos avanzados.

Mantener la semántica ML existente.

No degradar funcionalidad respecto al widget actual.

**Criterio de finalización:**

Ejes, resize, tooltip y legend dejan de mantenerse manualmente.

---

## 30. Migrar ProjectionScatterWidget

**Esfuerzo:** L

**Descripción:**

Usar ECharts scatter.

Añadir:

- canvas rendering;
- progressive rendering;
- color por category;
- tooltip;
- zoom;
- pan;
- brush selection si aporta valor;
- downsampling si el dataset lo requiere.

**Criterio de finalización:**

El widget soporta datasets considerablemente mayores que la implementación SVG actual.

---

## 31. Migrar RegressionDiagnosticsWidget

**Esfuerzo:** L

**Descripción:**

Migrar las visualizaciones estándar de diagnóstico a ECharts.

Separar visualizaciones en series/layers reutilizables.

Mantener:

- reference lines;
- residual plots;
- predicted vs observed;
- tooltips;
- labels.

**Criterio de finalización:**

El widget no implementa manualmente escalas y ticks estándar.

---

## 32. Evaluar migración de HeatmapWidget

**Esfuerzo:** M

**Descripción:**

Comparar implementación actual con ECharts Heatmap.

Medir:

- rendimiento;
- calidad visual;
- labels;
- tooltip;
- dark mode;
- dataset sizes.

Migrar únicamente si ECharts iguala o mejora la implementación existente.

**Criterio de finalización:**

Existe decisión documentada y benchmark visual/funcional.

---

## 33. Mantener widgets ML altamente específicos como custom

**Esfuerzo:** S

**Descripción:**

Identificar explícitamente qué visualizaciones no deben migrarse automáticamente.

Candidatos:

- SHAP beeswarm si la alternativa genérica empeora fidelidad;
- star plots específicos;
- visualizaciones de dominio que ECharts no represente correctamente.

Documentar que estos widgets pueden seguir siendo custom, pero deben reutilizar:

- theme;
- tooltip;
- axis utilities;
- formatters;
- responsive sizing.

**Criterio de finalización:**

Existe una lista clara de excepciones justificadas.

---

# Fase 7 — Dashboard layout engine

## 34. Evaluar React Grid Layout v2 con un prototype aislado

**Esfuerzo:** M

**Descripción:**

Construir un prototype con 6–10 widgets ficticios que soporte:

- drag;
- resize;
- 12 columns;
- min/max size;
- responsive layout;
- serialization;
- restore;
- collision;
- compacting;
- disable drag outside edit mode.

Comparar con el modelo actual:

```text
position.x
position.y
size.columns
size.rows
```

Determinar transformación directa al layout RGL.

**Criterio de finalización:**

Existe prototype funcional y documento de compatibilidad con `DashboardWidget`.

---

## 35. Crear adapter DashboardWidget ↔ React Grid Layout

**Esfuerzo:** M

**Descripción:**

Crear funciones puras:

```text
dashboardWidgetsToLayout()
layoutToDashboardWidgets()
```

Preservar:

- widget ID;
- x;
- y;
- width;
- height;
- constraints.

Añadir tests unitarios para:

- roundtrip;
- missing widgets;
- resizing;
- positions;
- collisions;
- invalid layouts.

**Criterio de finalización:**

Serializar/deserializar no modifica semántica del dashboard.

---

## 36. Sustituir drag manual por React Grid Layout

**Esfuerzo:** L

**Descripción:**

Eliminar progresivamente el drag basado en:

- `DragEvent`;
- `dataTransfer`;
- preview manual;
- `moveDashboardWidget`;
- collision logic propia.

Delegar drag interno del dashboard a RGL.

Mantener separado el drag desde WidgetPalette.

**Criterio de finalización:**

Mover widgets dentro del dashboard ya no depende del motor custom actual.

---

## 37. Sustituir resize manual por React Grid Layout

**Esfuerzo:** M

**Descripción:**

Delegar resize a RGL.

Preservar:

- min size;
- max size;
- widget-specific constraints;
- resize preview;
- persisted dimensions.

Eliminar lógica duplicada de resize que ya no sea necesaria.

**Criterio de finalización:**

Resize se comporta de forma estable en todas las esquinas/bordes configurados.

---

## 38. Añadir responsive dashboard layouts

**Esfuerzo:** L

**Descripción:**

Definir breakpoints:

- desktop large;
- desktop;
- tablet;
- mobile.

Decidir si:

1. los layouts responsive se generan automáticamente; o
2. se persisten layouts por breakpoint.

Para primera versión, preferir generación automática salvo que exista necesidad real de edición independiente por breakpoint.

**Criterio de finalización:**

Un dashboard usable en desktop no se rompe completamente en pantallas pequeñas.

---

## 39. Mantener compatibilidad con dashboards guardados existentes

**Esfuerzo:** M

**Descripción:**

Crear migración de schema si RGL necesita información adicional.

No invalidar:

- dashboards persistidos;
- dashboard templates;
- offline reports.

Añadir tests con fixtures de dashboards antiguos.

**Criterio de finalización:**

Un dashboard creado antes de la migración se carga correctamente después.

---

# Fase 8 — Drag & drop fuera del grid

## 40. Introducir dnd-kit para WidgetPalette

**Esfuerzo:** M

**Descripción:**

Sustituir HTML5 drag & drop del palette por dnd-kit.

Implementar:

- draggable widget types;
- drag overlay;
- drop zone dashboard;
- keyboard sensor;
- pointer sensor.

No usar dnd-kit para mover widgets que ya estén dentro de React Grid Layout.

**Criterio de finalización:**

Se puede arrastrar un widget nuevo desde palette al dashboard sin usar `dataTransfer`.

---

## 41. Migrar drag de paletas de apariencia a dnd-kit

**Esfuerzo:** M

**Descripción:**

Migrar:

- dashboard palette;
- widget palette;
- color drag;
- clear appearance.

Usar typed drag payloads en vez de MIME strings del tipo:

```text
text/jobdock-appearance-*
```

**Criterio de finalización:**

Las operaciones de paint dejan de depender de HTML5 DnD.

---

# Fase 9 — Design system y blocks

## 42. Auditar shadcn Blocks antes de crear nuevos layouts

**Esfuerzo:** S

**Descripción:**

Revisar bloques aplicables a:

- authentication;
- settings;
- data tables;
- dashboard cards;
- sidebars;
- command menus;
- forms.

Crear un documento interno que liste:

- bloque;
- posible superficie de JobDock;
- reusable;
- reusable with changes;
- discard.

**Criterio de finalización:**

Existe un catálogo interno de bloques reutilizables.

---

## 43. Refactorizar AppShell usando patrones shadcn reutilizables

**Esfuerzo:** M

**Descripción:**

Revisar el sidebar actual y comparar con el sidebar oficial de shadcn.

Mantener el comportamiento deseado de JobDock:

- rail reducido;
- expand on hover;
- mobile navigation;
- account menu.

Eliminar CSS custom solo si el componente oficial ofrece mejor:

- keyboard navigation;
- accessibility;
- responsiveness;
- state management.

**Criterio de finalización:**

AppShell usa primitives consistentes y conserva su identidad visual.

---

## 44. Crear EmptyState estándar

**Esfuerzo:** S

**Descripción:**

Crear componente reutilizable para:

- no jobs;
- no builds;
- no nodes;
- no secrets;
- no tokens;
- no dashboard widgets;
- no matching rows.

Props:

- icon;
- title;
- description;
- primary action;
- secondary action.

**Criterio de finalización:**

No existen empty states visualmente inconsistentes en las vistas principales.

---

## 45. Crear PageHeader estándar

**Esfuerzo:** S

**Descripción:**

Crear componente para:

- title;
- description;
- breadcrumbs opcionales;
- primary action;
- secondary actions;
- badges/status.

Migrar páginas principales progresivamente.

**Criterio de finalización:**

Jobs, Builds, Nodes, Secrets, Tokens y Audit usan el mismo patrón.

---

## 46. Crear StatusBadge unificado

**Esfuerzo:** S

**Descripción:**

Centralizar visualización de estados:

- queued;
- running;
- succeeded;
- failed;
- cancelled;
- online;
- offline;
- building;
- pending.

Definir:

- color;
- icon;
- label;
- animation opcional.

**Criterio de finalización:**

No existen mappings de estado/color duplicados entre componentes.

---

# Fase 10 — Command palette y navegación rápida

## 47. Convertir cmdk en command palette global

**Esfuerzo:** M

**Descripción:**

JobDock ya incluye `cmdk`, por lo que debe aprovecharse.

Añadir shortcut:

```text
Ctrl/Cmd + K
```

Permitir:

- navegar a Jobs;
- navegar a Nodes;
- crear Job;
- crear Build;
- abrir Secrets;
- abrir Tokens;
- buscar Job por nombre;
- buscar Node por nombre.

**Criterio de finalización:**

Las acciones principales pueden ejecutarse sin navegar manualmente por el sidebar.

---

## 48. Añadir acciones contextuales al command palette

**Esfuerzo:** M

**Descripción:**

En Job Detail:

- open logs;
- open metrics;
- open dashboard;
- edit dashboard;
- cancel job si procede.

En Node Detail:

- view jobs;
- copy node ID;
- inspect resources.

Las acciones deben depender del contexto/ruta actual.

**Criterio de finalización:**

El palette ofrece acciones del recurso actualmente abierto.

---

# Fase 11 — UX de datos y loading states

## 49. Normalizar Skeletons

**Esfuerzo:** S

**Descripción:**

Sustituir bloques genéricos `animate-pulse` por skeletons representativos del contenido final.

Crear variants:

- chart;
- table;
- card;
- form;
- dashboard;
- topology panel.

**Criterio de finalización:**

Los loading states reducen layout shift y reflejan la forma del contenido esperado.

---

## 50. Crear AsyncState estándar

**Esfuerzo:** M

**Descripción:**

Crear wrapper/componente que normalice:

- loading;
- error;
- empty;
- success.

No ocultar errores reales bajo mensajes genéricos.

Permitir retry cuando corresponda.

**Criterio de finalización:**

Los principales widgets usan patrones consistentes para estados remotos.

---

## 51. Revisar polling y refetch visual

**Esfuerzo:** M

**Descripción:**

Evitar que queries que refetch cada pocos segundos provoquen:

- flicker;
- skeletons;
- reset de scroll;
- cambios bruscos.

Usar correctamente:

- stale data;
- placeholder data;
- background refetch;
- `isFetching` vs `isLoading`.

**Criterio de finalización:**

Actualizar telemetría no produce reload visual del widget.

---

# Fase 12 — Performance

## 52. Añadir bundle analyzer

**Esfuerzo:** S

**Descripción:**

Configurar análisis del bundle de Vite.

Generar reporte de:

- initial bundle;
- lazy chunks;
- ECharts;
- React Flow;
- dashboard editor;
- forms;
- Storybook no incluido en producción.

**Criterio de finalización:**

CI o comando local permite identificar dependencias pesadas.

---

## 53. Definir budget de bundle

**Esfuerzo:** S

**Descripción:**

Definir límites iniciales para:

- JS inicial comprimido;
- CSS inicial;
- chunks individuales.

No hacer fallar CI inmediatamente si el estado actual excede el límite.

Primero generar warning y medir baseline.

**Criterio de finalización:**

Existen objetivos cuantificados para evitar crecimiento descontrolado.

---

## 54. Lazy-load de ECharts por widgets

**Esfuerzo:** M

**Descripción:**

Evitar meter todo ECharts en el bundle inicial.

Importar únicamente charts/componentes necesarios o cargar el runtime cuando se abre un dashboard que lo utiliza.

Preferir tree-shaking/module imports.

**Criterio de finalización:**

Usuarios que no abran visualizaciones avanzadas no descargan todo el stack gráfico.

---

## 55. Performance test de dashboards grandes

**Esfuerzo:** M

**Descripción:**

Crear escenario con:

- 20 widgets;
- 40 widgets;
- 100 widgets.

Medir:

- initial render;
- drag responsiveness;
- resize;
- template apply;
- memory;
- browser main thread.

Definir umbral objetivo razonable para dashboards reales.

**Criterio de finalización:**

Existe benchmark reproducible antes y después de RGL/ECharts.

---

# Fase 13 — Accesibilidad y teclado

## 56. Auditar navegación completa por teclado

**Esfuerzo:** M

**Descripción:**

Validar:

- sidebar;
- dialogs;
- dropdowns;
- command palette;
- dashboard controls;
- forms;
- tables.

En drag/drop con dnd-kit, soportar keyboard sensors.

No exigir teclado para manipular gráficos de forma completa si no es razonable, pero sí ofrecer summary accesible.

**Criterio de finalización:**

Las tareas principales se pueden realizar sin ratón.

---

## 57. Añadir reduced motion global

**Esfuerzo:** S

**Descripción:**

Respetar:

```css
prefers-reduced-motion
```

Desactivar o simplificar:

- layout transitions;
- panel slides;
- number tickers;
- heartbeat;
- chart animations.

**Criterio de finalización:**

La interfaz sigue siendo completamente usable con reduced motion activo.

---

# Fase 14 — Consolidación y eliminación de código legacy

## 58. Eliminar chart geometry no utilizada

**Esfuerzo:** M

**Descripción:**

Después de las migraciones, revisar:

```text
chart-geometry
linearTicks
responsivePlotBox
axis helpers
manual path builders
```

Eliminar solo funciones sin consumidores.

Mantener utilidades necesarias para custom ML widgets.

**Criterio de finalización:**

No existe código muerto de la antigua infraestructura gráfica.

---

## 59. Eliminar motor de drag/resize legacy

**Esfuerzo:** M

**Descripción:**

Tras completar React Grid Layout + dnd-kit, eliminar:

- drag state antiguo;
- HTML5 drag MIME strings;
- preview logic innecesaria;
- move/resize functions obsoletas;
- collision/layout utilities sustituidas.

**Criterio de finalización:**

El dashboard tiene una única implementación de drag y resize.

---

## 60. Eliminar estado manual de formularios migrados

**Esfuerzo:** S

**Descripción:**

Revisar formularios migrados y borrar:

- state duplicado;
- validators antiguos;
- error state duplicado;
- helpers innecesarios.

**Criterio de finalización:**

No existen dos fuentes de verdad para el mismo campo.

---

## 61. Actualizar documentación de arquitectura frontend

**Esfuerzo:** M

**Descripción:**

Crear o actualizar documentación explicando:

```text
React
React Router
TanStack Query
shadcn/Radix
Motion
React Grid Layout
dnd-kit
TanStack Table
TanStack Virtual
Recharts
ECharts
React Hook Form
Zod
Storybook
```

Documentar claramente qué herramienta usar para cada problema.

Por ejemplo:

```text
Simple chart → Recharts
Complex/high-volume chart → ECharts
Highly specific ML visual → custom
Dashboard drag/resize → React Grid Layout
Palette drag → dnd-kit
Server state → TanStack Query
Form state → React Hook Form
```

**Criterio de finalización:**

Un nuevo contributor puede saber qué librería utilizar sin introducir una solución paralela.

---

# Orden recomendado de implementación

## Bloque A — Bajo riesgo y alto retorno

1. Baseline visual y funcional
2. Storybook
3. Fixtures
4. Accessibility addon
5. Route lazy loading
6. Motion
7. Overview animations
8. New Job transitions
9. EmptyState
10. PageHeader
11. StatusBadge
12. Skeleton standardization

---

## Bloque B — Formularios y tablas

13. React Hook Form + Zod
14. Login migration
15. New Build migration
16. New Job schema
17. New Job migration
18. TanStack Table
19. TanStack Virtual
20. DataGrid migration
21. DataGrid virtualization
22. DataGrid toolbar

---

## Bloque C — Visualización

23. Chart architecture
24. Recharts/shadcn Charts
25. ECharts
26. JobDock ECharts theme
27. Evaluation curves
28. Feature importance
29. Distribution
30. Projection scatter
31. Regression diagnostics
32. Heatmap evaluation
33. Custom ML widget policy

---

## Bloque D — Dashboard editor

34. React Grid Layout prototype
35. Dashboard layout adapter
36. Drag migration
37. Resize migration
38. Responsive layouts
39. Saved dashboard compatibility
40. dnd-kit WidgetPalette
41. dnd-kit appearance palette

---

## Bloque E — Producto y consolidación

42. shadcn Blocks audit
43. AppShell refactor
44. Command palette
45. Contextual commands
46. AsyncState
47. Polling UX review
48. Bundle analyzer
49. Bundle budgets
50. ECharts lazy loading
51. Dashboard performance tests
52. Keyboard audit
53. Reduced motion
54. Delete legacy chart code
55. Delete legacy dashboard engine
56. Delete legacy form state
57. Frontend architecture documentation

---

# Prioridad recomendada

## P0

- Storybook
- React Hook Form + Zod
- TanStack Table
- TanStack Virtual
- ECharts
- Chart architecture
- React Grid Layout prototype
- Dashboard layout migration

## P1

- Motion
- Motion Primitives
- Route lazy loading
- dnd-kit
- Storybook accessibility
- DataGrid toolbar
- Command palette
- Bundle analyzer

## P2

- Magic UI integrations
- shadcn Blocks audit
- responsive dashboard layouts
- visual regression expansion
- advanced chart interactions
- contextual command palette

---

# Resultado esperado

Al completar este backlog, JobDock debería mantener su stack actual y su identidad visual, pero dejar de mantener infraestructura genérica propia para:

- grids;
- resize;
- drag & drop;
- tables;
- virtualization;
- chart axes;
- chart zoom;
- legends;
- tooltips;
- common animations;
- form validation;
- form state;
- common application layouts.

El código específico de JobDock debe concentrarse en:

- scheduling;
- jobs;
- nodes;
- builds;
- resource allocation;
- telemetry;
- observability semantics;
- ML result semantics;
- dashboard templates;
- report generation;
- domain-specific widgets.