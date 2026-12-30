# English 101: sentence-by-sentence English reader

Paste an English text and the app splits it into sentences, adds a Thai translation under each one, reads it aloud, and explains a sentence with an AI teacher on request.

![Reader showing English sentences with Thai translations](docs/reader.png)

*Real screenshot of the app running locally with a sample text.*

- **Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS 4
- **Services:** DeepL (translation), OpenRouter (AI teacher)
- **Access:** a shared passcode is checked on the server

## Run it

```bash
npm install
cp .env.example .env.local   # add your own keys and passcode
npm run dev
```

Personal project, March to May 2026. Built solo by Komet Maleewan with AI coding tools (Claude Code and others).
