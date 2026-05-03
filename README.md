# Wedding Tracker

A warm, design-forward web app for managing wedding guests, RSVPs, seating, and the dozen other lists you didn't know you'd need to keep. All of your data lives in your browser — no account, no server, no analytics.

![Sage and gold themed dashboard with guest cards, charts, and a seating chart](docs/screenshot-placeholder.png)

## Features

### Guest list
- Multi-wave invitation strategy (A-list, B-list, etc. — fully customizable)
- Per-guest RSVP, meal, plus-one, kids (each with their own meal and dietary needs), formal salutation, wedding party role, song request, gift, and accommodation tracking
- Photo per guest, photo per couple
- Searchable, filterable, sortable, with bulk actions for everything that matters
- Tag system with a color palette and a saved-tags library
- CSV export and CSV import (with auto-detect column mapping)
- "Paste a list" quick add for typing out names
- Swipe-to-invite mode for thinking through B-list trim decisions visually

### Charts and dashboards
- Meal preferences (fed by guest meal selections)
- RSVPs by wave (segmented progress bars)
- Guests by state (geographic spread)
- "Still waiting on" panel with one-click copy-nudge templates
- RSVP activity over time (cumulative response curve, marks the deadline)
- Countdown banner that adapts urgency tone as the date approaches

### Seating chart
- Round and rectangular tables (banquet-style head tables included)
- Drag-and-drop chairs across tables, drop on an occupied chair to swap
- Auto-seat by tags — clusters guests by shared tags and wedding side, with one-click undo
- Per-table aggregated tags + meal counts
- Plus-ones and kids stay grouped with their primary guest

### Customization
- Custom accent color, side-A and side-B colors
- Custom side labels (e.g. "Sarah's side" / "James's side")
- Custom meal options with per-meal colors (renames automatically migrate guest references)
- Date and venue once, displayed everywhere
- Couple photo for the header avatar (or keep the heart icon)

## Quick start

```bash
# Install dependencies
npm install

# Start dev server (default port: 5173)
npm run dev

# Build for production
npm run build

# Preview the production build locally
npm run preview
```

You'll need [Node.js 18+](https://nodejs.org/) and npm. Yarn or pnpm work too if you prefer.

## Deploying

This is a fully static SPA — anywhere that serves static files works. The recommended targets:

### Vercel

1. Push to GitHub.
2. Import the repo at [vercel.com/new](https://vercel.com/new).
3. Vercel auto-detects Vite and configures everything. Click Deploy.

### Netlify

1. Push to GitHub.
2. Import the repo at [app.netlify.com](https://app.netlify.com).
3. Build command: `npm run build`. Publish directory: `dist`. Click Deploy.

### GitHub Pages

GitHub Pages serves the site at `https://your-username.github.io/your-repo-name/`, which means you need to set Vite's `base` option to your repo name. Open `vite.config.js` and uncomment the `base` line:

```js
base: '/your-repo-name/',
```

Then build and publish:

```bash
npm run build
# Deploy the dist/ folder to the gh-pages branch
# (Either use a tool like gh-pages, or push manually.)
```

A minimal GitHub Actions workflow that does this for you:

```yaml
# .github/workflows/deploy.yml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: actions/configure-pages@v4
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist
      - id: deployment
        uses: actions/deploy-pages@v4
```

Save that file in your repo and GitHub Pages will rebuild on every push to `main`.

## Data and privacy

All data lives in your browser's `localStorage` under the prefix `wt:`. **Nothing is sent anywhere.** No analytics, no backend, no third-party calls except for fetching the guest photos you upload (which are stored as base64 inside localStorage, so even those don't leave your machine).

Trade-offs to be aware of:
- **One device only.** Open the app on a different browser or device and you start over. To take your data with you, use Export CSV before switching, then Import CSV on the other device.
- **Storage limit ≈ 5–10 MB.** That's roughly 100–200 guests with photos at the default 200×200 resolution. If you hit the limit, removing guest photos (which are by far the largest entries) reclaims most of the space.
- **Clearing your browser data wipes the app.** This is a feature for privacy and a footgun for forgetfulness — export to CSV regularly as a backup.

## Tech stack

- **React 18** with hooks (no class components, no external state library)
- **Vite** for dev server and builds
- **Tailwind CSS** for styling — utility classes only, no separate stylesheet
- **lucide-react** for icons
- **recharts** for charts
- **localStorage** via a thin adapter that mirrors the `window.storage` API the app was originally written for

The whole app is one large component file at `src/App.jsx` — by design. It's a single-purpose tool, not a platform; keeping everything in one file makes it easy to read top-to-bottom and trivial to fork-and-modify.

## Contributing

Pull requests welcome. The single-file structure makes one rule worth stating: please keep it that way. New features go in `src/App.jsx` alongside the rest. The exception is anything platform-specific (like the storage adapter) which earns its own file.

## License

MIT — see [LICENSE](LICENSE).
