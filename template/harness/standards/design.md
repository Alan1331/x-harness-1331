# Design Standard (Anti-Slop)

Use the `frontend-design` skill for each user interface task. Use `emil-design-eng` for motion.
The palette is in `palette.md`. The tokens are in `tokens.css`. Use only these colors.

## Banned patterns
These patterns make a design look AI-made. Do not use them.
- A purple-to-blue gradient. A gradient on a hero text.
- One font (Inter, Roboto, or system) for everything. Pick one display font and one text font.
- Emoji as icons. Use one icon set at one stroke width.
- A grid of identical cards with an icon, a title, and two lines of text.
- Glass blur on all surfaces. Large soft shadows on all cards.
- A centered hero with a headline, a sub-line, and two buttons, as the only layout.
- Round corners of the same size on all elements.
- Filler copy such as "Seamless", "Powerful", "Unlock", "Elevate".
- Colors outside the palette. Pure black (#000) on pure white (#fff).

## Required
- Real content. Use real text from the backlog, not lorem ipsum.
- One spacing scale. One type scale. One radius rule.
- Contrast: WCAG AA at minimum (4.5:1 for text).
- Each interactive element has hover, focus, active, and disabled states.
- Each list and view has an empty state, a loading state, and an error state.
- Motion lasts 150 to 250 ms. Respect `prefers-reduced-motion`.
- Layout works at 360 px width.
