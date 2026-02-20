const editor = document.querySelector("#editor");
const copyButton = document.querySelector("#copy");
const saveButton = document.querySelector("#save");
const saveAsButton = document.querySelector("#save-as");
const openButton = document.querySelector("#open");
const openFileInput = document.querySelector("#open-file");
const wordCount = document.querySelector("#word-count");
const charCount = document.querySelector("#char-count");
const toolbar = document.querySelector(".toolbar");
let lastFilename = "";
let isDirty = false;
let autosaveInFlight = false;
let idleTimer = null;
let lastRange = null;
const AUTOSAVE_IDLE_MS = 2000;
const AUTOSAVE_INTERVAL_MS = 12000;
const DEFAULT_AUTOSAVE_NAME = "autosave.md";

const escapeHtml = (text) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const getSelectionRange = () => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return null;
  }
  return selection.getRangeAt(0);
};

const restoreSelection = () => {
  if (!lastRange) {
    return;
  }
  const selection = window.getSelection();
  if (!selection) {
    return;
  }
  selection.removeAllRanges();
  selection.addRange(lastRange);
};

const insertHtmlAtSelection = (html) => {
  const range = getSelectionRange();
  if (!range) {
    return;
  }
  range.deleteContents();
  const fragment = range.createContextualFragment(html);
  range.insertNode(fragment);
  range.collapse(false);
  editor.focus();
};

const wrapSelectionWithTag = (tag, placeholder) => {
  const range = getSelectionRange();
  if (!range) {
    return;
  }
  const selected = range.toString();
  const content = selected || placeholder;
  insertHtmlAtSelection(`<${tag}>${escapeHtml(content)}</${tag}>`);
};

const actions = {
  h1: () => document.execCommand("formatBlock", false, "h1"),
  h2: () => document.execCommand("formatBlock", false, "h2"),
  h3: () => document.execCommand("formatBlock", false, "h3"),
  bold: () => document.execCommand("bold"),
  italic: () => document.execCommand("italic"),
  code: () => wrapSelectionWithTag("code", "code"),
  codeblock: () =>
    insertHtmlAtSelection(`<pre><code>${escapeHtml("code block")}</code></pre>`),
  quote: () => document.execCommand("formatBlock", false, "blockquote"),
  ul: () => document.execCommand("insertUnorderedList"),
  ol: () => document.execCommand("insertOrderedList"),
  link: () => {
    const url = window.prompt("Link URL", "https://");
    if (!url) {
      return;
    }
    document.execCommand("createLink", false, url);
  },
  image: () => {
    const url = window.prompt("Image URL", "https://");
    if (!url) {
      return;
    }
    insertHtmlAtSelection(`<img src="${escapeHtml(url)}" alt="image" />`);
  },
  hr: () => document.execCommand("insertHorizontalRule")
};

const isProbablyMarkdown = (text) => {
  if (!text) {
    return false;
  }
  const markdownSignals = [
    /^#{1,6}\s/m,
    /^\s*([-*+]|\d+\.)\s+/m,
    /```[\s\S]*```/,
    /`[^`]+`/,
    /\*\*[^*]+\*\*/,
    /_[^_]+_/,
    /\[[^\]]+\]\([^)]+\)/,
    /^>\s+/m,
    /^---$/m
  ];
  return markdownSignals.some((pattern) => pattern.test(text));
};

const parseInlineMarkdown = (text) => {
  let output = escapeHtml(text);
  output = output.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, "<img src=\"$2\" alt=\"$1\" />");
  output = output.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "<a href=\"$2\">$1</a>");
  output = output.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  output = output.replace(/_([^_]+)_/g, "<em>$1</em>");
  output = output.replace(/`([^`]+)`/g, "<code>$1</code>");
  return output;
};

const markdownToHtml = (markdown) => {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let inCodeBlock = false;
  let codeLines = [];
  let listMode = null;
  let listItems = [];

  const flushList = () => {
    if (!listMode) {
      return;
    }
    const tag = listMode === "ol" ? "ol" : "ul";
    const itemsHtml = listItems.map((item) => `<li>${parseInlineMarkdown(item)}</li>`).join("");
    blocks.push(`<${tag}>${itemsHtml}</${tag}>`);
    listMode = null;
    listItems = [];
  };

  const flushCode = () => {
    if (!inCodeBlock) {
      return;
    }
    blocks.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
    inCodeBlock = false;
    codeLines = [];
  };

  lines.forEach((line) => {
    if (line.trim().startsWith("```")) {
      if (inCodeBlock) {
        flushCode();
      } else {
        flushList();
        inCodeBlock = true;
      }
      return;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      return;
    }

    if (/^\s*$/.test(line)) {
      flushList();
      blocks.push("<p></p>");
      return;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flushList();
      const level = headingMatch[1].length;
      blocks.push(`<h${level}>${parseInlineMarkdown(headingMatch[2])}</h${level}>`);
      return;
    }

    if (/^---\s*$/.test(line)) {
      flushList();
      blocks.push("<hr />");
      return;
    }

    const quoteMatch = line.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushList();
      blocks.push(`<blockquote>${parseInlineMarkdown(quoteMatch[1])}</blockquote>`);
      return;
    }

    const ulMatch = line.match(/^\s*[-*+]\s+(.*)$/);
    if (ulMatch) {
      if (listMode && listMode !== "ul") {
        flushList();
      }
      listMode = "ul";
      listItems.push(ulMatch[1]);
      return;
    }

    const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
    if (olMatch) {
      if (listMode && listMode !== "ol") {
        flushList();
      }
      listMode = "ol";
      listItems.push(olMatch[1]);
      return;
    }

    flushList();
    blocks.push(`<p>${parseInlineMarkdown(line)}</p>`);
  });

  flushList();
  flushCode();

  return blocks.join("");
};

