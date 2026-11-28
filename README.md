# Archimetrics — Interactive Archimedes' Principle Laboratory

An offline-ready HTML5 / CSS / JavaScript physics simulation and analytics lab built around **Archimedes' Principle** ($F_b = \rho_f g V_d$).

## Running Offline
Double-click `index.html` in any modern browser (Chrome, Edge, Firefox) — **no web server, no npm build, and no internet connection required.**

## Project Structure & Team Split

| File | Owner / Status | Purpose |
| :--- | :--- | :--- |
| `index.html` | Shared Shell | App layout and navigation (`Home`, `Simulations`, `Analytics`, `Learn`) |
| `css/styles.css` | Shared Styles | Responsive scientific lab & game UI styling |
| `js/physics.js` | Shared Engine | Single source of truth for Mode 1, Mode 2 (`calculateShipBuoyancy`), and Mode 3 (`calculateSubmarineBuoyancy`) |
| `js/store.js` | Shared Data | `localStorage` persistence, KPI summaries, and CSV export |
| `js/charts.js` | Shared Charts | Zero-dependency offline HiDPI Canvas charts |
| `js/mode1-floating.js` | **Complete (Mode 1)** | Free Drop Tank, Spring Scale & Eureka Overflow Beaker, and Mystery Material Challenge game |
| `js/mode2-ship.js` | **Placeholder (Teammate)** | Ship & Cargo Loading module — already wired to `Archimetrics.Physics.calculateShipBuoyancy` |
| `js/mode3-submarine.js` | **Placeholder (Teammate)** | Submarine Buoyancy module — already wired to `Archimetrics.Physics.calculateSubmarineBuoyancy` |
| `js/analytics.js` | **Complete** | Live Analytics Dashboard (`F_b` vs. `V_d`, behavior distribution, filterable table, CSV export) |
| `js/learn.js` | **Complete** | Equations, SI units table, model assumptions, real-life & SDG alignment |
| `js/app.js` | Shared Router | Tab switching, lifecycle hooks (`mount`/`unmount`), and toast notifications |

## How Teammates Plug In Mode 2 or Mode 3
1. Open `js/mode2-ship.js` (or `js/mode3-submarine.js`).
2. Keep the exported object shape on `window.Archimetrics.Modes.mode2` (or `.mode3`):
   - `mount(container)`: render your UI + `<canvas>` inside `container` and start your animation loop.
   - `unmount()`: cancel `requestAnimationFrame` and clean up any global listeners.
3. Call `Archimetrics.Physics.calculateShipBuoyancy(...)` or `Archimetrics.Physics.calculateSubmarineBuoyancy(...)` for calculations.
4. Call `Archimetrics.Store.addTrial(...)` so your recorded runs show up automatically in the shared **Analytics** dashboard and CSV export.
