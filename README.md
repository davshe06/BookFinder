# ShelfMatch

A collaborative, offline-capable book list manager for iOS. Scan your bookshelf with the camera, and ShelfMatch recognises titles on the spines using on-device ML Kit OCR — no internet required.

---

## Features

- **Shared book list** synced across your group via Supabase Realtime
- **Offline-first**: all reads/writes go to WatermelonDB (SQLite) locally; sync is opportunistic
- **Add books** via title/author search (Open Library API) or ISBN barcode scan
- **Shelf scanner**: full-screen camera view + on-device OCR highlights matching books with bounding-box overlays
- **Status tracking**: mark books as Want / Owned / Found with a single tap
- **Adjustable scanner sensitivity** from Settings — tune match strictness against your real shelf
- **Dark mode** support

---

## Prerequisites

| Tool | Version |
|------|---------|
| Node | ≥ 20 |
| Xcode | ≥ 15 |
| CocoaPods | ≥ 1.14 |
| EAS CLI | ≥ 5.0 |
| Expo CLI | latest |

> **Why bare workflow?**  
> `@react-native-ml-kit/text-recognition` is a native module that CocoaPods installs at build time. Expo Go's managed workflow cannot run arbitrary native modules, so we use the bare workflow (`expo prebuild`) which generates the full `ios/` Xcode project. For the JS-only parts (navigation, Supabase sync, Open Library search), Expo Go works fine, but the OCR scanner requires a locally-built binary.

---

## Quick start

```bash
# 1. Clone & install JS dependencies
git clone <repo-url> ShelfMatch
cd ShelfMatch
npm install

# 2. Copy env and fill in your Supabase credentials
cp .env.example .env
# Edit .env with your EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY

# 3. Generate native iOS project
npx expo prebuild --platform ios

# 4. Install CocoaPods (downloads ML Kit frameworks — takes a few minutes)
cd ios && pod install && cd ..

# 5. Run on a connected iPhone
npx expo run:ios --device
```

---

## Environment variables