const serializeInline = (node) => {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.nodeValue || "";
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return "";
  }
  const tag = node.tagName.toLowerCase();
  const content = Array.from(node.childNodes).map(serializeInline).join("");
  if (tag === "strong" || tag === "b") {
    return `**${content}**`;
  }
  if (tag === "em" || tag === "i") {
    return `_${content}_`;
  }
  if (tag === "code") {
    return `\`${content}\``;
  }
  if (tag === "a") {
    const href = node.getAttribute("href") || "";
    return `[${content}](${href})`;
  }
  if (tag === "img") {
    const alt = node.getAttribute("alt") || "";
    const src = node.getAttribute("src") || "";
    return `![${alt}](${src})`;
  }
  if (tag === "br") {
    return "\n";
  }
  return content;
};

const serializeBlock = (node) => {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.nodeValue || "";
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return "";
  }
  const tag = node.tagName.toLowerCase();
  const blockTags = new Set([
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "p",
    "blockquote",
    "pre",
    "ul",
    "ol",
    "hr",
    "div"
  ]);
  if (tag === "h1") {
    return `# ${serializeInline(node)}\n\n`;
  }
  if (tag === "h2") {
    return `## ${serializeInline(node)}\n\n`;
  }
  if (tag === "h3") {
    return `### ${serializeInline(node)}\n\n`;
  }
  if (tag === "h4") {
    return `#### ${serializeInline(node)}\n\n`;
  }
  if (tag === "h5") {
    return `##### ${serializeInline(node)}\n\n`;
  }
  if (tag === "h6") {
    return `###### ${serializeInline(node)}\n\n`;
  }
  if (tag === "p") {
    return `${serializeInline(node)}\n\n`;
  }
  if (tag === "blockquote") {
    const text = serializeInline(node).trimEnd();
    const lines = text.split("\n").map((line) => `> ${line}`);
    return `${lines.join("\n")}\n\n`;
  }
  if (tag === "pre") {
    return `\n\`\`\`\n${node.textContent || ""}\n\`\`\`\n\n`;
  }
  if (tag === "ul") {
    const items = Array.from(node.querySelectorAll(":scope > li")).map(
      (li) => `- ${serializeInline(li)}`
    );
    return `${items.join("\n")}\n\n`;
  }
  if (tag === "ol") {
    let index = 1;
    const items = Array.from(node.querySelectorAll(":scope > li")).map(
      (li) => `${index++}. ${serializeInline(li)}`
    );
    return `${items.join("\n")}\n\n`;
  }
  if (tag === "hr") {
    return `\n---\n\n`;
  }
  if (tag === "div") {
    const hasBlockChild = Array.from(node.childNodes).some(
      (child) =>
        child.nodeType === Node.ELEMENT_NODE &&
        blockTags.has(child.tagName.toLowerCase())
    );
    if (hasBlockChild) {
      return Array.from(node.childNodes).map(serializeBlock).join("");
    }
    return `${serializeInline(node)}\n\n`;
  }
  return serializeInline(node);
};

const getMarkdown = () => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(editor.innerHTML, "text/html");
  const content = Array.from(doc.body.childNodes).map(serializeBlock).join("");
  return content.replace(/\n{3,}/g, "\n\n").trim() + "\n";
};

const setEditorContent = (text) => {
  if (isProbablyMarkdown(text)) {
    editor.innerHTML = markdownToHtml(text);
  } else {
    editor.textContent = text;
  }
  updateCounts();
};

const updateCounts = () => {
  const text = editor.innerText || "";
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  wordCount.textContent = words.toString();
  charCount.textContent = text.length.toString();
};

