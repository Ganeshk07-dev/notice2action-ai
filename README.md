# Notice2Action AI

**Turn lengthy college notices into clear, actionable information.**

Notice2Action AI is a React-based web application that extracts and organizes important information from PDF notices, helping students understand eligibility requirements, deadlines, placement details, and required actions.

## Features

- **PDF Text Extraction:** Extracts text from text-based PDF documents directly in the browser.
- **Document Classification:** Identifies placement notices, exam notices, scholarship notices, internship notices, government notices, and general circulars.
- **Information Extraction:** Identifies important details such as company names, job roles, eligibility criteria, packages, locations, and deadlines.
- **Deadline Tracking:** Highlights important dates and deadline priorities.
- **Action Plan:** Converts notice information into actionable tasks.
- **Task Management:** Track completed tasks with persistent progress.
- **Notice History:** Save, revisit, and manage previously analysed notices.
- **Document Checklist:** Highlights documents students may need to prepare.
- **Responsive Interface:** Designed for desktop and mobile devices.

## Tech Stack

- React 19
- JavaScript
- Vite
- CSS3
- PDF.js (`pdfjs-dist`)
- Browser LocalStorage

## How It Works

1. Upload a PDF notice.
2. Extract text from the document using PDF.js.
3. Classify the document and process its content using JavaScript-based parsing rules.
4. Display extracted information, deadlines, eligibility details, and suggested actions.
5. Track tasks and revisit saved notices through history.

## Getting Started

### Prerequisites

- Node.js
- npm

### Installation

Clone the repository:

```bash
git clone https://github.com/YOUR_USERNAME/notice2action-ai.git
```

Navigate to the project directory:

```bash
cd notice2action-ai
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the local URL displayed in your terminal.

### Production Build

```bash
npm run build
```

### Lint

```bash
npm run lint
```

## Current Limitations

- Scanned or image-only PDFs are not supported because OCR is not implemented.
- Information extraction uses JavaScript-based parsing rules rather than an external AI/LLM API.
- Data and task progress are stored locally in the browser using LocalStorage.
- The application does not currently have a backend or cloud-based data synchronization.

## Future Improvements

- OCR support for scanned PDFs.
- AI-powered information extraction.
- Backend integration and cloud storage.
- User authentication and synchronized notice history.

## Project Status

Frontend implementation completed. Core PDF processing, notice analysis, task tracking, and history functionality have been tested locally.

---

**Built with React and JavaScript.**