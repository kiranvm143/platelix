# Benchmark

The same table app in Platelix and in Blood Web.

| Script time, ms (lower is better) | Platelix | Blood Web |
| --- | ---: | ---: |
| Create 1,000 rows | 8.3 | 10.4 |
| Replace 1,000 rows | 12.2 | 13.0 |
| Create 10,000 rows | 60 | 87 |
| Change every 10th of 1,000 | 0.52 | 0.96 |
| Change every 10th of 10,000 | 3.44 | 7.3 |
| Swap two rows | 0.54 | 0.53 |
| Select a row | 0.33 | 0.38 |
| Remove a row | 0.42 | 0.45 |
| Clear 1,000 rows | 4.07 | 4.49 |
| **Download, gzip** | **38.2 KB** | **60.0 KB** |

Swapping, removing, replacing and clearing rows are ties: the leader changes from run to run. Script time is the framework's own work inside one click. The browser's layout, which is the same for both, takes longer than that for big lists, so whole-page differences are small: creating 10,000 rows takes 467 ms against 473 ms with layout.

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
