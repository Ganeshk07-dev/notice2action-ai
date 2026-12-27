/* ================================================================
   NOTICE2ACTION AI — DOCUMENT PARSER
   Supports: placement notices, circulars, scholarships, exams,
   government notices, internship ads, and general documents.
================================================================ */

/* ----------------------------------------------------------------
   DOCUMENT TYPE DETECTION
---------------------------------------------------------------- */

const DOC_TYPES = [
  {
    type: "placement",
    label: "Placement Notice",
    icon: "🏢",
    signals: [
      /\bDrive\s+\d+\s*:/i,
      /\bcampus\s+(placement|recruitment|drive)\b/i,
      /\bplacement\s+(drive|notice|notification)\b/i,
      /\b(CTC|LPA|lakh\s*per\s*annum)\b/i,
      /\bjob\s+(role|profile|position)\b/i,
      /\bselection\s+process\b/i,
      /\brecruitment\s+drive\b/i,
    ],
  },
  {
    type: "exam",
    label: "Exam Notification",
    icon: "📝",
    signals: [
      /\b(exam(ination)?|test)\s+(schedule|date|notification|notice)\b/i,
      /\bhall\s+ticket\b/i,
      /\bsyllabus\b/i,
      /\broll\s+number\b/i,
      /\bseat\s+number\b/i,
      /\bmark\s*sheet\b/i,
      /\bwritten\s+exam(ination)?\b/i,
    ],
  },
  {
    type: "scholarship",
    label: "Scholarship Notice",
    icon: "🎓",
    signals: [
      /\bscholarship\b/i,
      /\bfinancial\s+(aid|assistance|support)\b/i,
      /\bstipend\b/i,
      /\baward(ing)?\s+(of\s+)?scholarship\b/i,
      /\bfellowship\b/i,
      /\bmerit\s+(cum\s+means|scholarship)\b/i,
    ],
  },
  {
    type: "internship",
    label: "Internship Opportunity",
    icon: "💼",
    signals: [
      /\binternship\b/i,
      /\bsummer\s+(training|project|internship)\b/i,
      /\bindustrial\s+training\b/i,
      /\bintern(s)?\b/i,
      /\btrainee(ship)?\b/i,
    ],
  },
  {
    type: "government",
    label: "Government Notice",
    icon: "🏛️",
    signals: [
      /\bgovernment\s+of\b/i,
      /\bgazette\b/i,
      /\bnotification\s+no\.?\s*\d+/i,
      /\bministry\s+of\b/i,
      /\bdepartment\s+of\b/i,
      /\bofficial\s+gazette\b/i,
    ],
  },
  {
    type: "circular",
    label: "Circular / Announcement",
    icon: "📢",
    signals: [
      /\b(circular|notice)\s*(no\.?|number)?\s*[\d/-]+/i,
      /\ball\s+(students|faculty|staff|concerned)\b/i,
      /\bit\s+is\s+hereby\s+(informed|notified|announced)\b/i,
      /\bplease\s+note\s+that\b/i,
      /\bkindly\s+(note|inform|attend)\b/i,
    ],
  },
];

export function detectDocumentType(text) {
  const scores = DOC_TYPES.map((docType) => ({
    ...docType,
    score: docType.signals.filter((sig) => sig.test(text)).length,
  }));

  const best = scores.reduce(
    (top, current) => (current.score > top.score ? current : top),
    { score: 0 }
  );

  if (best.score === 0) {
    return { type: "general", label: "General Document", icon: "📄" };
  }

  return { type: best.type, label: best.label, icon: best.icon };
}

/* ----------------------------------------------------------------
   DATE / DEADLINE EXTRACTION
---------------------------------------------------------------- */

const DATE_PATTERNS = [
  // "15 November 2024", "15 Nov 2024"
  {
    regex:
      /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[,.]?\s+(\d{4})\b/gi,
    format: (m) => `${m[1]} ${m[2]} ${m[3]}`,
  },
  // "November 15, 2024" or "Nov 15 2024"
  {
    regex:
      /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[,.]?\s+(\d{1,2})[,.]?\s+(\d{4})\b/gi,
    format: (m) => `${m[1]} ${m[2]}, ${m[3]}`,
  },
  // DD/MM/YYYY or DD-MM-YYYY
  {
   regex: /\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/g,
    format: (m) => `${m[1]}/${m[2]}/${m[3]}`,
  },
  // YYYY-MM-DD
  {
    regex: /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/g,
    format: (m) => `${m[1]}-${m[2]}-${m[3]}`,
  },
];

