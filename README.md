# VeriVoice 🔎

**Verify. Understand. Act.** — a multilingual civic information assistant for Kenya.

**Live:** https://angelcoder87.github.io/Verivoice/

Send a message exactly as you received it, by text, voice or screenshot, in English,
Kiswahili or Sheng. VeriVoice checks the claims against live public sources and returns
one of four honest verdicts, with the evidence behind it.

## What is real in this build

| Part | Status |
| --- | --- |
| Verdicts | **Real.** Gemini weighs the claim against live web results (Bing News and Kenya headlines in English and Kiswahili), and cites the publisher with a date |
| Sources | **Real links.** Every citation is verified against a source the backend actually retrieved, so the app cannot show an invented link |
| Voice input | Browser speech recognition (Chrome, Edge), English or Kiswahili |
| Screenshot input | The image is read and checked by the model |
| History | Saved on the device only, nothing uploaded |
| Offline | The app shell is cached by a service worker; checking needs a connection |

### Honesty rules built into the prompt

1. No invented sources, dates, statistics or quotes.
2. If the evidence does not settle the claim, the verdict must be **Unverified**.
3. **False** requires contradicting evidence; **Misleading** means partly true but distorted.
4. Confidence reflects evidence strength; with no relevant evidence it stays below 40.
5. No medical, legal or safety advice beyond pointing to the official source.

## Structure

```
index.html            app shell (single page, hash routing)
css/app.css           design system: bordeaux #5A1A2E, cream #FBF6EA, green #1E5C41
js/i18n.js            interface strings in English, Kiswahili and Sheng
js/app.js             check flow, voice, screenshots, results, history, install
manifest.webmanifest  installable app metadata
sw.js                 offline app shell
icons/                app icons
docs/                 pitch deck and written summary
```

The verification service is a Base44 backend function (`functions/verivoiceVerify.ts` in
the agent workspace). It holds the Gemini key server-side; the browser never sees it.
Endpoint used by the app:

```
POST https://api.base44.app/api/apps/6a872ce7d269aa1bfda8a409/functions/verivoiceVerify
{ "text": "...", "lang": "en" | "sw" | "sh" }
```

## Install as an app

Open the live link in Chrome or Safari and choose **Add to Home Screen** (or the
**Install app** button in the footer). It runs full screen with its own icon, and works
like a native app. An Android APK is built by the GitHub Actions workflow in
`.github/workflows/android.yml` (see below).

## Deploy

The site is plain HTML, CSS and JS with no build step. Any static host works:

- **GitHub Pages:** push to `main`, the site deploys automatically.
- **Netlify / Vercel / Cloudflare Pages:** point at the repo, no build command.

## Languages

English (EN), Kiswahili (SW) and Sheng (SH). The interface and the verdicts are written
in the language you choose. Sheng answers are deliberately informal, because that is how
the messages arrive.

## Licence

See `LICENSE`.
