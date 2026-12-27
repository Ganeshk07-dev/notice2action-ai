import { useState, useEffect, useCallback } from "react";
import "./App.css";

import {
  detectDocumentType,
  parseGeneralDoc,
  parsePlacementNotice,
  buildResult,
  getDeadlineInfo,
} from "./utils/documentParser";

/* ---------------- LOCAL STORAGE ---------------- */

function readStorage(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
}

/* ---------------- FORMAT DATE ---------------- */

function formatDate(timestamp) {
  if (!timestamp) return "";
  return new Date(timestamp).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/* ---------------- MAIN APP ---------------- */

function App() {
  /* --- core state --- */
  const [file, setFile] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [scannedPdfError, setScannedPdfError] = useState(false);

  /* --- result state (persisted) --- */
  const [result, setResult] = useState(() => readStorage("noticeResult", null));
  const [showAnalysis, setShowAnalysis] = useState(
    () => localStorage.getItem("showAnalysis") === "true"
  );
  const [extractedText, setExtractedText] = useState(
    () => localStorage.getItem("extractedText") || ""
  );
  const [companies, setCompanies] = useState(() =>
    readStorage("noticeCompanies", [])
  );
  const [completedTasks, setCompletedTasks] = useState(() =>
    readStorage("completedTasks", [])
  );

  const [currentNoticeId, setCurrentNoticeId] = useState(null);

  /* --- history state --- */
  const [showHistory, setShowHistory] = useState(false);
  const [noticeHistory, setNoticeHistory] = useState(() =>
    readStorage("noticeHistory", [])
  );
  const [historySearch, setHistorySearch] = useState("");

  /* --- toast notifications --- */
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = "info") => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  /* --- progress --- */
  const totalTasks = result?.actionItems?.length || 0;
  const completedCount = completedTasks.length;
  const progress =
    totalTasks === 0 ? 0 : Math.round((completedCount / totalTasks) * 100);

  /* --- persistence effects --- */
  useEffect(() => {
    if (result) localStorage.setItem("noticeResult", JSON.stringify(result));
    else localStorage.removeItem("noticeResult");
  }, [result]);

  useEffect(() => {
    localStorage.setItem("extractedText", extractedText);
  }, [extractedText]);

  useEffect(() => {
    localStorage.setItem("noticeCompanies", JSON.stringify(companies));
  }, [companies]);

  useEffect(() => {
    localStorage.setItem("showAnalysis", String(showAnalysis));
  }, [showAnalysis]);

  useEffect(() => {
    localStorage.setItem("completedTasks", JSON.stringify(completedTasks));
  }, [completedTasks]);

  useEffect(() => {
    localStorage.setItem("noticeHistory", JSON.stringify(noticeHistory));
  }, [noticeHistory]);

  /* ---------------- FILE HANDLING ---------------- */

  function validateAndSetFile(selectedFile) {
    if (!selectedFile) return;

    if (
      selectedFile.type !== "application/pdf" &&
      !selectedFile.name.toLowerCase().endsWith(".pdf")
    ) {
      addToast("Please upload a valid PDF file.", "error");
      return;
    }

    if (selectedFile.size === 0) {
      addToast("This file is empty. Please select another PDF.", "error");
      return;
    }

    setFile(selectedFile);
    setExtractedText("");
    setCompanies([]);
    setResult(null);
    setCompletedTasks([]);
    setShowAnalysis(false);
    setShowHistory(false);
    setScannedPdfError(false);
  }

  const handleFileChange = (event) => {
    validateAndSetFile(event.target.files?.[0]);
    event.target.value = "";
  };

  /* --- drag-and-drop --- */
  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    validateAndSetFile(dropped);
  };

  /* ---------------- ANALYZE PDF ---------------- */

  const handleAnalyze = async () => {
    if (!file) {
      addToast("Please choose a PDF first.", "error");
      return;
    }

    setAnalyzing(true);
    setExtractedText("");
    setCompanies([]);
    setResult(null);
    setCompletedTasks([]);
    setScannedPdfError(false);

    try {
      /* Step 1 — extract text */
     const { extractPdfText } = await import("./utils/pdfExtractor");
const text = await extractPdfText(file);

      /* Step 2 — scanned PDF check */
      const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
      if (wordCount < 20) {
        setScannedPdfError(true);
        setAnalyzing(false);
        return;
      }

      /* Step 3 — classify */
      const docTypeInfo = detectDocumentType(text);

      /* Step 4 — parse */
      let newResult;
      let parsedCompanies = [];

      if (docTypeInfo.type === "placement") {
        parsedCompanies = parsePlacementNotice(text);
        newResult = buildResult(
          docTypeInfo,
          { companies: parsedCompanies, rawText: text },
          file.name
        );
      } else {
        const generalParsed = parseGeneralDoc(text, file.name);
        newResult = buildResult(docTypeInfo, generalParsed, file.name);
      }

      /* Step 5 — save history */
      const savedHistory = readStorage("noticeHistory", []);
      const historyItem = {
        id: Date.now(),
        title: file.name,
        docType: newResult.docType,
        docTypeLabel: newResult.docTypeLabel,
        docTypeIcon: newResult.docTypeIcon,
        extractedText: text,
        companies: parsedCompanies,
        completedTasks: [],
        result: newResult,
      };
      const updatedHistory = [
        historyItem,
        ...savedHistory.filter((item) => item.title !== file.name),
      ];

      /* Step 6 — commit */
      setExtractedText(text);
      setCompanies(parsedCompanies);
      setResult(newResult);
      setNoticeHistory(updatedHistory);
      setCurrentNoticeId(historyItem.id);
      setShowAnalysis(true);
      setShowHistory(false);

      if (newResult.warnings?.length > 0) {
        addToast(newResult.warnings[0], "warning");
      } else {
        addToast(
          `Analysis complete — ${newResult.docTypeLabel} detected.`,
          "success"
        );
      }
    } catch (error) {
      console.error("PDF analysis error:", error);
      addToast(error.message || "Unable to analyze this PDF.", "error");
    } finally {
      setAnalyzing(false);
    }
  };

  /* ---------------- RESET / HISTORY ---------------- */

  const handleRemoveFile = () => {
    setFile(null);
    setExtractedText("");
    setCompanies([]);
    setResult(null);
    setCompletedTasks([]);
    setShowAnalysis(false);
    setScannedPdfError(false);
  };

  const handleDeleteHistory = (id) => {
    setNoticeHistory((prev) => prev.filter((n) => n.id !== id));
    addToast("Notice removed from history.", "info");
  };

  const handleViewHistory = (item) => {
  setResult(item.result);
  setExtractedText(item.extractedText || "");
  setCompanies(item.companies || []);
  setCompletedTasks(item.completedTasks || []);
  setCurrentNoticeId(item.id);
  setShowHistory(false);
  setShowAnalysis(true);
};

  const filteredHistory = noticeHistory.filter((item) =>
    item.title.toLowerCase().includes(historySearch.toLowerCase())
  );

  /* ================================================================
     RENDER
  ================================================================ */

  return (
    <div className="app">

      {/* ---- TOASTS ---- */}
      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            {t.type === "success" && "✅ "}
            {t.type === "error" && "❌ "}
            {t.type === "warning" && "⚠️ "}
            {t.message}
          </div>
        ))}
      </div>

      {/* ================================================================
          HISTORY PAGE
      ================================================================ */}
      {showHistory ? (
        <main className="analysis-page">
          <nav className="analysis-navbar">
            <button className="back-btn" onClick={() => setShowHistory(false)}>
              ← Back to Home
            </button>
            <h2>✦ Notice2Action AI</h2>
            <span>NOTICE HISTORY</span>
          </nav>

          <section className="analysis-content">
            <h1>Notice History</h1>
            <p className="analysis-description">
              Revisit your previously analyzed documents.
            </p>

            <input
              className="history-search"
              type="text"
              placeholder="🔍 Search by filename…"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
            />

            {filteredHistory.length === 0 ? (
              <div className="result-block">
                <h3>
                  {noticeHistory.length === 0
                    ? "No notices yet"
                    : "No results found"}
                </h3>
                <p>
                  {noticeHistory.length === 0
                    ? "Upload and analyze a PDF to see it here."
                    : `No history matches "${historySearch}".`}
                </p>
              </div>
            ) : (
              <div className="company-results">
                {filteredHistory.map((item) => {
                  const nearestDeadline =
                    item.result?.deadline || "No deadline";
                  return (
                    <div className="company-card history-card" key={item.id}>
                      <div className="history-card-header">
                        <h3>📄 {item.title}</h3>
                        <span className="doc-type-badge">
                          {item.docTypeIcon || "📄"}{" "}
                          {item.docTypeLabel || "Document"}
                        </span>
                      </div>

                      <div className="history-card-meta">
                        <span>🗓 {formatDate(item.id)}</span>
                        {item.companies?.length > 0 && (
                          <span>🏢 {item.companies.length} companies</span>
                        )}
                        {nearestDeadline !== "No deadline detected" &&
                          nearestDeadline !== "No deadline" && (
                            <span>⏰ {nearestDeadline}</span>
                          )}
                      </div>

                      <div className="history-card-actions">
                        <button
                          className="analyze-btn"
                          onClick={() => handleViewHistory(item)}
                        >
                          View Analysis
                        </button>
                        <button
                          className="remove-btn"
                          onClick={() => handleDeleteHistory(item.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>

      /* ================================================================
          ANALYSIS PAGE
      ================================================================ */
      ) : showAnalysis && result ? (
        <main className="analysis-page">
          <nav className="analysis-navbar">
            <button
              className="back-btn"
              onClick={() => setShowAnalysis(false)}
            >
              ← Back to Home
            </button>
            <h2>✦ Notice2Action AI</h2>
            <span>NOTICE ANALYSIS</span>
          </nav>

          <section className="analysis-content">

            {/* --- Header --- */}
            <p className="result-label">✦ NOTICE ANALYSIS</p>
            <h1>{result.title}</h1>

            <div className="analysis-header-row">
              <span className="doc-type-badge">
                {result.docTypeIcon} {result.docTypeLabel}
              </span>
              <div className={`priority-badge priority-${result.priority?.toLowerCase()}`}>
                {result.priority === "URGENT" && "🔴"}
                {result.priority === "HIGH" && "🟠"}
                {result.priority === "MEDIUM" && "🟡"}
                {result.priority === "UPCOMING" && "🟢"}
                {result.priority === "CLOSED" && "⚫"}
                {result.priority === "REVIEW" && "🔵"}
                {" "}{result.priority} PRIORITY
              </div>
            </div>

            <p className="analysis-description">
              {result.summary}
            </p>

            {/* --- Stat Cards --- */}
            <div className="analysis-stats">
              <div className="stat-card">
                <span>📅 Deadline</span>
                <h3>{result.deadline}</h3>
                <p>Application deadline</p>
              </div>
              <div className="stat-card">
                <span>💼 Role / Type</span>
                <h3>{result.role !== "Not specified" ? result.role : result.docTypeLabel}</h3>
                <p>{result.location !== "Not specified" ? result.location : "General document"}</p>
              </div>
              <div className="stat-card">
                <span>💰 Package</span>
                <h3>{result.salary !== "Not specified" ? result.salary : "—"}</h3>
                <p>Listed compensation</p>
              </div>
            </div>

            {/* --- Warnings --- */}
            {result.warnings?.length > 0 && (
              <div className="result-block">
                <h3>⚠️ Important Warnings</h3>
                {result.warnings.map((w, i) => (
                  <div className="warning-item" key={i}>
                    <span>⚠️</span>
                    <p>{w}</p>
                  </div>
                ))}
              </div>
            )}

            {/* ================================================================
                PLACEMENT: per-company cards
            ================================================================ */}
            {result.docType === "placement" && companies.length > 0 && (
              <div className="company-results">
                <h2>🏢 Companies Found ({companies.length})</h2>

                {companies.map((company, index) => {
                  const info = getDeadlineInfo(company.deadline);
                  return (
                    <div
                      className="company-card"
                      key={`${company.company}-${index}`}
                    >
                      <h3>{company.company}</h3>

                      <div className="company-details-grid">
                        <p><strong>Role:</strong> {company.role}</p>
                        <p><strong>Location:</strong> {company.location}</p>
                        <p><strong>Eligible Branches:</strong> {company.branches}</p>
                        <p><strong>Min. CGPA / %:</strong> {company.cgpa}</p>
                        <p><strong>Package (CTC):</strong> {company.package}</p>
                        <p><strong>Drive Date:</strong> {company.driveDate}</p>
                      </div>

                      <div className="deadline-section">
                        <p>
                          <strong>Application Deadline:</strong>{" "}
                          {company.deadline}
                        </p>
                        <div className="deadline-info">
                          <span
                            className={`priority-label ${info.priority.toLowerCase()}`}
                          >
                            {info.priority}
                          </span>
                          <span className="deadline-countdown">
                            {info.label}
                          </span>
                        </div>
                      </div>

                      {company.selectionProcess?.length > 0 && (
                        <div className="company-selection">
                          <strong>Selection Process</strong>
                          <ol>
                            {company.selectionProcess.map((stage, si) => (
                              <li key={si}>{stage}</li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {company.registrationLink &&
                        company.registrationLink !== "Not specified" && (
                          <p>
                            <strong>Registration:</strong>{" "}
                            <a
                              href={
                                /^https?:\/\//i.test(company.registrationLink)
                                  ? company.registrationLink
                                  : `https://${company.registrationLink}`
                              }
                              target="_blank"
                              rel="noreferrer"
                            >
                              {company.registrationLink}
                            </a>
                          </p>
                        )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* ================================================================
                GENERAL DOCS: Important Dates section
            ================================================================ */}
            {result.docType !== "placement" && result.dates?.length > 0 && (
              <div className="result-block">
                <h3>📅 Important Dates</h3>
                <p>All dates found in this document.</p>
                <div className="dates-section">
                  {result.dates.map((d, i) => (
                    <div className="date-item" key={i}>
                      <span className={`date-chip${d.isDeadline ? " is-deadline" : ""}`}>
                        {d.dateStr}
                        {d.isDeadline && (
                          <span className="deadline-tag"> ⏰ Deadline</span>
                        )}
                      </span>
                      {d.context && (
                        <p className="date-context">{d.context}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ================================================================
                ANALYSIS GRID (shared sections)
            ================================================================ */}
            <div className="analysis-grid">

              {/* Summary */}
              <div className="result-block">
                <h3>📋 Summary</h3>
                <p>{result.summary}</p>
              </div>

              {/* Eligibility */}
              {result.eligibility?.length > 0 && (
                <div className="result-block">
                  <h3>🎓 Eligibility</h3>
                  {result.eligibility.map((item, i) => (
                    <p key={i}>• {item}</p>
                  ))}
                </div>
              )}

              {/* Action Plan */}
              <div className="result-block action-plan-block">
                <div className="block-heading">
                  <div>
                    <h3>✅ Your Action Plan</h3>
                    <p>Complete these steps before the deadline.</p>
                  </div>
                  <span className="task-count">
                    {completedCount} of {totalTasks} Done
                  </span>
                </div>

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="progress-text">{progress}% completed</p>

                <div className="task-list">
                  {(result.actionItems || []).map((item, index) => (
                    <label className="task-card" key={index}>
                     <input
  type="checkbox"
  checked={completedTasks.includes(index)}
  onChange={() => {
    const updatedTasks = completedTasks.includes(index)
      ? completedTasks.filter((id) => id !== index)
      : [...completedTasks, index];

    setCompletedTasks(updatedTasks);

    setNoticeHistory((prev) =>
      prev.map((item) =>
        item.id === currentNoticeId
          ? { ...item, completedTasks: updatedTasks }
          : item
      )
    );
  }}
/>
                      <span className="task-number">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="task-text">{item}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Document Checklist */}
              <div className="result-block documents-block">
                <div className="block-heading">
                  <div>
                    <h3>📄 Document Checklist</h3>
                    <p>
                      {result.documentsDetectedInNotice
                        ? "Documents found in this notice."
                        : "No recognized document names detected."}
                    </p>
                  </div>
                  <span className="task-count">
                    {(result.documents || []).length} Items
                  </span>
                </div>

                <div className="document-grid">
                  {(result.documents || []).map((item, index) => (
                    <div className="document-card" key={index}>
                      <div className="document-icon">📄</div>
                      <div>
                        <strong>{item}</strong>
                        <small>Found in notice</small>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Company-wise documents (placement only) */}
                {result.companyDocuments?.length > 0 && (
                  <div className="company-documents">
                    <h3>📁 Documents Required by Each Company</h3>
                    <div className="company-document-grid">
                      {result.companyDocuments.map((c, i) => (
                        <div className="company-doc-card" key={i}>
                          <h4>{c.company}</h4>
                          {c.documents?.length > 0 ? (
                            <ul>
                              {c.documents.map((doc, di) => (
                                <li key={di}>
                                  <span>✓</span> {doc}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p>No documents specified.</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Instructions (general docs) */}
              {result.instructions?.length > 0 && (
                <div className="result-block">
                  <h3>📋 Instructions</h3>
                  <div className="instructions-list">
                    {result.instructions.map((inst, i) => (
                      <div className="instruction-item" key={i}>
                        <span className="instruction-num">{i + 1}</span>
                        <p>{inst}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Selection Process (placement only) */}
              {result.docType === "placement" && companies.length > 0 && (
                <div className="result-block">
                  <h3>🧪 Selection Process</h3>
                  {companies.map((company, index) => (
                    <div
                      className="company-process"
                      key={`${company.company}-${index}`}
                    >
                      <h4>{company.company}</h4>
                      {company.selectionProcess?.length > 0 ? (
                        company.selectionProcess.map((step, si) => (
                          <div className="process-item" key={si}>
                            <span>{si + 1}</span>
                            <p>{step}</p>
                          </div>
                        ))
                      ) : (
                        <p>Selection process not specified.</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

            </div>{/* end analysis-grid */}

            {/* ================================================================
                EXTRACTED TEXT (collapsible, always at bottom)
            ================================================================ */}
            {extractedText && (
              <details className="extracted-text-section">
                <summary>📄 View Extracted Text</summary>
                <pre className="extracted-text">{extractedText}</pre>
              </details>
            )}

            <button
              className="upload-btn analysis-back-home"
              onClick={() => setShowAnalysis(false)}
            >
              ← Back to Home
            </button>
          </section>
        </main>

      /* ================================================================
          HOME PAGE
      ================================================================ */
      ) : (
        <>
          <nav className="navbar">
            <h2>Notice2Action AI</h2>
            <div className="nav-links">
              <a
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  setShowAnalysis(false);
                  setShowHistory(false);
                }}
              >
                Home
              </a>
              <a href="#how-it-works">How It Works</a>
              <a
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  setShowHistory(true);
                  setShowAnalysis(false);
                }}
              >
                History
              </a>
            </div>
          </nav>

          <main>
            {/* --- Hero --- */}
            <section className="hero">
              <p className="badge">AI-Powered Document Assistant</p>
              <h1>
                Turn Any Document<br />Into Clear Actions
              </h1>
              <p className="hero-text">
                Upload any official PDF — placement notice, scholarship, exam schedule,
                government circular, or more — and get a structured summary with deadlines,
                eligibility, documents, and action steps.
              </p>
              <button
                className="upload-btn"
                onClick={() =>
                  document
                    .getElementById("upload")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                Upload Document
              </button>
            </section>

            {/* --- Upload --- */}
            <section id="upload" className="upload-section">
              <div
                className={`upload-card${isDragging ? " drag-over" : ""}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <div className="upload-icon">↑</div>
                <h2>Upload your document</h2>
                <p>
                  {isDragging
                    ? "Drop your PDF here…"
                    : "Choose or drag-and-drop any PDF to get started."}
                </p>

                {/* Supported types hint */}
                <div className="supported-types">
                  🏢 Placement &nbsp;·&nbsp; 🎓 Scholarship &nbsp;·&nbsp;
                  📝 Exam &nbsp;·&nbsp; 💼 Internship &nbsp;·&nbsp;
                  🏛️ Government &nbsp;·&nbsp; 📢 Circular &nbsp;·&nbsp; 📄 General
                </div>

                <label className="choose-btn">
                  Choose PDF
                  <input
                    type="file"
                    accept=".pdf,.txt,.jpg,.png,application/pdf,image/*,text/plain"
                    hidden
                    onChange={handleFileChange}
                  />
                </label>

                {/* Scanned PDF error */}
                {scannedPdfError && (
                  <div className="scanned-pdf-card">
                    <h3>⚠️ Could Not Extract Text</h3>
                    <p>
                      This PDF appears to be scanned or image-based. Text
                      extraction requires a text-selectable PDF.
                    </p>
                    <p className="scanned-tip">
                      💡 Tip: Run it through OCR first using{" "}
                      <strong>Adobe Acrobat</strong>,{" "}
                      <strong>Google Drive</strong>, or{" "}
                      <strong>Smallpdf</strong>.
                    </p>
                    <button
                      className="remove-btn"
                      onClick={handleRemoveFile}
                    >
                      Try Another File
                    </button>
                  </div>
                )}

                {/* Selected file */}
                {file && !scannedPdfError && (
                  <div className="selected-file">
                    <div>
                      <strong>📄 {file.name}</strong>
                      <small>
                        {(file.size / 1024 / 1024).toFixed(2)} MB
                      </small>
                    </div>
                    <button className="remove-btn" onClick={handleRemoveFile}>
                      Remove
                    </button>
                  </div>
                )}

                {/* Analyze button / skeleton */}
                {file && !scannedPdfError && (
                  <>
                    {analyzing ? (
                      <div className="skeleton-area">
                        <div className="skeleton-card" />
                        <div className="skeleton-card" />
                        <div className="skeleton-card skeleton-card--short" />
                      </div>
                    ) : (
                      <button
                        className="analyze-btn"
                        onClick={handleAnalyze}
                        disabled={analyzing}
                      >
                        ✨ Analyze Document
                      </button>
                    )}
                  </>
                )}

                <small>PDF files only · Any document type supported</small>
              </div>
            </section>

            {/* --- How It Works --- */}
            <section id="how-it-works" className="how-section">
              <h2>How It Works</h2>
              <div className="steps">
                <div className="step-card">
                  <span>01</span>
                  <h3>Upload</h3>
                  <p>
                    Upload any official PDF — placement notice, scholarship,
                    exam schedule, government order, or general document.
                  </p>
                </div>
                <div className="step-card">
                  <span>02</span>
                  <h3>Analyze</h3>
                  <p>
                    The app classifies your document, extracts dates,
                    deadlines, eligibility, required documents, and instructions
                    automatically.
                  </p>
                </div>
                <div className="step-card">
                  <span>03</span>
                  <h3>Take Action</h3>
                  <p>
                    Get a clear, personalized action plan with checkboxes.
                    Track your progress and revisit any document from history.
                  </p>
                </div>
              </div>
            </section>
          </main>

          <footer>
            <p>© 2026 Notice2Action AI</p>
          </footer>
        </>
      )}
    </div>
  );
}

export default App;