const DEADLINE_CONTEXT_WORDS = [
  "last date",
  "apply by",
  "submit by",
  "deadline",
  "due date",
  "closing date",
  "last day",
  "register by",
  "application deadline",
  "before",
  "not later than",
  "on or before",
];

function extractDatesFromText(text) {
  const dates = [];
  const seen = new Set();
  const lines = text.split(/\n/);

  for (const pattern of DATE_PATTERNS) {
    pattern.regex.lastIndex = 0;
    let match;
    const regex = new RegExp(pattern.regex.source, pattern.regex.flags);

    while ((match = regex.exec(text)) !== null) {
      const dateStr = pattern.format(match);
      if (seen.has(dateStr)) continue;
      seen.add(dateStr);

      // Find the line containing this date for context
      const matchIdx = match.index;
      let accum = 0;
      let contextLine = "";
      for (const line of lines) {
        accum += line.length + 1;
        if (accum >= matchIdx) {
          contextLine = line.trim();
          break;
        }
      }

      // Determine if this is a deadline-type date
      const lowerContext = contextLine.toLowerCase();
      const isDeadline = DEADLINE_CONTEXT_WORDS.some((word) =>
        lowerContext.includes(word)
      );

      dates.push({
        dateStr,
        context: contextLine.slice(0, 120),
        isDeadline,
      });
    }
  }

  return dates;
}

/* ----------------------------------------------------------------
   DOCUMENT PATTERNS (shared between general + placement parsers)
---------------------------------------------------------------- */

