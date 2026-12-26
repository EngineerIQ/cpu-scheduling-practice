<div align="center">

<img src="public/logo.svg" alt="CPU Scheduling Practice logo" width="120">

# CPU Scheduling Practice
### Operating Systems · Scheduling Problems with Checked Answers

A free website for students: get a problem, build the Gantt chart, fill in the table, and see every step explained.

**[Open the website](https://engineeriq.github.io/cpu-scheduling-practice/)** · English · Arabic

![HTML](https://img.shields.io/badge/HTML-5-E34F26?logo=html5&logoColor=white)
![CSS](https://img.shields.io/badge/CSS-3-1572B6)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?logo=javascript&logoColor=black)
![Dependencies](https://img.shields.io/badge/dependencies-none-2f5bea)
[![Tests and deploy](https://github.com/EngineerIQ/cpu-scheduling-practice/actions/workflows/pages.yml/badge.svg)](https://github.com/EngineerIQ/cpu-scheduling-practice/actions/workflows/pages.yml)

</div>

---

## Overview

| | |
|---|---|
| **For** | Students preparing for an Operating Systems exam |
| **Languages** | English (default) and Arabic (right-to-left) |
| **Themes** | Light (default) and dark |
| **Devices** | Phone, tablet and computer |
| **Privacy** | No accounts, no ads, no tracking. Answers stay in your browser |

---

## Architecture

| Part | What it does | Technology |
|---|---|---|
| **Page** | Shows the problem, the Gantt chart builder, the answer table and the solution | HTML · JavaScript modules |
| **Solver** | Solves all six problems and records every decision | JavaScript, no page code |
| **Checker** | Compares the student's chart and table with the solution | JavaScript, no page code |
| **Explainer** | Turns the solution into steps and plays them | JavaScript · CSS animations |
| **Languages** | One file holds the English and Arabic texts, and tests keep them matching | CSS logical properties for right-to-left |
| **Hosting** | Tests run first, then the site is published | GitHub Actions → GitHub Pages |

---

## Tech Stack

- **Website:** plain HTML, CSS and JavaScript. No framework and no build step.
- **Themes and languages:** light and dark, English and Arabic, remembered in the browser.
- **Tests:** the Node.js built-in test runner, on every update.
- **Dependencies:** none.

---

## Algorithms

| Algorithm | Type | Who runs next |
|---|---|---|
| **FCFS** | Non-preemptive | The process that arrived first |
| **SJF** | Non-preemptive | The smallest burst time |
| **SJF (SRTF)** | Preemptive | The smallest remaining time |
| **Priority** | Non-preemptive | The smallest priority number |
| **Priority** | Preemptive | The smallest priority number, checked at every arrival |
| **Round Robin** | Time quantum | The front of the queue, for at most one quantum |

---

## How to Use It

1. Choose an algorithm and the number of processes, then press **New example**. You can also type the numbers of a problem from your lecture.
2. Build the Gantt chart one block at a time: choose a process (or **Idle**) and type the time it ends.
3. Fill in the table. Averages can be decimals (`6.4`, `6.33`) or fractions (`32/5`).
4. Press **Check my answers**, or **Show solution** for the full answer.

**Explain step by step** plays the current problem like a video: the ready list or queue, the Gantt chart growing block by block, then the table and the averages. You can pause, go back, jump to any step and change the speed.

---

## Rules Used

| Case | Rule |
|---|---|
| **Ties** | The earlier arrival wins, then the lower process number |
| **Priority** | A smaller number means a higher priority |
| **Preemption** | A new process takes the CPU only if it is strictly better than the running one |
| **Round Robin** | Every process arrives at time 0, and the queue starts in order P1, P2, P3, … |

If your lecturer uses different rules, follow your lecturer.

---

## Project Structure

```
.
├── public/                    # the website, published as it is
│   ├── index.html             # page and its fixed text in both languages
│   ├── logo.svg
│   ├── css/
│   │   ├── styles.css         # page, themes, phone layout
│   │   └── explain.css        # step-by-step window
│   └── js/
│       ├── scheduler.js       # the algorithms
│       ├── checker.js         # compares answers with the solution
│       ├── explainer.js       # turns a solution into explained steps
│       ├── explain-player.js  # plays those steps
│       ├── texts.js           # English and Arabic texts
│       ├── preferences.js     # theme and language
│       ├── grid-glow.js       # background grid that follows the mouse
│       └── app.js             # the page itself
├── tests/                     # automatic tests
├── server.js                  # small local server
└── .github/workflows/         # tests, then publishes to GitHub Pages
```

---

## Getting Started

> Requirements: **Node.js 18+**. Nothing else to install.

```bash
# 1) Run the website (http://localhost:3000)
npm start

# 2) Check before committing
npm test
```

On Windows you can also double-click `start.bat`.

### Scripts

| Command | What it does |
|---|---|
| `npm start` | Runs the website on your computer |
| `npm test` | Runs the tests: algorithms, answer checking, explanations and translations |

---

## Privacy and Security

- No accounts, no ads and no visitor tracking.
- Answers are never sent anywhere. Only the theme and language choices are saved, in the visitor's own browser.
- Typed values are never treated as page code.
- The site is hosted on GitHub Pages, so GitHub may record technical data such as IP addresses.

---

## License

The code is under the [MIT License](LICENSE): you may use, change and share it if you keep the copyright notice.

The OS logo is not covered by this license. That means `public/logo.svg` and the same drawing in the header of `public/index.html`. Replace it if you reuse the project. The GitHub logo in the footer belongs to GitHub.

---

<div align="center">

**This project is open source: [EngineerIQ on GitHub](https://github.com/EngineerIQ)**

</div>
