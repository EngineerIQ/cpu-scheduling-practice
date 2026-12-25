# CPU Scheduling Practice

**Open it online: https://engineeriq.github.io/cpu-scheduling-practice/**

A small website for practising CPU scheduling problems. Generate a random problem, build the Gantt chart, fill in the completion / turnaround / waiting times, and check your answers. You can also open a step-by-step solution.

Algorithms covered:

- FCFS (First Come, First Served)
- SJF — non-preemptive
- SJF — preemptive (SRTF)
- Priority — non-preemptive and preemptive
- Round Robin

## Run it on your own computer (optional)

[Node.js](https://nodejs.org/) 18 or newer. Nothing else needs to be installed (no `npm install`).

### Start it

**Windows:** double-click `start.bat`. It starts the server and opens the site in your browser.

**Any system:** open a terminal in this folder and run:

```
npm start
```

Then open **http://localhost:3000** in your browser. Press `Ctrl+C` in the terminal to stop the server.

To use a different port:

```
PORT=4000 npm start          # macOS / Linux
$env:PORT=4000; npm start    # Windows PowerShell
```

## How to use it

1. Choose an algorithm and the number of processes, then click **New example**. You can also type your own numbers into the problem table.
2. Build your Gantt chart one block at a time: choose a process (or **Idle**) and type the time it ends. Press `Enter` to add the next block.
3. Fill in the table. Averages can be decimals (`6.4`, `6.33`) or fractions (`32/5`).
4. Click **Check my answers** to see what is right (✓) and wrong (✗), or **Show solution** for the full answer with an explanation of every step.

### Explain step by step

Click **▶ Explain step by step** to watch the current example solved like a video, using exactly the numbers in the problem table. Each step shows:

- a narration with symbols (▼ arrives · ➜ picked · ▶ runs · ⏸ preempted · ↩ back of the queue · ✓ finishes),
- the ready list (or the Round Robin queue, front → back) with an arrow on the chosen process,
- the Gantt chart growing block by block, with a time cursor and arrival markers,
- a live table of remaining time and status, then CT, TAT and WT filled in one process at a time, and the averages.

Controls: Play/Pause, Back/Next, a progress slider, and speed (0.5×–2×). Keys: `Space` play/pause, `←` `→` step, `Esc` close.

## Rules used

- **Ties:** the earlier arrival wins, then the lower process number.
- **Priority:** a smaller number means higher priority.
- **Preemptive algorithms:** a new process takes the CPU only if it is strictly better than the running one.
- **Round Robin:** questions give burst times only — every process arrives at time 0 and the queue starts in order P1, P2, P3, …

## Running the tests

```
npm test
```

