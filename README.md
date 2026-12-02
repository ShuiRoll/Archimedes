# Archimetrics — Archimedes' Principle Virtual Laboratory

A sleek dark-mode, 100% offline HTML5 / CSS / JavaScript physics simulation and data analytics laboratory strictly focused on **Archimedes' Principle** ($F_b = \rho_f g V_d$).

## Running Offline
Double-click `index.html` in any modern browser (Chrome, Edge, Firefox) — **no web server, no npm build, and no internet connection required.**

## Project Structure

| File | Purpose |
| :--- | :--- |
| `index.html` | Dark visual Bento Hub (`Home`, `Simulations`, `Analytics`, `Learn`) |
| `css/styles.css` | Calm dark-mode scientific styling with progressive-disclosure drawers |
| `assets/card-*.png` | Custom offline Bento preview visuals for Labs 01, 02, and 03 |
| `js/physics.js` | Shared Archimedes' Principle solver (`calculateBuoyancy`, `interpretBuoyancy`, fluids, materials, Web Audio FX) |
| `js/store.js` | `localStorage` trial persistence, KPI summaries, 3-lab sample dataset, and CSV export |
| `js/charts.js` | Offline dark-mode HiDPI Canvas charts (`F_b` vs. `V_d` + behavior distribution) |
| `js/mode1-floating.js` | **Lab 01 — Floating & Sinking:** Free-drop tank, rising water level ($\Delta V$), live force vectors, drag-and-drop |
| `js/mode2-eureka.js` | **Lab 02 — Apparent Weight & Eureka Overflow:** Spring scale + overflow beaker proving $W - W_{\text{app}} = F_b = W_{\text{disp}}$ |
| `js/mode3-mystery.js` | **Lab 03 — Fluid Density & Mystery Lab:** 3-beaker side-by-side fluid comparison (Oil/Freshwater/Glycerin) + Mystery Material Challenge |
| `js/analytics.js` | Live Experiment Analytics Dashboard with hover tooltips, filters, automated analysis, PNG & CSV export |
| `js/learn.js` | Core equations, SI units table, Row-3 scope & assumptions, real-life applications, SDGs, and APA references |
| `js/app.js` | View router, clean `mount()`/`unmount()` lifecycle, toast alerts, and Canvas PNG snapshot helper |
