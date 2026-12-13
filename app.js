(() => {
    "use strict";

    /* ============================================================
       Configuration
       ============================================================ */

    const API_URL = "https://openrouter.ai/api/v1/chat/completions";
    const DEFAULT_MODEL = "openrouter/auto";
    const STORAGE = {
        key: "notenest:key",
        model: "notenest:model",
        theme: "notenest:theme"
    };
    const LEGACY_STORAGE = {
        key: "notegen:key",
        model: "notegen:model",
        theme: "notegen:theme"
    };
    const PAGES = ["home", "workspace", "features", "how", "about"];
    const PAGE_TITLES = {
        home: "NoteNest — AI study notes",
        workspace: "New note — NoteNest",
        features: "Features — NoteNest",
        how: "How it works — NoteNest",
        about: "About — NoteNest"
    };

    const FORMAT_GUIDES = {
        Summary: "Keep it concise, roughly 250 to 400 words: a short overview, the key ideas, a few definitions, and a quick recap.",
        Detailed: "Be thorough, roughly 700 to 1,100 words: cover definitions, how the topic works, concrete examples, common mistakes, and a short recap. Use a table only when it genuinely clarifies a comparison.",
        Exam: "Build an exam cheatsheet: definitions, formulas, dates and key facts, comparisons in tables where useful, mnemonics, and 3 to 5 likely exam questions with brief answer cues.",
        Bullets: "Use only short headings and nested bullet points. No long paragraphs. Keep it scannable and information-dense."
    };

    /* ============================================================
       Helpers and state
       ============================================================ */

    const numberFormat = new Intl.NumberFormat("en-US");
    const formatNumber = (value) => numberFormat.format(value);
    const byId = (id) => document.getElementById(id);

    function migrateStorage() {
        try {
            Object.keys(STORAGE).forEach((name) => {
                const legacyValue = localStorage.getItem(LEGACY_STORAGE[name]);
                if (localStorage.getItem(STORAGE[name]) === null && legacyValue !== null) {
                    localStorage.setItem(STORAGE[name], legacyValue);
                }
                if (legacyValue !== null) localStorage.removeItem(LEGACY_STORAGE[name]);
            });
        } catch (error) {
            // Storage can be unavailable in private browsing contexts.
        }
    }

    migrateStorage();

    function storageGet(key) {
        try { return localStorage.getItem(key) || ""; } catch (error) { return ""; }
    }

    function storageSet(key, value) {
        try {
            if (value) localStorage.setItem(key, value);
            else localStorage.removeItem(key);
        } catch (error) { /* storage may be unavailable */ }
    }

    function storedKey() {
        return storageGet(STORAGE.key).trim();
    }

    function activeKey() {
        return storedKey();
    }

    function currentModel() {
        return (storageGet(STORAGE.model) || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
    }

    function looksLikeSource(text) {
        return text.length > 320 || text.includes("\n");
    }

    const state = {
        page: "home",
        generating: false,
        controller: null,
        markdown: "",
        topic: "",
        model: DEFAULT_MODEL,
        startedAt: 0,
        paintTimer: null
    };

    /* ============================================================
       Elements
       ============================================================ */

    const siteHeader = byId("siteHeader");
    const menuToggle = byId("menuToggle");
    const themeToggle = byId("themeToggle");
    const keyButton = byId("keyButton");
    const keyDot = byId("keyDot");
    const keyLabel = byId("keyLabel");
    const workspaceKeyDot = byId("workspaceKeyDot");
    const workspaceKeyText = byId("workspaceKeyText");

    const topicInput = byId("topic");
    const subjectInput = byId("subject");
    const modelInput = byId("modelInput");
    const charHint = byId("charHint");
    const noteForm = byId("noteForm");
    const generateBtn = byId("generateBtn");
    const generateLabel = byId("generateLabel");
    const shortcutHint = byId("shortcutHint");
    const clearBtn = byId("clearBtn");

    const outputPanel = byId("outputPanel");
    const outputBody = byId("outputBody");
    const outputDot = byId("outputDot");
    const outputStatus = byId("outputStatus");
    const outputMeta = byId("outputMeta");
    const emptyState = byId("emptyState");
    const waitingState = byId("waitingState");
    const noteContent = byId("noteContent");
    const errorState = byId("errorState");
    const errorMessage = byId("errorMessage");
    const errorDetail = byId("errorDetail");
    const copyBtn = byId("copyBtn");
    const downloadBtn = byId("downloadBtn");
    const retryBtn = byId("retryBtn");
    const footLeft = byId("footLeft");
    const footRight = byId("footRight");

    const settingsDialog = byId("settingsDialog");
    const settingsForm = byId("settingsForm");
    const apiKeyInput = byId("apiKeyInput");
    const revealKey = byId("revealKey");
    const keyStateDot = byId("keyStateDot");
    const keyStateText = byId("keyStateText");
    const settingsModel = byId("settingsModel");
    const removeKeyBtn = byId("removeKey");
    const closeSettingsBtn = byId("closeSettings");
    const cancelSettingsBtn = byId("cancelSettings");

    const toastEl = byId("toast");
    const yearEl = byId("year");
    const themeMeta = document.querySelector('meta[name="theme-color"]');

    /* ============================================================
       Theme
       ============================================================ */

    function applyTheme(theme, persist) {
        const next = theme === "dark" ? "dark" : "light";
        document.documentElement.setAttribute("data-theme", next);
        if (persist) storageSet(STORAGE.theme, next);
        if (themeMeta) themeMeta.setAttribute("content", next === "dark" ? "#17152b" : "#f7f5ff");
        themeToggle.setAttribute("aria-label", next === "dark" ? "Switch to light theme" : "Switch to dark theme");
    }

    themeToggle.addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(next, true);
    });

    const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    if (darkQuery && darkQuery.addEventListener) {
        darkQuery.addEventListener("change", (event) => {
            if (!storageGet(STORAGE.theme)) applyTheme(event.matches ? "dark" : "light", false);
        });
    }

    /* ============================================================
       Toast
       ============================================================ */

    let toastTimer = null;

    function toast(message) {
        toastEl.textContent = message;
        toastEl.classList.add("is-visible");
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => toastEl.classList.remove("is-visible"), 2600);
    }

    /* ============================================================
       Navigation
       ============================================================ */

    function closeMenu() {
        siteHeader.classList.remove("menu-open");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Open menu");
    }

    function setPage(page, updateHash = true) {
        if (!PAGES.includes(page)) page = "home";
        state.page = page;

        document.querySelectorAll(".page").forEach((section) => {
            section.classList.toggle("is-active", section.id === "page-" + page);
        });

        document.querySelectorAll("[data-nav]").forEach((link) => {
            const isActive = link.dataset.nav === page;
            link.classList.toggle("is-active", isActive);
            if (isActive) link.setAttribute("aria-current", "page");
            else link.removeAttribute("aria-current");
        });

        document.title = PAGE_TITLES[page] || PAGE_TITLES.home;
        closeMenu();
        window.scrollTo({ top: 0, behavior: "auto" });

        if (updateHash && window.location.hash !== "#" + page) {
            try { window.location.hash = page; } catch (error) { /* ignore */ }
        }
    }

    menuToggle.addEventListener("click", () => {
        const isOpen = siteHeader.classList.toggle("menu-open");
        menuToggle.setAttribute("aria-expanded", String(isOpen));
        menuToggle.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && siteHeader.classList.contains("menu-open")) closeMenu();
    });

    window.addEventListener("hashchange", () => {
        const page = window.location.hash.replace(/^#/, "");
        if (PAGES.includes(page) && page !== state.page) setPage(page, false);
    });

    document.addEventListener("click", (event) => {
        const navTrigger = event.target.closest("[data-nav]");
        if (navTrigger) {
            event.preventDefault();
            setPage(navTrigger.dataset.nav);
            return;
        }

        const pageTrigger = event.target.closest("[data-go]");
        if (pageTrigger) {
            event.preventDefault();
            setPage(pageTrigger.dataset.go);
            return;
        }

        const settingsTrigger = event.target.closest("[data-open-settings]");
        if (settingsTrigger) {
            event.preventDefault();
            openSettings();
        }
    });

    /* ============================================================
       Key status + settings
       ============================================================ */

    function updateKeyStatus() {
        const hasKey = Boolean(activeKey());
        keyDot.dataset.state = hasKey ? "done" : "idle";
        workspaceKeyDot.dataset.state = hasKey ? "done" : "idle";
        keyLabel.textContent = hasKey ? "Key ready" : "Add key";
        workspaceKeyText.textContent = hasKey ? "OpenRouter ready" : "OpenRouter · add key";
        keyButton.title = hasKey ? "OpenRouter key ready — manage key" : "Add your OpenRouter API key";
    }

    function keyStateMessage() {
        if (storedKey()) return "Saved in this browser.";
        return "No key saved yet. Add one to generate notes.";
    }

    function updateKeyStateMessage(customMessage) {
        const hasKey = Boolean(activeKey());
        keyStateDot.dataset.state = hasKey ? "done" : "idle";
        keyStateText.textContent = customMessage || keyStateMessage();
    }

    function openSettings() {
        apiKeyInput.value = storedKey();
        apiKeyInput.type = "password";
        revealKey.classList.remove("is-revealed");
        revealKey.setAttribute("aria-label", "Show key");
        settingsModel.value = currentModel();
        updateKeyStateMessage();
        if (!settingsDialog.open) settingsDialog.showModal();
        window.setTimeout(() => {
            if (storedKey()) settingsModel.focus();
            else apiKeyInput.focus();
        }, 40);
    }

    function closeSettings() {
        if (settingsDialog.open) settingsDialog.close();
    }

    closeSettingsBtn.addEventListener("click", closeSettings);
    cancelSettingsBtn.addEventListener("click", closeSettings);

    settingsDialog.addEventListener("click", (event) => {
        if (event.target === settingsDialog) settingsDialog.close();
    });

    settingsDialog.addEventListener("close", () => {
        apiKeyInput.value = "";
        apiKeyInput.type = "password";
        revealKey.classList.remove("is-revealed");
        revealKey.setAttribute("aria-label", "Show key");
    });

    revealKey.addEventListener("click", () => {
        const isHidden = apiKeyInput.type === "password";
        apiKeyInput.type = isHidden ? "text" : "password";
        revealKey.classList.toggle("is-revealed", isHidden);
        revealKey.setAttribute("aria-label", isHidden ? "Hide key" : "Show key");
    });

    settingsForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const key = apiKeyInput.value.trim();
        const model = settingsModel.value.trim() || DEFAULT_MODEL;
        const hadStoredKey = Boolean(storedKey());

        if (!key) {
            storageSet(STORAGE.key, "");
            storageSet(STORAGE.model, model);
            modelInput.value = model;
            if (!state.generating) footRight.textContent = model;
            updateKeyStatus();
            closeSettings();
            toast(hadStoredKey ? "Saved key removed." : "Settings saved.");
            return;
        }

        storageSet(STORAGE.key, key);
        storageSet(STORAGE.model, model);
        modelInput.value = model;
        if (!state.generating) footRight.textContent = model;
        updateKeyStatus();
        closeSettings();
        toast("Settings saved.");
    });

    removeKeyBtn.addEventListener("click", () => {
        const hadStoredKey = Boolean(storedKey());
        storageSet(STORAGE.key, "");
        apiKeyInput.value = "";
        updateKeyStatus();
        updateKeyStateMessage();
        toast(hadStoredKey ? "Saved key removed." : "No saved key to remove.");
    });

    /* ============================================================
       Composer inputs
       ============================================================ */

    function updateCharHint() {
        const text = topicInput.value.trim();
        if (!text) {
            charHint.textContent = "0 chars";
            return;
        }
        charHint.textContent = formatNumber(text.length) + " chars · " + (looksLikeSource(text) ? "source text" : "topic");
    }

    topicInput.addEventListener("input", updateCharHint);

    modelInput.addEventListener("change", () => {
        const model = modelInput.value.trim() || DEFAULT_MODEL;
        modelInput.value = model;
        storageSet(STORAGE.model, model);
        if (!state.generating) footRight.textContent = model;
    });

    document.querySelectorAll(".suggestion").forEach((button) => {
        button.addEventListener("click", () => {
            topicInput.value = button.dataset.topic || "";
            if (button.dataset.subject) subjectInput.value = button.dataset.subject;
            updateCharHint();
            topicInput.focus();
        });
    });

    const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || "");
    shortcutHint.textContent = isMac ? "⌘ ↵" : "Ctrl ↵";

    /* ============================================================
       Markdown rendering
       ============================================================ */

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function renderInline(source) {
        const codeSpans = [];
        let text = escapeHtml(source);

        text = text.replace(/`([^`\n]+)`/g, (match, code) => {
            codeSpans.push("<code>" + code + "</code>");
            return "\u0000" + (codeSpans.length - 1) + "\u0000";
        });

        text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
        text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
        text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
        text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");
        text = text.replace(/(^|[\s(>])\*([^*\n]+)\*(?=$|[\s).,;:!?])/g, "$1<em>$2</em>");
        text = text.replace(/(^|[\s(>])_([^_\n]+)_(?=$|[\s).,;:!?])/g, "$1<em>$2</em>");
        text = text.replace(/\u0000(\d+)\u0000/g, (match, index) => codeSpans[Number(index)] || "");

        return text;
    }

    function splitTableRow(line) {
        let row = String(line).trim();
        if (row.startsWith("|")) row = row.slice(1);
        if (row.endsWith("|")) row = row.slice(0, -1);
        return row.split("|").map((cell) => cell.trim());
    }

    function isTableDivider(line) {
        if (!String(line).includes("-")) return false;
        const cells = splitTableRow(line);
        return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell));
    }

    function isTableStart(lines, index) {
        return index + 1 < lines.length &&
            lines[index].includes("|") &&
            isTableDivider(lines[index + 1]);
    }

    function isBlockStart(lines, index) {
        const line = lines[index];
        if (/^\s*```/.test(line)) return true;
        if (/^\s{0,3}#{1,6}\s+/.test(line)) return true;
        if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) return true;
        if (/^\s{0,3}>/.test(line)) return true;
        if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) return true;
        if (isTableStart(lines, index)) return true;
        return false;
    }

    function renderList(items) {
        let html = "";
        const stack = [];

        items.forEach((item) => {
            const tag = item.ordered ? "ol" : "ul";

            while (stack.length && item.indent < stack[stack.length - 1].indent) {
                const closed = stack.pop();
                html += "</li></" + closed.tag + ">";
            }

            if (!stack.length) {
                stack.push({ indent: item.indent, tag });
                html += "<" + tag + ">";
            } else if (item.indent > stack[stack.length - 1].indent) {
                stack.push({ indent: item.indent, tag });
                html += "<" + tag + ">";
            } else if (tag !== stack[stack.length - 1].tag) {
                const closed = stack.pop();
                html += "</li></" + closed.tag + "><" + tag + ">";
                stack.push({ indent: item.indent, tag });
            } else {
                html += "</li>";
            }

            html += "<li>" + renderInline(item.text);
        });

        while (stack.length) {
            const closed = stack.pop();
            html += "</li></" + closed.tag + ">";
        }

        return html;
    }

    function renderMarkdown(markdown) {
        const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
        const html = [];
        let index = 0;

        while (index < lines.length) {
            const line = lines[index];

            if (!line.trim()) {
                index += 1;
                continue;
            }

            const fence = line.match(/^\s*```([\w+#.-]*)\s*$/);
            if (fence) {
                const codeLines = [];
                index += 1;
                while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
                    codeLines.push(lines[index]);
                    index += 1;
                }
                if (index < lines.length) index += 1;
                html.push("<pre><code>" + escapeHtml(codeLines.join("\n")) + "</code></pre>");
                continue;
            }

            const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
            if (heading) {
                const level = heading[1].length;
                html.push("<h" + level + ">" + renderInline(heading[2]) + "</h" + level + ">");
                index += 1;
                continue;
            }

            if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
                html.push("<hr>");
                index += 1;
                continue;
            }

            if (isTableStart(lines, index)) {
                const headers = splitTableRow(lines[index]);
                index += 2;
                const rows = [];
                while (index < lines.length && lines[index].trim() && lines[index].includes("|")) {
                    rows.push(splitTableRow(lines[index]));
                    index += 1;
                }

                const headHtml = headers.map((cell) => "<th>" + renderInline(cell) + "</th>").join("");
                const bodyHtml = rows.map((row) => {
                    const cells = headers.map((unused, cellIndex) => "<td>" + renderInline(row[cellIndex] || "") + "</td>").join("");
                    return "<tr>" + cells + "</tr>";
                }).join("");

                html.push('<div class="table-wrap"><table><thead><tr>' + headHtml + "</tr></thead><tbody>" + bodyHtml + "</tbody></table></div>");
                continue;
            }

            if (/^\s{0,3}>/.test(line)) {
                const quoteLines = [];
                while (index < lines.length && /^\s{0,3}>/.test(lines[index])) {
                    quoteLines.push(lines[index].replace(/^\s{0,3}>\s?/, ""));
                    index += 1;
                }
                const quoteHtml = quoteLines
                    .map((quoteLine) => quoteLine.trim() ? "<p>" + renderInline(quoteLine.trim()) + "</p>" : "")
                    .join("");
                html.push("<blockquote>" + quoteHtml + "</blockquote>");
                continue;
            }

            if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
                const items = [];
                while (index < lines.length) {
                    const listMatch = lines[index].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
                    if (listMatch) {
                        items.push({
                            indent: listMatch[1].replace(/\t/g, "    ").length,
                            ordered: /^\d/.test(listMatch[2]),
                            text: listMatch[3].trim()
                        });
                        index += 1;
                        continue;
                    }
                    if (lines[index].trim() && /^\s+/.test(lines[index]) && items.length && !isBlockStart(lines, index)) {
                        items[items.length - 1].text += " " + lines[index].trim();
                        index += 1;
                        continue;
                    }
                    break;
                }
                html.push(renderList(items));
                continue;
            }

            const paragraph = [];
            while (index < lines.length && lines[index].trim()) {
                if (paragraph.length && isBlockStart(lines, index)) break;
                paragraph.push(lines[index].trim());
                index += 1;
            }
            if (paragraph.length) html.push("<p>" + renderInline(paragraph.join(" ")) + "</p>");
        }

        return html.join("\n");
    }

    /* ============================================================
       Output state helpers
       ============================================================ */

    function countWords(text) {
        const clean = String(text || "")
            .replace(/```[\s\S]*?```/g, " ")
            .replace(/[#>*_`|~\-]/g, " ");
        const matches = clean.trim().match(/\S+/g);
        return matches ? matches.length : 0;
    }

    function readingLabel(text) {
        const words = countWords(text);
        if (!words) return "No notes yet";
        const minutes = Math.max(1, Math.ceil(words / 220));
        return formatNumber(words) + " words · " + minutes + " min read";
    }

    function setStatus(kind, text) {
        outputDot.dataset.state = kind;
        outputStatus.textContent = text;
    }

    function setMeta(text) {
        outputMeta.textContent = text;
    }

    function enableExport(enabled) {
        copyBtn.disabled = !enabled;
        downloadBtn.disabled = !enabled;
    }

    function resetOutput() {
        state.markdown = "";
        emptyState.hidden = false;
        waitingState.hidden = true;
        noteContent.hidden = true;
        noteContent.innerHTML = "";
        errorState.hidden = true;
        errorDetail.hidden = true;
        enableExport(false);
        setStatus("idle", "Ready");
        setMeta("No notes yet");
        footLeft.textContent = "Markdown";
        footRight.textContent = currentModel();
        outputBody.setAttribute("aria-busy", "false");
    }

    function showError(error) {
        const described = describeError(error);
        emptyState.hidden = true;
        waitingState.hidden = true;
        noteContent.hidden = true;
        errorState.hidden = false;
        errorMessage.textContent = described.message;
        errorDetail.textContent = described.detail;
        errorDetail.hidden = !described.detail;
        setStatus("error", "Error");
        setMeta("No notes generated");
        footLeft.textContent = "Markdown";
        footRight.textContent = state.model || currentModel();
        copyBtn.disabled = true;
        downloadBtn.disabled = true;
        outputBody.setAttribute("aria-busy", "false");
        console.error(error);
    }

    function nearBottom() {
        return outputBody.scrollHeight - outputBody.scrollTop - outputBody.clientHeight < 90;
    }

    /* ============================================================
       Streaming generation
       ============================================================ */

    class ApiError extends Error {
        constructor(status, detail) {
            super(detail || "Request failed");
            this.name = "ApiError";
            this.status = Number(status) || 0;
            this.detail = detail || "";
        }
    }

    function describeError(error) {
        const status = Number(error && error.status) || 0;
        const raw = String((error && (error.detail || error.message)) || "").trim();
        const known = {
            400: "OpenRouter rejected the request. Check the model ID and try again.",
            401: "OpenRouter rejected this API key. Check it in settings.",
            402: "This OpenRouter key is out of credits. Add credits or switch to a cheaper model.",
            403: "This key does not have access to that model.",
            404: "That model ID was not found. Try another model.",
            408: "OpenRouter timed out. Give it another try.",
            429: "Rate limit reached. Wait a few seconds and try again.",
            502: "The model provider returned an error. Try again or switch models.",
            503: "This model is temporarily unavailable. Try another."
        };

        let message = known[status];
        if (!message) {
            if (/failed to fetch|networkerror|load failed|network request failed/i.test(raw)) {
                message = "Couldn't reach OpenRouter. Check your internet connection and try again.";
            } else if (status >= 500) {
                message = "OpenRouter had a server error. Try again in a moment.";
            } else {
                message = raw || "Something went wrong while generating notes. Try again.";
            }
        }

        let detail = raw;
        if (!detail || detail === message || /failed to fetch|networkerror|load failed|network request failed/i.test(detail)) {
            detail = "";
        }

        return { message: message, detail: detail };
    }

    function buildMessages(topic, subject, format) {
        const guide = FORMAT_GUIDES[format] || FORMAT_GUIDES.Summary;
        const isSource = looksLikeSource(topic);
        const source = topic.length > 40000
            ? topic.slice(0, 40000) + "\n\n[Source truncated to fit the model context.]"
            : topic;

        const system = [
            "You are an expert tutor and study-notes writer.",
            "Write accurate, well-organized study notes in clean GitHub-flavored Markdown.",
            "Start with one specific H1 title. Use H2 and H3 sections, short paragraphs, and bullet lists. Use tables only when they genuinely clarify a comparison. Bold key terms on first use.",
            guide,
            "Do not add a preamble, meta commentary about being an AI, a closing offer to help, or a list of sources. Do not wrap the entire answer in a code fence. Do not invent citations or facts.",
            isSource ? "The user has provided source material. Ground the notes in that material and do not pad them with unrelated facts." : "Use established facts that are appropriate for the requested subject and level."
        ].join(" ");

        const user = isSource
            ? "Create " + format.toLowerCase() + " study notes from the source material below. Subject: " + subject + ".\n\n<source>\n" + source + "\n</source>"
            : 'Create ' + format.toLowerCase() + ' study notes on "' + topic + '" for a ' + subject + ' student.';

        return [
            { role: "system", content: system },
            { role: "user", content: user }
        ];
    }

    async function readEventStream(body, onDelta) {
        const reader = body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handleLine = (rawLine) => {
            const line = rawLine.trim();
            if (!line || line.startsWith(":") || !line.startsWith("data:")) return;

            const data = line.slice(5).trim();
            if (!data || data === "[DONE]") return;

            let event;
            try { event = JSON.parse(data); } catch (error) { return; }

            if (event.error) {
                throw new ApiError(Number(event.error.code) || 0, event.error.message || "The model returned an error.");
            }

            if (!Array.isArray(event.choices) || !event.choices.length) return;
            const delta = event.choices[0].delta ? event.choices[0].delta.content : "";
            if (typeof delta === "string" && delta) onDelta(delta);
        };

        try {
            while (true) {
                const chunk = await reader.read();
                if (chunk.done) break;

                buffer += decoder.decode(chunk.value, { stream: true });
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() || "";
                for (const line of lines) handleLine(line);
            }

            buffer += decoder.decode();
            if (buffer.trim()) handleLine(buffer);
        } finally {
            try { reader.releaseLock(); } catch (error) { /* ignore */ }
        }
    }

    function setGeneratingUI(isGenerating) {
        state.generating = isGenerating;
        generateBtn.classList.toggle("is-stop", isGenerating);
        generateLabel.textContent = isGenerating ? "Stop generating" : "Generate notes";
        generateBtn.setAttribute("aria-label", isGenerating ? "Stop generating" : "Generate notes");
        shortcutHint.hidden = isGenerating;
        outputBody.setAttribute("aria-busy", String(isGenerating));
    }

    function startGenerationUI(model) {
        emptyState.hidden = true;
        errorState.hidden = true;
        errorDetail.hidden = true;
        noteContent.hidden = true;
        noteContent.innerHTML = "";
        waitingState.hidden = false;
        enableExport(false);
        setStatus("busy", "Writing");
        setMeta("Waiting for the first token…");
        footLeft.textContent = "Streaming";
        footRight.textContent = model;
        outputBody.scrollTop = 0;
        setGeneratingUI(true);
        if (window.matchMedia("(max-width: 1000px)").matches) {
            window.setTimeout(() => {
                outputPanel.scrollIntoView({ behavior: "smooth", block: "start" });
            }, 60);
        }
    }

    function paintStreaming() {
        if (!state.markdown) return;
        const shouldStick = nearBottom();
        noteContent.innerHTML = renderMarkdown(state.markdown) + '<span class="stream-caret" aria-hidden="true"></span>';
        noteContent.hidden = false;
        waitingState.hidden = true;
        errorState.hidden = true;
        emptyState.hidden = true;
        setMeta(formatNumber(countWords(state.markdown)) + " words");
        if (shouldStick) outputBody.scrollTop = outputBody.scrollHeight;
    }

    function paintFinal() {
        if (state.paintTimer) {
            window.clearTimeout(state.paintTimer);
            state.paintTimer = null;
        }
        const shouldStick = nearBottom();
        noteContent.innerHTML = renderMarkdown(state.markdown);
        noteContent.hidden = false;
        waitingState.hidden = true;
        errorState.hidden = true;
        emptyState.hidden = true;
        setMeta(readingLabel(state.markdown));
        if (shouldStick) outputBody.scrollTop = outputBody.scrollHeight;
    }

    function schedulePaint() {
        if (state.paintTimer) return;
        state.paintTimer = window.setTimeout(() => {
            state.paintTimer = null;
            paintStreaming();
        }, 55);
    }

    function finishGeneration() {
        const wasFollowing = nearBottom();
        paintFinal();
        enableExport(true);
        const seconds = (performance.now() - state.startedAt) / 1000;
        const timeLabel = seconds < 10 ? seconds.toFixed(1) + "s" : Math.round(seconds) + "s";
        setStatus("done", "Done in " + timeLabel);
        setMeta(readingLabel(state.markdown));
        footLeft.textContent = "Markdown";
        footRight.textContent = state.model;
        if (wasFollowing) outputBody.scrollTop = 0;
    }

    function stopGeneration() {
        if (state.controller) state.controller.abort();
    }

    function stopGenerationUI() {
        if (state.markdown.trim()) {
            paintFinal();
            enableExport(true);
            setStatus("idle", "Stopped");
            setMeta(readingLabel(state.markdown));
            footLeft.textContent = "Markdown";
            footRight.textContent = state.model;
        } else {
            resetOutput();
        }
        toast("Generation stopped.");
    }

    async function generateNotes() {
        if (state.generating) {
            stopGeneration();
            return;
        }

        const topic = topicInput.value.trim();
        if (!topic) {
            topicInput.focus();
            toast("Add a topic or paste some source text first.");
            return;
        }

        const key = activeKey();
        if (!key) {
            toast("Add your OpenRouter key to start.");
            openSettings();
            return;
        }

        const formatInput = document.querySelector('input[name="noteFormat"]:checked');
        const format = formatInput ? formatInput.value : "Summary";
        const subject = subjectInput.value || "general studies";
        const model = modelInput.value.trim() || DEFAULT_MODEL;
        modelInput.value = model;
        storageSet(STORAGE.model, model);

        const controller = new AbortController();
        state.controller = controller;
        state.markdown = "";
        state.topic = topic;
        state.model = model;
        state.startedAt = performance.now();

        startGenerationUI(model);

        const messages = buildMessages(topic, subject, format);
        const maxTokens = format === "Detailed" ? 3200 : format === "Exam" ? 2800 : 2400;

        try {
            const response = await fetch(API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": "Bearer " + key,
                    "X-Title": "NoteNest"
                },
                body: JSON.stringify({
                    model: model,
                    messages: messages,
                    stream: true,
                    max_tokens: maxTokens
                }),
                signal: controller.signal
            });

            if (!response.ok) {
                let detail = "";
                try {
                    const payload = await response.json();
                    detail = (payload && payload.error && payload.error.message) || (payload && payload.message) || "";
                } catch (error) { /* response was not JSON */ }
                throw new ApiError(response.status, detail);
            }

            const contentType = response.headers.get("content-type") || "";
            if (response.body && contentType.includes("text/event-stream")) {
                await readEventStream(response.body, (delta) => {
                    state.markdown += delta;
                    schedulePaint();
                });
            } else {
                const payload = await response.json();
                const content = payload && payload.choices && payload.choices[0] &&
                    payload.choices[0].message && payload.choices[0].message.content;
                if (typeof content !== "string" || !content.trim()) {
                    throw new ApiError(0, (payload && payload.error && payload.error.message) || "The model returned an empty response.");
                }
                state.markdown = content;
            }

            if (!state.markdown.trim()) {
                throw new ApiError(0, "The model returned an empty response. Try a different model.");
            }

            finishGeneration();
        } catch (error) {
            if (error && error.name === "AbortError") {
                stopGenerationUI();
            } else if (state.markdown.trim()) {
                paintFinal();
                enableExport(true);
                setStatus("error", "Interrupted");
                setMeta(readingLabel(state.markdown));
                footLeft.textContent = "Markdown";
                footRight.textContent = model;
                toast(describeError(error).message);
                console.error(error);
            } else {
                showError(error);
            }
        } finally {
            if (state.paintTimer) {
                window.clearTimeout(state.paintTimer);
                state.paintTimer = null;
            }
            state.controller = null;
            setGeneratingUI(false);
            waitingState.hidden = true;
            outputBody.setAttribute("aria-busy", "false");
        }
    }

    /* ============================================================
       Copy, download, clear
       ============================================================ */

    async function copyNotes() {
        if (!state.markdown) return;

        try {
            await navigator.clipboard.writeText(state.markdown);
            toast("Notes copied.");
        } catch (error) {
            const helper = document.createElement("textarea");
            helper.value = state.markdown;
            helper.setAttribute("readonly", "");
            helper.style.position = "fixed";
            helper.style.opacity = "0";
            document.body.appendChild(helper);
            helper.select();
            let copied = false;
            try { copied = document.execCommand("copy"); } catch (copyError) { copied = false; }
            helper.remove();
            toast(copied ? "Notes copied." : "Couldn't copy automatically. Select the text manually.");
        }
    }

    function slugify(value) {
        return String(value || "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 48) || "notes";
    }

    function downloadMarkdown() {
        if (!state.markdown) return;
        const fileName = slugify(state.topic) + "-" + new Date().toISOString().slice(0, 10) + ".md";
        const blob = new Blob([state.markdown + "\n"], { type: "text/markdown;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast("Markdown file downloaded.");
    }

    function clearWorkspace() {
        if (state.generating) stopGeneration();
        topicInput.value = "";
        updateCharHint();
        resetOutput();
        topicInput.focus();
        toast("Workspace cleared.");
    }

    /* ============================================================
       Events
       ============================================================ */

    noteForm.addEventListener("submit", (event) => {
        event.preventDefault();
        generateNotes();
    });

    copyBtn.addEventListener("click", copyNotes);
    downloadBtn.addEventListener("click", downloadMarkdown);
    retryBtn.addEventListener("click", generateNotes);
    clearBtn.addEventListener("click", clearWorkspace);

    document.addEventListener("keydown", (event) => {
        if (!(event.metaKey || event.ctrlKey) || event.key !== "Enter") return;
        if (settingsDialog.open || state.page !== "workspace") return;
        event.preventDefault();
        if (state.generating) stopGeneration();
        else generateNotes();
    });

    /* ============================================================
       Init
       ============================================================ */

    applyTheme(document.documentElement.getAttribute("data-theme") || "light", false);
    updateKeyStatus();
    updateKeyStateMessage();
    yearEl.textContent = String(new Date().getFullYear());
    modelInput.value = currentModel();
    settingsModel.value = currentModel();
    footRight.textContent = currentModel();
    updateCharHint();
    resetOutput();

    const initialPage = window.location.hash.replace(/^#/, "");
    setPage(PAGES.includes(initialPage) ? initialPage : "home", false);
})();
