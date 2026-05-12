"use client";

import { useMemo } from "react";
import DOMPurify from 'dompurify';

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInline(value) {
  let text = escapeHtml(value);
  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  return text;
}

function flushParagraph(lines, html) {
  if (!lines.length) return;
  html.push(`<p>${renderInline(lines.join(" "))}</p>`);
  lines.length = 0;
}

function flushList(items, html, ordered = false) {
  if (!items.length) return;
  const tag = ordered ? "ol" : "ul";
  html.push(`<${tag}>${items.map((item) => `<li>${renderInline(item)}</li>`).join("")}</${tag}>`);
  items.length = 0;
}

function markdownToHtml(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const html = [];
  const paragraph = [];
  const bullets = [];
  const ordered = [];
  let codeFence = null;
  let codeBuffer = [];

  const closeCodeFence = () => {
    if (!codeFence) return;
    html.push(`<pre><code>${escapeHtml(codeBuffer.join("\n"))}</code></pre>`);
    codeFence = null;
    codeBuffer = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      flushParagraph(paragraph, html);
      flushList(bullets, html, false);
      flushList(ordered, html, true);

      if (codeFence) {
        closeCodeFence();
      } else {
        codeFence = line.trim().slice(3).trim() || "plain";
      }
      continue;
    }

    if (codeFence) {
      codeBuffer.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph(paragraph, html);
      flushList(bullets, html, false);
      flushList(ordered, html, true);
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph(paragraph, html);
      flushList(bullets, html, false);
      flushList(ordered, html, true);
      const level = Math.min(4, headingMatch[1].length);
      html.push(`<h${level}>${renderInline(headingMatch[2])}</h${level}>`);
      continue;
    }

    if (/^>\s+/.test(trimmed)) {
      flushParagraph(paragraph, html);
      flushList(bullets, html, false);
      flushList(ordered, html, true);
      html.push(`<blockquote>${renderInline(trimmed.replace(/^>\s+/, ""))}</blockquote>`);
      continue;
    }

    if (/^- /.test(trimmed)) {
      flushParagraph(paragraph, html);
      flushList(ordered, html, true);
      bullets.push(trimmed.replace(/^- /, ""));
      continue;
    }

    if (/^\d+\. /.test(trimmed)) {
      flushParagraph(paragraph, html);
      flushList(bullets, html, false);
      ordered.push(trimmed.replace(/^\d+\. /, ""));
      continue;
    }

    paragraph.push(trimmed);
  }

  closeCodeFence();
  flushParagraph(paragraph, html);
  flushList(bullets, html, false);
  flushList(ordered, html, true);

  return html.join("");
}

export default function MarkdownRenderer({ content, className = "" }) {
  const html = useMemo(() => typeof window !== 'undefined' ? DOMPurify.sanitize(markdownToHtml(content)) : markdownToHtml(content), [content]);

  return (
    <div
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
