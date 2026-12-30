# Framehound

**[Run online →](https://ichinoseloki.github.io/framehound/)** &nbsp; · &nbsp; **[Download ZIP ↓](https://github.com/IchinoseLoki/framehound/archive/refs/heads/main.zip)**

No installation or sign-in required. Your CSV files stay on your device.

Two runs average about 125 FPS. One feels smooth. The other keeps catching when you turn the camera.

Framehound lets you compare two frame time logs in your browser. You can see when a hitch happened, how long it lasted and whether changing a setting helped.

[![Framehound demo showing two simulated runs. Run A has ten hitches and Run B has four at a target of 120 FPS.](./preview.svg)](https://ichinoseloki.github.io/framehound/)

In this example, look at the orange spike near **25 seconds**. A single frame took **57 ms**. At 120 FPS, a frame normally gets about 8.33 ms. That delay barely moves the average, but you can see it clearly on the chart.

## Try it in a minute

1. [Open the live app](https://ichinoseloki.github.io/framehound/). It starts with two sample runs, so you can try it without a log file.
2. Look at **Worst hitches**. Run A’s biggest spike starts at **24.989 seconds**.
3. Change **Target** from **120 FPS** to **60 FPS**. The dashed line moves up and fewer spikes count as hitches. The recorded frame times stay the same.

The demo uses simulated data. To try the file picker, open **How do I compare my own runs?** and choose **Save example CSV**. Load that file in **A**. The demo pair disappears and you’ll see just the orange run.

**Want to use it offline?** [Download the ZIP](https://github.com/IchinoseLoki/framehound/archive/refs/heads/main.zip), extract it and open **index.html** in your browser. Keep the JavaScript files in the same folder.

## Compare your own settings

Record the same stretch of gameplay twice with a tool such as [PresentMon](https://github.com/GameTechDev/PresentMon). For example, drive one lap with shadows on high, lower them to medium and repeat the lap. Keep the route, FPS cap and recording length as close as you can.

- Drop the first CSV into **A** and the second into **B**. You can also drop both files together.
- If you see a dropdown under a file, pick your game. Framehound selects the stream with the most valid frames first.
- Set **Target** to the frame rate you want to hold. Check **Worst hitches** to find the moment to revisit in your recording.
- **Save chart** downloads an SVG image. **Save all hitches** gives you a CSV with the start frame, time, peak and duration of every group. Both exports omit filenames and process names.

The chart can tell you *when* a slowdown happened. To narrow down the cause, change one setting at a time and repeat the run.

## What files work?

Use a UTF-8 CSV with one row per frame, in capture order. Framehound looks for the first matching timing column in this order.

| Column | What to put in it |
| --- | --- |
| `MsBetweenPresents` | Milliseconds between present calls |
| `MsBetweenAppStart` | Milliseconds between consecutive application frame starts |
| `frametime_ms` or `frametime` | Frame duration in milliseconds |

Commas, semicolons and tabs work as separators. A log of FPS samples taken once a second won’t show individual hitches. Use the same timing metric for both runs. See [PresentMon’s column definitions](https://github.com/GameTechDev/PresentMon/blob/main/README-ConsoleApplication.md) for details.

Each file can have up to 300,000 data rows and 16 MiB. The header must appear within the first 40 lines. When available, application name, process ID and swap chain identify separate streams. A stream needs at least two valid frames. Start times are measured from the first valid frame in that stream. Skipped rows can shift the timestamps.

## How to read the chart

| Metric | Calculation |
| --- | --- |
| Average FPS | Number of frames divided by their total time in seconds |
| 1% low FPS | 1,000 divided by the mean duration in ms of the slowest 1% of frames, rounding the frame count up |
| P99 | The 99th percentile of frame times in ms, using nearest rank |
| Hitches | Groups of consecutive frames that each take more than twice the target frame time |

The chart keeps the slowest frame in each horizontal slice so short spikes stay visible. The table ranks hitches by their slowest frame. The CSV uses frame numbers starting at 1.

## Run the tests

You only need Node.js to work on the code. With Node.js 20 or newer, open a terminal in the extracted folder and run

```sh
node --test engine.test.cjs
```

The tests cover CSV parsing, stream selection, frame statistics and the exported demo image. There are no packages to install.
