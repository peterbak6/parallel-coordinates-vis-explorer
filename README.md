# Parallel Coordinates Vis Explorer

A classroom exploration tool, the sibling of Map, Time and Scatterplot Vis Explorer, built for the
parallel coordinates lecture. Students get the tools; they carry out the tasks and explore themselves.

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm test         # node --test, pure modules only
npm run build    # type-check + production build into dist/
```

Deployment: Cloudflare Pages, build command `npm run build`, output `dist/` (see `wrangler.jsonc`). CI (`.github/workflows/ci.yml`) runs tests and the build on every push to `main`.

- Design rules and build steps: [DESIGN.md](DESIGN.md)
- Code structure: [ARCHITECTURE.md](ARCHITECTURE.md)
- Datasets: [DATA.md](DATA.md)

© 2026 Peter Bak · [VisualAnalytics](https://visualanalytics.co.il)