export const DOCUMENT_PATTERNS = [
  { label: "Updated Resume", pattern: /\b(updated\s+resume|resume|curriculum\s+vitae|cv)\b/i },
  { label: "College ID Card", pattern: /\b(college\s+id(?:entity)?\s*card|student\s+id(?:entity)?\s*card|college\s+id|student\s+id)\b/i },
  { label: "Academic Marksheets", pattern: /\b(academic\s+marksheets?|all\s+semester\s+marksheets?|semester\s+marksheets?|marksheets?|mark\s+sheets?|transcripts?|academic\s+records)\b/i },
  { label: "Government ID Proof", pattern: /\b(government\s+id(?:entity)?(?:\s+proof)?|id\s+proof|identity\s+proof|aadhaar(?:\s+card)?|passport)\b/i },
  { label: "Passport-Size Photograph", pattern: /\b(passport[- ]size\s+(?:photograph|photo)|recent\s+photograph|photographs?|photos?)\b/i },
  { label: "Certificates", pattern: /\b(certificates?|certification\s+documents?)\b/i },
  { label: "Internship Certificates", pattern: /\b(internship\s+certificates?)\b/i },
  { label: "Experience Letters", pattern: /\b(experience\s+letters?|work\s+experience\s+certificates?)\b/i },
  { label: "Offer Letter", pattern: /\b(offer\s+letter)\b/i },
  { label: "Category Certificate", pattern: /\b(category\s+certificate|caste\s+certificate|ews\s+certificate)\b/i },
  { label: "Disability Certificate", pattern: /\b(disability\s+certificate|pwd\s+certificate)\b/i },
  { label: "Signature", pattern: /\b(candidate'?s?\s+signature|signature)\b/i },
  { label: "Birth Certificate", pattern: /\b(birth\s+certificate)\b/i },
  { label: "Provisional Certificate", pattern: /\b(provisional\s+certificate|degree\s+certificate)\b/i },
  { label: "Bonafide Certificate", pattern: /\b(bonafide\s+certificate)\b/i },
  { label: "Income Certificate", pattern: /\b(income\s+certificate|income\s+proof)\b/i },
  { label: "Domicile Certificate", pattern: /\b(domicile\s+certificate|residence\s+certificate)\b/i },
  { label: "Migration Certificate", pattern: /\b(migration\s+certificate)\b/i },
  { label: "10th Marksheet", pattern: /\b(10th|tenth|ssc|matriculation)\s+(mark\s*sheet|certificate|record)\b/i },
  { label: "12th Marksheet", pattern: /\b(12th|twelfth|hsc|intermediate|higher\s+secondary)\s+(mark\s*sheet|certificate|record)\b/i },
];

export function extractDocumentsFromText(text) {
  const normalizedText = text
    .replace(/\r/g, "\n")
    .replace(/[•●▪◦]/g, "\n")
    .replace(/[ \t]+/g, " ");

  const sectionMatch = normalizedText.match(
    /required\s+documents?[\s:–—-]*([\s\S]*?)(?=\n\s*(?:\d+\.\s+[A-Z]|selection\s+process|application\s+deadline|registration\s+link|eligibility\s+criteria|instructions|important\s+dates)\b|$)/i
  );

  const searchText = sectionMatch ? sectionMatch[1] : normalizedText;

  return DOCUMENT_PATTERNS
    .filter((doc) => doc.pattern.test(searchText))
    .map((doc) => doc.label);
}

/* ----------------------------------------------------------------
   ELIGIBILITY EXTRACTION
---------------------------------------------------------------- */

function extractEligibility(text) {
  const lines = text.split(/\n/);
  const eligibilityLines = [];
  const eligibilitySection = text.match(
    /eligibility\s*(criteria)?[\s:–—-]*([\s\S]*?)(?=\n\s*(?:required\s+documents?|selection\s+process|application\s+deadline|registration|instructions|important\s+dates|action\s+required)\b)/i
  );

  if (eligibilitySection) {
    const raw = eligibilitySection[2]
      .split(/\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 5 && l.length < 300);
    return raw.slice(0, 6);
  }

  // Fallback: scan lines
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (
      (lower.includes("eligible") ||
        lower.includes("eligibility") ||
        lower.includes("qualification") ||
        lower.includes("criteria") ||
        lower.includes("minimum") ||
        lower.includes("cgpa") ||
        lower.includes("percentage") ||
        lower.includes("branch") ||
        lower.includes("graduate") ||
        lower.includes("degree")) &&
      line.trim().length > 10 &&
      line.trim().length < 300
    ) {
      eligibilityLines.push(line.trim());
    }
  }

  return [...new Set(eligibilityLines)].slice(0, 6);
}

/* ----------------------------------------------------------------
   INSTRUCTION EXTRACTION
---------------------------------------------------------------- */

function extractInstructions(text) {
  const lines = text.split(/\n/);
  const instructions = [];

  // First try to find a dedicated instructions section
  const sectionMatch = text.match(
    /(?:instructions?|important\s+notes?|please\s+note|guidelines?)[\s:–—-]*([\s\S]*?)(?=\n\s*(?:required\s+documents?|selection\s+process|eligibility|registration|action\s+required|contact|for\s+queries)\b|$)/i
  );

  if (sectionMatch) {
    const raw = sectionMatch[1]
      .split(/\n/)
      .map((l) => l.replace(/^[\d.\-•*]+\s*/, "").trim())
      .filter((l) => l.length > 10 && l.length < 400);
    return raw.slice(0, 8);
  }

  // Fallback: scan for instructional lines
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.length < 10 || trimmed.length > 400) continue;

    const lower = trimmed.toLowerCase();
    if (
    /^(\d+[.)]|\*|-|â€¢)\s/.test(trimmed) ||
      lower.startsWith("please") ||
      lower.startsWith("kindly") ||
      lower.startsWith("note:") ||
      lower.startsWith("important:") ||
      lower.includes("must ") ||
      lower.includes("should ") ||
      lower.includes("ensure ") ||
      lower.includes("mandatory") ||
      lower.includes("compulsory")
    ) {
      instructions.push(trimmed.replace(/^[\d.\-•*]+\s*/, ""));
    }
  }

  return [...new Set(instructions)].slice(0, 8);
}

/* ----------------------------------------------------------------
   TITLE EXTRACTION
---------------------------------------------------------------- */

function extractTitle(text, filename) {
  const lines = text
    .split(/\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 5 && l.length < 200);

  // First non-trivial line that looks like a title
  for (const line of lines.slice(0, 15)) {
    if (
      line.length > 10 &&
      !/^(page|www\.|http|tel:|phone:|email:|address:)/i.test(line) &&
      !/^\d+$/.test(line)
    ) {
      return line;
    }
  }

  return filename.replace(/\.pdf$/i, "");
}