toolbar.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }
  const action = button.dataset.action;
  if (actions[action]) {
    if (document.activeElement !== editor) {
      editor.focus();
      restoreSelection();
    }
    actions[action]();
    updateCounts();
  }
});

toolbar.addEventListener("mousedown", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }
  event.preventDefault();
});

const updateActiveStates = () => {
  const isBold = document.queryCommandState("bold");
  const isItalic = document.queryCommandState("italic");
  const inList = document.queryCommandState("insertUnorderedList");
  const inOrdered = document.queryCommandState("insertOrderedList");
  const block = String(document.queryCommandValue("formatBlock") || "").toLowerCase();

  document
    .querySelector('[data-action="bold"]')
    ?.classList.toggle("is-active", isBold);
  document
    .querySelector('[data-action="italic"]')
    ?.classList.toggle("is-active", isItalic);
  document
    .querySelector('[data-action="ul"]')
    ?.classList.toggle("is-active", inList);
  document
    .querySelector('[data-action="ol"]')
    ?.classList.toggle("is-active", inOrdered);
  document
    .querySelector('[data-action="h1"]')
    ?.classList.toggle("is-active", block === "h1");
  document
    .querySelector('[data-action="h2"]')
    ?.classList.toggle("is-active", block === "h2");
  document
    .querySelector('[data-action="h3"]')
    ?.classList.toggle("is-active", block === "h3");
};

copyButton.addEventListener("click", async () => {
  const markdown = getMarkdown();
  try {
    await navigator.clipboard.writeText(markdown);
    copyButton.textContent = "Copied!";
  } catch (err) {
    const temp = document.createElement("textarea");
    temp.value = markdown;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand("copy");
    document.body.removeChild(temp);
    copyButton.textContent = "Copied!";
  }
  setTimeout(() => {
    copyButton.textContent = "Copy Markdown";
  }, 1400);
});

const saveMarkdownToFilename = async (filename, options = {}) => {
  const { silent = false, updateLast = true } = options;
  const markdown = getMarkdown();
  try {
    const response = await fetch("/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename, content: markdown })
    });
    const result = await response.json();
    if (result.ok) {
      if (updateLast) {
        lastFilename = result.file;
      }
      isDirty = false;
    }
    if (!silent) {
      saveButton.textContent = result.ok ? "Saved!" : "Save failed";
      setTimeout(() => {
        saveButton.textContent = "Save";
      }, 1600);
    }
    return result.ok;
  } catch (err) {
    if (!silent) {
      saveButton.textContent = "Save failed";
      setTimeout(() => {
        saveButton.textContent = "Save";
      }, 1600);
    }
    return false;
  }
};

const saveMarkdown = async (forcePrompt) => {
  let filename = lastFilename;
  if (forcePrompt || !filename) {
    filename = window.prompt("Save as (output/)", lastFilename || "notes.md");
    if (filename === null) {
      return;
    }
  }
  await saveMarkdownToFilename(filename);
};

saveButton.addEventListener("click", () => {
  saveMarkdown(false);
});

saveAsButton.addEventListener("click", () => {
  saveMarkdown(true);
});

openButton.addEventListener("click", () => {
  openFileInput.value = "";
  openFileInput.click();
});

openFileInput.addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const text = typeof reader.result === "string" ? reader.result : "";
    setEditorContent(text);
    lastFilename = file.name || "";
  };
  reader.readAsText(file);
});

editor.addEventListener("paste", (event) => {
  const clipboardText = event.clipboardData?.getData("text/plain");
  if (!clipboardText || !isProbablyMarkdown(clipboardText)) {
    return;
  }
  event.preventDefault();
  const html = markdownToHtml(clipboardText);
  document.execCommand("insertHTML", false, html);
  updateCounts();
});

document.addEventListener("selectionchange", () => {
  if (document.activeElement !== editor && !editor.contains(document.activeElement)) {
    return;
  }
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    lastRange = selection.getRangeAt(0).cloneRange();
  }
  updateActiveStates();
});

const tryAutosave = async () => {
  if (!isDirty || autosaveInFlight) {
    return;
  }
  autosaveInFlight = true;
  const filename = lastFilename || DEFAULT_AUTOSAVE_NAME;
  const updateLast = Boolean(lastFilename);
  await saveMarkdownToFilename(filename, { silent: true, updateLast });
  autosaveInFlight = false;
};

editor.addEventListener("input", () => {
  isDirty = true;
  updateCounts();
  if (idleTimer) {
    clearTimeout(idleTimer);
  }
  idleTimer = setTimeout(tryAutosave, AUTOSAVE_IDLE_MS);
});
updateCounts();

setInterval(tryAutosave, AUTOSAVE_INTERVAL_MS);
