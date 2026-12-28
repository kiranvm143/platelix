# Benchmark

The same table app in Platelix and in Blood Web.

| Script time, ms (lower is better) | Platelix | Blood Web |
| --- | ---: | ---: |
| Create 1,000 rows | 9.97 | 12 |
| Replace 1,000 rows | 13 | 13 |
| Create 10,000 rows | 70 | 101 |
| Change every 10th of 1,000 | 0.64 | 1.04 |
| Change every 10th of 10,000 | 3.38 | 7.41 |
| Swap two rows | 0.51 | 0.55 |
| Select a row | 0.33 | 0.39 |
| Remove a row | 0.47 | 0.45 |
| Clear 1,000 rows | 5.12 | 4.54 |
| **Download, gzip** | **38.0 KB** | **60.0 KB** |

Swapping and removing rows are ties. Replacing and clearing 1,000 rows were a little slower than in Blood Web in both runs of this version. Script time is the framework's own work inside one click. The browser's layout, which is the same for both, takes longer than that for big lists, so whole-page differences are smaller: creating 1,000 rows takes 60 ms against 57 ms with layout.

Both apps show the same table, are built with `--opt z --lto full`, and are checked to give the same rows before timing. Medians of 15 runs in headless Chromium 159 on a shared 2-core cloud machine, 28 December 2026. Times moved by a third or more between runs there, so rerun it on yours: `BLOOD_WEB=path/to/blood-web sh bench/run.sh`. We wrote both apps, and corrections to the Blood Web one are welcome.

## Platelix or Blood Web?

[Blood Web](https://github.com/anomalyco/blood-web) is the framework from the makers of Blood. It is also experimental.

| | Platelix | Blood Web |
| --- | --- | --- |
| After an event | Re-reads only what uses a changed value | Builds a new view and compares it with the last one |
| Changing state | In the event handler | Handlers send messages to one update function |
| View code | Must keep a fixed shape | Ordinary `if` and `for` |
| Takes over server HTML | Yes, with no markers in it | Yes, with markers |
| Static sites | Yes | Yes |
| Several small apps on one page | Yes | Yes |
| Canvas, WebGL and audio | Yes | Yes, and sound made live in a worklet |
| Offline apps, languages, and a component kit with dates, trees and grids | Yes | No |
| Page addresses | Built in, with nesting and scroll position | Matching helper; apps handle history |

Choose Blood Web for the makers of Blood behind it, ordinary `if` and `for` in views, or sound made live. Platelix is for apps that live in the browser and change often.
