# coffeeless

A free, open-source screen designer for NZXT Kraken LCDs, running as a **Web Integration** inside NZXT CAM.

Designed and tested on the Kraken Plus (1.54", 240×240). Designs use a 240×240 logical canvas that is scaled to whatever
resolution CAM reports, so other Kraken LCDs should work too.

No build step, no server, no accounts and no analytics: just HTML, CSS and JavaScript served from GitHub Pages.

<p align="center">
  <img src="docs/presets.png" alt="Six of the included presets: a plant in three stages with a clock, a night sky, a CPU temperature over flames and GPU sensors over a pixel gradient" width="640">
</p>

## Features

![The editor: live preview on the left, background and layers on the right](docs/editor.png)

- **Full square render.** Nothing is cropped to a circle; the round guide in the editor is only a visual aid.
- **Background:** a solid color, a URL (GIF, image, MP4/WebM) or a file from your PC, with scale, rotation, offset and opacity.
  Drag it in the preview, use the mouse wheel to scale and Shift+drag (or the handle) to rotate.
- **Layers:**
  - **Sensors:** CPU and GPU temperature, load, clock and power; liquid temperature; memory used, free and total.
    Each one has its own formats (`53°C`, `53.0°`, `37%`, `13.5 GB`, `4.65 GHz`…) plus optional text before and after the value.
  - **Clock:** time or date in several formats.
  - **Text** in any [Google Fonts](https://fonts.google.com/) family (searchable picker with live preview, only the real weights
    of each font), plus size, color, letter spacing, outline and shadow.
  - **Shapes:** rectangles with rounded corners, ellipses and lines, with fill and border (handy for covering parts of a GIF).
- **Alerts:** any layer can react to a sensor. Add rules such as *above 70 °C → orange*, *above 85 °C → red and blink*
  or *below 10 % free memory → red*; the first rule that matches (top to bottom, drag to reorder) wins. A layer can also be
  shown only while an alert is active, for example a "HOT" label. Alerts are edited in their own window, with a preview
  where *Try a value* simulates the sensor.

  ![The alerts window: a preview, the watched sensor and two rules](docs/alerts.png)
- **Routines:** let the Kraken change presets by itself. Add rules by sensor (*CPU above 85 °C → show "Hot"*) or by time
  of day (*22:00 to 07:00 → show "Night"*, or a black screen); the first rule that matches wins. When none does, show the
  selected preset, rotate several in the order you choose, or show a black screen. Routines apply to the whole screen and
  are not part of any preset, so they are not included in share links.

  ![The Routines window: a sensor rule, a time rule and three presets that rotate when no rule matches](docs/routines.png)
- **Editor:** drag to move, handles to resize, snapping with guides (canvas edges and center, other layers),
  Figma-style locking, show/hide, reorder, arrow-key nudging and recent colors.
- **Presets:** as many as you want. **Share** copies a link that contains the whole preset (nothing is uploaded
  anywhere) or downloads it as a `.coffeeless.json` file; **Import** takes either one back.
- **Diagnostics overlay** (magnifier button) to check what CAM is sending, shown on the Kraken and in the preview.

## Using it in NZXT CAM

**[Open in NZXT CAM ↗](https://cam-redirect.nzxt.com/action/load-web-integration?url=https://solorzajc.github.io/coffeeless/)**
(or [NZXT CAM Beta ↗](https://cam-beta-redirect.nzxt.com/action/load-web-integration?url=https://solorzajc.github.io/coffeeless/))
loads it in CAM with one click.

![The coffeeless editor running inside NZXT CAM](docs/in-cam.png)

To set it up by hand:

1. Open CAM → **Lighting** → choose the **Web Integration** mode → **Custom** → **Edit**.
2. Set the URL to `https://solorzajc.github.io/coffeeless/`
3. The configuration window shows the editor. The Kraken screen shows the active preset and updates as soon as you
   change something. With Routines on, **Live** shows what the Kraken is showing; editing a preset shows that preset
   on the Kraken until you go back to Live or close the window.

The first time you open it there are example presets to play with: two with animated backgrounds, sensors and an "alert!"
label that only appears when the CPU runs hot; a plant that grows in three stages (*Sprout*, *Bud* and *Bloom*); and
*Night*, *Hot* and *Gaming*. Routines start on, rotating the three plant presets as a demo. Turn them off with the switch
to show just the preset you select.

Outside of CAM the editor works the same way, using demo sensor data (the badge in the top bar tells you which one you see).

## Sharing presets

1. In the editor, click **Share** → **Copy link** and post the link wherever you like (a screenshot helps people see it).
2. Anyone who opens the link in a browser sees the preset and can add it to their presets there.
3. To use a shared preset in CAM, open the editor in CAM, click **Import** and paste the link.

**Share** → **Download file** saves the preset as a `.coffeeless.json` file instead, which is handy as a backup.
A background file uploaded from your PC is too big to fit in a link, so links only keep URL backgrounds; the file
download includes it.

## Notes

- Presets are stored in CAM's browser storage, on your PC only. Download a backup file now and then.
- Background URLs must point directly to the file (for example a `.gif` or `.mp4`), not to a page that contains it.
  Streaming playlists (`.m3u8`) are not supported; download the file and upload it instead.

## Privacy

- **No accounts, no analytics, no tracking, no cookies.** There is no server: GitHub Pages only serves the static files.
- **Your presets stay on your PC**, in the browser storage of CAM (or of the browser you use). Background files you upload
  are stored there too and are never sent anywhere.
- **Share links contain the preset itself**, compressed inside the link. Nothing is uploaded; whoever has the link can
  read the preset, nothing else.
- **The only external requests** are [Google Fonts](https://fonts.google.com/) (to draw the fonts you pick) and the
  background URLs used in your presets.
- Sensor data from CAM is only used to draw the screen and never leaves your PC.

## Troubleshooting

- **Blank screen right after an update.** CAM may briefly mix cached files from the old version with new ones.
  It fixes itself within about 10 minutes. If it doesn't, close CAM completely (including the tray icon) and delete the
  folder `%APPDATA%\NZXT CAM\Cache`. That folder only holds downloaded copies of web pages; your settings and presets
  are kept.
- **Nothing changes on the Kraken.** Open the diagnostics (magnifier button) to see whether CAM is sending data and
  which preset the Kraken is showing.

  <img src="docs/diagnostics.png" alt="The diagnostics overlay: CAM data, sensors, screen size, background, fonts and preset" width="300">

## Running it locally

There is nothing to install or build. From the repository root, run the included dev server (Python 3, no packages):

```
python tools/serve.py 8765
```

It is the same as `python -m http.server`, but tells the browser not to cache anything. Plain static servers send no
cache headers, so CAM may keep old copies of some files and mix them with new ones, which leaves the screen blank.

- Editor: <http://localhost:8765/>
- Kraken view: <http://localhost:8765/?kraken=1> (in a 240×240 window). Add `&debug=1` to show diagnostics.

Both views share `localStorage`, so editing in one updates the other, just like in CAM.

To see the app as a new user, start the server with `python tools/serve.py 8765 --fresh` and reload the page. This deletes
the presets and files saved at that local address, once per start; what you do afterwards is kept.

## License

[MIT](LICENSE). Independent project, not affiliated with or endorsed by NZXT.
