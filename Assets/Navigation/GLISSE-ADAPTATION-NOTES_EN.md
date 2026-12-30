# Mazloma Gate B — Glisse-inspired native navigation adaptation

## Source identity and scope

The supplied Glisse source snapshot was inspected at **Glisse 1.0.4**, commit `d0626ab113fadefb6929ab5d9c21221aa0aa6540`, under the MIT license. Relevant source files were `src/internal/spring.ts`, `src/internal/swell.ts`, `src/internal/segments.tsx`, `src/internal/jelly.ts`, `src/internal/lens.ts`, and `src/tab-bar.tsx`.

This Gate B is a **Glisse-inspired native adaptation**, not the unmodified React `TabBar` package and not a claim that the full Glisse WebGL/SVG optical engine has been embedded. The existing Mazloma site is a static vanilla HTML/CSS/JavaScript application. A React island would require adding React and a build pipeline plus Mazloma-specific extensions for 5-visible/10-total items, accent masking and transient preview. This implementation keeps the current static architecture and ports the spring/swell interaction model into the existing controller. It adds no runtime dependency and does not change `index.html`, `script.js`, or `content.js`.

## Motion adapted from Glisse

- Analytic damped-spring integration follows the closed-form spring advancement in `spring.ts`.
- Resting lens travel uses the Glisse TabBar rest tuning `[240, 26]`.
- Whole-bar press swell uses `[408, 25.7]`; release uses `[327, 21.2]`; horizontal/vertical lean uses `[378, 25.1]`.
- The whole bar grows by up to 14.25 CSS pixels normalized to its longer side.
- Pull follows the supplied `swell.ts` coefficients: along `.0083`, beyond-edge `.0243`, across `.0064`, with the same bounded pull model. Stretch follows `.0033` along and `.0145` across.
- The lens remains directly attached to the pointer while held. The page preview still flows through the separate frame-coalesced `onPreview` callback; the committed `onSelect` callback remains release-only.
- On release or cancellation, the bar and lens spring back. Reduced-motion and hidden-document paths settle immediately.

## Six code-only material values

The values are held in the private `MAZLOMA_GLASS_CONFIG` object inside `liquid-glass-nav.js`. There is no settings panel, drawer, slider, debug UI, or public configuration API.

| Parameter | Value | Implementation mapping |
|---|---:|---|
| `dispersion` | `1.40` | Sub-pixel warm/cool edge separation on the mirrored label inside the capsule; not a full spectral shader. |
| `zoom` | `1.29` | Magnification of the mirrored page label clipped inside the existing capsule. |
| `frost` | `0.0` | Backdrop blur in CSS pixels; zero keeps the lens clear. |
| `bend` | `1.70` | Scales the Glisse-inspired whole-bar pull response. |
| `depth` | `0.50` | Controls the capsule's bevel/rim highlight strength. |
| `size` | `150` | Reference size normalized to a 1.0 lens scale at 150. |

The optical treatment is a restrained CSS material: transparent layered fill, specular rim, inset highlights, saturation/contrast and a subtle chromatic edge. It intentionally does not recreate Glisse's full WebGL/SVG displacement-map pipeline. The detached floating refraction overlay removed by Gate A is not reintroduced. No blue glow is added.

## State and compatibility guarantees

- Gate A's `displayedIndex` / committed `state.currentIndex` split and `onPreview` callback remain unchanged in `script.js`.
- The existing release target calculation remains unchanged: rounded fractional position, then the existing `Math.abs(drag.velocity) >= 0.45` bias, then clamp.
- `navigateTo()` is not called during pointer movement.
- Preview does not reset tour/timeline, transport, or audio.
- Five production records, their order, labels and accents remain unchanged.
- Five visible items and up to ten configured navigation items remain supported.
- The original capsule, clip and label mask remain. No floating circular overlay is added.
- The six material values are private code constants only.

## License

The MIT license notice from the supplied Glisse source snapshot is included as `LICENSE-Glisse-MIT.txt`. The implementation is an adaptation of the interaction/motion approach and selected numeric tuning, not a copy of the complete library.
