import * as pdfjsLib from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

/* ----------------------------------------------------------------
   SETTINGS (safe to leave as they are)
---------------------------------------------------------------- */

// Text pieces whose vertical positions differ by less than this
// (in PDF units) are treated as being on the same line.
const MIN_SAME_LINE_TOLERANCE = 2;

// If the gap between two lines is bigger than (line height x this number),
// we insert a blank line, which marks a new paragraph or section.
const PARAGRAPH_GAP_FACTOR = 2;

// Used when a text piece does not report its own height.
const DEFAULT_FONT_SIZE = 10;

/* ----------------------------------------------------------------
   STEP A: clean up raw pdf.js items into simple objects
---------------------------------------------------------------- */

function toPositionedItems(items) {
  const result = [];

  for (const item of items) {
    // Skip anything that is not real text
    if (typeof item.str !== "string") continue;
    if (item.str.trim() === "") continue;

    const transform = item.transform || [];

    result.push({
      text: item.str,
      x: transform[4] ?? 0, // horizontal position
      y: transform[5] ?? 0, // vertical position (bigger = higher on page)
      width: item.width || 0,
      height: Math.abs(item.height || transform[3] || DEFAULT_FONT_SIZE),
    });
  }

  return result;
}

/* ----------------------------------------------------------------
   STEP B: group text pieces into lines (same vertical position)
---------------------------------------------------------------- */

function groupIntoLines(items) {
  // Top of page first, then left to right
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];

  for (const item of sorted) {
    const lastLine = lines[lines.length - 1];
    const tolerance = Math.max(MIN_SAME_LINE_TOLERANCE, item.height * 0.5);

    if (lastLine && Math.abs(lastLine.y - item.y) <= tolerance) {
      lastLine.items.push(item);
      lastLine.height = Math.max(lastLine.height, item.height);
    } else {
      lines.push({ y: item.y, height: item.height, items: [item] });
    }
  }

  return lines;
}

/* ----------------------------------------------------------------
   STEP C: turn one line of pieces into a single clean string
---------------------------------------------------------------- */

function buildLineText(line) {
  const pieces = [...line.items].sort((a, b) => a.x - b.x);

  let text = "";
  let previous = null;

  for (const piece of pieces) {
    if (previous) {
      const previousEnd = previous.x + previous.width;
      const gap = piece.x - previousEnd;
      const spaceWidth = piece.height * 0.15;

      const alreadySpaced = /\s$/.test(text) || /^\s/.test(piece.text);

      // Add a space only if there is a visible gap between the pieces.
      // This stops words like "Apply" from being split into "Ap ply".
      if (gap > spaceWidth && !alreadySpaced) {
        text += " ";
      }
    }

    text += piece.text;
    previous = piece;
  }

  return text
    .replace(/\u00a0/g, " ") // non-breaking spaces
    .replace(/\s+/g, " ")
    .trim();
}

/* ----------------------------------------------------------------
   STEP D: convert one page into text with line breaks
---------------------------------------------------------------- */

async function extractPageText(page) {
  const content = await page.getTextContent();
  const items = toPositionedItems(content.items);

  if (items.length === 0) return ""; // empty page

  const lines = groupIntoLines(items);
  const outputLines = [];
  let previousLine = null;

  for (const line of lines) {
    const lineText = buildLineText(line);
    if (!lineText) continue;

    if (previousLine) {
      const verticalGap = previousLine.y - line.y;
      const lineHeight = Math.max(previousLine.height, line.height);

      // Big vertical gap = new paragraph, so add a blank line
      if (verticalGap > lineHeight * PARAGRAPH_GAP_FACTOR) {
        outputLines.push("");
      }
    }

    outputLines.push(lineText);
    previousLine = line;
  }

  return outputLines.join("\n");
}

/* ----------------------------------------------------------------
   FRIENDLY ERROR MESSAGES
---------------------------------------------------------------- */

function getFriendlyErrorMessage(error) {
  switch (error?.name) {
    case "PasswordException":
      return "This PDF is password-protected. Please remove the password and try again.";
    case "InvalidPDFException":
      return "This file does not look like a valid PDF. Please try another file.";
    case "MissingPDFException":
      return "The PDF could not be found or opened. Please try again.";
    default:
      return "Unable to read this PDF. The file may be damaged or unsupported.";
  }
}

/* ----------------------------------------------------------------
   MAIN FUNCTION (same name and usage as before)
---------------------------------------------------------------- */

export async function extractPdfText(file) {
  let pdf;

  // 1. Open the PDF
  try {
    const arrayBuffer = await file.arrayBuffer();
    pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  } catch (error) {
    console.error("PDF open error:", error);
    throw new Error(getFriendlyErrorMessage(error), { cause: error });
  }

  const pageTexts = [];
  let failedPages = 0;

  try {
    // 2. Read every page, one at a time
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      try {
        const page = await pdf.getPage(pageNum);
        const pageText = await extractPageText(page);
        page.cleanup();

        // Empty pages are simply skipped
        if (pageText.trim()) {
          pageTexts.push(pageText);
        }
      } catch (pageError) {
        // One bad page should not break the whole document
        failedPages++;
        console.warn(`Could not read page ${pageNum}:`, pageError);
      }
    }
  } finally {
  // 3. Free memory
  if (pdf && typeof pdf.cleanup === "function") {
    pdf.cleanup();
  }
}

  // If every page failed, tell the user. If only some failed, keep going.
  if (pdf.numPages > 0 && failedPages === pdf.numPages) {
    throw new Error("Unable to read any pages from this PDF.");
  }

  // 4. Join pages with a blank line between them.
  // An empty string is fine: App.jsx will show the "scanned PDF" card.
  return pageTexts.join("\n\n").trim();
}