/* ----------------------------------------------------------------
   SUMMARY EXTRACTION
---------------------------------------------------------------- */

function extractSummary(text) {
  // Look for explicit subject line
  const subjectMatch = text.match(
    /\b(?:subject|sub|re|regarding)\s*[:.-]\s*(.{20,200})/i
  );
  if (subjectMatch) return subjectMatch[1].trim();

  // First paragraph after title area
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, " ").trim())
    .filter((p) => p.length > 40 && p.length < 600);

  return paragraphs[0] || "See extracted document text for details.";
}

/* ----------------------------------------------------------------
   ACTION ITEM BUILDER
---------------------------------------------------------------- */

function buildActionItems(dates, documents, instructions, docType, companies) {
  const items = [];

  if (docType === "placement" && companies.length > 0) {
    // For placement notices, build per-company action items
    // (global action items are still generated here as a summary)
    const nearest = companies
      .filter((c) => c.deadline && c.deadline !== "Not specified")
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))[0];

    if (nearest) {
      items.push(
        `Submit application for ${nearest.company} before ${nearest.deadline}`
      );
    }

    companies.forEach((company) => {
      if (company.registrationLink && company.registrationLink !== "Not specified") {
        items.push(`Register for ${company.company}: ${company.registrationLink}`);
      }
    });

    if (documents.length > 0) {
      items.push(`Prepare required documents: ${documents.slice(0, 3).join(", ")}${documents.length > 3 ? ", and more" : ""}`);
    }

    items.push("Verify eligibility criteria for each company");
    items.push("Attend all rounds of the selection process");
  } else {
    // General document action items
    const deadlineDates = dates.filter((d) => d.isDeadline);
    if (deadlineDates.length > 0) {
      deadlineDates.slice(0, 3).forEach((d) => {
        items.push(`Submit/complete by ${d.dateStr}`);
      });
    }

    if (documents.length > 0) {
      items.push(`Prepare required documents: ${documents.slice(0, 3).join(", ")}`);
    }

    instructions.slice(0, 3).forEach((inst) => {
      if (inst.length < 100) items.push(inst);
    });

    if (items.length === 0) {
      items.push("Read the full document carefully");
      items.push("Note all important dates and deadlines");
      items.push("Gather any required documents or information");
    }
  }

  return [...new Set(items)].slice(0, 8);
}

/* ----------------------------------------------------------------
   GENERAL DOCUMENT PARSER
---------------------------------------------------------------- */

export function parseGeneralDoc(text, filename) {
  const dates = extractDatesFromText(text);
  const documents = extractDocumentsFromText(text);
  const eligibility = extractEligibility(text);
  const instructions = extractInstructions(text);
  const title = extractTitle(text, filename);
  const summary = extractSummary(text);

  // Separate deadlines from other dates
  const deadlines = dates.filter((d) => d.isDeadline);
  const otherDates = dates.filter((d) => !d.isDeadline);

  const actionItems = buildActionItems(dates, documents, instructions, "general", []);

  return {
    title,
    summary,
    dates,
    deadlines,
    otherDates,
    documents,
    eligibility,
    instructions,
    actionItems,
    warnings: buildWarnings("general", [], documents, deadlines, text),
  };
}

/* ----------------------------------------------------------------
   PLACEMENT NOTICE PARSER (improved from original)
---------------------------------------------------------------- */

function getField(section, label) {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(
    `${escapedLabel}\\s*:?\\s*([\\s\\S]*?)(?=\\s+(?:Job Role|Location|CTC|Application Deadline|Drive Date|Eligibility|Required Documents|Selection Process|Action Required|Registration Link)\\s*:?\\s|$)`,
    "i"
  );
  const match = section.match(regex);
  return match ? match[1].trim() : "Not specified";
}

function clean(value) {
  return value.replace(/\s+/g, " ").trim();
}

function get(section, label) {
  return clean(getField(section, label));
}

