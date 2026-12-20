# Never Square

An interactive documentary-style engineering explorable on why airplane windows avoid sharp corners, and why snack bags add sharp notches on purpose.

- **Live demo:** https://jayantregar.github.io/never-square/
- **Source repository:** https://github.com/JayantRegar/never-square
- **Thumbnail preview:** [`assets/thumbnail.png`](./assets/thumbnail.png)

## What You Can Explore
- **01 The question:** Drag the corner radius on a live aluminum coupon rig and watch peak stress concentration and dimension calipers shift.
- **02 The detour:** Compare a solid plate against an isolated round hole (exact Kirsch `3.00x` concentration regardless of diameter in a wide sheet).
- **03 Corners and orientation:** Switch between `1:0` uniaxial pull and `2:1` pressurized cylinder loading, rotate an oval, and click `a`, `b`, or `rho` to highlight live calipers on Canvas.
- **04 1954 water-tank lab:** Smooth transition into dark navy tank mode separating real history (`G-ALYP` ADF roof window vs `G-ALYU` RAE water-tank forward escape hatch after 1,230 real flights and 1,830 simulated tank flights) from an interactive scrubbable fatigue graph.
- **05 Intentional fracture:** Pull a flat sealed wrapper beside a tiny V-notch wrapper and compare three everyday examples.
- **06 Blunt the crack tip:** Test patch paint, side clamp, and a round stop-hole drill (`41.0x` down to `6.33x` via Inglis tip radius, with explicit note that metal itself is not stronger and re-initiation remains possible).
- **07 Mini engineering studio:** Place up to 3 cutouts, drag corner resize and rotation handles, use millimeter rulers and snapping guides, Undo/Redo up to 30 edits, and try the Low-Stress Design Challenge and Easy-Tear Notch Challenge.

## Built With
Pure HTML5, CSS3 (custom properties, Grid, Flexbox), Vanilla JavaScript (ES Modules), HTML5 2D Canvas, inline SVG, and optional Web Audio API synthesis (muted by default).

## Run Locally
ES modules require a local HTTP server rather than `file://`:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Model Transparency
- **Analytical:** Inglis (1913) elliptical-hole formula, Kirsch (1898) circular-hole and biaxial `2:1` superposition, and exact Inglis crack-tip radius calculation.
- **Visual analogy:** Potential-flow-inspired detour lines illustrate the load-crowding concept, not literal stress trajectories inside solid aluminum.
- **Simplified educational models:** Rounded-rectangle blending, rotated ellipse projections, multi-cutout spacing multiplier, Paris-inspired fatigue curve, and thin tear-film threshold are not aircraft certification software.

## References and Credits
- C. E. Inglis (1913), *Stresses in a plate due to the presence of cracks and sharp corners*
- G. Kirsch (1898), circular-hole elasticity solution
- FAA *Lessons Learned*: de Havilland Comet 1 (`G-ALYP` and `G-ALYU`)
- Typefaces (SIL OFL 1.1): Fraunces, Instrument Sans, JetBrains Mono

## License
MIT License. See [LICENSE](./LICENSE).

Engineered by Jayant Regar.
