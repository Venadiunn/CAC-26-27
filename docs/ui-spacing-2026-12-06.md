# Universal spacing refinement — December 6, 2026

The owner requested adequate space between elements and larger, balanced icons without crowding. This continues the fixed top-left logo and bottom-navigation layout.

- Shared card content uses 20px padding and 12px between related children. Repeated card-content overrides were aligned across Issues, story details, Advocacy, Companion, Saved and Officials. Issue cards no longer add redundant margins on top of the shared gap.
- Repeated cards have 20px separation where the screen uses card margins; news cards add 8px to the existing 12px list gap.
- Shared actions have a 52px minimum target, 16px horizontal padding, 12px between icon and label, and fixed icon slots that cannot shrink. Measured icon buttons were 54px high after padding and borders.
- Action icons are 26px inside 44px rounded highlights, with separate 52px interaction targets. Navigation has 76px minimum cells, 6px between icon and label, and additional vertical padding. The logo stays at the top left and navigation stays at the bottom.
- Input labels have 8px separation from their fields. Report choices, response-source actions and depth choices have visible gaps; the composer has additional space around its toolbar. Focus borders keep a constant width to avoid shifting content.
- Contact icons, Saved section icons and Home/helper icon badges were resized to match their available space. Close controls have visible rounded highlights. Long labels may wrap and action rows retain wrapping.

Validation: app and Worker TypeScript and full lint passed before release. Browser inspection covered Explore, Advocacy and Officials at a 1280px desktop viewport. The inspected page had no document-level horizontal overflow; navigation targets measured 76px high and visible buttons measured 52–54px high. Physical-phone interaction has not been verified. The browser viewport override applies to the user-selected tab rather than the hidden test tab, so a fresh narrow viewport is not claimed.

Published successfully. Public Worker version: 8479c997-f031-46ee-8a42-22baa0fa2a80. Protected Helper version: 9943404b-e01c-4ee2-a00c-d03ca3aa6391. The served public entry matches the final build (entry-6a250840e0f59b2530935302df7b9e9b.js), and the news feed retains all 105 stories. Hosted browser checks measured 54px filter buttons, 76px navigation targets and 26px SVG navigation icons. The inner input outline is solid with zero width, while the parent field retains its visible focus border. Logo and bottom navigation were preserved. No API or data behavior was changed.
