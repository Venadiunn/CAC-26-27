# Calmer information hierarchy and usable scrolling — December 7, 2026

The owner supplied screenshots showing blue frames on routine actions, empty-state buttons touching descriptions, a Home progress action touching Search, and page headings/options taking too much of the reading window.

## Changes

- Primary actions retain the brand fill. Secondary controls use neutral borders; text actions use underlined labels with no tinted panel. Ordinary cards have neutral borders and inline Read more links. Unselected metadata and navigation are neutral; selected states retain a small blue accent.
- Explore renders its title and Issues/News switcher inside each active pane's ScrollView. The heading and filters can leave the viewport when reading. The shell clips the page to its actual bounds, preserving the top-left logo and compact bottom navigation.
- Civic Helper's header moves with the conversation. The welcome content is left aligned and suggestions are full-width neutral rows, avoiding the clipped centered arrangement shown in the screenshots. Response options are collapsed by default, and the multiline composer uses a smaller input with a bounded maximum height.
- Saved empty-state copy and actions have explicit gaps. Home's progress action has a separate margin before Search. Saved article guidance now points to Civic news, where stories actually appear.
- Touch targets remain at least 48px; ordinary icons use 24px glyphs. The global header is 48px high, and navigation targets have a 56px minimum instead of the previous 76px.

## Local verification

App/Worker TypeScript, full lint and the pilot web export passed. At a verified 390x844 browser viewport, document width remained 390px with no horizontal overflow. Explore's Issues switcher moved from y=109 to y=-611 after scrolling and was clipped outside the reading viewport. Phone-width cards, Saved and Helper were visually inspected. Helper's input measured 68px high; response options opened and closed correctly. The Home progress button ended at y=328 and Search began at y=346, leaving an 18px gap.

Both releases are deployed: public Worker 86782672-c792-44da-8ff1-0e83a7c15bca; protected Helper a6d5458a-d15a-4562-9413-440a43b754ea. The public HTML references the exact final build entry entry-2e40ccf9e56c32339db7e2424df24c2b.js; all 105 stories remain available. Hosted checks confirmed scrolling headings, neutral secondary controls, 390px viewport/document-width parity, and working response-options expansion/collapse. Physical-device testing is not claimed.
