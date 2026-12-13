# NoteNest

NoteNest is a browser-based study-notes app. Enter a topic or paste source material, choose a format and model, and generate Markdown notes through OpenRouter.

## Features

- Four note formats: Summary, Detailed, Exam, and Bullets
- Streaming responses rendered as Markdown
- Copy notes or download them as a `.md` file
- Light and dark themes
- Responsive layout for desktop and mobile
- No build step, framework, or project dependencies

## Requirements

- A modern browser with JavaScript enabled
- An OpenRouter API key
- Python 3 or another static web server (recommended)

## Run locally

Keep `index.html`, `styles.css`, and `app.js` in the same folder. From that folder, start Python's static server in PowerShell:

```powershell
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in your browser. Stop the server with **Ctrl+C** in the terminal.

You can also open `index.html` directly, but using a local server is more reliable for browser features and asset loading.

## Configure OpenRouter

1. Create an API key from [OpenRouter Keys](https://openrouter.ai/keys).
2. In the app, select **Add key** (or the key status button) to open Settings.
3. Paste your key, choose a default model if desired, and select **Save settings**.
4. Open **Workspace**, enter a topic or source text, select a subject and note format, then choose **Generate notes**.

The app also accepts any supported OpenRouter model ID in the model field. Check [OpenRouter Models](https://openrouter.ai/models) for current IDs and availability.

### API key safety

Do not put API keys in `index.html`, `app.js`, `styles.css`, a README, or a public repository. Do not rely on `export OPENROUTER_API_KEY=...` for this static app: browser JavaScript cannot read shell environment variables. Enter the key in the Settings dialog instead.

The app stores the key in this browser's `localStorage` and sends it directly to OpenRouter over HTTPS. Anyone with access to this browser profile may be able to access the saved key. Avoid saving it on shared devices. If a key is exposed, revoke it in OpenRouter and create a replacement.

## Project files

| File | Purpose |
| --- | --- |
| `index.html` | Page content, settings dialog, and early theme initialization |
| `styles.css` | Layout, visual theme, responsive rules, and component styles |
| `app.js` | Navigation, settings, API requests, streaming, Markdown rendering, and exports |

## Use the app

- Select a note format in Workspace before generating.
- Use **Ctrl+Enter** (or **Command+Enter** on macOS) to generate or stop generation.
- Choose **Clear** to empty the workspace.
- While notes are available, use the output toolbar to copy or download the Markdown.
- The selected theme, API key, and default model are stored in browser `localStorage`.

## Troubleshooting

- **The page has no styling or controls:** confirm all three files are in the same folder and open `index.html` through the local server.
- **The request fails:** check your internet connection, API key, model ID, and OpenRouter account credits.
- **A model is unavailable:** choose another currently available model in the workspace or Settings.
- **You need to remove a saved key:** open Settings and choose **Remove saved key**.

## Privacy

This is a static client-side app with no NoteNest backend. The note prompt and API key are sent directly from the browser to OpenRouter. Avoid pasting sensitive source material unless you are comfortable sending it to the selected model provider.