export function parsePlacementNotice(text) {
  // Primary: split on "Drive N:" format
  let sections = text
    .split(/(?=Drive\s+\d+\s*:)/i)
    .filter((section) => /^Drive\s+\d+\s*:/i.test(section.trim()));

  // Fallback: if no Drive N: sections, try to detect company blocks
  if (sections.length === 0) {
    // Try splitting on lines that look like company names (all caps or title case headings)
    sections = text
      .split(/\n(?=[A-Z][A-Za-z\s&,.'()-]{3,60}\s*\n)/)
      .filter((s) => s.trim().length > 100);
  }

  if (sections.length === 0) return [];

  return sections.map((section) => {
    const companyMatch = section.match(
      /^(?:Drive\s+\d+\s*:\s*)?(.*?)(?=\s+Job Role\b)/i
    );

    const documents = get(section, "Required Documents")
      .split(/\s*[;,]\s*/)
      .map(clean)
      .filter(Boolean)
      .filter((d) => d !== "Not specified");

    const selectionProcess = get(section, "Selection Process")
      .split(/\s*>\s*/)
      .map(clean)
      .filter(
        (round) =>
          round &&
          !/^(Action Required|Required Documents|Eligibility|Drive Date|Application Deadline)\b/i.test(round)
      );

    const eligibilityRaw = get(section, "Eligibility");
    const cgpa =
      eligibilityRaw.match(/\d+(?:\.\d+)?\s*%/)?.[0] ||
      eligibilityRaw.match(/\bCGPA\s*:?\s*\d+(?:\.\d+)?/i)?.[0] ||
      "Not specified";

    return {
      company: companyMatch
        ? clean(companyMatch[1]).split(/\s{2,}/)[0]
        : "Unknown Company",
      role: get(section, "Job Role"),
      location: get(section, "Location"),
      branches: eligibilityRaw,
      cgpa,
      package: get(section, "CTC"),
      deadline: get(section, "Application Deadline"),
      driveDate: get(section, "Drive Date"),
      documents,
      selectionProcess,
      actionRequired: get(section, "Action Required"),
      registrationLink: get(section, "Registration Link"),
    };
  });
}

  /* ----------------------------------------------------------------
   DATE PARSING (no new Date(string) — we read the parts ourselves)
---------------------------------------------------------------- */

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

const MONTH_NAME =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

function monthFromName(name) {
  return MONTHS[name.slice(0, 3).toLowerCase()];
}

// Builds a real Date, or returns null for impossible dates like 31/02/2026.
function buildValidDate(year, monthIndex, day) {
  if (year < 1990 || year > 2100) return null;
  const date = new Date(year, monthIndex, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== monthIndex ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

const DATE_FINDERS = [
  // 2026-11-15  (year first)
  {
    regex: /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g,
    toDate: (m) => buildValidDate(+m[1], +m[2] - 1, +m[3]),
  },
  // 15/11/2026, 15-11-2026, 15.11.2026  (Indian order: day first)
  {
    regex: /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g,
    toDate: (m) => {
      const first = +m[1];
      const second = +m[2];
      return (
        buildValidDate(+m[3], second - 1, first) ||
        buildValidDate(+m[3], first - 1, second)
      );
    },
  },
  // 15 Nov 2026, 15th November, 2026
  {
    regex: new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${MONTH_NAME}\\.?,?\\s*(\\d{4})\\b`,
      "gi"
    ),
    toDate: (m) => buildValidDate(+m[3], monthFromName(m[2]), +m[1]),
  },
  // Nov 15, 2026
  {
    regex: new RegExp(
      `\\b${MONTH_NAME}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`,
      "gi"
    ),
    toDate: (m) => buildValidDate(+m[3], monthFromName(m[1]), +m[2]),
  },
];

// Finds every valid date inside a piece of text, in reading order.
export function findDatesInText(text) {
  if (typeof text !== "string") return [];

  const found = [];

  for (const finder of DATE_FINDERS) {
    const regex = new RegExp(finder.regex.source, finder.regex.flags);
    let match;

    while ((match = regex.exec(text)) !== null) {
      const date = finder.toDate(match);
      if (date) found.push({ date, index: match.index });
    }
  }

  return found.sort((a, b) => a.index - b.index);
}

// Returns the FIRST valid date in the text as a Date object, or null.
export function parseDateString(text) {
  const found = findDatesInText(text);
  return found.length > 0 ? found[0].date : null;
}

/* ----------------------------------------------------------------
   DAYS REMAINING + PRIORITY
---------------------------------------------------------------- */

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

// Whole days from today to the date. Negative = passed, 0 = today.
export function daysUntil(date, today = startOfToday()) {
  const from = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const to = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((to - from) / 86400000);
}

export function getPriorityFromDays(daysLeft) {
  if (daysLeft === null || daysLeft === undefined) return "UNKNOWN";
  if (daysLeft < 0) return "CLOSED";
  if (daysLeft <= 2) return "URGENT";
  if (daysLeft <= 7) return "HIGH";
  if (daysLeft <= 14) return "MEDIUM";
  return "UPCOMING";
}

function describeDaysLeft(daysLeft) {
  if (daysLeft < 0) {
    const passed = Math.abs(daysLeft);
    return `Deadline passed ${passed} day${passed === 1 ? "" : "s"} ago`;
  }
  if (daysLeft === 0) return "Deadline today!";
  if (daysLeft === 1) return "1 day remaining";
  return `${daysLeft} days remaining`;
}

// Same name and same return shape as before: { label, priority, daysLeft }
export function getDeadlineInfo(deadline) {
  if (!deadline || deadline === "Not specified") {
    return { label: "Deadline not specified", priority: "UNKNOWN", daysLeft: null };
  }

  const parsed = parseDateString(deadline);

  if (!parsed) {
    return { label: deadline, priority: "UNKNOWN", daysLeft: null };
  }

  const daysLeft = daysUntil(parsed);

  return {
    label: describeDaysLeft(daysLeft),
    priority: getPriorityFromDays(daysLeft),
    daysLeft,
  };
}

/* ----------------------------------------------------------------
   PICK THE NEAREST DEADLINE FROM A LIST
---------------------------------------------------------------- */

export function pickNearestDeadline(deadlines) {
  const list = (deadlines || []).filter((d) => d && d !== "Not specified");

  const entries = list
    .map((raw) => {
      const date = parseDateString(raw);
      return { raw, days: date ? daysUntil(date) : null };
    })
    .filter((entry) => entry.days !== null);

  if (entries.length === 0) return list[0] || null;

  const upcoming = entries
    .filter((entry) => entry.days >= 0)
    .sort((a, b) => a.days - b.days);

  if (upcoming.length > 0) return upcoming[0].raw;

  return entries.sort((a, b) => b.days - a.days)[0].raw;
}

/* ----------------------------------------------------------------
   OVERALL PRIORITY FROM MULTIPLE DEADLINES
---------------------------------------------------------------- */

export function computeOverallPriority(deadlines) {
  const infos = (deadlines || [])
    .map((d) => getDeadlineInfo(d))
    .filter((info) => info.daysLeft !== null);

  if (infos.length === 0) return "UNKNOWN";

  const upcoming = infos.filter((info) => info.daysLeft >= 0);
  if (upcoming.length === 0) return "CLOSED";

  const nearestDays = Math.min(...upcoming.map((info) => info.daysLeft));
  return getPriorityFromDays(nearestDays);
}

/* ----------------------------------------------------------------
   LIVE SUMMARY FOR A SAVED RESULT (recalculated every time)
---------------------------------------------------------------- */

export function getLiveDeadlineSummary(result) {
  const list = (result?.allDeadlines || []).filter(Boolean);
  const nearest = pickNearestDeadline(list);
  const info = nearest ? getDeadlineInfo(nearest) : null;
  const storedDeadline = result?.deadline || "No deadline detected";

  return {
    priority: computeOverallPriority(list),
    displayDeadline:
      result?.docType === "placement" && nearest ? nearest : storedDeadline,
    label:
      info && info.daysLeft !== null ? info.label : "No valid deadline found",
    daysLeft: info ? info.daysLeft : null,
  };
}


/* ----------------------------------------------------------------
   WARNING BUILDER
---------------------------------------------------------------- */

function buildWarnings(docType, companies, documents, deadlines, text) {
  const warnings = [];

  if (docType === "placement") {
    if (companies.length === 0) {
      warnings.push(
        "No company sections were detected. The document may use a different format. Check the extracted text."
      );
    }
    const missingDetails = companies.filter(
      (c) =>
        c.deadline === "Not specified" ||
        c.branches === "Not specified" ||
        c.cgpa === "Not specified"
    );
    if (missingDetails.length > 0) {
      warnings.push(
        "Some company details could not be extracted. Verify them against the original notice."
      );
    }
  }

  if (documents.length === 0 && text.length > 200) {
    // Only warn about missing docs for relevant doc types
    if (/\b(documents?|submit|bring|attach|upload)\b/i.test(text)) {
      warnings.push(
        "The document mentions submissions but no recognized document types were detected. Check the original for the full list."
      );
    }
  }

  return warnings;
}

/* ----------------------------------------------------------------
   UNIFIED RESULT BUILDER
---------------------------------------------------------------- */

export function buildResult(docTypeInfo, parsedData, filename) {
  const { type, label: docTypeLabel, icon: docTypeIcon } = docTypeInfo;

  if (type === "placement") {
    const companies = parsedData.companies || [];
    const allDeadlines = companies
      .map((c) => c.deadline)
      .filter((d) => d && d !== "Not specified");

    const allDocuments = [
      ...new Set(
        companies.flatMap((c) => c.documents || []).filter(Boolean)
      ),
    ];

    const globalDocuments =
      allDocuments.length > 0
        ? allDocuments
        : extractDocumentsFromText(parsedData.rawText || "");

    const sortedDeadlines = allDeadlines
      .filter((d) => !isNaN(new Date(d).getTime()))
      .sort((a, b) => new Date(a) - new Date(b));

    const nearestDeadline = sortedDeadlines[0] || allDeadlines[0] || "No deadline detected";

    const uniqueRoles = [
      ...new Set(
        companies.map((c) => c.role).filter((r) => r && r !== "Not specified")
      ),
    ];

    const uniquePackages = [
      ...new Set(
        companies.map((c) => c.package).filter((p) => p && p !== "Not specified")
      ),
    ];

    const uniqueLocations = [
      ...new Set(
        companies.map((c) => c.location).filter((l) => l && l !== "Not specified")
      ),
    ];

    const priority = computeOverallPriority(allDeadlines);

    const actionItems = buildActionItems(
      [],
      globalDocuments,
      [],
      "placement",
      companies
    );

    const eligibility = companies.map(
      (c) =>
        `${c.company}: Branches — ${c.branches}; Min. Academic Requirement — ${c.cgpa}`
    );

    return {
      docType: type,
      docTypeLabel,
      docTypeIcon,
      title: filename.replace(/\.pdf$/i, ""),
      summary:
        companies.length > 0
          ? `Detected ${companies.length} compan${companies.length === 1 ? "y" : "ies"} in this placement notice. Review eligibility, deadlines, packages, and selection processes below.`
          : "PDF text was extracted but no company sections were detected. Review the extracted text.",
      priority,
      deadline: nearestDeadline,
      allDeadlines,
      role: uniqueRoles.join(", ") || "Not specified",
      location: uniqueLocations.join(", ") || "Not specified",
      salary: uniquePackages.join(", ") || "Not specified",
      eligibility,
      documents: globalDocuments,
      companyDocuments: companies.map((c) => ({
        company: c.company,
        documents: c.documents,
      })),
      documentsDetectedInNotice: globalDocuments.length > 0,
      selectionProcess: [
        ...new Set(companies.flatMap((c) => c.selectionProcess || [])),
      ],
      actionItems,
      dates: [],
      deadlines: allDeadlines.map((d) => ({ dateStr: d, context: "", isDeadline: true })),
      instructions: [],
      warnings: buildWarnings("placement", companies, globalDocuments, allDeadlines, parsedData.rawText || ""),
    };
  }

  // General document
  const gd = parsedData;
  const allDeadlineStrs = gd.deadlines.map((d) => d.dateStr);
  const priority = computeOverallPriority(allDeadlineStrs);

  return {
    docType: type,
    docTypeLabel,
    docTypeIcon,
    title: gd.title || filename.replace(/\.pdf$/i, ""),
    summary: gd.summary,
    priority,
    deadline:
      gd.deadlines.length > 0
        ? gd.deadlines.map((d) => d.dateStr).join(" | ")
        : "No deadline detected",
    allDeadlines: allDeadlineStrs,
    role: "Not specified",
    location: "Not specified",
    salary: "Not specified",
    eligibility: gd.eligibility,
    documents: gd.documents,
    companyDocuments: [],
    documentsDetectedInNotice: gd.documents.length > 0,
    selectionProcess: [],
    actionItems: gd.actionItems,
    dates: gd.dates,
    deadlines: gd.deadlines,
    instructions: gd.instructions,
    warnings: gd.warnings,
  };
}