Create a `.env` file (never commit this):

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
```

Get both values from **Supabase Dashboard → Project Settings → API**.

---

## Supabase setup

Paste the following SQL into **Supabase Dashboard → SQL Editor → New query**:

```sql
-- Lists table
CREATE TABLE public.lists (
  id         UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  join_code  TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Books table
CREATE TABLE public.books (
  id               UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  list_id          UUID NOT NULL REFERENCES public.lists(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  author           TEXT NOT NULL,
  isbn             TEXT,
  cover_url        TEXT,
  status           TEXT NOT NULL DEFAULT 'want'
                   CHECK (status IN ('want', 'owned', 'found')),
  normalized_index TEXT,
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX books_list_id_idx ON public.books (list_id);
CREATE INDEX books_status_idx  ON public.books (list_id, status);

-- Row-Level Security
ALTER TABLE public.lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;

-- The lists table is intentionally NOT directly readable or writable by the
-- anon role. A direct "SELECT * FROM lists" policy would let anyone holding
-- the (publicly shipped) anon key dump every join code and access every list.
-- All list access goes through the two SECURITY DEFINER functions below,
-- which expose only the exact operations the app needs.

-- Create a list, returning its id. Bypasses RLS in a controlled way.
CREATE OR REPLACE FUNCTION public.create_list(p_name text, p_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id uuid;
BEGIN
  INSERT INTO public.lists (name, join_code)
  VALUES (p_name, upper(p_code))
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;

-- Resolve a list by its EXACT join code. Returns at most one row, so the
-- table cannot be enumerated one code at a time via wildcards.
CREATE OR REPLACE FUNCTION public.join_list_by_code(p_code text)
RETURNS TABLE (id uuid, name text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, name FROM public.lists WHERE join_code = upper(p_code) LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.create_list(text, text)      TO anon;
GRANT EXECUTE ON FUNCTION public.join_list_by_code(text)      TO anon;

-- Books: readable/writable by anon. A list's books are protected by the
-- list's UUID being unguessable (you must know it to query). Realtime
-- requires a SELECT policy, so this stays open by design. See "Security model".
CREATE POLICY "public books all" ON public.books FOR ALL USING (true) WITH CHECK (true);

-- Enable Realtime for live sync
ALTER PUBLICATION supabase_realtime ADD TABLE public.books;

-- Realtime DELETE events only carry the primary key unless the table is set
-- to REPLICA IDENTITY FULL; this makes remote deletes propagate reliably.
ALTER TABLE public.books REPLICA IDENTITY FULL;
```

### Migrating an existing project

If you already ran the earlier schema (with the open `public lists read` /
`public lists write` policies), run this once to close the join-code hole:

```sql
DROP POLICY IF EXISTS "public lists read"  ON public.lists;
DROP POLICY IF EXISTS "public lists write" ON public.lists;
```

Then run the `CREATE FUNCTION` / `GRANT` / `REPLICA IDENTITY` statements above.

### Security model

This app has **no user accounts** — access is gated entirely by knowing a
list's identifiers. Understand the trade-offs:

| Protection | How it's enforced |
|------------|-------------------|
| Join codes can't be bulk-harvested | `lists` has no anon SELECT; lookups go through `join_list_by_code`, which returns only an exact match |
| A list's books aren't reachable without its list UUID | `books.list_id` is a random UUIDv4 (~122 bits) — infeasible to guess |
| Credentials aren't committed | `.env` is git-ignored (incl. `.env.*`); only the anon key ships, and it's designed to be public |

**Residual risks (acceptable for a small trusted group, not for public scale):**
- The anon key can call `join_list_by_code` repeatedly, so a determined
  attacker could brute-force 6-character codes (~887M combinations). Add
  Supabase rate-limiting / a Postgres attempt counter if you need to harden this.
- `books` is world-readable to anyone who learns a `list_id`. Book titles
  aren't sensitive, but if you ever store anything private per-list, migrate to
  **Supabase anonymous auth** + a `list_members` table with `auth.uid()`-based
  RLS. That's the correct long-term model; the join-code scheme trades that
  rigor for zero-friction sharing.

---

## Build an IPA for sideloading (no App Store)

### Option A — EAS Build (recommended)

```bash
# One-time: log in and link your Apple account
npm install -g eas-cli
eas login
eas build:configure   # creates EAS project if needed

# Build a distributable IPA (ad-hoc signed)
eas build --platform ios --profile preview
```

When the build finishes, EAS prints a download URL for the `.ipa`.

> **Apple Developer account required** for ad-hoc signing. In `eas.json` the `preview` profile uses `"enterpriseProvisioning": "adhoc"` — you will need to register your device UDID in your Apple Developer portal and add it to EAS (`eas device:create`).

### Option B — Local Xcode build

```bash
npx expo prebuild --platform ios
cd ios
# Open in Xcode:
open ShelfMatch.xcworkspace
```

In Xcode:
1. Select your iPhone under **Devices and Simulators**
2. Set **Signing Team** to your Apple ID (free account works for personal use)
3. Product → **Build** then **Run** (`⌘R`)

---

## Install IPA on iPhone without App Store

### AltStore (no paid account required)

1. Install **AltStore** on your Mac: https://altstore.io
2. Install **AltStore** on your iPhone via AltServer
3. Open AltStore on your iPhone → **My Apps** → `+` → pick the `.ipa`
4. AltStore signs and installs it using your free Apple ID
5. Re-sign every 7 days (AltStore can do this automatically via Wi-Fi)

### Apple Configurator 2 (requires paid $99/yr Apple Developer account)

1. Create an **Ad Hoc** provisioning profile in Apple Developer portal with your device UDID
2. Build with that profile (Xcode or EAS)
3. Open **Apple Configurator 2** on your Mac
4. Connect iPhone → **Add → Apps** → choose the `.ipa`

### AltStore PAL (EU only, no paid account, no 7-day limit)

Follow AltStore PAL setup; installation flow is the same as standard AltStore.

---

## Architecture overview

```
src/
├── context/
│   └── SessionContext.tsx   — list session (ID, join code, display name) via SecureStore
├── db/
│   ├── schema.ts            — WatermelonDB table/column definitions
│   ├── index.ts             — Database singleton (SQLite adapter, JSI mode)
│   └── models/
│       ├── Book.ts          — Book model with @field decorators
│       └── BookList.ts      — List model
├── services/
│   ├── supabase.ts          — Supabase client (no auth, anon key only)
│   ├── openLibrary.ts       — Search & ISBN lookup via Open Library API
│   ├── imageCache.ts        — Download & cache cover images to expo-file-system
│   └── sync.ts              — Full sync, real-time subscription, push helpers
├── utils/
│   ├── fuzzyMatch.ts        — Levenshtein + token-overlap scoring (no deps)
│   └── bookIndex.ts         — In-memory index; matchText / matchAllText
├── hooks/
│   ├── useBookList.ts       — Reactive WatermelonDB query + CRUD helpers
│   ├── useNetworkStatus.ts  — @react-native-community/netinfo wrapper
│   ├── useSync.ts           — Wires up full-sync + Realtime on mount
│   └── useTheme.ts          — Light/dark color tokens
├── components/
│   ├── BookCard.tsx         — Swipeable book row (react-native-gesture-handler)
│   ├── StatusBadge.tsx      — Coloured status pill + inline picker
│   ├── OverlayHighlight.tsx — Animated bounding-box overlay for scan matches
│   └── OnlineIndicator.tsx  — Green/red dot for connectivity state
├── screens/
│   ├── ListScreen.tsx       — Main shelf view, filter tabs, pull-to-refresh
│   ├── AddBookScreen.tsx    — Search tab + barcode scanner tab
│   ├── ScanShelfScreen.tsx  — Full-screen OCR scanner with overlay
│   └── SettingsScreen.tsx   — Create/join list, display name, leave
└── navigation/index.tsx     — Bottom-tab navigator
```

### Offline OCR pipeline (ScanShelfScreen)

```
Timer (300 ms)
  └─ takePictureAsync({ quality: 0.3, skipProcessing: true })
       └─ TextRecognition.recognize(uri)   ← ML Kit, on-device, background thread
            └─ matchAllText(blocks)        ← in-memory fuzzy index (~1–5 ms)
                 └─ setActiveMatches()     ← React state → OverlayHighlight renders
```

- **No network involved** — ML Kit SDK is bundled in the binary
- **Coordinate mapping**: `screenX = frame.x × (screenWidth / imageWidth)`
- **2 s debounce**: matches persist for 2 seconds after the spine scrolls out of frame
- **Haptic feedback**: light impact pulse on first detection of each new match
- **Pause/resume**: tap the button to freeze the capture loop

### Fuzzy matching algorithm

Located in `src/utils/fuzzyMatch.ts`:

1. **Normalise** both strings: lowercase → strip punctuation → remove stop words
2. For each query token, score against every candidate token:
   - Exact match → 1.0  
   - Substring containment → 0.75–1.0 (proportional to overlap length)
   - Levenshtein similarity → `1 − (edit_distance / max_length)`
3. Average the best-match score per query token
4. Weight by **coverage** (fraction of query tokens that scored ≥ 0.5)
5. Final score ≥ the match threshold (default 0.75, adjustable in Settings → Shelf Scanner) → highlight

### Sync strategy

- **Full sync** runs once on app launch (when online) and after reconnection
- **Realtime** Supabase channel subscribes to INSERT / UPDATE / DELETE on the `books` table
- **Conflict resolution**: last-write-wins on `status` based on `updated_at` timestamp
- **Additive only**: books are never deleted remotely by the sync layer (only by explicit swipe-to-delete)
- **Local-first**: all writes go to WatermelonDB first; Supabase push is fire-and-forget

---

## Development notes

### Running without ML Kit (Expo Go)

All screens except **Scan Shelf** work in Expo Go:

```bash
npx expo start
```

The `ScanShelfScreen` will build without errors but `TextRecognition.recognize()` will throw at runtime because the native module isn't bundled in Expo Go. Test it on a locally-built binary.

### WatermelonDB JSI mode

`jsi: true` in `src/db/index.ts` enables the C++ JSI bridge for faster synchronous DB reads. This requires **New Architecture** (Fabric + TurboModules), which is the default in Expo SDK 52 / React Native 0.76. If you need to disable New Architecture, set `jsi: false`.

### Decorator support

WatermelonDB models use legacy TC39 decorators (`@field`, etc.). The `babel.config.js` enables `@babel/plugin-proposal-decorators` in `legacy: true` mode, and `tsconfig.json` sets `experimentalDecorators: true`. Do not update to the new decorators spec without updating WatermelonDB.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `pod install` fails on ML Kit | Run `pod repo update` first |
| WatermelonDB JSI crash on launch | Set `jsi: false` in `src/db/index.ts` |
| Camera permission denied | Go to iOS Settings → ShelfMatch → Camera |
| Supabase connection refused | Check `.env` values; test URL in browser |
| Books not syncing | Ensure Realtime is enabled for the `books` table in Supabase |
| Barcode scan returns nothing | Confirm `ean13` is in `barcodeScannerSettings.barcodeTypes` |
| OCR finds text but no matches | Lower **Match sensitivity** in Settings → Shelf Scanner (default 75%) |
| Wrong books highlighted | Raise **Match sensitivity** in Settings → Shelf Scanner |

---

## Licence

MIT
